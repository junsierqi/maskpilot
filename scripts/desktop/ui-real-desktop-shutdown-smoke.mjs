import { artifactDirectory } from "../artifacts/paths.mjs";
import "../artifacts/environment.mjs";
import { acceptRuntimeSettings } from "./runtime-settings-acceptance.mjs";
import { acceptResourceNavigation } from "./resource-navigation-acceptance.mjs";
import { acceptWriteReceipts } from "./write-receipt-acceptance.mjs";
import { acceptFingerprintEditor } from "./fingerprint-editor-acceptance.mjs";
import { acceptDiagnosticSummary } from "./diagnostic-summary-acceptance.mjs";
import { acceptOperationEvidence } from "./operation-evidence-acceptance.mjs";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { request as httpRequest } from "node:http";
import { once } from "node:events";
import { acceptManagerRecovery } from "./manager-recovery-acceptance.mjs";
import { startLocalApi } from "../../tests/helpers/local-api-process.mjs";
import { createNativeDesktopControls, closeWindowsWithUserAction } from "./native-desktop-controls.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const settingsMode = process.argv.includes("--settings");
const resourcesMode = process.argv.includes("--resources");
const writeReceiptsMode = process.argv.includes("--write-receipts");
const fingerprintMode = process.argv.includes("--fingerprint-editor");
const recoveryMode = process.argv.includes("--recovery");
const diagnosticMode = process.argv.includes("--diagnostics");
const evidenceMode = process.argv.includes("--evidence");
const runtimeDir = join(artifactDirectory("tests"), fingerprintMode ? "desktop-real-fingerprint-editor-smoke" : writeReceiptsMode ? "desktop-real-write-receipts-smoke" : resourcesMode ? "desktop-real-resource-navigation-smoke" : settingsMode ? "desktop-real-runtime-settings-smoke" : diagnosticMode ? "desktop-real-diagnostic-summary-smoke" : evidenceMode ? "desktop-real-operation-evidence-smoke" : recoveryMode ? "desktop-real-manager-recovery-smoke" : "desktop-real-shutdown-smoke");
assert.equal(dirname(runtimeDir), join(artifactDirectory("tests")));
assert.equal(process.platform, "win32");
const preflight = spawnSync(process.execPath, ["scripts/desktop/verify-electron.mjs"], { cwd: repoRoot, encoding: "utf8", windowsHide: true });
assert.equal(preflight.status, 0, preflight.stderr || preflight.stdout);
await rm(runtimeDir, { recursive: true, force: true }); await mkdir(runtimeDir, { recursive: true });
const appData = join(runtimeDir, "app-data"), readyFile = join(runtimeDir, "desktop-ready.json");
const electronRoot = join(repoRoot, "node_modules", "electron");
const electronPath = join(process.env.ELECTRON_OVERRIDE_DIST_PATH || join(electronRoot, "dist"), readFileSync(join(electronRoot, "path.txt"), "utf8").trim());
const debugPort = await availablePort(), ownedIds = ["profile-1", "quit-second"];
const { clickControl, evaluateJson, evaluateBoolean, connectRenderer } = createNativeDesktopControls({ waitFor });
const evidence = {}, rendererErrors = [];
let electron, connection, observer, external, admittedRequest, step = "bootstrap", stdout = "", stderr = "";
const watchdog = setTimeout(() => { process.stderr.write(`Native shutdown deadline exceeded at ${step}.\n`); teardown(); process.exit(1); }, 600000);
try {
  if (fingerprintMode) {
    Object.assign(evidence, await acceptFingerprintEditor({ appData, debugPort, controls: createNativeDesktopControls({ waitFor }), startDesktop, request, normalExit, capture, waitFor, getDesktop: () => electron, setStep: value => { step = value; } }));
  } else if (writeReceiptsMode) {
    Object.assign(evidence, await acceptWriteReceipts({ appData, debugPort, controls: createNativeDesktopControls({ waitFor }), startDesktop, request, normalExit, capture, waitFor, getDesktop: () => electron, setStep: value => { step = value; } }));
  } else if (resourcesMode) {
    Object.assign(evidence, await acceptResourceNavigation({ appData, debugPort, controls: createNativeDesktopControls({ waitFor }), startDesktop, request, normalExit, capture, waitFor, getDesktop: () => electron, setStep: value => { step = value; } }));
  } else if (settingsMode) {
    Object.assign(evidence, await acceptRuntimeSettings({ appData, debugPort, controls: createNativeDesktopControls({ waitFor }), startDesktop, request, normalExit, capture, waitFor, getDesktop: () => electron, setStep: value => { step = value; } }));
  } else if (diagnosticMode) {
    Object.assign(evidence, await acceptDiagnosticSummary({ appData, debugPort, controls: createNativeDesktopControls({ waitFor }), startDesktop, refresh, profiles, request, normalExit, capture, waitFor, rootPids, getDesktop: () => electron, setStep: value => { step = value; } }));
  } else if (evidenceMode) {
    Object.assign(evidence, await acceptOperationEvidence({ appData, debugPort, controls: createNativeDesktopControls({ waitFor }), startDesktop, refresh, profiles, request, normalExit, capture, waitFor, rootPids, getDesktop: () => electron, setStep: value => { step = value; } }));
  } else if (recoveryMode) {
    Object.assign(evidence, await acceptManagerRecovery({ appData, debugPort, controls: createNativeDesktopControls({ waitFor }), startDesktop, refresh, profiles, request, normalExit, capture, waitFor, getDesktop: () => electron, setExternal: value => { external = value; }, setStep: value => { step = value; } }));
  } else {
  await startDesktop();
  assert.equal((await request("/v1/profiles", "POST", { profile: { id: "quit-second", name: "Quit second", fingerprintId: "fingerprint-1", proxyId: "proxy-1", browserStorageId: "quit-second-storage", runtimeSettingsId: "quit-second-settings" } })).status, 201);
  // Actual API setup belongs to a second manager sharing persistence, never to the closing Desktop.
  external = await startLocalApi(appData);
  assert.equal((await external.request("/v1/profiles", { method: "POST", body: { profile: { id: "quit-external", name: "Other manager", fingerprintId: "fingerprint-1", proxyId: "proxy-1", browserStorageId: "quit-external-storage", runtimeSettingsId: "quit-external-settings" } } })).status, 201);
  assert.equal((await external.request("/v1/runtime-settings/quit-external-settings", { method: "PATCH", body: { runtimeSettings: { mode: "headless" } } })).status, 200);
  assert.equal((await external.request("/v1/profiles/quit-external/launch", { method: "POST", body: {} })).status, 202);
  await refresh(); await selectProfiles(ownedIds); await batch("profile.batchStart");
  await waitFor(() => { const roots = rootPids(); return ownedIds.every(id => roots.some(row => row.profileId === id)); }, "both owned native roots", 15000);
  const expires = Math.floor(Date.now() / 1000) + 86400;
  for (const id of ownedIds) {
    const storageId = id === "profile-1" ? "browser-storage-1" : "quit-second-storage";
    assert.equal((await request(`/v1/browser-storage/${storageId}/import-cookies`, "POST", { cookies: [{ name: "quitPersistent", value: id, domain: "127.0.0.1", path: "/", httpOnly: true, expires }] })).status, 202);
  }
  const before = (await profiles()).filter(row => ownedIds.includes(row.id)).map(({ id, references }) => ({ id, references }));
  const roots = rootPids(); assert.equal(roots.length, 2);

  step = "normal close drains admitted creation and excludes duplicate Quit";
  let continued;
  const admittedResult = new Promise((resolveResult, reject) => {
    admittedRequest = httpRequest(connection.url + "/v1/profiles", { method: "POST", headers: { expect: "100-continue", "content-type": "application/json", "x-maskpilot-token": connection.token } }, response => {
      let text = ""; response.on("data", chunk => { text += chunk; }); response.on("end", () => resolveResult({ status: response.statusCode, body: JSON.parse(text) }));
    });
    admittedRequest.on("error", reject); continued = once(admittedRequest, "continue"); admittedRequest.flushHeaders();
  });
  await continued;
  const firstPid = electron.pid;
  assert.ok(closeWindowsWithUserAction(firstPid) > 0);
  await waitFor(() => evaluateBoolean(debugPort, "document.querySelector('#app')?.dataset.desktopShutdown === 'pending' && document.querySelector('#app').inert && document.querySelector('.status-strip').textContent.includes('Closing application')"), "real closing status and blocked interaction", 10000);
  await capture("shutdown-pending.png");
  assert.equal(electron.exitCode, null); assert.ok(closeWindowsWithUserAction(firstPid) > 0);
  const unavailable = await request("/v1/profiles"); assert.equal(unavailable.status, 503);
  assert.equal(unavailable.headers.get("x-maskpilot-request-id"), unavailable.body.error.requestId);
  assert.equal(rootPids().length, 2, "admitted work must drain before owned stops");
  admittedRequest.end(JSON.stringify({ profile: { id: "quit-admitted", name: "Admitted before close", fingerprintId: "fingerprint-1", proxyId: "proxy-1", browserStorageId: "quit-admitted-storage", runtimeSettingsId: "quit-admitted-settings" } }));
  assert.equal((await admittedResult).status, 201);
  await normalExit(); assert.equal(roots.some(row => alive(row.pid)), false);
  assert.equal((await external.request("/v1/profiles/quit-external/browser-control", { method: "POST", body: { action: "pageState" } })).status, 200);
  evidence.admittedCreationNewRequest503DuplicateCloseAndNormalExit = true;
  evidence.otherManagerBrowserRetained = true;

  step = "normal reopen and native data survival";
  await startDesktop(); assert.notEqual(electron.pid, firstPid);
  const reopened = await profiles();
  assert.deepEqual(reopened.filter(row => ownedIds.includes(row.id)).map(({ id, references }) => ({ id, references })), before);
  assert.equal(ownedIds.every(id => reopened.find(row => row.id === id)?.status === "stopped"), true);
  assert.equal(reopened.find(row => row.id === "quit-admitted")?.name, "Admitted before close");
  for (const id of ownedIds) assert.equal(await evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-inline-row="${id}"][data-inline-action="profile.start"]:not(:disabled)')) && !document.querySelector('[data-inline-row="${id}"][data-inline-action="profile.stop"]')`), true);
  await capture("shutdown-reopened.png");
  await selectProfiles(ownedIds); await batch("profile.batchStart");
  for (const id of ownedIds) {
    const storageId = id === "profile-1" ? "browser-storage-1" : "quit-second-storage";
    const exported = await request(`/v1/browser-storage/${storageId}/export-cookies`, "POST", {});
    assert.equal(exported.status, 200); assert.equal(exported.body.result.cookies.find(row => row.name === "quitPersistent")?.value, id);
  }
  evidence.stoppedPersistenceReferencesNativeStartAndCookieSurvival = true;

  step = "actual unavailable Profile store retains window and ownership";
  const file = join(appData, "persistence", "profiles.json"), bytes = await readFile(file), retained = rootPids();
  await writeFile(file, "{controlled-desktop-shutdown-failure");
  try {
    assert.ok(closeWindowsWithUserAction(electron.pid) > 0);
    await waitFor(() => evaluateBoolean(debugPort, "document.querySelector('#app')?.dataset.desktopShutdown === 'failed' && !document.querySelector('#app').inert && document.querySelector('.status-strip').textContent.includes('window remains open')"), "actual failed Quit restores visible interaction", 10000);
    await capture("shutdown-failed.png");
    assert.equal(electron.exitCode, null); assert.equal(retained.every(row => alive(row.pid)), true);
    assert.equal((await request("/v1/capabilities")).status, 200);
  } finally { await writeFile(file, bytes); }
  await refresh();
  assert.ok(closeWindowsWithUserAction(electron.pid) > 0); await normalExit();
  assert.equal(retained.some(row => alive(row.pid)), false);
  assert.equal((await external.request("/v1/profiles/quit-external/browser-control", { method: "POST", body: { action: "pageState" } })).status, 200);
  evidence.actualFailureRetainsWindowBrowsersAndAdmissionThenRetrySucceeds = true;

  step = "no owned sessions normal close";
  await startDesktop();
  assert.equal((await profiles()).filter(row => ownedIds.includes(row.id)).every(row => row.status === "stopped"), true);
  assert.ok(closeWindowsWithUserAction(electron.pid) > 0); await normalExit();
  evidence.noOwnedSessionsNormalClose = true;
  }
  assert.deepEqual(rendererErrors, []);
  await writeFile(join(runtimeDir, "interaction-evidence.json"), JSON.stringify({ validationType: "real product-path", entry: fingerprintMode ? "default visible Electron native Fingerprint fields -> sparse owner updates -> owned Chromium/diagnostics -> normal reopen" : writeReceiptsMode ? "default visible Electron native writer controls -> actual committed server/browser effects -> dropped real replies -> uncertain drafts -> normal reopen" : resourcesMode ? "default visible Electron native bound-resource navigation/actual delayed reads/explicit discard/normal reopen" : settingsMode ? "default visible Electron native Settings select/type/save/repair/Refresh/normal reopen -> Runtime Settings API/owner -> owned Chromium" : diagnosticMode ? "default visible Electron native Diagnose/Start/Stop/Refresh/normal reopen -> saved Diagnostics Center reports -> Profile summaries with owned Chromium" : evidenceMode ? "default visible Electron native Start/Stop/normal close/reopen before logs -> native log/audit navigation -> canonical Diagnostics Center facts and owned Chromium" : recoveryMode ? "default visible Electron native ownership/Refresh/reopen/Start/Stop -> Local API/Profile Core/Runtime Adapter native inspection -> owned Chromium and durable browser data" : "default visible Electron native batch Start -> normal WM_CLOSE/private service drain -> Profile Core/owned Chromium -> normal reopen", evidence, rendererErrors, normalObservedCloseUsesForcedKill: false, historicalManagerLossRecoveryProven: recoveryMode }, null, 2));
  console.log(fingerprintMode ? "MASKPILOT_DESKTOP_REAL_FINGERPRINT_EDITOR_SMOKE_OK" : writeReceiptsMode ? "MASKPILOT_DESKTOP_REAL_WRITE_RECEIPTS_SMOKE_OK" : resourcesMode ? "MASKPILOT_DESKTOP_REAL_RESOURCE_NAVIGATION_SMOKE_OK" : settingsMode ? "MASKPILOT_DESKTOP_REAL_RUNTIME_SETTINGS_SMOKE_OK" : diagnosticMode ? "MASKPILOT_DESKTOP_REAL_DIAGNOSTIC_SUMMARY_SMOKE_OK" : evidenceMode ? "MASKPILOT_DESKTOP_REAL_OPERATION_EVIDENCE_SMOKE_OK" : recoveryMode ? "MASKPILOT_DESKTOP_REAL_MANAGER_RECOVERY_SMOKE_OK" : "MASKPILOT_DESKTOP_REAL_SHUTDOWN_SMOKE_OK");
} catch (error) {
  await capture("failure.png").catch(() => {});
  const observed = await evaluateJson(debugPort, "({rows:[...document.querySelectorAll('[data-profile-select]')].map(e=>e.dataset.profileSelect),status:[...document.querySelectorAll('.status-line-inline,.status-strip')].map(e=>e.textContent)})").catch(() => null);
  await writeFile(join(runtimeDir, "failure.json"), JSON.stringify({ step, message: error.message, stack: error.stack, observed, rendererErrors, stdout, stderr }, null, 2)); throw error;
} finally {
  clearTimeout(watchdog); admittedRequest?.destroy(); observer?.close();
  await external?.request("/v1/profiles/quit-external/stop", { method: "POST", body: {} }).catch(() => {});
  await external?.stop(); teardown();
}

