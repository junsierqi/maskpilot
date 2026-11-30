import { app, BrowserWindow, Menu } from "electron";
import { spawn } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { dirname, join, resolve } from "node:path";
import { configureDesktopRendering } from "./window-policy.js";
import { createSidecarShutdown } from "./sidecar-lifecycle.js";
import { waitForLocalApiConnection } from "./sidecar-startup.js";
import { restrictDesktopContents } from "./content-policy.js";

configureDesktopRendering(app.commandLine, process.platform);

const currentDir = dirname(fileURLToPath(import.meta.url));
const projectRoot = resolve(currentDir, "../../..");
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
  void stopSidecar(localApiProcess).then(finishQuit).catch(error => {
    // Retain the window and service ownership for inspection and another Quit attempt.
    const code = ["control-unavailable", "confirmation-deadline", "service-failed", "abnormal-service-exit", "control-error"].includes(error?.code) ? error.code : "unknown";
    console.error(`MP_DESKTOP_SHUTDOWN_FAILED: ${code}`);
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
    Menu.setApplicationMenu(null);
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
  const artifactPath = app.isPackaged
    ? join(app.getAppPath(), "renderer", "index.html")
    : join(projectRoot, "src", "desktop-ui", "artifact", "index.html");
  const window = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 900,
    minHeight: 640,
    title: "MaskPilot",
    icon: join(currentDir, "../assets", process.platform === "win32" ? "maskpilot-caption.ico" : "maskpilot.png"),
    webPreferences: {
      preload: join(currentDir, "electron-preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
      additionalArguments: [`--maskpilot-local-api=${encodeURIComponent(JSON.stringify(connection))}`]
    }
  });

  restrictDesktopContents(window.webContents, pathToFileURL(artifactPath).href);

  window.on("close", event => {
    if (!quitComplete && process.platform !== "darwin") { event.preventDefault(); requestQuit(); }
  });

  await window.loadFile(artifactPath);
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
  const sidecarRoot = app.isPackaged ? join(app.getAppPath(), "runtime") : projectRoot;
  const scriptPath = join(sidecarRoot, "scripts", "local-api", app.isPackaged ? "start-local-api.js" : "start-local-api.ts");
  const nodeExecutable = app.isPackaged ? process.execPath : process.env.MASKPILOT_NODE_PATH || "node";
  const env = {
    ...process.env,
    MASKPILOT_APP_DATA: process.env.MASKPILOT_APP_DATA || (app.isPackaged
      ? join(app.getPath("userData"), "workspace") : join(projectRoot, "runtime", "desktop"))
  };
  if (app.isPackaged) {
    env.ELECTRON_RUN_AS_NODE = "1";
    env.MASKPILOT_CHROMIUM_PATH = join(process.resourcesPath, "chromium", "chrome.exe");
    delete env.NODE_OPTIONS;
    delete env.NODE_PATH;
  }
  localApiProcess = spawn(nodeExecutable, app.isPackaged ? [scriptPath] : ["--import", "tsx", scriptPath], {
    cwd: sidecarRoot,
    env,
    stdio: ["ignore", "pipe", "pipe", "ipc"],
    windowsHide: true
  });

  localApiProcess.stderr.on("data", (chunk) => {
    console.error(String(chunk));
  });

  return waitForLocalApiConnection(localApiProcess);
}
