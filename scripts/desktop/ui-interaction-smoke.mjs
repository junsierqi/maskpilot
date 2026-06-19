import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const runtimeDir = resolve(repoRoot, "runtime", "desktop-ui-interaction-smoke");
const harnessPath = join(runtimeDir, "harness.html");
const mainPath = join(runtimeDir, "electron-main.mjs");
const resultPath = join(runtimeDir, "result.json");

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
await writeFile(harnessPath, renderHarnessHtml());
await writeFile(mainPath, renderElectronMain());

const electronPath = resolveElectronPath();
const run = spawnSync(electronPath, [mainPath], {
  cwd: repoRoot,
  encoding: "utf8",
  env: {
    ...process.env,
    MASKPILOT_UI_INTERACTION_HARNESS: harnessPath,
    MASKPILOT_UI_INTERACTION_RESULT: resultPath
  },
  windowsHide: true
});

if (run.status !== 0) {
  process.stderr.write(run.stdout ?? "");
  process.stderr.write(run.stderr ?? "");
  process.exit(run.status ?? 1);
}

const result = JSON.parse(readFileSync(resultPath, "utf8"));
const failures = [];

expect(result.runningStartExists === false, "running profile must not render Start");
expect(result.runningStopExists === true, "running profile must render Stop");
expect(result.stoppedStartExists === true, "stopped profile must render Start");
expect(result.stoppedStopExists === false, "stopped profile must not render Stop");
expectRequest("POST", "http://maskpilot.test/v1/profiles/profile-1/stop");
expectRequest("POST", "http://maskpilot.test/v1/profiles/profile-2/launch");
expectRequest("PATCH", "http://maskpilot.test/v1/profiles/profile-2");
expectRequest("POST", "http://maskpilot.test/v1/profiles/profile-2/diagnostics");
expect(result.batchDisabledBeforeSelection === true, "batch Start must be disabled before checkbox selection");
expect(result.batchDisabledAfterSelection === false, "batch Start must be enabled after checkbox selection");

if (failures.length > 0) {
  process.stderr.write([
    "Desktop UI interaction smoke failed.",
    ...failures.map((failure) => `- ${failure}`),
    "",
    "Result:",
    JSON.stringify(result, null, 2)
  ].join("\n"));
  process.exit(1);
}

console.log("MASKPILOT_DESKTOP_UI_INTERACTION_SMOKE_OK");

function expect(condition, message) {
  if (!condition) failures.push(message);
}

function expectRequest(method, url) {
  expect(
    result.requests.some((request) => request.method === method && request.url === url),
    `expected ${method} ${url}`
  );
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

function renderHarnessHtml() {
  const artifactRoot = pathToFileURL(resolve(repoRoot, "src", "desktop-ui", "artifact")).href;
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <title>MaskPilot UI Interaction Smoke</title>
    <link rel="stylesheet" href="${artifactRoot}/styles.css">
    <script>
      window.__maskPilotRequests = [];
      window.maskPilotDesktop = {
        getConnection() {
          return { url: "http://maskpilot.test", token: "interaction-token" };
        }
      };
      window.fetch = async function fetch(url, options) {
        const method = options?.method || "GET";
        window.__maskPilotRequests.push({ url: String(url), method });
        if (method === "GET" && String(url).endsWith("/v1/profiles")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [
                {
                  id: "profile-1",
                  name: "Running Profile",
                  status: "running",
                  fingerprintName: "Windows Chrome 126",
                  proxyName: "US West HTTP",
                  browserStorageName: "Profile Cookies",
                  runtimeName: "Packaged Chromium",
                  diagnosticsStatus: "partial",
                  updatedAt: "2026-06-19 09:00"
                },
                {
                  id: "profile-2",
                  name: "Stopped Profile",
                  status: "stopped",
                  fingerprintName: "Windows Chrome 126",
                  proxyName: "No proxy",
                  browserStorageName: "Empty storage",
                  runtimeName: "Packaged Chromium",
                  diagnosticsStatus: "unverified",
                  updatedAt: "2026-06-19 08:00"
                }
              ]
            })
          };
        }
        return { ok: true, status: 200, json: async () => ({ ok: true }) };
      };
    </script>
  </head>
  <body>
    <main id="app" data-module="Desktop UI" data-source="automation-api-projections"></main>
    <script src="${artifactRoot}/model.js"></script>
    <script src="${artifactRoot}/locales.js"></script>
    <script src="${artifactRoot}/app.js"></script>
  </body>
</html>`;
}

function renderElectronMain() {
  return `import { app, BrowserWindow } from "electron";
import { writeFile } from "node:fs/promises";

void bootstrap();

async function bootstrap() {
  await app.whenReady();
  const window = new BrowserWindow({
    show: false,
    webPreferences: {
      contextIsolation: false,
      nodeIntegration: false
    }
  });

  try {
    await window.loadFile(process.env.MASKPILOT_UI_INTERACTION_HARNESS);
    const result = await window.webContents.executeJavaScript(\`
      (async () => {
        const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        await delay(300);
        const click = async (selector) => {
          const element = document.querySelector(selector);
          if (!element) throw new Error("Missing clickable selector: " + selector);
          element.click();
          await delay(150);
        };
        const query = (selector) => document.querySelector(selector);
        const runningStartExists = Boolean(query('[data-inline-row="profile-1"][data-inline-action="profile.start"]'));
        const runningStopExists = Boolean(query('[data-inline-row="profile-1"][data-inline-action="profile.stop"]'));
        const stoppedStartExists = Boolean(query('[data-inline-row="profile-2"][data-inline-action="profile.start"]'));
        const stoppedStopExists = Boolean(query('[data-inline-row="profile-2"][data-inline-action="profile.stop"]'));
        const batchButton = query('[data-action="profile.batchStart"]');
        const batchDisabledBeforeSelection = Boolean(batchButton?.disabled);

        await click('[data-inline-row="profile-1"][data-inline-action="profile.stop"]');
        await click('[data-inline-row="profile-2"][data-inline-action="profile.start"]');
        await click('[data-inline-row="profile-2"][data-inline-action="profile.edit"]');
        await click('[data-inline-row="profile-2"][data-inline-action="profile.diagnose"]');
        await click('[data-profile-select="profile-2"]');
        const batchDisabledAfterSelection = Boolean(query('[data-action="profile.batchStart"]')?.disabled);
        await click('[data-action="profile.batchStart"]');
        await delay(150);

        return {
          runningStartExists,
          runningStopExists,
          stoppedStartExists,
          stoppedStopExists,
          batchDisabledBeforeSelection,
          batchDisabledAfterSelection,
          requests: window.__maskPilotRequests
        };
      })()
    \`);
    await writeFile(process.env.MASKPILOT_UI_INTERACTION_RESULT, JSON.stringify(result, null, 2));
    app.exit(0);
  } catch (error) {
    await writeFile(process.env.MASKPILOT_UI_INTERACTION_RESULT, JSON.stringify({
      error: error instanceof Error ? error.message : String(error)
    }, null, 2));
    console.error(error);
    app.exit(1);
  }
}`;
}
