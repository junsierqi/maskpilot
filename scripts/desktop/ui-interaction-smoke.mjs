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
expectRequest("POST", "http://maskpilot.test/v1/profiles/profile-2/diagnostics");
expect(result.batchDisabledBeforeSelection === true, "batch Start must be disabled before checkbox selection");
expect(result.batchDisabledAfterSelection === false, "batch Start must be enabled after checkbox selection");
expect(result.profileCreateDisabled === false, "profile Create must be enabled because create form support exists");
expect(result.profileEditDisabled === false, "profile Edit must be active once edit form support exists");
expect(result.profileEditorOpened === true, "profile Edit must open an edit panel");
expect(result.profileEditorInDrawer === true, "profile Edit must render in the profile drawer");
expect(result.detachedEditorAfterWorkspace === false, "editor must not render as a detached workspace-level panel");
expect(result.fingerprintEditorOpened === true, "fingerprint resource action must open an edit panel after navigation");
expect(result.fingerprintEditorInDrawer === true, "fingerprint editor must render in the asset drawer");
expect(result.proxyEditorOpened === true, "proxy resource action must open an edit panel after navigation");
expect(result.proxyEditorInDrawer === true, "proxy editor must render in the asset drawer");
expect(result.storagePanelReadOnly === true, "browser storage resource action must open a read-only management panel");
expect(result.storagePanelInDrawer === true, "browser storage panel must render in the asset drawer");
expectRequest("PATCH", "http://maskpilot.test/v1/profiles/profile-2");
expectRequest("PATCH", "http://maskpilot.test/v1/fingerprints/fingerprint-1");
expectRequest("PATCH", "http://maskpilot.test/v1/proxies/proxy-1");
expect(result.toolbarStartDisabledOnRunning === true, "toolbar Start must be disabled for a running selected profile");
expect(result.toolbarStopDisabledOnRunning === false, "toolbar Stop must be enabled for a running selected profile");
expect(result.toolbarStartDisabledOnStopped === false, "toolbar Start must be enabled for a stopped selected profile");
expect(result.toolbarStopDisabledOnStopped === true, "toolbar Stop must be disabled for a stopped selected profile");
expect(result.allButtonAudit.proxyCreateDisabled === false, "proxy Create must be enabled because proxy form support exists");
expect(result.allButtonAudit.proxyCheckDisabled === false, "proxy Check must be enabled because Local API proxy check is wired");
expect(result.allButtonAudit.storageImportDisabled === true, "storage Import must stay disabled until the running Browser Storage runtime path exists");
expect(result.allButtonAudit.storageExportDisabled === true, "storage Export must stay disabled until the running Browser Storage runtime path exists");
expect(result.allButtonAudit.storageClearDisabled === true, "storage Clear must stay disabled until the running Browser Storage runtime path exists");
expect(result.allButtonAudit.settingsSaveDisabled === true, "settings Save must be disabled until runtime settings edit support exists");
expect(result.allButtonAudit.diagnosticsExportDisabled === true, "diagnostics Export must be disabled until export support exists");
expect(result.allButtonAudit.diagnosticsCompareDisabled === true, "diagnostics Compare must be disabled until compare support exists");
expect(result.profileCreateOpened === true, "profile Create must open the profile wizard");
expect(result.profileCreateEmptyBlocked === true, "profile Create empty Account submit must not dispatch a create request");
expect(result.profileCreateAccountStillActive === true, "profile Create empty submit must stay on or return to the Account step");
expect(result.profileCreateNameFocused === true, "profile Create empty submit must focus Profile Name");
expect(result.profileCreateNameInvalid === true, "profile Create empty submit must mark Profile Name invalid");
expect(result.profileCreateErrorVisible === true, "profile Create empty submit must show a visible Profile Name validation message");
expect(result.profileCreateTypedName === true, "profile Create must accept user-typed Profile Name input");
expect(result.profileCreateInputStillFocused === true, "profile Create input must remain focused after slow typing across status polling");
expect(result.profileCreateProxyStepActive === true, "profile Create Next must advance after valid Account input");
expect(result.profileCreateNamePersisted === true, "profile Create must preserve Profile Name after wizard step changes");
expect(result.fingerprintCardEditVisible === true, "fingerprint templates must expose visible per-card Edit controls");
expect(result.fingerprintCardDuplicateVisible === true, "fingerprint templates must expose visible per-card Duplicate controls");
expect(result.fingerprintCreateOpened === true, "fingerprint New Template must open the fingerprint drawer");
expect(result.fingerprintCreateSaved === true, "fingerprint New Template must save through the bounded create endpoint");
expect(result.fingerprintCreateVisible === true, "fingerprint New Template must be visible after save and refresh");
expect(result.drawerCloseControlsConsistent === true, "profile and asset drawers must use the same close control component and accessible name");
expect(result.storageCookieAddWorked === true, "storage Add Cookie must add an editable cookie row");
expect(result.storageCookieSaveWorked === true, "storage Save Changes must parse the raw buffer and update rows");
expect(result.storageCookieDeleteWorked === true, "storage Delete Snapshot must clear local cookie rows");
expect(result.storageRuntimeNoteVisible === true, "storage live runtime actions must show an unavailable reason");
expect(result.proxyCreateOpened === true, "proxy Create must open the proxy drawer");
expectRequest("POST", "http://maskpilot.test/v1/profiles");
expectRequest("POST", "http://maskpilot.test/v1/proxies");
expectRequest("POST", "http://maskpilot.test/v1/proxies/proxy-1/check");
expectNoRequest("POST", "http://maskpilot.test/v1/browser-storage/browser-storage-1/import-cookies");
expectNoRequest("POST", "http://maskpilot.test/v1/browser-storage/browser-storage-1/export-cookies");
expectNoRequest("POST", "http://maskpilot.test/v1/browser-storage/browser-storage-1/clear");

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

