import "../artifacts/environment.mjs";
import { artifactDirectory, resolveEngineeringOutput } from "../artifacts/paths.mjs";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, rm } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const timeoutMs = Number(process.env.MASKPILOT_DESKTOP_SMOKE_TIMEOUT_MS ?? 30000);
const appData = resolveEngineeringOutput(process.env.MASKPILOT_APP_DATA ?? artifactDirectory("tests", "desktop-smoke"));
const electronUserData = resolve(appData, "electron-user-data");
const readyFile = resolve(appData, "desktop-ready.json");
const phaseFile = resolve(appData, "desktop-phase.json");

const preflight = spawnSync(process.execPath, ["scripts/desktop/verify-electron.mjs"], {
  cwd: process.cwd(),
  encoding: "utf8"
});

if (preflight.status !== 0) {
  process.stderr.write(preflight.stdout ?? "");
  process.stderr.write(preflight.stderr ?? "");
  process.exit(preflight.status ?? 1);
}

await mkdir(dirname(readyFile), { recursive: true });
await rm(electronUserData, { recursive: true, force: true });
await rm(readyFile, { force: true });
await rm(phaseFile, { force: true });

const isWindows = /^win/u.test(process.platform);
const child = spawn(isWindows ? "cmd.exe" : "npm", isWindows ? ["/d", "/s", "/c", "npm run desktop:electron"] : ["run", "desktop:electron"], {
  cwd: process.cwd(),
  env: {
    ...process.env,
    MASKPILOT_APP_DATA: appData,
    MASKPILOT_ELECTRON_USER_DATA: electronUserData,
    MASKPILOT_DESKTOP_READY_FILE: readyFile,
    MASKPILOT_DESKTOP_PHASE_FILE: phaseFile
  },
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: true
});

let stdout = "";
let stderr = "";
let ready = false;

child.stdout.on("data", (chunk) => {
  stdout += String(chunk);
  if (stdout.includes("MASKPILOT_DESKTOP_READY ")) {
    ready = true;
  }
});

child.stderr.on("data", (chunk) => {
  stderr += String(chunk);
});

const startedAt = Date.now();
try {
  while (!ready && Date.now() - startedAt < timeoutMs) {
    if (child.exitCode !== null) {
      fail(`desktop:electron exited before ready marker. exitCode=${child.exitCode}`);
    }

    if (existsSync(readyFile)) {
      const readyPayload = JSON.parse(await readFile(readyFile, "utf8"));
      ready = Boolean(readyPayload.localApiUrl && readyPayload.hasToken);
    }

    await delay(250);
  }

  if (!ready) {
    fail(`desktop:electron did not emit MASKPILOT_DESKTOP_READY or write ${readyFile} within ${timeoutMs}ms.`);
  }

  if (stderr.trim()) {
    fail(`desktop:electron wrote stderr before ready marker:\n${stderr}`);
  }

  console.log("MASKPILOT_DESKTOP_SMOKE_OK");
} finally {
  stopProcessTree(child);
}

function fail(message) {
  stopProcessTree(child);

  process.stderr.write([
    message,
    "",
    "Last desktop phase:",
    readJsonFileIfPresent(phaseFile),
    "",
    "Captured stdout:",
    stdout.trim(),
    "",
    "Captured stderr:",
    stderr.trim()
  ].join("\n"));
  process.exit(1);
}

function readJsonFileIfPresent(path) {
  if (!existsSync(path)) return "not written";

  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    return "unreadable";
  }
}

function stopProcessTree(processHandle) {
  if (!processHandle.pid || processHandle.exitCode !== null) {
    return;
  }

  if (/^win/u.test(process.platform)) {
    spawnSync("taskkill", ["/PID", String(processHandle.pid), "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true
    });
    return;
  }

  processHandle.kill();
}
