import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const runtimeDir = resolve(repoRoot, "runtime", "desktop-real-profile-actions-smoke");
const appData = join(runtimeDir, "app-data");
const electronMainPath = join(runtimeDir, "electron-main.mjs");
const electronPreloadPath = join(runtimeDir, "electron-preload.cjs");
const resultPath = join(runtimeDir, "result.json");
const timeoutMs = Number(process.env.MASKPILOT_DESKTOP_REAL_ACTIONS_TIMEOUT_MS ?? 90000);

const preflight = spawnSync(process.execPath, ["scripts/desktop/verify-electron.mjs"], {
  cwd: repoRoot,
  encoding: "utf8"
});

if (preflight.status !== 0) {
  process.stderr.write(preflight.stdout ?? "");
  process.stderr.write(preflight.stderr ?? "");
  process.exit(preflight.status ?? 1);
}

await rm(runtimeDir, { recursive: true, force: true });
await mkdir(runtimeDir, { recursive: true });

const localApi = await startLocalApi();

try {
  await writeFile(electronPreloadPath, renderElectronPreload(localApi.connection));
  await writeFile(electronMainPath, renderElectronMain());

  const electronPath = resolveElectronPath();
  const electronRun = spawnSync(electronPath, [electronMainPath], {
    cwd: repoRoot,
    encoding: "utf8",
    env: {
      ...process.env,
      MASKPILOT_REAL_ACTIONS_PRELOAD: electronPreloadPath,
      MASKPILOT_REAL_ACTIONS_RESULT: resultPath,
      MASKPILOT_REAL_ACTIONS_ARTIFACT: resolve(repoRoot, "src", "desktop-ui", "artifact", "index.html"),
      MASKPILOT_REAL_ACTIONS_APP_DATA: appData
    },
    timeout: timeoutMs,
    windowsHide: true
  });

  if (electronRun.status !== 0) {
    process.stderr.write(electronRun.stdout ?? "");
    process.stderr.write(electronRun.stderr ?? "");
    process.exit(electronRun.status ?? 1);
  }

  const result = JSON.parse(readFileSync(resultPath, "utf8"));
  const failures = [];

  expect(result.offlineBefore === false, "UI must not use offline sample fallback before Start");
  expect(result.sampleFallbackBefore === false, "UI must not render sample fallback rows before Start");
  expect(result.startBefore === true, "ready profile must render Start before launch");
  expect(result.stopBefore === false, "ready profile must not render Stop before launch");
  expect(result.runningStatus === "running", "runtime-status must be running after Start");
  expect(result.startAfterLaunch === false, "running profile must not render Start after launch");
  expect(result.stopAfterLaunch === true, "running profile must render Stop after launch");
  expect(result.statusAfterBrowserClose === "stopped", "runtime-status must be stopped after manually closing the browser");
  expect(result.startAfterBrowserClose === true, "closed browser profile must render Start after poll reconciliation");
  expect(result.stopAfterBrowserClose === false, "closed browser profile must not keep rendering Stop");
  expect(result.stoppedStatus === "stopped", "runtime-status must be stopped after Stop");
  expect(result.startAfterStop === true, "stopped profile must render Start after Stop");
  expect(result.stopAfterStop === false, "stopped profile must not render Stop after Stop");
  expect(result.resourceNavigationView === "fingerprints", "fingerprint resource action must navigate to the fingerprint view");
  expect(result.resourceNavigationSelection === "fingerprint-1", "fingerprint resource action must select the bound fingerprint");

  if (failures.length > 0) {
    process.stderr.write([
      "Desktop UI real profile actions smoke failed.",
      ...failures.map((failure) => `- ${failure}`),
      "",
      "Result:",
      JSON.stringify(result, null, 2)
    ].join("\n"));
    process.exit(1);
  }

  console.log("MASKPILOT_DESKTOP_REAL_ACTIONS_SMOKE_OK");

  function expect(condition, message) {
    if (!condition) failures.push(message);
  }
} finally {
  stopProcessTree(localApi.child);
}

