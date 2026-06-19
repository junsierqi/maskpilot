import { app, BrowserWindow } from "electron";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const currentDir = dirname(fileURLToPath(import.meta.url));
let localApiProcess;
let localApiConnection;

app.on("before-quit", () => {
  if (localApiProcess && !localApiProcess.killed) {
    localApiProcess.kill();
  }
});

await app.whenReady();

try {
  localApiConnection = await startLocalApiSidecar();
  await createWindow(localApiConnection);
} catch (error) {
  console.error(error);
  app.quit();
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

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