async function startDesktop({ expectedProfilesUnavailable = false } = {}) {
  observer?.close(); await rm(readyFile, { force: true });
  electron = spawn(electronPath, [`--remote-debugging-port=${debugPort}`, "apps/desktop"], { cwd: repoRoot, env: { ...process.env, MASKPILOT_APP_DATA: appData, MASKPILOT_ELECTRON_USER_DATA: join(runtimeDir, "electron-user-data"), MASKPILOT_DESKTOP_READY_FILE: readyFile }, stdio: ["ignore", "pipe", "pipe"], windowsHide: false });
  electron.stdout.on("data", value => { stdout += value; }); electron.stderr.on("data", value => { stderr += value; });
  await waitFor(() => existsSync(readyFile), "formal default Desktop ready", 45000);
  connection = await evaluateJson(debugPort, "window.maskPilotDesktop.getConnection()");
  assert.equal(await evaluateBoolean(debugPort, "document.visibilityState === 'visible'"), true);
  observer = await connectRenderer(debugPort); observer.on("Runtime.exceptionThrown", event => rendererErrors.push({ line: event.exceptionDetails.lineNumber, type: event.exceptionDetails.exception?.className })); await observer.send("Runtime.enable");
  await observer.send("Page.bringToFront");

  if (expectedProfilesUnavailable) {
    await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('.view.active .status-line-inline')) && document.querySelectorAll('[data-profile-select]').length === 0"), "actual unavailable initial Profile projection", 20000);
    assert.equal((await request("/v1/profiles")).status, 503);
  } else {
    await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('[data-profile-select=\"profile-1\"]')) && !document.querySelector('.view.active .status-line-inline')"), "actual Profile projection loaded", 20000);
  }
}
async function refresh() { await clickControl(debugPort, ".view.active [data-refresh-view]"); await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('.view.active .status-line-inline')"), "Profile Refresh settles", 10000); }
async function profiles() { const response = await request("/v1/profiles"); assert.equal(response.status, 200); return response.body.profiles; }
async function request(path, method = "GET", body) { const response = await fetch(connection.url + path, { method, headers: { "x-maskpilot-token": connection.token, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(10000) }); return { status: response.status, headers: response.headers, body: await response.json() }; }
async function selectProfiles(ids) {
  const rows = await evaluateJson(debugPort, "[...document.querySelectorAll('[data-profile-select]')].map(input=>({id:input.dataset.profileSelect,checked:input.checked}))");
  for (const row of rows) if (row.checked !== ids.includes(row.id)) await clickControl(debugPort, `[data-profile-select="${row.id}"]`);
}
async function batch(action) { await clickControl(debugPort, `[data-action="${action}"]`); await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-profile-action-results]')?.getAttribute('aria-busy') === 'false' && ${JSON.stringify(ownedIds)}.every(id=>document.querySelector('[data-profile-action-result="'+id+'"]')?.dataset.result === 'succeeded')`), "actual native batch settles", 60000); }
async function normalExit() { await waitFor(() => electron.exitCode !== null, "acknowledged normal Desktop exit", 15000, false); assert.equal(electron.exitCode, 0); observer?.close(); }
async function capture(name) { const cdp = await connectRenderer(debugPort); try { const result = await cdp.send("Page.captureScreenshot", { format: "png" }); await writeFile(join(runtimeDir, name), Buffer.from(result.result.data, "base64")); } finally { cdp.close(); } }
function alive(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }
function rootPids() {
  const literal = appData.replaceAll("'", "''");
  const result = spawnSync("powershell", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter "name='chrome.exe'" | Where-Object { $_.CommandLine -notlike '*--type=*' -and $_.CommandLine.Contains('${literal}') -and ($_.CommandLine -like '*--maskpilot-profile-id=profile-1 *' -or $_.CommandLine -like '*--maskpilot-profile-id=quit-second *') } | ForEach-Object { [PSCustomObject]@{pid=$_.ProcessId;profileId=if($_.CommandLine -like '*--maskpilot-profile-id=quit-second *'){'quit-second'}else{'profile-1'}} } | ConvertTo-Json -Compress`], { encoding: "utf8", windowsHide: true });
  assert.equal(result.status, 0, result.stderr); if (!result.stdout.trim()) return []; const value = JSON.parse(result.stdout); return Array.isArray(value) ? value : [value];
}
function teardown() { if (electron?.pid && electron.exitCode === null) spawnSync("taskkill", ["/PID", String(electron.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" }); }
async function availablePort() { const server = createServer(); await new Promise(resolve => server.listen(0, "127.0.0.1", resolve)); const port = server.address().port; await new Promise(resolve => server.close(resolve)); return port; }
async function waitFor(predicate, label, timeout, requireLive = true) { const deadline = Date.now() + timeout; while (Date.now() < deadline) { if (await predicate()) return; if (requireLive && electron && electron.exitCode !== null) throw new Error(`Desktop exited at ${step}: ${label}`); await delay(50); } throw new Error(`Timed out at ${step}: ${label}`); }