async function startLocalApi() {
  const isWindows = /^win/u.test(process.platform);
  const child = spawn(isWindows ? "cmd.exe" : "npm", isWindows ? ["/d", "/s", "/c", "npm run local-api:start"] : ["run", "local-api:start"], {
    cwd: repoRoot,
    env: {
      ...process.env,
      MASKPILOT_APP_DATA: appData
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true
  });

  let stdout = "";
  let stderr = "";
  const startedAt = Date.now();

  child.stdout.on("data", (chunk) => {
    stdout += String(chunk);
  });

  child.stderr.on("data", (chunk) => {
    stderr += String(chunk);
  });

  while (Date.now() - startedAt < timeoutMs) {
    const match = stdout.match(/MASKPILOT_LOCAL_API (\{[^\n]+\})/u);
    if (match) {
      return {
        child,
        connection: JSON.parse(match[1])
      };
    }

    if (child.exitCode !== null) {
      throw new Error(`local-api:start exited before metadata. exitCode=${child.exitCode}\n${stdout}\n${stderr}`);
    }

    await delay(250);
  }

  stopProcessTree(child);
  throw new Error(`local-api:start did not emit MASKPILOT_LOCAL_API within ${timeoutMs}ms.\n${stdout}\n${stderr}`);
}

function resolveElectronPath() {
  const electronRoot = join(repoRoot, "node_modules", "electron");
  const pathFile = join(electronRoot, "path.txt");
  const executableName = readFileSync(pathFile, "utf8").trim();
  const candidate = process.env.ELECTRON_OVERRIDE_DIST_PATH
    ? join(process.env.ELECTRON_OVERRIDE_DIST_PATH, executableName)
    : join(electronRoot, "dist", executableName);

  if (!existsSync(candidate)) {
    throw new Error(`Electron executable not found: ${candidate}`);
  }

  return candidate;
}

function renderElectronPreload(connection) {
  return `"use strict";

const connection = ${JSON.stringify({ url: connection.url, token: connection.token })};

window.maskPilotDesktop = {
  getConnection() {
    return { ...connection };
  }
};
`;
}

function renderElectronMain() {
  return `import { spawnSync } from "node:child_process";
import { app, BrowserWindow } from "electron";
import { writeFile } from "node:fs/promises";

void bootstrap();

async function bootstrap() {
  await app.whenReady();
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      contextIsolation: false,
      nodeIntegration: false,
      preload: process.env.MASKPILOT_REAL_ACTIONS_PRELOAD
    }
  });

  try {
    await window.loadFile(process.env.MASKPILOT_REAL_ACTIONS_ARTIFACT);
    const startResult = await window.webContents.executeJavaScript(\`
      (async () => {
        const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const connection = window.maskPilotDesktop.getConnection();
        const profileId = "profile-1";
        const startSelector = '[data-inline-row="' + profileId + '"][data-inline-action="profile.start"]';
        const stopSelector = '[data-inline-row="' + profileId + '"][data-inline-action="profile.stop"]';
        const has = (selector) => Boolean(document.querySelector(selector));
        const runtimeStatus = async () => {
          const response = await fetch(connection.url + "/v1/profiles/" + profileId + "/runtime-status", {
            headers: { "X-MaskPilot-Token": connection.token }
          });
          const body = await response.json();
          return body.status;
        };
        const waitFor = async (predicate, label) => {
          const startedAt = Date.now();
          while (Date.now() - startedAt < 15000) {
            if (await predicate()) return;
            await delay(250);
          }
          throw new Error("Timed out waiting for " + label);
        };
        const click = async (selector) => {
          const element = document.querySelector(selector);
          if (!element) throw new Error("Missing clickable selector: " + selector);
          element.click();
          await delay(250);
        };

        await waitFor(() => document.body.innerText.includes("Research Desktop") && !document.body.innerText.includes("Clean Checkout"), "real profile projection");
        await waitFor(() => has(startSelector) && !has(stopSelector), "initial Start action");

        const offlineBefore = has('[data-ui-state="offline"]');
        const sampleFallbackBefore = document.body.innerText.includes("Clean Checkout");
        const startBefore = has(startSelector);
        const stopBefore = has(stopSelector);

        await click(startSelector);
        await waitFor(async () => (await runtimeStatus()) === "running" && has(stopSelector), "running state after Start");
        const runningStatus = await runtimeStatus();
        const startAfterLaunch = has(startSelector);
        const stopAfterLaunch = has(stopSelector);

        return {
          offlineBefore,
          sampleFallbackBefore,
          startBefore,
          stopBefore,
          runningStatus,
          startAfterLaunch,
          stopAfterLaunch
        };
      })()
    \`);

    closeLaunchedBrowserProcess();

    const closedResult = await window.webContents.executeJavaScript(\`
      (async () => {
        const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const connection = window.maskPilotDesktop.getConnection();
        const profileId = "profile-1";
        const startSelector = '[data-inline-row="' + profileId + '"][data-inline-action="profile.start"]';
        const stopSelector = '[data-inline-row="' + profileId + '"][data-inline-action="profile.stop"]';
        const has = (selector) => Boolean(document.querySelector(selector));
        const runtimeStatus = async () => {
          const response = await fetch(connection.url + "/v1/profiles/" + profileId + "/runtime-status", {
            headers: { "X-MaskPilot-Token": connection.token }
          });
          const body = await response.json();
          return body.status;
        };
        const waitFor = async (predicate, label) => {
          const startedAt = Date.now();
          while (Date.now() - startedAt < 20000) {
            if (await predicate()) return;
            await delay(250);
          }
          throw new Error("Timed out waiting for " + label);
        };

        await waitFor(async () => (await runtimeStatus()) === "stopped" && has(startSelector) && !has(stopSelector), "poll reconciliation after browser close");
        const statusAfterBrowserClose = await runtimeStatus();
        const startAfterBrowserClose = has(startSelector);
        const stopAfterBrowserClose = has(stopSelector);

        return {
          statusAfterBrowserClose,
          startAfterBrowserClose,
          stopAfterBrowserClose
        };
      })()
    \`);

    const stopResult = await window.webContents.executeJavaScript(\`
      (async () => {
        const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const connection = window.maskPilotDesktop.getConnection();
        const profileId = "profile-1";
        const startSelector = '[data-inline-row="' + profileId + '"][data-inline-action="profile.start"]';
        const stopSelector = '[data-inline-row="' + profileId + '"][data-inline-action="profile.stop"]';
        const has = (selector) => Boolean(document.querySelector(selector));
        const runtimeStatus = async () => {
          const response = await fetch(connection.url + "/v1/profiles/" + profileId + "/runtime-status", {
            headers: { "X-MaskPilot-Token": connection.token }
          });
          const body = await response.json();
          return body.status;
        };
        const waitFor = async (predicate, label) => {
          const startedAt = Date.now();
          while (Date.now() - startedAt < 15000) {
            if (await predicate()) return;
            await delay(250);
          }
          throw new Error("Timed out waiting for " + label);
        };
        const click = async (selector) => {
          const element = document.querySelector(selector);
          if (!element) throw new Error("Missing clickable selector: " + selector);
          element.click();
          await delay(250);
        };

        await click(startSelector);
        await waitFor(async () => (await runtimeStatus()) === "running" && has(stopSelector), "running state after second Start");
        await click(stopSelector);
        await waitFor(async () => (await runtimeStatus()) === "stopped" && has(startSelector), "stopped state after Stop");
        const stoppedStatus = await runtimeStatus();
        const startAfterStop = has(startSelector);
        const stopAfterStop = has(stopSelector);

        await click('[data-resource-action="fingerprint"][data-resource-id="fingerprint-1"]');
        await waitFor(() => document.querySelector('[data-view-target="fingerprints"]')?.getAttribute("aria-current") === "page", "fingerprint view navigation");
        const resourceNavigationView = document.querySelector('[data-view-target="fingerprints"]')?.getAttribute("aria-current") === "page" ? "fingerprints" : "";
        const resourceNavigationSelection = document.querySelector('[data-row-id="fingerprint-1"][aria-pressed="true"]') ? "fingerprint-1" : "";

        return {
          stoppedStatus,
          startAfterStop,
          stopAfterStop,
          resourceNavigationView,
          resourceNavigationSelection
        };
      })()
    \`);
    const result = { ...startResult, ...closedResult, ...stopResult };
    await writeFile(process.env.MASKPILOT_REAL_ACTIONS_RESULT, JSON.stringify(result, null, 2));
    app.exit(0);
  } catch (error) {
    await writeFile(process.env.MASKPILOT_REAL_ACTIONS_RESULT, JSON.stringify({
      error: error instanceof Error ? error.message : String(error)
    }, null, 2));
    console.error(error);
    app.exit(1);
  }

  function closeLaunchedBrowserProcess() {
    if (process.platform === "win32") {
      const command = [
        "$processes = Get-CimInstance Win32_Process | Where-Object { $_.ProcessId -ne $PID -and $_.Name -eq 'chrome.exe' -and ($_.CommandLine -like '*--maskpilot-profile-id=profile-1*' -or $_.CommandLine -like '*desktop-real-profile-actions-smoke*profiles*profile-1*') };",
        "foreach ($process in $processes) { Stop-Process -Id $process.ProcessId -Force }"
      ].join(" ");
      const result = spawnSync("powershell", ["-NoProfile", "-Command", command], {
        encoding: "utf8",
        windowsHide: true
      });
      if (result.status !== 0) {
        throw new Error("Failed to close launched browser process: " + (result.stderr || result.stdout));
      }
      return;
    }

    const result = spawnSync("pkill", ["-f", "--maskpilot-profile-id=profile-1"], {
      encoding: "utf8"
    });
    if (result.status !== 0 && result.status !== 1) {
      throw new Error("Failed to close launched browser process: " + (result.stderr || result.stdout));
    }
  }
}`;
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
