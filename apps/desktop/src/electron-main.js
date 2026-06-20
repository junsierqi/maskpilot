import { app, BrowserWindow } from "electron";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const currentDir = dirname(fileURLToPath(import.meta.url));
let localApiProcess;
let localApiConnection;

const electronUserData = process.env.MASKPILOT_ELECTRON_USER_DATA;
if (electronUserData) {
  app.setPath("userData", resolve(electronUserData));
}

app.on("before-quit", () => {
  if (localApiProcess && !localApiProcess.killed) {
    localApiProcess.kill();
  }
});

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
    minWidth: 980,
    minHeight: 640,
    title: "MaskPilot",
    webPreferences: {
      preload: join(currentDir, "electron-preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      additionalArguments: [`--maskpilot-local-api=${encodeURIComponent(JSON.stringify(connection))}`]
    }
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
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });

  localApiProcess.stderr.on("data", (chunk) => {
    console.error(String(chunk));
  });

  return waitForLocalApiConnection(localApiProcess);
}

async function waitForLocalApiConnection(child) {
  let output = "";
  const timeout = setTimeout(() => {
    child.kill();
  }, 15000);

  try {
    for await (const chunk of child.stdout) {
      output += String(chunk);
      const line = output.split(/\r?\n/u).find((entry) => entry.startsWith("MASKPILOT_LOCAL_API "));
      if (line) {
        return JSON.parse(line.slice("MASKPILOT_LOCAL_API ".length));
      }

      if (child.exitCode !== null) break;
    }

    await once(child, "exit");
    throw new Error("Local API sidecar exited before it was ready.");
  } finally {
    clearTimeout(timeout);
  }
}
