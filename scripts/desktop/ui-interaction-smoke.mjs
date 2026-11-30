import { artifactDirectory } from "../artifacts/paths.mjs";
import "../artifacts/environment.mjs";
import { renderArtifactScripts } from "./artifact-scripts.mjs";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { fixtureFingerprintSchema } from "./fingerprint-schema-fixture.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const runtimeDir = resolve(artifactDirectory("tests"), "desktop-ui-interaction-smoke");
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
expect(result.rendererErrors?.length === 0, "supporting renderer must not leave unhandled script errors");

expect(result.runningStartExists === false, "running profile must not render Start");
expect(result.runningStopExists === true, "running profile must render Stop");
expect(result.stoppedStartExists === true, "stopped profile must render Start");
expect(result.stoppedStopExists === false, "stopped profile must not render Stop");
expect(result.profileCardsAvoidHorizontalScroll === true, "profiles primary workflow must not require horizontal scroll in a non-maximized window");
expect(result.operationsHeaderVisible === true, "workspace must expose compact operations header metadata");
expect(result.profileStateItemsVisible === true, "profile cards must expose labeled runtime, diagnostics, and updated fields");
expect(result.profileVerticalScrollPreservedDuringRefresh === true, "profiles vertical scroll must stay stable during silent polling refresh");
expect(result.proxiesListHasHorizontalScroll === true, "proxies list must expose horizontal scroll in a non-maximized window");
expect(result.proxiesListUsesMainWidth === true, "proxies must use the main region without a selected-detail sidebar");
expect(result.proxyColumnsFitIntendedTable === true, "proxy columns and actions must fit the bounded table instead of expanding to intrinsic text width");
expect(result.proxyHorizontalScrollPreservedAfterCancel === true, "proxy edit and cancel must retain the nested table scroll position");
expect(result.profileCardsExposeBoundResources === true, "profile cards must expose bound resources inside the row");
expect(result.cookieWorkflowGrouped === true, "cookie manager must separate context, snapshot, runtime, and editor groups");
expect(result.cookieSnapshotControlsFit === true, "snapshot controls and button labels must fit their actual group at the non-maximized viewport");
expect(result.fingerprintAdvancedDisclosureExists === true, "fingerprint editor must expose progressive advanced sections");
expect(result.localActionFeedbackVisible === true, "important actions must show local feedback near the affected workflow");
expect(result.profileDiagnoseNavigatedToDiagnostics === true, "profile Diagnose must show the generated diagnostics report");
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
expect(result.profileToolbarSingleActionsAbsent === true, "Profiles toolbar must not render ambiguous single-profile actions before row selection changes");
expect(result.profileToolbarSingleActionsStillAbsent === true, "Profiles toolbar must not render ambiguous single-profile actions after row selection changes");
expect(result.allButtonAudit.proxyCreateDisabled === false, "proxy Create must be enabled because proxy form support exists");
expect(result.allButtonAudit.proxyBatchCheckDisabledBeforeSelection === true, "proxy Check selected must stay disabled until proxies are explicitly selected");
expect(result.allButtonAudit.proxyBatchCheckDisabledAfterSelection === false, "proxy Check selected must enable after selecting a checkable proxy");
expect(result.allButtonAudit.proxyDirectCheckDisabled === true, "direct proxy rows must not enable Check");
expect(result.allButtonAudit.proxyDeleteVisible === true, "proxy rows must expose row-bound Delete");
expect(result.allButtonAudit.storageImportDisabled === false, "storage Import must use the selected Profile runtime route");
expect(result.allButtonAudit.storageExportDisabled === false, "storage Export must use the selected Profile runtime route");
expect(result.allButtonAudit.storageClearDisabled === false, "storage Clear must use the selected Profile runtime route");
expect(result.allButtonAudit.settingsSaveDisabled === true, "settings Save must stay disabled until a real draft change exists");
expect(result.allButtonAudit.diagnosticsExportDisabled === false, "diagnostics Export must be enabled as a UI-only projection export");
expect(result.allButtonAudit.diagnosticsCompareDisabledBeforeSelection === true, "diagnostics Compare must stay disabled until two reports are selected");
expect(result.allButtonAudit.diagnosticsCompareDisabledAfterSelection === false, "diagnostics Compare must enable after selecting two reports");
expect(result.profileCreateOpened === true, "profile Create must open the profile wizard");
expect(result.profileCreateEmptyBlocked === true, "profile Create empty Account submit must not dispatch a create request");
expect(result.profileCreateAccountStillActive === true, "profile Create empty submit must stay on or return to the Account step");
expect(result.profileCreateNameFocused === true, "profile Create empty submit must focus Profile Name");
expect(result.profileCreateNameInvalid === true, "profile Create empty submit must mark Profile Name invalid");
expect(result.profileCreateErrorVisible === true, "profile Create empty submit must show a visible Profile Name validation message");
expect(result.profileCreateTypedName === true, "profile Create must accept user-typed Profile Name input");
expect(result.profileCreateInputStillFocused === true, "profile Create input must remain focused after slow typing across status polling");
expect(result.profileCreateProxyStepActive === true, "profile Create Next must advance after valid Account input");
expect(result.profileCreateQuickProxyTypedName === true, "profile Create Quick Add Proxy must accept user-typed Proxy Name input");
expect(result.profileCreateQuickProxyTypedUrl === true, "profile Create Quick Add Proxy must accept user-typed Proxy URL input");
expect(result.profileCreateNamePersisted === true, "profile Create must preserve Profile Name after wizard step changes");
expect(result.fingerprintCardEditVisible === true, "fingerprint templates must expose visible per-card Edit controls");
expect(result.fingerprintFullWidthRows === true, "Fingerprint rows and actions must fit the full main panel");
expect(result.fingerprintSearchContinuity === true, "Fingerprint search must retain its input, literal filtering and clear state");
expect(result.fingerprintNameOpensEditor === true, "Fingerprint name must open the same exact-record editor as Edit");
expect(result.destructiveCancelPreservesRequests === true, "Cancelled destructive controls must not dispatch requests");
expect(result.destructiveConfirmTargets === true, "Destructive prompts must identify their exact targets");
expect(result.fingerprintCardDuplicateVisible === true, "fingerprint templates must expose visible per-card Duplicate controls");
expect(result.fingerprintCreateOpened === true, "fingerprint New Template must open the fingerprint drawer");
expect(result.fingerprintCreateSaved === true, "fingerprint New Template must save through the bounded create endpoint");
expect(result.fingerprintCreateVisible === true, "fingerprint New Template must be visible after save and refresh");
expect(result.drawerCloseControlsConsistent === true, "profile and asset drawers must use the same close control component and accessible name");
expect(result.storageCookieAddWorked === true, "storage Add Cookie must add an editable cookie row");
expect(result.storageCookieSaveWorked === true, "storage Save Changes must persist edited cookie rows into the active local snapshot");
expect(result.storageCookieRenameWorked === true, "storage Save Name must rename the active local snapshot");
expect(result.storageCookieRevertWorked === true, "storage Revert must restore the saved local snapshot");
expect(result.storageCookieNewWorked === true, "storage New Cookie Snapshot must create and select an empty local snapshot");
expect(result.storageCookieDeleteWorked === true, "storage Delete Snapshot must remove the active local snapshot and select a remaining snapshot");
expect(result.storageCookieRawSaveWorked === true, "storage Save Changes must parse edited raw JSON only after the raw buffer changes");
expect(result.storageCookieRemoveWorked === true, "storage row remove must delete the selected local cookie row");
expect(result.storageCookieSearchWorked === true, "storage Search must filter cookie rows and show the empty state when nothing matches");
expect(result.storageRuntimeNoteVisible === true, "storage live runtime actions must show an unavailable reason");
expect(result.topbarUtilityScoped === true, "topbar must not keep Language or global Refresh as primary utilities");
expect(result.viewRefreshWorked === true, "active view Refresh must be clickable from the view header");
expect(result.settingsLanguageVisible === true, "Language must be available from Settings");
expect(result.settingsSaveWorked === true, "settings Save must PATCH the selected Runtime Settings record");
expect(result.statusStripSpecific === true, "status strip must show specific action feedback");
expect(result.diagnosticsFilterWorked === true, "diagnostics filter must narrow visible reports by status");
expect(result.diagnosticsFilterStableDuringRefresh === true, "diagnostics filter select must not close from silent refresh while focused");
expect(result.diagnosticsCompareWorked === true, "diagnostics Compare must show selected evidence side by side");
expect(result.diagnosticsExportWorked === true, "diagnostics Export must generate a UI-side diagnostics payload and status");
expect(result.diagnosticsEvidenceSummaryVisible === true, "diagnostics must expose scan-friendly evidence summary and detail cards");
expect(result.launchAuditSeparated === true, "Launch Logs and Audit must render distinct evidence surfaces");
expect(result.proxyLayoutImproved === true, "Proxies must show proxy-specific endpoint, usage, and Last check columns");
expect(result.proxyDirectNotReady === true, "Direct proxy rows must not display as healthy Ready proxy checks");
expect(result.proxyBatchCheckWorked === true, "proxy Check selected must dispatch check for selected checkable proxies");
expect(result.proxyCheckStatusUpdated === true, "proxy Check must update visible status and Last check details");
expect(result.proxyDeleteWorked === true, "proxy row Delete must remove the selected proxy from the rendered list");
expect(result.proxyCreateOpened === true, "proxy Create must open the proxy drawer");
expect(result.proxyCreateTypedName === true, "proxy Create must accept user-typed Proxy Name input");
expect(result.proxyCreateInputStillFocused === true, "proxy Create input must remain focused during typing");
expectRequest("POST", "http://maskpilot.test/v1/profiles");
expectRequest("POST", "http://maskpilot.test/v1/proxies");
expectRequest("POST", "http://maskpilot.test/v1/proxies/proxy-1/check");
expect(typeof result.createdProxyId === "string" && result.createdProxyId.startsWith("proxy-"), "proxy create must retain the stable client identifier");
expectRequest("DELETE", "http://maskpilot.test/v1/proxies/" + result.createdProxyId);
expectRequest("POST", "http://maskpilot.test/v1/browser-storage/browser-storage-1/import-cookies");
expectRequest("POST", "http://maskpilot.test/v1/browser-storage/browser-storage-1/export-cookies");
expectRequest("POST", "http://maskpilot.test/v1/browser-storage/browser-storage-1/clear");
expectRequest("PATCH", "http://maskpilot.test/v1/runtime-settings/runtime-settings-1");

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
      window.__maskPilotConfirmations = [];
      window.confirm = message => {
        window.__maskPilotConfirmations.push(message);
        return window.__maskPilotConfirmAnswer !== false;
      };
      window.__maskPilotRendererErrors = [];
      window.addEventListener("error", event => window.__maskPilotRendererErrors.push(event.message));
      window.addEventListener("unhandledrejection", event => window.__maskPilotRendererErrors.push(String(event.reason?.message || event.reason)));
      window.__maskPilotFingerprints = [
        { id: "fingerprint-1", name: "Windows Chrome 126", status: "ready", schema: ${JSON.stringify(fixtureFingerprintSchema)}, updatedAt: "2026-06-19 07:00" }
      ];
      window.__maskPilotProxies = [
        { id: "proxy-1", name: "US West HTTP", status: "ready", type: "http", host: "127.0.0.1", port: 18080, country: "US", region: "CO", city: "Denver", updatedAt: "2026-06-19 07:00" },
        { id: "proxy-2", name: "Direct browser network", status: "ready", type: "direct", host: "", port: "", updatedAt: "" }
      ];
      window.maskPilotDesktop = {
        getConnection() {
          return { url: "http://maskpilot.test", token: "interaction-token" };
        }
      };
      window.__maskPilotCookieSnapshots = [{ id: "profile-1-snapshot-1", name: "Profile Cookies", cookies: [{ name: "session", value: "masked", domain: "example.test", path: "/", httpOnly: true }] }];
        window.fetch = async function fetch(url, options) {
        const method = options?.method || "GET";
        window.__maskPilotRequests.push({ url: String(url), method, body: options?.body ? String(options.body) : "" });
        if (method === "POST" && String(url).endsWith("/cookie-transfer")) {
          const body = JSON.parse(options.body);
          const cookies = body.transfer ? JSON.parse(body.transfer.text) : body.cookies;
          return { ok: true, status: 200, json: async () => ({ transfer: { cookies, format: "json", text: JSON.stringify(cookies, null, 2) } }) };
        }
        if (method === "POST" && String(url).endsWith("/export-cookies")) {
          return { ok: true, status: 200, json: async () => ({ result: { id: "fixture-live-export", name: "Browser Export", cookies: [] } }) };
        }
        if (method === "POST" && (String(url).endsWith("/import-cookies") || String(url).endsWith("/clear"))) {
          return { ok: true, status: 202, json: async () => ({ result: { status: "completed" } }) };
        }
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
                  updatedAt: "2026-06-19 09:00"
                },
                {
                  id: "profile-2",
                  name: "Stopped Profile",
                  status: "stopped",
                  availableActions: ["launch"],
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
            schema: fingerprint.schema || ${JSON.stringify(fixtureFingerprintSchema)},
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
              proxies: window.__maskPilotProxies
            })
          };
        }
        if (method === "POST" && String(url).endsWith("/v1/proxies")) {
          const body = options?.body ? JSON.parse(String(options.body)) : {};
          const proxy = body.proxy || {};
          const created = {
            id: proxy.id || "proxy-created",
            name: proxy.name || "Created Proxy",
            status: "ready",
            type: proxy.type || "http",
            host: proxy.host || "127.0.0.1",
            port: proxy.port || 18080,
            country: "",
            region: "",
            city: "",
            updatedAt: ""
          };
          window.__maskPilotProxies = [created, ...window.__maskPilotProxies];
          return { ok: true, status: 201, json: async () => ({ proxy: created }) };
        }
        if (method === "PATCH" && String(url).includes("/v1/proxies/")) {
          const id = String(url).split("/v1/proxies/")[1];
          const body = options?.body ? JSON.parse(String(options.body)) : {};
          const proxy = body.proxy || {};
          window.__maskPilotProxies = window.__maskPilotProxies.map((entry) => entry.id === id ? { ...entry, name: proxy.name || entry.name } : entry);
          return { ok: true, status: 200, json: async () => ({ proxy: window.__maskPilotProxies.find((entry) => entry.id === id) }) };
        }
        if (method === "POST" && String(url).includes("/v1/proxies/") && String(url).endsWith("/check")) {
          const id = String(url).split("/v1/proxies/")[1].replace("/check", "");
          const checkedAt = "2026-06-20T10:15:00.000Z";
          const result = {
            proxyId: id,
            kind: "exit-ip",
            status: "passed",
            checkedAt,
            latencyMs: 18,
            exitIp: "144.34.170.68",
            message: "Exit IP 144.34.170.68 observed through proxy-1."
          };
          window.__maskPilotProxies = window.__maskPilotProxies.map((entry) => entry.id === id ? { ...entry, lastCheck: result } : entry);
          return { ok: true, status: 200, json: async () => ({ result }) };
        }
        if (method === "DELETE" && String(url).includes("/v1/proxies/")) {
          const id = String(url).split("/v1/proxies/")[1];
          window.__maskPilotProxies = window.__maskPilotProxies.filter((entry) => entry.id !== id);
          return { ok: true, status: 200, json: async () => ({ proxy: { id, status: "deleted" } }) };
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
        if (method === "GET" && String(url).endsWith("/v1/browser-storage/browser-storage-1")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              browserStorage: {
                reference: { id: "browser-storage-1", profileId: "profile-1" },
                snapshots: window.__maskPilotCookieSnapshots
              }
            })
          };
        }
        if (method === "POST" && String(url).endsWith("/v1/browser-storage/browser-storage-1/snapshots")) {
          const submitted = JSON.parse(String(options?.body || "{}")).snapshot;
          const snapshot = { ...submitted, cookies: submitted.transfer ? JSON.parse(submitted.transfer.text) : submitted.cookies };
          delete snapshot.transfer;
          window.__maskPilotCookieSnapshots = [...window.__maskPilotCookieSnapshots.filter(row => row.id !== snapshot.id), snapshot];
          return { ok: true, status: 200, json: async () => ({ snapshot }) };
        }
        if (method === "PATCH" && String(url).includes("/v1/browser-storage/browser-storage-1/snapshots/")) {
          const id = decodeURIComponent(String(url).split("/").pop());
          const snapshot = window.__maskPilotCookieSnapshots.find(row => row.id === id);
          snapshot.name = JSON.parse(String(options?.body || "{}")).snapshot.name;
          return { ok: true, status: 200, json: async () => ({ snapshot }) };
        }
        if (method === "DELETE" && String(url).includes("/v1/browser-storage/browser-storage-1/snapshots/")) {
          const id = decodeURIComponent(String(url).split("/").pop());
          window.__maskPilotCookieSnapshots = window.__maskPilotCookieSnapshots.filter(row => row.id !== id);
          return { ok: true, status: 200, json: async () => ({ result: { status: "deleted" } }) };
        }
        if (method === "GET" && String(url).endsWith("/v1/runtime-settings")) {
          window.__maskPilotSettings ??= { id: "runtime-settings-1", name: "Packaged MaskPilot Chromium", status: "ready",
            validation: { status: "valid", canEdit: true, issues: [] }, mode: "headful", browserUiLocale: "en-US", certificateErrorPolicy: "default",
            paths: { userDataRoot: "runtime/profiles", downloadRoot: "runtime/downloads", productExecutablePath: "runtime/chromium/maskpilot.exe" },
            launchArgs: { extraArgs: [] }, updatedAt: "2026-06-19 07:00" };
          return { ok: true, status: 200, json: async () => ({ items: [window.__maskPilotSettings] }) };
        }
        if (method === "PATCH" && String(url).endsWith("/v1/runtime-settings/runtime-settings-1")) {
          const patch = JSON.parse(String(options?.body || "{}")).runtimeSettings;
          window.__maskPilotSettings = { ...window.__maskPilotSettings, ...patch, paths: { ...window.__maskPilotSettings.paths, ...patch.paths }, launchArgs: { ...window.__maskPilotSettings.launchArgs, ...patch.launchArgs } };
          return { ok: true, status: 200, json: async () => ({ runtimeSettings: window.__maskPilotSettings }) };
        }
        if (method === "POST" && String(url).endsWith("/v1/profiles/profile-2/diagnostics")) {
          return {
            ok: true,
            status: 202,
            json: async () => ({
              report: {
                reportId: "diagnostics-profile-2-generated",
                profileId: "profile-2",
                planId: "plan-profile-2-generated",
                status: "partial",
                acceptance: { status: "partial", passed: 1, failed: 0, pending: 0, partial: 1, unverified: 1 },
                sections: { planned: 8, carrier: 2, observed: 0, operational: 1 },
                createdAt: "2026-06-20T10:09:00.000Z"
              }
            })
          };
        }
        if (method === "GET" && String(url).endsWith("/v1/diagnostics")) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              items: [
                { id: "diagnostics-ready", name: "Runtime Evidence", status: "ready", detail: "Observed runtime evidence is available.", updatedAt: "2026-06-20T10:10:00.000Z" },
                { id: "diagnostics-partial", name: "Carrier Evidence", status: "partial", detail: "Carrier evidence is partial.", updatedAt: "2026-06-20T10:11:00.000Z" },
                { id: "diagnostics-unverified", name: "Browser Evidence", status: "unverified", detail: "Observed browser evidence is missing.", updatedAt: "2026-06-20T10:12:00.000Z" }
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
    ${renderArtifactScripts(artifactRoot)}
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
    width: 900,
    height: 640,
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
        const hasUsableHorizontalScroll = (selector) => {
          const element = query(selector);
          if (!element) return false;
          const style = window.getComputedStyle(element);
          return element.scrollWidth > element.clientWidth && style.overflowX !== "hidden";
        };
        const profileCreatePostCount = () => window.__maskPilotRequests.filter((request) => request.method === "POST" && request.url === "http://maskpilot.test/v1/profiles").length;
        const runningStartExists = Boolean(query('[data-inline-row="profile-1"][data-inline-action="profile.start"]'));
        const runningStopExists = Boolean(query('[data-inline-row="profile-1"][data-inline-action="profile.stop"]'));
        const stoppedStartExists = Boolean(query('[data-inline-row="profile-2"][data-inline-action="profile.start"]'));
        const stoppedStopExists = Boolean(query('[data-inline-row="profile-2"][data-inline-action="profile.stop"]'));
        const profileCardsAvoidHorizontalScroll = Boolean(query('[data-view="profiles"] [data-profile-card]')) && !hasUsableHorizontalScroll('[data-view="profiles"] .profile-list') && !hasUsableHorizontalScroll('[data-view="profiles"] .table-scroll');
        const operationsHeaderVisible = Boolean(query('[data-ops-header] [data-ops-meta]')) && (query('[data-ops-header]')?.textContent || "").includes("Records");
        const profileStateItemsVisible = Array.from(document.querySelectorAll('[data-view="profiles"] [data-profile-card]'))
          .every((card) => card.querySelectorAll('.profile-state-item').length === 3);
        const profileCardsExposeBoundResources = Array.from(document.querySelectorAll('[data-view="profiles"] [data-profile-card]'))
          .every((card) => card.querySelectorAll('.profile-resource-card').length >= 5);
        const profilesView = query('[data-view="profiles"].active');
        profilesView.scrollTop = profilesView.scrollHeight;
        const profileScrollBeforeRefresh = profilesView.scrollTop;
        await delay(1400);
        const profileScrollAfterRefresh = query('[data-view="profiles"].active')?.scrollTop ?? 0;
        const profileVerticalScrollPreservedDuringRefresh = profileScrollBeforeRefresh > 0 && profileScrollAfterRefresh > 0;
        const batchButton = query('[data-action="profile.batchStart"]');
        const batchDisabledBeforeSelection = Boolean(batchButton?.disabled);
        const profileToolbarSingleActionsAbsent = ["profile.edit", "profile.start", "profile.stop", "profile.diagnose"]
          .every((actionId) => !query('[data-action="' + actionId + '"]'));

        await click('button.profileName[data-row-id="profile-2"]');
        const profileToolbarSingleActionsStillAbsent = ["profile.edit", "profile.start", "profile.stop", "profile.diagnose"]
          .every((actionId) => !query('[data-action="' + actionId + '"]'));

        await click('[data-inline-row="profile-1"][data-inline-action="profile.stop"]');
        await click('[data-inline-row="profile-2"][data-inline-action="profile.start"]');
        const localActionFeedbackVisible = Boolean(query('[data-action-feedback="profile"]'));
        await click('[data-inline-row="profile-2"][data-inline-action="profile.diagnose"]');
        const profileDiagnoseNavigatedToDiagnostics = Boolean(query('[data-view="diagnostics"].active')) && Boolean(query('[data-row-id="diagnostics-profile-2-generated"]'))
          && query('#evidence-dialog')?.getAttribute('data-evidence-dialog-id') === 'diagnostics-profile-2-generated';
        await click('[data-evidence-close]');
        await click('[data-view-target="profiles"]');
        await delay(300);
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
        const fingerprintAdvancedDisclosureExists = Boolean(query('#asset-drawer.open [data-template-section] summary'));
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
          proxyBatchCheckDisabledBeforeSelection: Boolean(query('[data-action="proxy.batchCheck"]')?.disabled),
          proxyDirectCheckDisabled: Boolean(query('[data-inline-row="proxy-2"][data-inline-action="proxy.check"]')?.disabled),
          proxyDeleteVisible: Boolean(query('[data-inline-row="proxy-1"][data-inline-action="proxy.delete"]')),
          storageImportDisabled: await disabledInView("browserStorage", '[data-action="browserStorage.importCookies"]'),
          storageExportDisabled: Boolean(query('[data-action="browserStorage.exportCookies"]')?.disabled),
          storageClearDisabled: Boolean(query('[data-action="browserStorage.clear"]')?.disabled),
          settingsSaveDisabled: await disabledInView("settings", '[data-settings-save]'),
          diagnosticsExportDisabled: await disabledInView("diagnostics", '[data-action="diagnostics.export"]'),
          diagnosticsCompareDisabledBeforeSelection: Boolean(query('[data-action="diagnostics.compare"]')?.disabled)
        };
        await click('[data-report-select="diagnostics-ready"]');
        await delay(100);
        await click('[data-report-select="diagnostics-partial"]');
        await delay(100);
        allButtonAudit.diagnosticsCompareDisabledAfterSelection = Boolean(query('[data-action="diagnostics.compare"]')?.disabled);
        await click('[data-view-target="browserStorage"]');
        await delay(150);
        const cookieWorkflowGrouped = Boolean(query('[data-cookie-context]')) && Boolean(query('[data-cookie-snapshot]')) && Boolean(query('[data-cookie-runtime]')) && Boolean(query('[data-cookie-editor]'));
        const snapshotControls = query('.snapshot-controls');
        const snapshotBounds = snapshotControls?.getBoundingClientRect();
        const cookieSnapshotControlsFit = Boolean(snapshotBounds && snapshotControls.scrollWidth <= snapshotControls.clientWidth + 1
          && [...snapshotControls.querySelectorAll('input, select, button')].every(control => {
            const bounds = control.getBoundingClientRect();
            return bounds.width > 0 && bounds.left >= snapshotBounds.left - 1 && bounds.right <= snapshotBounds.right + 1
              && (control.tagName !== 'BUTTON' || control.scrollWidth <= control.clientWidth + 1);
          }));
        await click('[data-view-target="proxies"]');
        await delay(300);
        await click('[data-proxy-select="proxy-1"]');
        await delay(100);
        allButtonAudit.proxyBatchCheckDisabledAfterSelection = Boolean(query('[data-action="proxy.batchCheck"]')?.disabled);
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
        await click('#profile-quick-proxy');
        await typeIntoSlowly('#profile-drawer.open [name="quickProxyName"]', "Wizard Proxy");
        await typeIntoSlowly('#profile-drawer.open [name="quickProxyUrl"]', "http://127.0.0.1:18080");
        const profileCreateQuickProxyTypedName = query('#profile-drawer.open [name="quickProxyName"]')?.value === "Wizard Proxy";
        const profileCreateQuickProxyTypedUrl = query('#profile-drawer.open [name="quickProxyUrl"]')?.value === "http://127.0.0.1:18080";
        await click('#wizard-prev');
        const profileCreateNamePersisted = query('#profile-drawer.open [name="name"]')?.value === "Created Profile";
        query('#profile-drawer.open [data-editor-save]').click();
        await delay(300);
        await click('[data-view-target="fingerprints"]');
        await delay(300);
        const fingerprintCardEditVisible = Boolean(query('[data-template-list] [data-inline-action="fingerprint.edit"]'));
        const fingerprintCardDuplicateVisible = Boolean(query('[data-template-list] [data-template-duplicate]'));
        const fingerprintWorkspace = query('[data-fingerprint-workspace]');
        const fingerprintFullWidthRows = Boolean(fingerprintWorkspace && !fingerprintWorkspace.querySelector('aside')
          && document.querySelectorAll('[data-template-create]').length === 1 && !query('[data-action="fingerprint.edit"]')
          && Math.abs(fingerprintWorkspace.getBoundingClientRect().width - fingerprintWorkspace.querySelector('.panel').getBoundingClientRect().width) <= 1
          && [...fingerprintWorkspace.querySelectorAll('.template-card')].every(row => row.scrollWidth <= row.clientWidth + 1
            && row.querySelector('.template-card-actions').getBoundingClientRect().right <= row.getBoundingClientRect().right + 1));
        const fingerprintSearch = query('[data-search="fingerprints"]');
        const fingerprintFirstName = query('[data-template-select] .cell-title').textContent.trim();
        await typeIntoSlowly('[data-search="fingerprints"]', fingerprintFirstName);
        const fingerprintSearchHeld = document.activeElement === fingerprintSearch && query('[data-search="fingerprints"]') === fingerprintSearch;
        fingerprintSearch.value = 'literal-no-match-.*'; fingerprintSearch.dispatchEvent(new Event('input', { bubbles: true }));
        const fingerprintNoMatch = !query('[data-fingerprint-search-empty]').hidden
          && [...document.querySelectorAll('[data-template-list] .template-card')].every(row => row.hidden);
        fingerprintSearch.value = ''; fingerprintSearch.dispatchEvent(new Event('search', { bubbles: true }));
        const fingerprintSearchContinuity = fingerprintSearchHeld && fingerprintNoMatch
          && [...document.querySelectorAll('[data-template-list] .template-card')].every(row => !row.hidden);
        await click('[data-template-select]');
        const fingerprintNameOpensEditor = query('#asset-drawer.open [name="name"]')?.value === fingerprintFirstName;
        await click('#asset-drawer.open [data-editor-close]');
        await click('[data-template-list] [data-inline-action="fingerprint.edit"]');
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
          profileCloseDescriptor.text === "Close" &&
          profileCloseDescriptor.hasSvg === false &&
          assetCloseDescriptor.hasSvg === false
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
        if (query('#asset-drawer.open [name="assetName"]') || document.querySelectorAll('#asset-drawer.open [name="name"]').length !== 1) {
          throw new Error("Fingerprint metadata requires one canonical name control.");
        }
        query('#asset-drawer.open [data-editor-save]').click();
        await delay(450);
        const fingerprintPostsAfterCreate = window.__maskPilotRequests.filter((request) => request.method === "POST" && request.url === "http://maskpilot.test/v1/fingerprints").length;
        const fingerprintCreateSaved = fingerprintPostsAfterCreate === fingerprintPostsBeforeCreate + 1 && !query('#asset-drawer.open [data-editor-kind="fingerprint"]');
        const fingerprintCreateVisible = Boolean(Array.from(document.querySelectorAll('[data-template-list] .cell-title')).some((entry) => entry.textContent.trim() === "Created Fingerprint"));
        await click('[data-view-target="proxies"]');
        await delay(300);
        const proxiesListHasHorizontalScroll = hasUsableHorizontalScroll('[data-view="proxies"] .table-scroll');
        const proxyWorkspace = query('[data-proxy-workspace]');
        const proxiesListUsesMainWidth = Boolean(proxyWorkspace && !proxyWorkspace.querySelector('aside')
          && Math.abs(proxyWorkspace.getBoundingClientRect().width - proxyWorkspace.querySelector('.panel').getBoundingClientRect().width) <= 1
          && [...proxyWorkspace.querySelectorAll('.proxy-row')].every(row => row.querySelector('[data-proxy-exit-ip]')));
        const proxyScrollArea = proxyWorkspace.querySelector('.table-scroll');
        const proxyTable = proxyScrollArea.querySelector('.table');
        const proxyColumnsFitIntendedTable = proxyTable.getBoundingClientRect().width <= Math.max(840, proxyScrollArea.clientWidth) + 1
          && [...proxyTable.querySelectorAll('.proxy-row')].every(row => row.querySelector('.actions').getBoundingClientRect().right <= row.getBoundingClientRect().right + 1);
        proxyScrollArea.scrollLeft = proxyScrollArea.scrollWidth;
        const proxyScrollBeforeEdit = proxyScrollArea.scrollLeft;
        await click('[data-inline-row="proxy-1"][data-inline-action="proxy.edit"]');
        await click('#asset-drawer.open [data-editor-close]');
        const proxyHorizontalScrollPreservedAfterCancel = proxyScrollBeforeEdit > 0
          && query('[data-proxy-workspace] .table-scroll').scrollLeft === proxyScrollBeforeEdit;
        const proxiesText = query('[data-view="proxies"]')?.textContent || '';
        const proxyLayoutImproved = proxiesText.includes('Endpoint') && proxiesText.includes('Usage') && proxiesText.includes('Last check');
        const proxyDirectNotReady = proxiesText.includes('No proxy route') && proxiesText.includes('Direct') && !Array.from(document.querySelectorAll('[data-row-id="proxy-2"] .pill')).some((entry) => entry.textContent.trim() === 'Ready');
        await click('[data-action="proxy.create"]');
        await delay(150);
        const proxyCreateOpened = Boolean(query('#asset-drawer.open [data-editor-kind="proxy"]'));
        await typeIntoSlowly('#asset-drawer.open [name="name"]', "Created Proxy");
        const proxyCreateTypedName = query('#asset-drawer.open [name="name"]')?.value === "Created Proxy";
        const proxyCreateInputStillFocused = document.activeElement === query('#asset-drawer.open [name="name"]');
        query('#asset-drawer.open [data-editor-save]').click();
        await delay(300);
        await click('[data-proxy-select="proxy-1"]');
        await delay(100);
        const proxyCheckRequestsBeforeBatch = window.__maskPilotRequests.filter((request) => request.method === "POST" && request.url === "http://maskpilot.test/v1/proxies/proxy-1/check").length;
        await click('[data-action="proxy.batchCheck"]');
        await delay(300);
        const proxyCheckRequestsAfterBatch = window.__maskPilotRequests.filter((request) => request.method === "POST" && request.url === "http://maskpilot.test/v1/proxies/proxy-1/check").length;
        const proxyBatchCheckWorked = proxyCheckRequestsAfterBatch === proxyCheckRequestsBeforeBatch + 1;
        const createdProxyRequest = window.__maskPilotRequests.filter(request => request.method === "POST" && request.url === "http://maskpilot.test/v1/proxies").at(-1);
        const createdProxyId = JSON.parse(createdProxyRequest.body).proxy.id;
        const destructiveRequestCount = () => window.__maskPilotRequests.filter(request => request.method === 'DELETE' || request.url.endsWith('/clear')).length;
        let destructiveCancelPreservesRequests = true;
        let beforeDestructiveCancel = destructiveRequestCount();
        window.__maskPilotConfirmAnswer = false;
        await click('[data-inline-row="' + createdProxyId + '"][data-inline-action="proxy.delete"]');
        destructiveCancelPreservesRequests = destructiveCancelPreservesRequests && destructiveRequestCount() === beforeDestructiveCancel;
        window.__maskPilotConfirmAnswer = true;
        await click('[data-inline-row="' + createdProxyId + '"][data-inline-action="proxy.delete"]');
        await delay(300);
        const proxyDeleteWorked = !Boolean(query('[data-row-id="' + createdProxyId + '"]'));
        await click('[data-row-id="proxy-1"]');
        await click('[data-inline-row="proxy-1"][data-inline-action="proxy.check"]');
        await delay(300);
        const checkedProxyText = query('[data-view="proxies"]')?.textContent || "";
        const proxyCheckStatusUpdated = checkedProxyText.includes("Ready") && checkedProxyText.includes("2026-06-20") && checkedProxyText.includes("Exit IP") && checkedProxyText.includes("144.34.170.68");
        await click('[data-view-target="browserStorage"]');
        await delay(300);
        const storageRuntimeNoteVisible = Boolean(query('[data-storage-runtime-note]')?.textContent.trim());
        const initialCookieRows = document.querySelectorAll('[data-cookie-row]').length;
        await click('[data-cookie-action="add"]');
        await delay(150);
        const storageCookieAddWorked = document.querySelectorAll('[data-cookie-row]').length === initialCookieRows + 1;
        await typeIntoSlowly('[data-cookie-row="0"] input[name="name"]', "draft-cookie");
        await click('[data-cookie-action="save"]');
        await delay(150);
        const storageCookieSaveWorked = query('[data-cookie-row="0"] input[name="name"]')?.value === "draft-cookie" && query('#cookie-profile-summary')?.textContent.includes("Local snapshot saved");
        await typeIntoSlowly('#cookie-set-name', "Renamed Snapshot");
        await click('[data-cookie-action="rename"]');
        await delay(150);
        const storageCookieRenameWorked = query('#cookie-set-select option:checked')?.textContent.includes("Renamed Snapshot");
        await typeIntoSlowly('[data-cookie-row="0"] input[name="name"]', "unsaved-cookie");
        await click('[data-cookie-action="revert"]');
        await delay(150);
        const storageCookieRevertWorked = query('[data-cookie-row="0"] input[name="name"]')?.value === "draft-cookie";
        const snapshotCountBeforeNew = query('#cookie-set-select')?.options.length ?? 0;
        await click('[data-cookie-action="new"]');
        await delay(150);
        const storageCookieNewWorked = (query('#cookie-set-select')?.options.length ?? 0) === snapshotCountBeforeNew + 1 && document.querySelectorAll('[data-cookie-row]').length === 0;
        beforeDestructiveCancel = destructiveRequestCount();
        window.__maskPilotConfirmAnswer = false;
        await click('[data-cookie-action="deleteSnapshot"]');
        destructiveCancelPreservesRequests = destructiveCancelPreservesRequests && destructiveRequestCount() === beforeDestructiveCancel;
        window.__maskPilotConfirmAnswer = true;
        await click('[data-cookie-action="deleteSnapshot"]');
        await delay(150);
        const storageCookieDeleteWorked = (query('#cookie-set-select')?.options.length ?? 0) === snapshotCountBeforeNew && query('#cookie-set-select option:checked')?.textContent.includes("Renamed Snapshot");
        const cookieBuffer = query('#cookie-buffer');
        cookieBuffer.value = JSON.stringify([{ name: "raw-saved", value: "masked", domain: "example.test", path: "/", httpOnly: true }]);
        cookieBuffer.dispatchEvent(new Event("input", { bubbles: true }));
        await click('[data-cookie-action="save"]');
        await delay(150);
        const storageCookieRawSaveWorked = document.querySelectorAll('[data-cookie-row]').length === 1 && query('[data-cookie-row="0"] input[name="name"]')?.value === "raw-saved";
        const search = query('#cookie-search');
        search.value = "raw-saved";
        search.dispatchEvent(new Event("input", { bubbles: true }));
        await delay(150);
        const searchMatchCount = document.querySelectorAll('[data-cookie-row]').length;
        const searchAgain = query('#cookie-search');
        searchAgain.value = "missing-cookie";
        searchAgain.dispatchEvent(new Event("input", { bubbles: true }));
        await delay(150);
        const storageCookieSearchWorked = searchMatchCount === 1 && Boolean(query('[data-cookie-empty]'));
        const clearSearch = query('#cookie-search');
        clearSearch.value = "";
        clearSearch.dispatchEvent(new Event("input", { bubbles: true }));
        await delay(150);
        await click('[data-cookie-remove="0"]');
        await delay(150);
        const storageCookieRemoveWorked = document.querySelectorAll('[data-cookie-row]').length === 0;
        await click('[data-action="browserStorage.importCookies"]');
        await click('[data-action="browserStorage.exportCookies"]');
        beforeDestructiveCancel = destructiveRequestCount();
        window.__maskPilotConfirmAnswer = false;
        await click('[data-action="browserStorage.clear"]');
        destructiveCancelPreservesRequests = destructiveCancelPreservesRequests && destructiveRequestCount() === beforeDestructiveCancel;
        window.__maskPilotConfirmAnswer = true;
        await click('[data-action="browserStorage.clear"]');
        const destructiveConfirmTargets = window.__maskPilotConfirmations.some(message => message.includes(createdProxyId))
          && window.__maskPilotConfirmations.some(message => message.includes('Cookie snapshot'))
          && window.__maskPilotConfirmations.some(message => message.includes('storage browser-storage-1'));
        await delay(300);
        const statusStripSpecific = Boolean(query('.status-strip')?.textContent?.includes('Live cookie operation completed'));
        const topbarUtilityScoped = !Boolean(query('.topbar [data-locale-select]')) && !Boolean(query('.topbar [data-action="ui.refresh"]')) && Boolean(query('.topbar-context'));
        await click('[data-refresh-view]');
        await delay(150);
        const viewRefreshWorked = window.__maskPilotRequests.some((request) => request.method === 'GET' && request.url === 'http://maskpilot.test/v1/browser-storage');
        await click('[data-view-target="settings"]');
        await delay(150);
        const settingsLanguageVisible = Boolean(query('[data-view="settings"] [data-locale-select]'));
        const runtimeLocale = query('[data-settings-form] [name="browserUiLocale"]');
        runtimeLocale.value = "zh-CN"; runtimeLocale.dispatchEvent(new Event("input", { bubbles: true }));
        const settingsPatchRequestsBefore = window.__maskPilotRequests.filter((request) => request.method === "PATCH" && request.url === "http://maskpilot.test/v1/runtime-settings/runtime-settings-1").length;
        await click('[data-settings-save]');
        await delay(300);
        const settingsPatchRequestsAfter = window.__maskPilotRequests.filter((request) => request.method === "PATCH" && request.url === "http://maskpilot.test/v1/runtime-settings/runtime-settings-1").length;
        const settingsSaveWorked = settingsPatchRequestsAfter === settingsPatchRequestsBefore + 1;
        await click('[data-view-target="diagnostics"]');
        await delay(300);
        const diagnosticsFilter = query('[data-diagnostics-filter]');
        diagnosticsFilter.focus();
        await delay(1300);
        const diagnosticsFilterStableDuringRefresh = document.activeElement === diagnosticsFilter && document.body.contains(diagnosticsFilter);
        diagnosticsFilter.value = "partial";
        diagnosticsFilter.dispatchEvent(new Event("change", { bubbles: true }));
        await delay(150);
        const diagnosticsFilterText = Array.from(document.querySelectorAll('[data-view="diagnostics"] [data-evidence-row]')).filter(row => !row.hidden).map(row => row.textContent).join(" ");
        const diagnosticsFilterWorked = diagnosticsFilterText.includes("Carrier Evidence") && !diagnosticsFilterText.includes("Runtime Evidence")
          && query('[data-row-id="diagnostics-ready"]')?.hidden === true && query('[data-row-id="diagnostics-partial"]')?.hidden === false;
        diagnosticsFilter.value = "";
        diagnosticsFilter.dispatchEvent(new Event("change", { bubbles: true }));
        await delay(150);
        await click('[data-report-select="diagnostics-ready"]');
        await delay(100);
        await click('[data-report-select="diagnostics-partial"]');
        await delay(100);
        await click('[data-action="diagnostics.compare"]');
        await delay(150);
        const diagnosticsCompareText = query('[data-diagnostics-compare]')?.textContent || "";
        const diagnosticsCompareWorked = diagnosticsCompareText.includes("Runtime Evidence") && diagnosticsCompareText.includes("Carrier Evidence");
        await click('[data-evidence-close]');
        await click('[data-action="diagnostics.export"]');
        await delay(150);
        const diagnosticsExportWorked = Boolean(query('[data-diagnostics-exported]')?.textContent.includes("Diagnostics export prepared"));
        await click('[data-evidence-open="diagnostics-ready"]');
        const diagnosticsEvidenceSummaryVisible = Boolean(query('[data-evidence-summary]')) && document.querySelectorAll('#evidence-dialog [data-evidence-stack] .evidence-card').length >= 3;
        await click('[data-evidence-close]');
        await click('[data-view-target="logs"]');
        await delay(150);
        const launchText = query('[data-view="logs"]')?.textContent || '';
        await click('[data-view-target="audit"]');
        await delay(150);
        const auditText = query('[data-view="audit"]')?.textContent || '';
        const launchAuditSeparated = launchText.includes('Runtime launch and stop evidence') && auditText.includes('Controlled Desktop UI and Automation API actions') && !auditText.includes('Runtime launch and stop evidence');

        return {
          runningStartExists,
          runningStopExists,
          stoppedStartExists,
          stoppedStopExists,
          profileCardsAvoidHorizontalScroll,
          operationsHeaderVisible,
          profileStateItemsVisible,
          profileVerticalScrollPreservedDuringRefresh,
          proxiesListHasHorizontalScroll,
          proxiesListUsesMainWidth,
          proxyColumnsFitIntendedTable,
          proxyHorizontalScrollPreservedAfterCancel,
          profileCardsExposeBoundResources,
          cookieWorkflowGrouped,
          cookieSnapshotControlsFit,
          fingerprintAdvancedDisclosureExists,
          localActionFeedbackVisible,
          profileDiagnoseNavigatedToDiagnostics,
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
          profileToolbarSingleActionsAbsent,
          profileToolbarSingleActionsStillAbsent,
          profileCreateOpened,
          profileCreateEmptyBlocked,
          profileCreateAccountStillActive,
          profileCreateNameFocused,
          profileCreateNameInvalid,
          profileCreateErrorVisible,
          profileCreateTypedName,
          profileCreateInputStillFocused,
          profileCreateProxyStepActive,
          profileCreateQuickProxyTypedName,
          profileCreateQuickProxyTypedUrl,
          profileCreateNamePersisted,
          fingerprintCardEditVisible,
          destructiveCancelPreservesRequests,
          destructiveConfirmTargets,
          fingerprintFullWidthRows,
          fingerprintSearchContinuity,
          fingerprintNameOpensEditor,
          fingerprintCardDuplicateVisible,
          fingerprintCreateOpened,
          fingerprintCreateSaved,
          fingerprintCreateVisible,
          drawerCloseControlsConsistent,
          storageCookieAddWorked,
          storageCookieSaveWorked,
          storageCookieRenameWorked,
          storageCookieRevertWorked,
          storageCookieNewWorked,
          storageCookieDeleteWorked,
          storageCookieRawSaveWorked,
          storageCookieRemoveWorked,
          storageCookieSearchWorked,
          storageRuntimeNoteVisible,
          topbarUtilityScoped,
          viewRefreshWorked,
          settingsLanguageVisible,
          settingsSaveWorked,
          statusStripSpecific,
          diagnosticsFilterWorked,
          diagnosticsFilterStableDuringRefresh,
          diagnosticsCompareWorked,
          diagnosticsExportWorked,
          diagnosticsEvidenceSummaryVisible,
          launchAuditSeparated,
          proxyLayoutImproved,
          proxyDirectNotReady,
          proxyBatchCheckWorked,
          proxyCheckStatusUpdated,
          proxyDeleteWorked,
          createdProxyId,
          proxyCreateOpened,
          proxyCreateTypedName,
          proxyCreateInputStillFocused,
          allButtonAudit,
          requests: window.__maskPilotRequests,
          rendererErrors: window.__maskPilotRendererErrors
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
