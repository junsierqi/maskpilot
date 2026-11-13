import { app, BrowserWindow } from "electron";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { configureDesktopRendering } from "./window-policy.js";
import { createSidecarShutdown } from "./sidecar-lifecycle.js";
import { waitForLocalApiConnection } from "./sidecar-startup.js";

configureDesktopRendering(app.commandLine, process.platform);

const currentDir = dirname(fileURLToPath(import.meta.url));
let localApiProcess;
let localApiConnection;
let quitComplete = false;
let quitExitCode = 0;
const stopSidecar = createSidecarShutdown({
  timeoutMs: Number(process.env.MASKPILOT_DESKTOP_SHUTDOWN_TIMEOUT_MS ?? 60000),
  onState(status) {
    for (const window of BrowserWindow.getAllWindows()) {
      if (!window.webContents.isDestroyed()) window.webContents.send("maskpilot.desktop.shutdown-state", status);
    }
  }
});

const electronUserData = process.env.MASKPILOT_ELECTRON_USER_DATA;
if (electronUserData) {
  app.setPath("userData", resolve(electronUserData));
}

app.on("before-quit", event => {
  if (quitComplete) return;
  event.preventDefault();
  requestQuit();
});

function requestQuit() {
  if (quitComplete) return;
  if (!localApiConnection) {
    // Startup has not admitted product commands; this is startup-only child cleanup.
    if (localApiProcess && localApiProcess.exitCode === null) localApiProcess.kill();
    finishQuit(); return;
  }
  void stopSidecar(localApiProcess).then(finishQuit).catch(() => {
    // Retain the window and service ownership for inspection and another Quit attempt.
  });
}

function finishQuit() {
  quitComplete = true;
  if (quitExitCode) app.exit(quitExitCode);
  else app.quit();
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

void bootstrap();

async function bootstrap() {
  await writeDesktopPhase("main-started", {});

  try {
    await waitForElectronReady();
    localApiConnection = await startLocalApiSidecar();
    await writeDesktopPhase("local-api-ready", {
      localApiUrl: localApiConnection.url,
      hasToken: Boolean(localApiConnection.token)
    });
    await createWindow(localApiConnection);
  } catch (error) {
    quitExitCode = 1;
    await writeDesktopPhase("startup-failed", {
      message: error instanceof Error ? error.message : "Desktop startup failed."
    });
    console.error(error);
    app.quit();
  }
}

async function createWindow(connection) {
  const window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 640,
    title: "MaskPilot",
    webPreferences: {
      preload: join(currentDir, "electron-preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      additionalArguments: [`--maskpilot-local-api=${encodeURIComponent(JSON.stringify(connection))}`]
    }
  });

  window.on("close", event => {
    if (!quitComplete && process.platform !== "darwin") { event.preventDefault(); requestQuit(); }
  });

  await window.loadFile(resolve("src/desktop-ui/artifact/index.html"));
  await writeDesktopPhase("window-loaded", {
    localApiUrl: connection.url,
    hasToken: Boolean(connection.token)
  });
  const readyPayload = {
    localApiUrl: connection.url,
    hasToken: Boolean(connection.token)
  };
  await writeDesktopReadyMarker(readyPayload);
  console.log(`MASKPILOT_DESKTOP_READY ${JSON.stringify(readyPayload)}`);
}

async function writeDesktopReadyMarker(payload) {
  const readyFile = process.env.MASKPILOT_DESKTOP_READY_FILE;
  if (!readyFile) return;

  const resolvedReadyFile = resolve(readyFile);
  await mkdir(dirname(resolvedReadyFile), { recursive: true });
  await writeFile(resolvedReadyFile, JSON.stringify(payload, null, 2));
}

async function waitForElectronReady() {
  const timeoutMs = Number(process.env.MASKPILOT_ELECTRON_READY_TIMEOUT_MS ?? 15000);
  let timeout;
  try {
    await Promise.race([
      app.whenReady(),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error(`Electron app did not become ready within ${timeoutMs}ms.`)), timeoutMs);
      })
    ]);
    await writeDesktopPhase("electron-ready", {});
  } finally {
    clearTimeout(timeout);
  }
}

async function writeDesktopPhase(phase, payload) {
  const phaseFile = process.env.MASKPILOT_DESKTOP_PHASE_FILE;
  if (!phaseFile) return;

  const resolvedPhaseFile = resolve(phaseFile);
  await mkdir(dirname(resolvedPhaseFile), { recursive: true });
  await writeFile(resolvedPhaseFile, JSON.stringify({
    phase,
    ...payload
  }, null, 2));
}

async function startLocalApiSidecar() {
  const nodeExecutable = process.env.MASKPILOT_NODE_PATH || "node";
  const scriptPath = resolve("scripts/local-api/start-local-api.ts");
  localApiProcess = spawn(nodeExecutable, ["--import", "tsx", scriptPath], {
    cwd: resolve("."),
    env: {
      ...process.env,
      MASKPILOT_APP_DATA: process.env.MASKPILOT_APP_DATA || resolve("runtime/desktop")
    },
    stdio: ["ignore", "pipe", "pipe", "ipc"],
    windowsHide: true
  });

  localApiProcess.stderr.on("data", (chunk) => {
    console.error(String(chunk));
  });

  return waitForLocalApiConnection(localApiProcess);
}