function expectNoRequest(method, url) {
  expect(
    !result.requests.some((request) => request.method === method && request.url === url),
    `did not expect ${method} ${url}`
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
      window.__maskPilotFingerprints = [
        { id: "fingerprint-1", name: "Windows Chrome 126", status: "ready", updatedAt: "2026-06-19 07:00" }
      ];
      window.maskPilotDesktop = {
        getConnection() {
          return { url: "http://maskpilot.test", token: "interaction-token" };
        }
      };
        window.fetch = async function fetch(url, options) {
        const method = options?.method || "GET";
        window.__maskPilotRequests.push({ url: String(url), method, body: options?.body ? String(options.body) : "" });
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
                  fingerprintId: "fingerprint-1",
                  fingerprintName: "Windows Chrome 126",
                  proxyId: "proxy-1",
                  proxyName: "US West HTTP",
                  browserStorageId: "browser-storage-1",
                  browserStorageName: "Profile Cookies",
                  runtimeSettingsId: "runtime-settings-1",
                  runtimeName: "Packaged Chromium",
                  diagnosticsStatus: "partial",
                  updatedAt: "2026-06-19 09:00"
                },
                {
                  id: "profile-2",
                  name: "Stopped Profile",
                  status: "stopped",
                  fingerprintId: "fingerprint-1",
                  fingerprintName: "Windows Chrome 126",
                  proxyId: "proxy-1",
                  proxyName: "No proxy",
                  browserStorageId: "browser-storage-1",
                  browserStorageName: "Empty storage",
                  runtimeSettingsId: "runtime-settings-1",
                  runtimeName: "Packaged Chromium",
                  diagnosticsStatus: "unverified",
                  updatedAt: "2026-06-19 08:00"
                }
              ]
            })
          };
        }
        if (method === "GET" && String(url).endsWith("/v1/fingerprints")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              fingerprints: window.__maskPilotFingerprints
            })
          };
        }
        if (method === "POST" && String(url).endsWith("/v1/fingerprints")) {
          const body = options?.body ? JSON.parse(String(options.body)) : {};
          const fingerprint = body.fingerprint || {};
          const created = {
            id: fingerprint.id || "fingerprint-created",
            name: fingerprint.name || "Created Fingerprint",
            status: "ready",
            updatedAt: "2026-06-19 07:30"
          };
          window.__maskPilotFingerprints = [created, ...window.__maskPilotFingerprints];
          return { ok: true, status: 201, json: async () => ({ fingerprint: created }) };
        }
        if (method === "PATCH" && String(url).includes("/v1/fingerprints/")) {
          const id = String(url).split("/v1/fingerprints/")[1];
          const body = options?.body ? JSON.parse(String(options.body)) : {};
          const fingerprint = body.fingerprint || {};
          window.__maskPilotFingerprints = window.__maskPilotFingerprints.map((entry) => entry.id === id ? { ...entry, name: fingerprint.name || entry.name } : entry);
          return { ok: true, status: 200, json: async () => ({ fingerprint: window.__maskPilotFingerprints.find((entry) => entry.id === id) }) };
        }
        if (method === "GET" && String(url).endsWith("/v1/proxies")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              proxies: [
                { id: "proxy-1", name: "US West HTTP", status: "ready", type: "http", host: "127.0.0.1", port: 18080, updatedAt: "2026-06-19 07:00" }
              ]
            })
          };
        }
        if (method === "GET" && String(url).endsWith("/v1/browser-storage")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [
                { id: "browser-storage-1", name: "Profile Cookies", status: "ready", updatedAt: "2026-06-19 07:00" }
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
        const typeInto = async (selector, text) => {
          const element = document.querySelector(selector);
          if (!element) throw new Error("Missing input selector: " + selector);
          element.focus();
          element.select?.();
          document.execCommand("insertText", false, text);
          element.dispatchEvent(new Event("input", { bubbles: true }));
          await delay(150);
        };
        const typeIntoSlowly = async (selector, text) => {
          const element = document.querySelector(selector);
          if (!element) throw new Error("Missing input selector: " + selector);
          element.focus();
          element.select?.();
          element.value = "";
          element.dispatchEvent(new Event("input", { bubbles: true }));
          for (const char of text) {
            document.execCommand("insertText", false, char);
            element.dispatchEvent(new Event("input", { bubbles: true }));
            await delay(140);
          }
        };
        const query = (selector) => document.querySelector(selector);
        const profileCreatePostCount = () => window.__maskPilotRequests.filter((request) => request.method === "POST" && request.url === "http://maskpilot.test/v1/profiles").length;
        const runningStartExists = Boolean(query('[data-inline-row="profile-1"][data-inline-action="profile.start"]'));
        const runningStopExists = Boolean(query('[data-inline-row="profile-1"][data-inline-action="profile.stop"]'));
        const stoppedStartExists = Boolean(query('[data-inline-row="profile-2"][data-inline-action="profile.start"]'));
        const stoppedStopExists = Boolean(query('[data-inline-row="profile-2"][data-inline-action="profile.stop"]'));
        const batchButton = query('[data-action="profile.batchStart"]');
        const batchDisabledBeforeSelection = Boolean(batchButton?.disabled);
        const toolbarStartDisabledOnRunning = Boolean(query('[data-action="profile.start"]')?.disabled);
        const toolbarStopDisabledOnRunning = Boolean(query('[data-action="profile.stop"]')?.disabled);

        await click('button.profileName[data-row-id="profile-2"]');
        const toolbarStartDisabledOnStopped = Boolean(query('[data-action="profile.start"]')?.disabled);
        const toolbarStopDisabledOnStopped = Boolean(query('[data-action="profile.stop"]')?.disabled);

        await click('[data-inline-row="profile-1"][data-inline-action="profile.stop"]');
        await click('[data-inline-row="profile-2"][data-inline-action="profile.start"]');
        await click('[data-inline-row="profile-2"][data-inline-action="profile.diagnose"]');
        await click('[data-profile-select="profile-2"]');
        const batchDisabledAfterSelection = Boolean(query('[data-action="profile.batchStart"]')?.disabled);
        await click('[data-action="profile.batchStart"]');
        await delay(150);
        const profileCreateDisabled = Boolean(query('[data-action="profile.create"]')?.disabled);
        const profileEditDisabled = Boolean(query('[data-inline-row="profile-2"][data-inline-action="profile.edit"]')?.disabled);
        await click('[data-inline-row="profile-2"][data-inline-action="profile.edit"]');
        const profileEditorOpened = query('[data-editor-kind="profile"] input[name="name"]')?.value === "Stopped Profile";
        const profileEditorInDrawer = Boolean(query('#profile-drawer.open [data-editor-kind="profile"]'));
        const detachedEditorAfterWorkspace = Boolean(query('.workspace > .editorPanel'));
        const profileName = query('[data-editor-kind="profile"] input[name="name"]');
        profileName.value = "Edited Profile";
        profileName.dispatchEvent(new Event("input", { bubbles: true }));
        query('[data-editor-kind="profile"] [data-editor-save]').click();
        await delay(300);
        await click('[data-resource-action="fingerprint"][data-profile-id="profile-2"]');
        await delay(400);
        const fingerprintEditorOpened = query('[data-editor-kind="fingerprint"] input[name="name"]')?.value === "Windows Chrome 126";
        const fingerprintEditorInDrawer = Boolean(query('#asset-drawer.open [data-editor-kind="fingerprint"]'));
        const fingerprintName = query('[data-editor-kind="fingerprint"] input[name="name"]');
        fingerprintName.value = "Edited Fingerprint";
        fingerprintName.dispatchEvent(new Event("input", { bubbles: true }));
        query('[data-editor-kind="fingerprint"] [data-editor-save]').click();
        await delay(300);
        await click('[data-view-target="profiles"]');
        await delay(300);
        await click('[data-resource-action="browserStorage"][data-profile-id="profile-2"]');
        await delay(300);
        const storagePanelReadOnly = Boolean(query('[data-editor-kind="browserStorage"] [data-editor-save]')?.disabled);
        const storagePanelInDrawer = Boolean(query('#asset-drawer.open [data-editor-kind="browserStorage"]'));
        await click('[data-view-target="profiles"]');
        await delay(300);
        await click('[data-resource-action="proxy"][data-profile-id="profile-2"]');
        await delay(400);
        const proxyEditorOpened = query('[data-editor-kind="proxy"] input[name="host"]')?.value === "127.0.0.1";
        const proxyEditorInDrawer = Boolean(query('#asset-drawer.open [data-editor-kind="proxy"]'));
        const proxyName = query('[data-editor-kind="proxy"] input[name="name"]');
        proxyName.value = "Edited Proxy";
        proxyName.dispatchEvent(new Event("input", { bubbles: true }));
        query('[data-editor-kind="proxy"] [data-editor-save]').click();
        await delay(300);
        const disabledInView = async (viewId, selector) => {
          await click('[data-view-target="' + viewId + '"]');
          await delay(300);
          return Boolean(query(selector)?.disabled);
        };
        const allButtonAudit = {
          proxyCreateDisabled: await disabledInView("proxies", '[data-action="proxy.create"]'),
          proxyCheckDisabled: Boolean(query('[data-action="proxy.check"]')?.disabled),
          storageImportDisabled: await disabledInView("browserStorage", '[data-action="browserStorage.importCookies"]'),
          storageExportDisabled: Boolean(query('[data-action="browserStorage.exportCookies"]')?.disabled),
          storageClearDisabled: Boolean(query('[data-action="browserStorage.clear"]')?.disabled),
          settingsSaveDisabled: await disabledInView("settings", '[data-action="settings.update"]'),
          diagnosticsExportDisabled: await disabledInView("diagnostics", '[data-action="diagnostics.export"]'),
          diagnosticsCompareDisabled: Boolean(query('[data-action="diagnostics.compare"]')?.disabled)
        };
        await click('[data-view-target="profiles"]');
        await delay(300);
        await click('[data-action="profile.create"]');
        await delay(150);
        const profileCreateOpened = Boolean(query('#profile-drawer.open [data-editor-kind="profile"] [data-pane="account"]'));
        const profileClose = query('#profile-drawer.open .drawer-head [data-editor-close]');
        const profileCloseDescriptor = profileClose ? {
          className: profileClose.className,
          ariaLabel: profileClose.getAttribute("aria-label"),
          text: profileClose.textContent.trim(),
          hasSvg: Boolean(profileClose.querySelector("svg"))
        } : undefined;
        const postsBeforeEmptyCreate = profileCreatePostCount();
        query('#profile-drawer.open [data-editor-save]').click();
        await delay(300);
        const profileCreateEmptyBlocked = profileCreatePostCount() === postsBeforeEmptyCreate;
        const profileCreateAccountStillActive = Boolean(query('#profile-drawer.open [data-pane="account"].active'));
        const profileNameForValidation = query('#profile-drawer.open [name="name"]');
        const profileCreateNameFocused = document.activeElement === profileNameForValidation || Boolean(profileNameForValidation?.classList.contains("attention"));
        const profileCreateNameInvalid = query('#profile-drawer.open [name="name"]')?.getAttribute("aria-invalid") === "true";
        const profileCreateErrorVisible = Boolean(query('#profile-name-error')?.textContent.trim());
        await typeIntoSlowly('#profile-drawer.open [name="name"]', "Created Profile");
        await delay(1300);
        const profileCreateTypedName = query('#profile-drawer.open [name="name"]')?.value === "Created Profile";
        const profileCreateInputStillFocused = document.activeElement === query('#profile-drawer.open [name="name"]');
        await click('#wizard-next');
        const profileCreateProxyStepActive = Boolean(query('#profile-drawer.open [data-pane="proxy"].active'));
        await click('#wizard-prev');
        const profileCreateNamePersisted = query('#profile-drawer.open [name="name"]')?.value === "Created Profile";
        query('#profile-drawer.open [data-editor-save]').click();
        await delay(300);
        await click('[data-view-target="fingerprints"]');
        await delay(300);
        const fingerprintCardEditVisible = Boolean(query('[data-template-list] [data-inline-action="fingerprint.edit"]'));
        const fingerprintCardDuplicateVisible = Boolean(query('[data-template-list] [data-template-duplicate]'));
        await click('[data-action="fingerprint.edit"]');
        await delay(150);
        const assetClose = query('#asset-drawer.open .drawer-head [data-editor-close]');
        const assetCloseDescriptor = assetClose ? {
          className: assetClose.className,
          ariaLabel: assetClose.getAttribute("aria-label"),
          text: assetClose.textContent.trim(),
          hasSvg: Boolean(assetClose.querySelector("svg"))
        } : undefined;
        const drawerCloseControlsConsistent = Boolean(
          profileCloseDescriptor &&
          assetCloseDescriptor &&
          profileCloseDescriptor.className === assetCloseDescriptor.className &&
          profileCloseDescriptor.ariaLabel === assetCloseDescriptor.ariaLabel &&
          profileCloseDescriptor.text === assetCloseDescriptor.text &&
          profileCloseDescriptor.hasSvg === true &&
          assetCloseDescriptor.hasSvg === true
        );
        await click('#asset-drawer.open [data-editor-close]');
        await delay(150);
        await click('[data-template-create]');
        await delay(150);
        const fingerprintCreateOpened = Boolean(query('#asset-drawer.open [data-editor-kind="fingerprint"]'));
        const fingerprintPostsBeforeCreate = window.__maskPilotRequests.filter((request) => request.method === "POST" && request.url === "http://maskpilot.test/v1/fingerprints").length;
        const fingerprintNameInput = query('#asset-drawer.open [name="name"]');
        fingerprintNameInput.value = "Created Fingerprint";
        fingerprintNameInput.dispatchEvent(new Event("input", { bubbles: true }));
        const fingerprintAssetNameInput = query('#asset-drawer.open [name="assetName"]');
        fingerprintAssetNameInput.value = "Created Fingerprint";
        fingerprintAssetNameInput.dispatchEvent(new Event("input", { bubbles: true }));
        query('#asset-drawer.open [data-editor-save]').click();
        await delay(450);
        const fingerprintPostsAfterCreate = window.__maskPilotRequests.filter((request) => request.method === "POST" && request.url === "http://maskpilot.test/v1/fingerprints").length;
        const fingerprintCreateSaved = fingerprintPostsAfterCreate === fingerprintPostsBeforeCreate + 1 && !query('#asset-drawer.open [data-editor-kind="fingerprint"]');
        const fingerprintCreateVisible = Boolean(Array.from(document.querySelectorAll('[data-template-list] .cell-title')).some((entry) => entry.textContent.trim() === "Created Fingerprint"));
        await click('[data-view-target="proxies"]');
        await delay(300);
        await click('[data-action="proxy.create"]');
        await delay(150);
        const proxyCreateOpened = Boolean(query('#asset-drawer.open [data-editor-kind="proxy"]'));
        query('#asset-drawer.open [name="name"]').value = "Created Proxy";
        query('#asset-drawer.open [data-editor-save]').click();
        await delay(300);
        await click('[data-row-id="proxy-1"]');
        await click('[data-action="proxy.check"]');
        await delay(300);
        await click('[data-view-target="browserStorage"]');
        await delay(300);
        const storageRuntimeNoteVisible = Boolean(query('[data-storage-runtime-note]')?.textContent.trim());
        const initialCookieRows = document.querySelectorAll('[data-cookie-row]').length;
        await click('[data-cookie-action="add"]');
        await delay(150);
        const storageCookieAddWorked = document.querySelectorAll('[data-cookie-row]').length === initialCookieRows + 1;
        const cookieBuffer = query('#cookie-buffer');
        cookieBuffer.value = JSON.stringify([{ name: "saved", value: "masked", domain: "example.test", path: "/", expires: "session", flags: "HttpOnly" }]);
        await click('[data-cookie-action="save"]');
        await delay(150);
        const storageCookieSaveWorked = query('[data-cookie-row] input[name="name"]')?.value === "saved";
        await click('[data-cookie-action="deleteSnapshot"]');
        await delay(150);
        const storageCookieDeleteWorked = document.querySelectorAll('[data-cookie-row]').length === 0;
        await click('[data-action="browserStorage.importCookies"]');
        await click('[data-action="browserStorage.exportCookies"]');
        await click('[data-action="browserStorage.clear"]');
        await delay(300);

        return {
          runningStartExists,
          runningStopExists,
          stoppedStartExists,
          stoppedStopExists,
          batchDisabledBeforeSelection,
          batchDisabledAfterSelection,
          profileCreateDisabled,
          profileEditDisabled,
          profileEditorOpened,
          profileEditorInDrawer,
          detachedEditorAfterWorkspace,
          fingerprintEditorOpened,
          fingerprintEditorInDrawer,
          proxyEditorOpened,
          proxyEditorInDrawer,
          storagePanelReadOnly,
          storagePanelInDrawer,
          toolbarStartDisabledOnRunning,
          toolbarStopDisabledOnRunning,
          toolbarStartDisabledOnStopped,
          toolbarStopDisabledOnStopped,
          profileCreateOpened,
          profileCreateEmptyBlocked,
          profileCreateAccountStillActive,
          profileCreateNameFocused,
          profileCreateNameInvalid,
          profileCreateErrorVisible,
          profileCreateTypedName,
          profileCreateInputStillFocused,
          profileCreateProxyStepActive,
          profileCreateNamePersisted,
          fingerprintCardEditVisible,
          fingerprintCardDuplicateVisible,
          fingerprintCreateOpened,
          fingerprintCreateSaved,
          fingerprintCreateVisible,
          drawerCloseControlsConsistent,
          storageCookieAddWorked,
          storageCookieSaveWorked,
          storageCookieDeleteWorked,
          storageRuntimeNoteVisible,
          proxyCreateOpened,
          allButtonAudit,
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
