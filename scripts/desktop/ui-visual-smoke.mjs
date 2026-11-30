import { artifactDirectory } from "../artifacts/paths.mjs";
import "../artifacts/environment.mjs";
import { renderArtifactScripts } from "./artifact-scripts.mjs";
import { fixtureFingerprintSchema } from "./fingerprint-schema-fixture.mjs";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const runtimeDir = resolve(artifactDirectory("tests"), "desktop-ui-visual-smoke");
const harnessPath = join(runtimeDir, "harness.html");
const mainPath = join(runtimeDir, "electron-main.mjs");
const resultPath = join(runtimeDir, "result.json");
const screenshotDir = join(runtimeDir, "screenshots");

const requiredScreenshots = [
  "profiles.png",
  "profile-create.png",
  "proxies.png",
  "diagnostics.png",
  "browser-storage.png",
  "fingerprint-editor.png"
];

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
await mkdir(screenshotDir, { recursive: true });
await writeFile(harnessPath, renderHarnessHtml());
await writeFile(mainPath, renderElectronMain());

const electronPath = resolveElectronPath();
const run = spawnSync(electronPath, [mainPath], {
  cwd: repoRoot,
  encoding: "utf8",
  env: {
    ...process.env,
    MASKPILOT_UI_VISUAL_HARNESS: harnessPath,
    MASKPILOT_UI_VISUAL_SCREENSHOTS: screenshotDir,
    MASKPILOT_UI_VISUAL_RESULT: resultPath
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

for (const fileName of requiredScreenshots) {
  const filePath = join(screenshotDir, fileName);
  if (!existsSync(filePath)) {
    failures.push(`missing screenshot ${fileName}`);
    continue;
  }

  const size = statSync(filePath).size;
  if (size < 20_000) {
    failures.push(`screenshot ${fileName} is unexpectedly small (${size} bytes)`);
  }
}

for (const [name, textLength] of Object.entries(result.textLengths ?? {})) {
  if (textLength < 300) {
    failures.push(`screen ${name} rendered too little visible text (${textLength} chars)`);
  }
}

if (result.profileDrawerOpen !== true) failures.push("profile create drawer did not open");
if (result.operationsHeaderVisible !== true) failures.push("operations header metadata did not render");
if (result.diagnosticsVisible !== true) failures.push("diagnostics workspace did not render");
if (result.diagnosticsEvidenceSummaryVisible !== true) failures.push("diagnostics evidence summary did not render");
if (result.storageVisible !== true) failures.push("browser storage workspace did not render");
if (result.fingerprintDrawerOpen !== true) failures.push("fingerprint editor drawer did not open");

if (failures.length > 0) {
  process.stderr.write([
    "Desktop UI visual smoke failed.",
    ...failures.map((failure) => `- ${failure}`),
    "",
    "Result:",
    JSON.stringify(result, null, 2)
  ].join("\n"));
  process.exit(1);
}

console.log(`MASKPILOT_DESKTOP_UI_VISUAL_SMOKE_OK ${screenshotDir}`);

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
    <title>MaskPilot UI Visual Smoke</title>
    <link rel="stylesheet" href="${artifactRoot}/styles.css">
    <script>
      window.maskPilotDesktop = {
        getConnection() {
          return { url: "http://maskpilot.test", token: "visual-token" };
        }
      };
      window.fetch = async function fetch(url, options) {
        const method = options?.method || "GET";
        if (method === "GET" && String(url).endsWith("/v1/profiles")) {
          return response({
            items: [
              {
                id: "profile-1",
                name: "Research Desktop",
                status: "running",
                availableActions: ["stop"],
                fingerprintId: "fingerprint-1",
                fingerprintName: "Windows Chrome 126",
                proxyId: "proxy-1",
                proxyName: "US West HTTP",
                browserStorageId: "browser-storage-1",
                browserStorageName: "Profile Cookies",
                runtimeSettingsId: "runtime-settings-1",
                runtimeName: "Packaged Chromium",
                diagnosticsStatus: "partial",
                updatedAt: "2026-06-20 09:00"
              },
              {
                id: "profile-2",
                name: "Clean Checkout",
                status: "stopped",
                availableActions: ["launch"],
                fingerprintId: "fingerprint-1",
                fingerprintName: "Windows Chrome 126",
                proxyId: "proxy-2",
                proxyName: "No proxy",
                browserStorageId: "browser-storage-2",
                browserStorageName: "Empty storage",
                runtimeSettingsId: "runtime-settings-1",
                runtimeName: "Packaged Chromium",
                diagnosticsStatus: "unverified",
                updatedAt: "2026-06-20 08:00"
              }
            ]
          });
        }
        if (method === "GET" && String(url).endsWith("/v1/fingerprints")) {
          return response({
            fingerprints: [
              { id: "fingerprint-1", name: "Windows Chrome 126", status: "ready", schema: ${JSON.stringify(fixtureFingerprintSchema)}, updatedAt: "2026-06-20 07:00" }
            ]
          });
        }
        if (method === "GET" && String(url).endsWith("/v1/proxies")) {
          return response({
            proxies: [
              { id: "proxy-1", name: "US West HTTP", status: "ready", type: "http", host: "127.0.0.1", port: 18080, country: "US", region: "CO", city: "Denver", updatedAt: "2026-06-20 07:00" },
              { id: "proxy-2", name: "No proxy", status: "ready", type: "direct", host: "", port: "", updatedAt: "2026-06-20 07:00" }
            ]
          });
        }
        if (method === "GET" && String(url).endsWith("/v1/browser-storage")) {
          return response({
            items: [
              { id: "browser-storage-1", name: "Profile Cookies", status: "ready", updatedAt: "2026-06-20 07:00" },
              { id: "browser-storage-2", name: "Empty storage", status: "empty", updatedAt: "2026-06-20 07:00" }
            ]
          });
        }
        if (method === "GET" && String(url).endsWith("/v1/diagnostics")) {
          return response({
            items: [
              { id: "diagnostics-ready", name: "Runtime evidence", status: "ready", detail: "Runtime evidence is available.", updatedAt: "2026-06-20 07:00" },
              { id: "diagnostics-partial", name: "Carrier evidence", status: "partial", detail: "Carrier evidence is partial.", updatedAt: "2026-06-20 07:10" }
            ]
          });
        }
        if (method === "GET" && String(url).endsWith("/v1/audit-events")) {
          return response({
            events: [
              { id: "audit-1", name: "Profile updated", status: "ready", updatedAt: "2026-06-20 07:00" }
            ]
          });
        }
        return response({ ok: true });
      };
      function response(payload) {
        return { ok: true, status: 200, json: async () => payload };
      }
    </script>
  </head>
  <body>
    <main id="app" data-module="Desktop UI" data-source="automation-api-projections"></main>
    ${renderArtifactScripts(artifactRoot)}
  </body>
</html>`;
}

function renderElectronMain() {
  return `import { app, BrowserWindow } from "electron";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

void bootstrap();

async function bootstrap() {
  await app.whenReady();
  const window = new BrowserWindow({
    show: false,
    width: 1440,
    height: 960,
    webPreferences: {
      contextIsolation: false,
      nodeIntegration: false
    }
  });

  try {
    await mkdir(process.env.MASKPILOT_UI_VISUAL_SCREENSHOTS, { recursive: true });
    await window.loadFile(process.env.MASKPILOT_UI_VISUAL_HARNESS);
    await delay(700);

    const textLengths = {};
    await capture(window, "profiles.png");
    textLengths.profiles = await visibleTextLength(window);
    const operationsHeaderVisible = await exists(window, '[data-ops-header] [data-ops-meta]');

    await click(window, '[data-action="profile.create"]');
    await delay(300);
    const profileDrawerOpen = await exists(window, '#profile-drawer.open [data-editor-kind="profile"]');
    await capture(window, "profile-create.png");
    textLengths.profileCreate = await visibleTextLength(window);

    await click(window, '[data-editor-close]');
    await delay(200);
    await click(window, '[data-view-target="proxies"]');
    await delay(500);
    const proxiesVisible = await exists(window, '[data-view-target="proxies"][aria-current="page"]');
    await capture(window, "proxies.png");
    textLengths.proxies = await visibleTextLength(window);

    await click(window, '[data-view-target="diagnostics"]');
    await delay(500);
    const diagnosticsVisible = await exists(window, '[data-view-target="diagnostics"][aria-current="page"]');
    await click(window, '[data-report-select="diagnostics-ready"]');
    await delay(100);
    await click(window, '[data-report-select="diagnostics-partial"]');
    await delay(100);
    await click(window, '[data-action="diagnostics.compare"]');
    await delay(200);
    await capture(window, "diagnostics.png");
    textLengths.diagnostics = await visibleTextLength(window);
    const diagnosticsEvidenceSummaryVisible = await exists(window, '[data-evidence-summary]') && await exists(window, '[data-evidence-stack] .evidence-card');

    await click(window, '[data-view-target="browserStorage"]');
    await delay(500);
    const storageVisible = await exists(window, '[data-view-target="browserStorage"][aria-current="page"]');
    await capture(window, "browser-storage.png");
    textLengths.browserStorage = await visibleTextLength(window);

    await click(window, '[data-view-target="profiles"]');
    await delay(300);
    await click(window, '[data-resource-action="fingerprint"][data-profile-id="profile-1"]');
    await delay(700);
    const fingerprintDrawerOpen = await exists(window, '#asset-drawer.open [data-editor-kind="fingerprint"]');
    await capture(window, "fingerprint-editor.png");
    textLengths.fingerprintEditor = await visibleTextLength(window);

    await writeFile(process.env.MASKPILOT_UI_VISUAL_RESULT, JSON.stringify({
      profileDrawerOpen,
      operationsHeaderVisible,
      proxiesVisible,
      diagnosticsVisible,
      diagnosticsEvidenceSummaryVisible,
      storageVisible,
      fingerprintDrawerOpen,
      textLengths
    }, null, 2));
    app.exit(0);
  } catch (error) {
    await writeFile(process.env.MASKPILOT_UI_VISUAL_RESULT, JSON.stringify({
      error: error instanceof Error ? error.message : String(error)
    }, null, 2));
    console.error(error);
    app.exit(1);
  }
}

async function capture(window, fileName) {
  const image = await window.webContents.capturePage();
  await writeFile(join(process.env.MASKPILOT_UI_VISUAL_SCREENSHOTS, fileName), image.toPNG());
}

async function click(window, selector) {
  await window.webContents.executeJavaScript(\`
    (() => {
      const element = document.querySelector(\${JSON.stringify(selector)});
      if (!element) throw new Error("Missing selector: " + \${JSON.stringify(selector)});
      element.click();
      return true;
    })()
  \`);
}

async function exists(window, selector) {
  return window.webContents.executeJavaScript(\`Boolean(document.querySelector(\${JSON.stringify(selector)}))\`);
}

async function visibleTextLength(window) {
  return window.webContents.executeJavaScript("document.body.innerText.trim().length");
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}`;
}
