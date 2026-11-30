import { artifactDirectory } from "../artifacts/paths.mjs";
import "../artifacts/environment.mjs";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createServer } from "node:net";
import { createServer as createHttpServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { createNativeDesktopControls, closeWindowsWithUserAction } from "./native-desktop-controls.mjs";
import { verifyCookieSnapshotRename } from "./cookie-snapshot-acceptance.mjs";
import { verifyCookieTransfer } from "./cookie-transfer-acceptance.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const runtimeDir = resolve(artifactDirectory("tests"), "desktop-real-profile-actions-smoke");
const appData = join(runtimeDir, "app-data");
const electronUserData = join(runtimeDir, "electron-user-data");
const readyFile = join(runtimeDir, "desktop-ready.json");
const phaseFile = join(runtimeDir, "desktop-phase.json");
const timeoutMs = Number(process.env.MASKPILOT_DESKTOP_REAL_ACTIONS_TIMEOUT_MS ?? 600000);
if (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2147483647) throw new Error("Formal Desktop timeout must be a positive supported millisecond value.");
const profileId = "profile-1";
const proxySmokeHost = process.env.MASKPILOT_PROXY_SMOKE_HOST ?? "127.0.0.1";
const proxySmokePort = process.env.MASKPILOT_PROXY_SMOKE_PORT ?? "18080";
const requireProxySmokePass = process.env.MASKPILOT_PROXY_SMOKE_REQUIRE_PASS === "1";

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

const startupRequests = [];
const startupServer = createHttpServer((request, response) => {
  const path = new URL(request.url, "http://127.0.0.1").pathname;
  if (path === "/startup") startupRequests.push({ cookie: request.headers.cookie || "" });
  response.writeHead(200, { "content-type": "text/html" });
  response.end("<!doctype html><title>Formal startup</title><p>Startup ready</p>");
});
await new Promise(resolve => startupServer.listen(0, "127.0.0.1", resolve));
const startupOrigin = `http://127.0.0.1:${startupServer.address().port}`;
const configuredStartupUrl = `${startupOrigin}/startup`;
const formalAnnotations = { groupLabel:"Formal Group", platformLabel:"Marketplace " + String.fromCodePoint(0x5e73, 0x53f0), loginUsername:"formal.operator@example.test", notes:["First note line", "Second note line"].join(String.fromCharCode(10)) };
const editedAnnotations = { ...formalAnnotations, notes:["Edited note line", "Retained second line"].join(String.fromCharCode(10)) };
delete editedAnnotations.groupLabel;
let startupRequestValidated = false;

const debugPort = await getAvailablePort();
const electronPath = resolveElectronPath();
const electronOptions = {
  cwd: repoRoot,
  encoding: "utf8",
  env: {
    ...process.env,
    MASKPILOT_APP_DATA: appData,
    MASKPILOT_ELECTRON_USER_DATA: electronUserData,
    MASKPILOT_DESKTOP_READY_FILE: readyFile,
    MASKPILOT_DESKTOP_PHASE_FILE: phaseFile
  },
  stdio: ["ignore", "pipe", "pipe"],
  windowsHide: false
};
let electron = spawn(electronPath, [`--remote-debugging-port=${debugPort}`, "apps/desktop"], electronOptions);

let stdout = "";
let stderr = "";
const failures = [];
const nativePointerReceipts = [];
let windowCloseUiState;
let currentStep = "startup";
let latestProfileUi;
let actionObserver;
let cookieUiAtFailure;
const rendererErrors = [];
const actionRequests = new Map();
const actionResponses = [];
const profilePatchBodies = [];
let storageReadResponses = 0;
const projectionReadCounts = new Map();

electron.stdout.on("data", (chunk) => {
  stdout += String(chunk);
});

electron.stderr.on("data", (chunk) => {
  stderr += String(chunk);
});
const watchdog = setTimeout(() => fail("Formal Desktop interaction exceeded its configured deadline."), timeoutMs);
const { selectOptionWithKeys, evaluateBoolean, evaluateJson, evaluate, clickControl, clickDisabledControl, insertText, replaceInputText, connectRenderer, connectCdpWebSocket } = createNativeDesktopControls({ waitFor });

try {
  await waitFor(() => existsSync(readyFile), "formal desktop ready marker", 45000);
  const connection = await readConnectionFromFormalDesktop(debugPort);
  actionObserver = await connectRenderer(debugPort);
  actionObserver.on("Runtime.exceptionThrown", event => rendererErrors.push({
    className: event.exceptionDetails.exception?.className,
    lineNumber: event.exceptionDetails.lineNumber,
    columnNumber: event.exceptionDetails.columnNumber,
    url: event.exceptionDetails.url
  }));
  await actionObserver.send("Runtime.enable");
  actionObserver.on("Network.requestWillBeSent", event => {
    const url = new URL(event.request.url);
    if (url.origin === connection.url && url.pathname === `/v1/profiles/${profileId}` && event.request.method === "PATCH") profilePatchBodies.push(JSON.parse(event.request.postData).profile);
    if (url.origin === connection.url && /^\/v1\/profiles\/[^/]+\/(launch|stop)$/.test(url.pathname)) {
      actionRequests.set(event.requestId, { method: event.request.method, path: url.pathname });
    }
  });
  actionObserver.on("Network.responseReceived", event => {
    const url = new URL(event.response.url);
    if (url.origin === connection.url && event.response.status === 200) projectionReadCounts.set(url.pathname, (projectionReadCounts.get(url.pathname) ?? 0) + 1);
    if (url.origin === connection.url && url.pathname === "/v1/browser-storage" && event.response.status === 200) storageReadResponses++;
    const request = actionRequests.get(event.requestId);
    if (request) actionResponses.push({ ...request, status: event.response.status });
  });
  await actionObserver.send("Network.enable");
  const interactiveFrame = await evaluate(debugPort, `new Promise(resolve => {
    const timeout = setTimeout(() => resolve(false), 2000);
    requestAnimationFrame(() => { clearTimeout(timeout); resolve(true); });
  })`);
  if (!interactiveFrame) fail("Formal Desktop interaction requires a visible rendering window; no interactive animation frame was available.");

  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]'))`
  ), "initial Start action in formal Desktop UI", 20000);

  const renderingEvidence = await evaluateJson(debugPort, `({visibility: document.visibilityState, width: innerWidth, height: innerHeight, rootHtmlBytes: document.getElementById("app")?.innerHTML.length})`);
  expect(renderingEvidence.visibility === "visible" && interactiveFrame, "default formal Desktop must actually render a visible frame");
  currentStep = "Profile resource command boundaries";
  await clickControl(debugPort, '[data-view-target="proxies"]');
  await clickControl(debugPort, '[data-inline-row="proxy-1"][data-inline-action="proxy.delete"]');
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-action-feedback="proxies"][data-status="failed"]'))`), "bound Proxy deletion rejected visibly", 10000);
  expect((await readProxies(connection)).some(proxy => proxy.id === "proxy-1"), "native Delete must retain a bound Proxy");
  const bindingTarget = "formal-binding-target";
  const createdBindingTarget = await fetch(`${connection.url}/v1/proxies`, { method: "POST", headers: { "content-type": "application/json", "x-maskpilot-token": connection.token }, body: JSON.stringify({ proxy: { id: bindingTarget, name: "Formal binding target", type: "http", host: "127.0.0.1", port: 1 } }) });
  expect(createdBindingTarget.status === 201, "binding fixture Proxy must be created through the actual API");
  const boundTarget = await fetch(`${connection.url}/v1/profiles/${profileId}/proxy`, { method: "POST", headers: { "content-type": "application/json", "x-maskpilot-token": connection.token }, body: JSON.stringify({ proxyId: bindingTarget }) });
  expect(boundTarget.status === 200 && (await boundTarget.json()).binding.proxyId === bindingTarget && (await readProfile(connection)).references.proxyId === bindingTarget, "actual bind route must acknowledge the committed Profile reference");
  await clickControl(debugPort, '[data-view-target="profiles"]');
  await clickControl(debugPort, '.view.active [data-refresh-view]');
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-resource-id="${bindingTarget}"]'))`), "actual external binding projected into Profile row", 10000);
  await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.edit"]`);
  await clickControl(debugPort, '#profile-drawer.open [data-step="proxy"]');
  await clickControl(debugPort, '#profile-drawer.open [data-toggle-quick-proxy]');
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('#profile-drawer.open select[name="proxyId"]:not(:disabled)'))`), "current Proxy choices ready", 10000);
  expect(await evaluate(debugPort, `document.querySelector('#profile-drawer.open select[name="proxyId"]').value`) === bindingTarget, "editor must retain a current binding absent from the earlier Proxy cache");
  await selectOptionWithKeys(debugPort, '#profile-drawer.open select[name="proxyId"]', "");
  await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
  await waitFor(() => evaluateBoolean(debugPort, `!document.querySelector('#profile-drawer.open')`), "explicit direct selection saved", 10000);
  const directProfile = await readProfile(connection);
  expect((await readProxies(connection)).some(proxy => proxy.id === directProfile.references.proxyId && proxy.type === "direct"), "native No-proxy selection must persist an actual direct configuration");
  await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.edit"]`);
  await clickControl(debugPort, '#profile-drawer.open [data-step="proxy"]');
  await selectOptionWithKeys(debugPort, '#profile-drawer.open select[name="proxyId"]', "proxy-1");
  await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
  await waitFor(() => evaluateBoolean(debugPort, `!document.querySelector('#profile-drawer.open')`), "original direct binding restored through native selection", 10000);
  expect((await readProfile(connection)).references.proxyId === "proxy-1", "native picker must save the selected resource ID");
  const screenshotPage = await connectRenderer(debugPort);
  try {
    const capture = await screenshotPage.send("Page.captureScreenshot", { format: "png" });
    await writeFile(join(runtimeDir, "formal-profiles.png"), Buffer.from(capture.result.data, "base64"));
  } finally {
    screenshotPage.close();
  }
  currentStep = "profile edit";
  const initialUi = await readProfileUiState(debugPort);
  expect(initialUi.start === true, "formal Desktop UI must render Start before launch");
  expect(initialUi.stop === false, "formal Desktop UI must not render Stop before launch");
  expect(initialUi.status === "ready" && initialUi.statusText === "Ready", "formal Desktop UI must render the ready profile state before launch");

  await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.edit"]`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('[data-editor-kind="profile"] input[name="name"]'))`
  ), "Profile Edit panel in formal Desktop UI", 10000);
  await insertText(debugPort, '[data-editor-kind="profile"] input[name="name"]', "Research Desktop Edited");
  await clickControl(debugPort, '[data-editor-kind="profile"] [data-editor-save]');
  await waitFor(async () => {
    const profile = await readProfile(connection);
    return profile?.name === "Research Desktop Edited";
  }, "Local API profile update after formal UI Profile Edit save", 10000);
  await waitFor(async () => {
    const ui = await readProfileUiState(debugPort);
    return ui.row.includes("Research Desktop Edited");
  }, "formal Desktop UI row refresh after Profile Edit save", 10000);

  expect(isDeepStrictEqual(profilePatchBodies.at(-1), { name: "Research Desktop Edited" }), "metadata-only native Save must PATCH only the changed name");
  currentStep = "profile create";
  const editedProfile = await readProfile(connection);
  const editedUi = await readProfileUiState(debugPort);
  expect(editedProfile?.name === "Research Desktop Edited", "Local API must persist the formal UI Profile Edit name change");
  expect(editedUi.row.includes("Research Desktop Edited"), "formal Desktop UI must render the edited profile name");
  expect(editedProfile.references.browserStorageId === "browser-storage-1" && editedProfile.references.runtimeSettingsId === "runtime-settings-1", "Profile name edits must retain existing owned resource IDs");

  currentStep = "Profile resource-option retry";
  const retryGate = await connectRenderer(debugPort);
  let optionFaults = 0, retryDialogSeen = false, retryDialogReply, optionCommand, optionFailure;
  retryGate.on("Fetch.requestPaused", event => {
    optionCommand = retryGate.send(optionFaults++ === 0 ? "Fetch.failRequest" : "Fetch.continueRequest", { requestId: event.requestId, ...(optionFaults === 1 ? { errorReason: "Failed" } : {}) });
    void optionCommand.catch(error => { optionFailure = error; });
  });
  retryGate.on("Page.javascriptDialogOpening", () => { retryDialogSeen = true;retryDialogReply = retryGate.send("Page.handleJavaScriptDialog", { accept: true });void retryDialogReply.catch(error => { optionFailure = error; }); });
  await retryGate.send("Page.enable");
  await retryGate.send("Fetch.enable", { patterns: [{ urlPattern: `${connection.url}/v1/proxies`, requestStage: "Request" }] });
  try {
    await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.edit"]`);
    await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('#profile-drawer.open [data-editor-retry-options]'))`), "unavailable resource options expose Retry", 10000);
    expect(await evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [data-editor-save]').disabled`), "unavailable choices must prevent Save");
    await insertText(debugPort, '#profile-drawer.open [name="name"]', "Retry Draft Retained");
    await clickControl(debugPort, '#profile-drawer.open [data-editor-retry-options]');
    await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [data-editor-save]')?.disabled === false`), "actual API option retry permits Save", 10000);
    expect(optionFaults === 2 && await evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [name="name"]').value === 'Retry Draft Retained'`), "Retry must retain the typed draft and load actual choices");
    await clickControl(debugPort, '#profile-drawer.open [data-editor-close]');
    await waitFor(() => retryDialogSeen, "retry draft discard confirmation", 10000);await retryDialogReply;
    await waitFor(() => evaluateBoolean(debugPort, `!document.querySelector('#profile-drawer.open')`), "retry draft discard reaches closed UI state", 10000);
    expect((await readProfile(connection)).name === "Research Desktop Edited", "discarding the retry draft must not write metadata");
  } finally {
    try { await retryGate.send("Fetch.disable");await optionCommand;if(optionFailure)throw optionFailure; } finally { retryGate.close(); }
  }
  currentStep = "captured Profile Save session";
  for (const outcome of ["success", "failure"]) {
  const delayedName = outcome === "success" ? "Delayed Save Profile" : "Rejected Delayed Profile";
  currentStep = `captured Profile Save session: ${outcome}`;
  let rejectionObserved = false;
  const background = new Set();
  let backgroundFailure;
  const track = promise => {
    background.add(promise);
    void promise.then(() => background.delete(promise), error => { background.delete(promise); backgroundFailure ??= error; });
    return promise;
  };
  const saveGate = await connectRenderer(debugPort);
  let heldSave, heldSaveCount = 0, saveDialogSeen = false, saveDialogReply, acceptSaveDialog = true, dialogClosedCount = 0;
  const delivered = new Set();
  const offDelivered = saveGate.on("Network.loadingFinished", event => delivered.add(event.requestId));
  const offDialogClosed = saveGate.on("Page.javascriptDialogClosed", () => { dialogClosedCount++; });
  const offFetch = saveGate.on("Fetch.requestPaused", event => {
    if (event.request.method === "POST") { heldSave = event; heldSaveCount++; }
    else track(saveGate.send("Fetch.continueRequest", { requestId: event.requestId }));
  });
  const offDialog = saveGate.on("Page.javascriptDialogOpening", () => { saveDialogSeen = true; saveDialogReply = track(saveGate.send("Page.handleJavaScriptDialog", { accept: acceptSaveDialog })); });
  saveGate.on("Network.responseReceived", event => { if (event.response.url === `${connection.url}/v1/profiles` && event.response.status === 400) rejectionObserved = true; });
  await saveGate.send("Network.enable");
  await saveGate.send("Page.enable");
  await saveGate.send("Fetch.enable", { patterns: [{ urlPattern: `${connection.url}/v1/profiles`, requestStage: "Request" }] });
  try {
    currentStep = `captured Save ${outcome}: open submitting editor`;
    await clickControl(debugPort, '[data-action="profile.create"]');
    currentStep = `captured Save ${outcome}: type submitting editor`;
    await insertText(debugPort, '#profile-drawer.open [name="name"]', delayedName);
    await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
    await waitFor(() => Boolean(heldSave), "actual Profile POST held before backend delivery", 10000);
    expect(await evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [data-editor-save]').matches(':disabled') && document.querySelector('#profile-drawer.open [name="name"]').matches(':disabled')`), "pending Save disables submit and mutable fields");
    nativePointerReceipts.push({ phase: `pending Profile Save ${outcome}`, ...await clickDisabledControl(debugPort, '#profile-drawer.open [data-editor-save]') });
    acceptSaveDialog = false;
    let closedBefore = dialogClosedCount;
    await clickControl(debugPort, '#profile-drawer.open [data-editor-close]');
    await waitFor(() => saveDialogSeen, "pending-close cancellation dialog opened", 10000);
    await saveDialogReply;
    await waitFor(() => dialogClosedCount > closedBefore, "cancelled pending-close dialog has actually closed", 10000);
    expect(await evaluateBoolean(debugPort, `Boolean(document.querySelector('#profile-drawer.open [data-editor-save]:disabled'))`), "cancelling close retains the actual pending editor");
    saveDialogSeen = false;acceptSaveDialog = true;
    closedBefore = dialogClosedCount;
    await clickControl(debugPort, '#profile-drawer.open [data-editor-close]');
    await waitFor(() => saveDialogSeen, "pending-close confirmation dialog opened", 10000);
    await saveDialogReply;
    await waitFor(async () => dialogClosedCount > closedBefore && !await evaluateBoolean(debugPort, "Boolean(document.querySelector('#profile-drawer.open'))"), "confirmed pending editor has actually closed", 10000);
    expect(saveDialogSeen, "closing a pending Save must show its actual non-cancellation confirmation");
    currentStep = `captured Save ${outcome}: open newer editor`;
    await clickControl(debugPort, '[data-action="profile.create"]');
    currentStep = `captured Save ${outcome}: type newer editor`;
    await insertText(debugPort, '#profile-drawer.open [name="name"]', "Newer Unsaved Editor");
    if (outcome === "failure") {
      const conflicting = JSON.parse(heldSave.request.postData);
      conflicting.profile.name = "Concurrent fixture owner";
      const fixtureResponse = await fetch(`${connection.url}/v1/profiles`, { method: "POST", headers: { "content-type": "application/json", "x-maskpilot-token": connection.token }, body: JSON.stringify(conflicting) });
      expect(fixtureResponse.status === 201, "independent actual API client must establish the duplicate-ID fault");
    }
    const networkId = heldSave.networkId;
    if (!networkId) throw new Error("Held actual Profile request has no network receipt identity.");
    currentStep = `captured Save ${outcome}: receive old request with newer editor focused`;
    await saveGate.send("Fetch.continueRequest", { requestId: heldSave.requestId });
    heldSave = undefined;
    await waitFor(async () => delivered.has(networkId) && (outcome === "failure" ? rejectionObserved : (await readProfiles(connection)).some(row => row.name === delayedName)), "unmodified held request body delivered from actual backend", 10000);
    expect(heldSaveCount === 1 && (await readProfiles(connection)).filter(row => row.name === delayedName).length === (outcome === "success" ? 1 : 0), "native duplicate click must produce exactly one create request and record");
    expect(await evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [name="name"]')?.value === 'Newer Unsaved Editor' && !document.querySelector('#profile-drawer.open [name="name"]').matches(':disabled')`), "older Save completion must retain the newer editable draft");
    if (outcome === "failure") {
      const settled = await evaluateJson(debugPort, `({errorVisible:document.querySelector('.status-strip')?.getAttribute('data-status') === 'error', statusText:document.querySelector('.status-strip')?.textContent.trim(), newerDraftFocused:document.activeElement === document.querySelector('#profile-drawer.open [name="name"]')})`);
      expect(settled.errorVisible && settled.newerDraftFocused, "older failed Save must report failure without remounting or defocusing the newer draft");

    }
    saveDialogSeen = false;
    closedBefore = dialogClosedCount;
    currentStep = `captured Save ${outcome}: discard newer editor`;
    await clickControl(debugPort, '#profile-drawer.open [data-editor-close]');
    await waitFor(() => saveDialogSeen, "newer draft discard dialog opened", 10000);
    await saveDialogReply;
    await waitFor(async () => dialogClosedCount > closedBefore && !await evaluateBoolean(debugPort, "Boolean(document.querySelector('#profile-drawer.open'))"), "newer editor discard reached closed UI state", 10000);
    expect(saveDialogSeen, "newer dirty draft closes only after its own real confirmation");
  } finally {
    try {
      if (heldSave) await saveGate.send("Fetch.continueRequest", { requestId: heldSave.requestId });
      await saveGate.send("Fetch.disable");offFetch();offDialog();offDialogClosed();offDelivered();
      await Promise.all([...background]);
      if (backgroundFailure) throw backgroundFailure;
    } finally { offFetch();offDialog();saveGate.close(); }
  }
  }
  await clickControl(debugPort, `[data-action="profile.create"]`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('#profile-drawer.open [data-editor-kind="profile"] input[name="name"]'))`
  ), "Profile Create wizard in formal Desktop UI", 10000);
  await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
  await waitFor(() => evaluateBoolean(
    debugPort,
    `document.querySelector('#profile-drawer.open [name="name"]')?.getAttribute("aria-invalid") === "true"`
  ), "Profile Create required-name feedback in formal Desktop UI", 10000);
  const createValidationUi = await evaluateJson(debugPort, `({
    accountStep: Boolean(document.querySelector('#profile-drawer.open [data-pane="account"].active')),
    nameInvalid: document.querySelector('#profile-drawer.open [name="name"]')?.getAttribute("aria-invalid") === "true",
    errorVisible: Boolean(document.querySelector('#profile-name-error')?.textContent.trim())
  })`);
  expect(createValidationUi.accountStep === true, "formal Profile Create empty submit must stay on the Account step");
  expect(createValidationUi.nameInvalid === true, "formal Profile Create empty submit must mark Profile Name invalid");
  expect(createValidationUi.errorVisible === true, "formal Profile Create empty submit must show a Profile Name error");

  await insertText(debugPort, '#profile-drawer.open [name="name"]', "Formal Created Profile");

  await delay(1300);
  const createInputUi = await evaluateJson(debugPort, `({
    value: document.querySelector('#profile-drawer.open [name="name"]')?.value || "",
    active: document.activeElement === document.querySelector('#profile-drawer.open [name="name"]')
  })`);
  expect(createInputUi.value === "Formal Created Profile", "formal Profile Create must preserve real keyboard input across status polling");
  expect(createInputUi.active === true, "formal Profile Create input must remain focused across status polling");
  currentStep = "Profile annotations and startup fields";
  for (const [field, value] of Object.entries(formalAnnotations)) await insertText(debugPort, `#profile-drawer.open [name="${field}"]`, value);
  await insertText(debugPort, '#profile-drawer.open [name="startupUrl"]', configuredStartupUrl);
  const beforeInvalidFields = await readProfiles(connection), proxiesBeforeInvalidFields = await readProxies(connection);
  await insertText(debugPort, '#profile-drawer.open [name="groupLabel"]', "G".repeat(129));
  await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [name="groupLabel"]')?.getAttribute('aria-invalid') === 'true' && document.activeElement?.getAttribute('name') === 'groupLabel'`), "owner annotation error focuses its native field", 10000);
  expect(isDeepStrictEqual(await readProfiles(connection), beforeInvalidFields) && isDeepStrictEqual(await readProxies(connection), proxiesBeforeInvalidFields), "invalid annotation must not create Profile resources");
  await insertText(debugPort, '#profile-drawer.open [name="groupLabel"]', formalAnnotations.groupLabel);
  await insertText(debugPort, '#profile-drawer.open [name="startupUrl"]', "javascript:alert(1)");
  await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [name="startupUrl"]')?.getAttribute('aria-invalid') === 'true' && document.activeElement?.getAttribute('name') === 'startupUrl'`), "owner startup URL error focuses its native field", 10000);
  expect(isDeepStrictEqual(await readProfiles(connection), beforeInvalidFields) && isDeepStrictEqual(await readProxies(connection), proxiesBeforeInvalidFields), "invalid startup URL must not create Profile resources");
  await insertText(debugPort, '#profile-drawer.open [name="startupUrl"]', configuredStartupUrl);
  expect(await evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [name="notes"]')?.value === ${JSON.stringify(formalAnnotations.notes)} && document.querySelector('#profile-drawer.open [name="platformLabel"]')?.value === ${JSON.stringify(formalAnnotations.platformLabel)}`), "Unicode and multiline fields survive owner errors without losing input");

  await clickControl(debugPort, '#profile-drawer.open [data-step="proxy"]');
  await insertText(debugPort, '#profile-drawer.open [name="quickProxyName"]', "Formal Wizard Proxy");
  await insertText(debugPort, '#profile-drawer.open [name="quickProxyUrl"]', "http://127.0.0.1:1");
  const profilesBeforeInvalidCookies = await readProfiles(connection);
  const proxiesBeforeInvalidCookies = await readProxies(connection);
  await clickControl(debugPort, '#profile-drawer.open [data-step="cookies"]');
  await clickControl(debugPort, '#profile-drawer.open [data-cookie="json"]');
  await insertText(debugPort, '#profile-drawer.open [name="initialCookies"]', '[invalid');
  await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [name="initialCookies"]')?.getAttribute('aria-invalid') === 'true' && document.activeElement?.getAttribute('name') === 'initialCookies'`), "invalid initial JSON focuses the Cookie field", 10000);
  expect(isDeepStrictEqual(await readProfiles(connection), profilesBeforeInvalidCookies) && isDeepStrictEqual(await readProxies(connection), proxiesBeforeInvalidCookies), "invalid JSON must not create a Profile or quick Proxy");
  await replaceInputText(debugPort, '#profile-drawer.open [name="initialCookies"]', JSON.stringify([{ name: "bad name", value: "controlled", domain: "example.test" }]));
  await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [name="initialCookies"]')?.getAttribute('aria-invalid') === 'true' && document.activeElement?.getAttribute('name') === 'initialCookies'`), "invalid Cookie batch focuses the Cookie field", 10000);
  expect(isDeepStrictEqual(await readProfiles(connection), profilesBeforeInvalidCookies) && isDeepStrictEqual(await readProxies(connection), proxiesBeforeInvalidCookies), "invalid Cookie batch must not create a Profile or quick Proxy");
  const initialWizardCookies = JSON.stringify([{ name: "wizard-initial", value: "formal-initial-value", url: startupOrigin, httpOnly: true }]);
  await replaceInputText(debugPort, '#profile-drawer.open [name="initialCookies"]', initialWizardCookies);
  await clickControl(debugPort, '#profile-drawer.open [data-step="proxy"]');
  expect(await evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [name="quickProxyName"]')?.value === 'Formal Wizard Proxy' && document.querySelector('#profile-drawer.open [name="quickProxyUrl"]')?.value === 'http://127.0.0.1:1'`), "quick Proxy fields must survive wizard rerenders");
  await replaceInputText(debugPort, '#profile-drawer.open [name="quickProxyUrl"]', "invalid-proxy-url");
  await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [name="quickProxyUrl"]')?.getAttribute('aria-invalid') === 'true' && document.activeElement?.getAttribute('name') === 'quickProxyUrl'`), "invalid quick Proxy returns to its field without mutation", 10000);
  expect(isDeepStrictEqual(await readProfiles(connection), profilesBeforeInvalidCookies) && isDeepStrictEqual(await readProxies(connection), proxiesBeforeInvalidCookies), "invalid quick Proxy must not create any Profile or Proxy");
  await replaceInputText(debugPort, '#profile-drawer.open [name="quickProxyUrl"]', "http://127.0.0.1:1");
  await clickControl(debugPort, '#profile-drawer.open [data-step="cookies"]');
  await clickControl(debugPort, '#profile-drawer.open [data-cookie="clean"]');
  await clickControl(debugPort, '#profile-drawer.open [data-cookie="json"]');
  expect(await evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [name="initialCookies"]')?.value === ${JSON.stringify(initialWizardCookies)}`), "initial Cookie text must survive step and mode changes");
  await clickControl(debugPort, `#profile-drawer.open [data-editor-save]`);
  await waitFor(async () => {
    const profiles = await readProfiles(connection);
    return profiles.some((profile) => profile.name === "Formal Created Profile");
  }, "Local API profile create after formal UI Profile Create save", 10000);
  currentStep = "first profile start";
  const createdProfiles = await readProfiles(connection);
  expect(createdProfiles.some((profile) => profile.name === "Formal Created Profile"), "Local API must persist formal UI Profile Create");
  const createdProfile = createdProfiles.find((profile) => profile.name === "Formal Created Profile");
  expect(isDeepStrictEqual(createdProfile.annotations, formalAnnotations) && createdProfile.startupUrl === configuredStartupUrl, "actual Create must persist annotations and owner startup projection");
  expect((await readRuntimeSettings(connection)).find(row => row.id === createdProfile.references.runtimeSettingsId)?.startupUrl === configuredStartupUrl, "startup URL must be stored by bound Runtime Settings");

  expect((await readProxies(connection)).some(proxy => proxy.id === createdProfile.references.proxyId && proxy.name === "Formal Wizard Proxy"), "native wizard quick-proxy typing must create and bind the actual Proxy resource");
  expect(createdProfile.references.browserStorageId !== "browser-storage-1" && createdProfile.references.runtimeSettingsId !== "runtime-settings-1", "new Profiles must allocate separate owned resource IDs");
  expect((await requestStorageDetail(connection, createdProfile.references.browserStorageId)).initialization?.status === "pending", "stopped Profile Save must durably queue its own initial Cookies");


  await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.start"]`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.stop"]'))`
  ), "Stop action after formal UI Start click", 30000);

  currentStep = "active Profile configuration policy";
  await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.edit"]`);
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open form')?.getAttribute('aria-busy') === 'false'`), "running Profile editor ready", 10000);
  await clickControl(debugPort, '#profile-drawer.open [data-step="proxy"]');
  expect(await evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open select[name="proxyId"]').matches(':disabled')`), "running Profile binding control must reflect Core policy");
  const beforeRejectedRebind = await readProfile(connection);
  const activeRebind = await fetch(`${connection.url}/v1/profiles/${profileId}`, { method: "PATCH", headers: { "content-type": "application/json", "x-maskpilot-token": connection.token }, body: JSON.stringify({ profile: { proxyId: bindingTarget } }) });
  expect(activeRebind.status === 400 && isDeepStrictEqual((await readProfile(connection)).references, beforeRejectedRebind.references), "actual API must also reject running Profile reference changes");
  const runningMainPid = findProfileMainProcessId(profileId);
  await clickControl(debugPort, '#profile-drawer.open [data-step="account"]');
  expect(await evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [name="startupUrl"]').matches(':disabled') && !document.querySelector('#profile-drawer.open [name="notes"]').matches(':disabled')`), "Core policy disables running startup edits while retaining annotation editing");
  await insertText(debugPort, '#profile-drawer.open [name="name"]', "Running Name Edit");
  await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
  await waitFor(async () => (await readProfile(connection)).name === "Running Name Edit", "running Profile native name edit saved", 10000);
  expect((await readRuntimeStatus(connection)).status === "running" && findProfileMainProcessId(profileId) === runningMainPid, "running metadata Save must retain the same owned browser process");
  await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.edit"]`);
  await insertText(debugPort, '#profile-drawer.open [name="name"]', "Research Desktop Edited");
  await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
  await waitFor(async () => (await readProfile(connection)).name === "Research Desktop Edited", "running Profile native name restoration saved", 10000);
  currentStep = "running diagnostics";
  const runningStatus = await readRuntimeStatus(connection);
  const runningUi = await readProfileUiState(debugPort);
  expect(runningStatus.status === "running", "runtime-status must be running after formal Desktop UI Start click");
  expect(runningUi.start === false, "formal Desktop UI must hide Start after launch");
  expect(runningUi.stop === true, "formal Desktop UI must render Stop after launch");
  expect(runningUi.status === "running" && runningUi.statusText === "Running", "formal Desktop UI must render the running profile state after launch");

  let launchCommandLine = "";
  await waitFor(() => {
    launchCommandLine = findProfileMainProcessCommandLine(profileId);
    return Boolean(launchCommandLine);
  }, "profile Chromium launch command with direct default configuration", 10000);
  expect(!launchCommandLine.includes("--proxy-server="), "the seeded default Profile must not depend on an unavailable test proxy");

  await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.diagnose"]`);
  await waitFor(() => evaluateBoolean(debugPort,
    `Boolean(document.querySelector('[data-observed-requirement="identity.userAgent"]'))`
  ), "actual browser evidence after formal Diagnose click", 15000);
  const observedUi = await evaluateJson(debugPort, `({
    userAgent: document.querySelector('[data-observed-requirement="identity.userAgent"]')?.textContent || "",
    unsupported: document.querySelector('[data-observed-requirement="network.webRtc"] [data-status]')?.dataset.status === "unverified" && document.querySelector('[data-observed-requirement="network.webRtc"]')?.textContent.includes("Routine diagnosis does not create peer connections") && document.querySelector('[data-observed-requirement="network.webRtc"]')?.textContent.includes("controlled active evidence")
  })`);
  expect(observedUi.userAgent.includes("Mozilla/") && observedUi.userAgent.includes("Runtime Adapter native isolated-reader page snapshot"), "formal Diagnose must display actual browser UA and runtime provenance");
  expect(observedUi.unsupported === true, "formal Diagnose must explain unverified probes");
  await evaluate(debugPort, `document.querySelector('[data-observed-requirement="identity.userAgent"]').scrollIntoView({ block: "center" }); true`);
  const diagnosticsLayout = await evaluateJson(debugPort, `({
    overflow: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    observedCards: [...document.querySelectorAll('[data-observed-requirement]')].every(row => row.scrollWidth <= row.clientWidth + 1)
  })`);
  expect(diagnosticsLayout.overflow === false && diagnosticsLayout.observedCards === true, "actual diagnostic values and provenance must wrap inside existing evidence cards");
  const screenshotConnection = await connectRenderer(debugPort);
  try {
    await screenshotConnection.send("Page.bringToFront");
    const screenshot = await screenshotConnection.send("Page.captureScreenshot", { format: "png" });
    await writeFile(join(runtimeDir, "diagnostics-observed.png"), Buffer.from(screenshot.result.data, "base64"));
  } finally {
    screenshotConnection.close();
  }
  await clickControl(debugPort, `[data-view-target="profiles"]`);
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.stop"]'))`), "return to running Profile after Diagnose", 10000);

  currentStep = "live Cookie workflow";
  await clickControl(debugPort, '[data-view-target="browserStorage"]');
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-cookie-action="add"]'))`), "formal Cookie editor", 10000);
  await clickControl(debugPort, '[data-cookie-action="add"]');
  await insertText(debugPort, '[data-cookie-row="0"] [name="name"]', "formal-live-cookie");
  await insertText(debugPort, '[data-cookie-row="0"] [name="value"]', "formal-live-value");
  await insertText(debugPort, '[data-cookie-row="0"] [name="domain"]', "127.0.0.1");
  await delay(1300);
  expect(await evaluateBoolean(debugPort, `document.querySelector('[data-cookie-row="0"] [name="domain"]') === document.activeElement`), "Cookie field must preserve keyboard focus");
  await clickControl(debugPort, '.cookie-json > summary');
  await insertText(debugPort, '#cookie-buffer', "{invalid");
  await openLiveCookieControls(debugPort);
  await clickControl(debugPort, '[data-action="browserStorage.importCookies"]');
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-action-feedback="browserStorage"]')?.getAttribute("data-status") === "failed"`), "invalid Cookie JSON feedback", 10000);
  expect(await evaluateBoolean(debugPort, `document.querySelector('#cookie-buffer')?.value === "{invalid"`), "invalid Cookie JSON must remain editable after error feedback");
  await insertText(debugPort, '#cookie-buffer', JSON.stringify([{ name: "formal-live-cookie", value: "formal-live-value", domain: "127.0.0.1", path: "/" }]));
  await openLiveCookieControls(debugPort);
  await clickControl(debugPort, '[data-action="browserStorage.importCookies"]');
  await waitFor(async () => {
    const feedback = await evaluateJson(debugPort, `({ status: document.querySelector('[data-action-feedback="browserStorage"]')?.getAttribute("data-status"), text: document.querySelector('[data-action-feedback="browserStorage"]')?.textContent, profile: document.querySelector('[data-cookie-profile-select]')?.value })`);
    if (feedback.status === "failed") fail("Formal live Cookie import failed.", { feedback, runtimeStatus: await readRuntimeStatus(connection) });
    return feedback.status === "ready";
  }, "formal live Cookie import feedback", 10000);
  const liveCookieExport = await requestLiveCookies(connection, "export-cookies", {});
  expect(liveCookieExport.result?.cookies.some(cookie => cookie.name === "formal-live-cookie" && cookie.value === "formal-live-value"), "formal import must reach the actual product browser");
  await insertText(debugPort, '[data-cookie-row="0"] [name="value"]', "unsaved-editor-value");
  const editorSnapshot = await evaluate(debugPort, `document.querySelector('[data-cookie-set-select]').value`);
  expect(await evaluateBoolean(debugPort, `document.activeElement === document.querySelector('[data-cookie-row="0"] [name="value"]') && document.activeElement.value === 'unsaved-editor-value'`), "native Cookie editing must retain the focused input and typed value");
  const readsBeforeRefresh = storageReadResponses;
  await clickControl(debugPort, '.view.active [data-refresh-view]');
  await waitFor(async () => storageReadResponses > readsBeforeRefresh && await evaluateBoolean(debugPort, `!document.querySelector('.view.active .status-line-inline')`), "actual Cookie resource refresh completes", 10000);
  expect(await evaluateBoolean(debugPort, `document.querySelector('[data-cookie-row="0"] [name="value"]')?.value === 'unsaved-editor-value' && document.querySelector('[data-cookie-set-select]')?.value === ${JSON.stringify(editorSnapshot)} && document.querySelector('[data-cookie-profile-select]')?.value === ${JSON.stringify(profileId)}`), "completed Refresh must preserve the unsaved Cookie value, snapshot and Profile binding");
  await openLiveCookieControls(debugPort);
  await clickControl(debugPort, '[data-action="browserStorage.exportCookies"]');
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-cookie-row="0"] [name="value"]')?.value === "formal-live-value"`), "formal live export loads actual browser Cookie", 10000);
  const formalExportedSnapshotId = await evaluate(debugPort, `document.querySelector('[data-cookie-set-select]').value`);
  await openLiveCookieControls(debugPort);
  await clickControl(debugPort, '[data-action="browserStorage.clear"]');
  await waitFor(async () => (await requestLiveCookies(connection, "export-cookies", {})).result?.cookies.length === 0, "formal clear removes actual browser Cookies", 10000);
  const storageAfterClear = await requestStorageDetail(connection);
  expect(storageAfterClear.reference.id === "browser-storage-1" && storageAfterClear.snapshots.some(snapshot => snapshot.id === formalExportedSnapshotId), "formal live clear must retain the binding and archived export");
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-action="browserStorage.clear"]')?.disabled === false && document.querySelector('[data-action-feedback="browserStorage"]')?.getAttribute('data-status') === 'ready'`), "live clear completes its visible action state", 10000);
  const snapshotBeforeNew = await evaluate(debugPort, `document.querySelector('[data-cookie-set-select]').value`);
  await clickControl(debugPort, '[data-cookie-action="new"]');
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-cookie-set-select]')?.value !== ${JSON.stringify(snapshotBeforeNew)}`), "new snapshot selected after completed Save render", 10000);
  await insertText(debugPort, '#cookie-set-name', "Formal Saved Snapshot");
  await clickControl(debugPort, '#rename-cookie-set');
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-cookie-set-select]')?.selectedOptions[0]?.textContent.includes('Formal Saved Snapshot')`), "snapshot rename finishes its API-backed render", 10000);
  await clickControl(debugPort, '.cookie-json > summary');
  const snapshotBeforeInvalidSave = (await requestStorageDetail(connection)).snapshots;
  await insertText(debugPort, '#cookie-buffer', "{invalid");
  await clickControl(debugPort, '[data-cookie-action="save"]');
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-action-feedback="browserStorage"]')?.getAttribute('data-status') === 'failed' && document.querySelector('#cookie-buffer')?.value === '{invalid'`), "invalid local snapshot Save retains input and reports failure", 10000);
  expect(isDeepStrictEqual(snapshotBeforeInvalidSave, (await requestStorageDetail(connection)).snapshots), "invalid local snapshot Save must not mutate persisted archives");
  await insertText(debugPort, '#cookie-buffer', JSON.stringify([{ name: "formal-archive-cookie", value: "formal-snapshot-value", domain: "127.0.0.1", path: "/" }]));
  await clickControl(debugPort, '[data-cookie-action="save"]');
  await waitFor(async () => (await requestStorageDetail(connection)).snapshots.some(snapshot => snapshot.name === "Formal Saved Snapshot" && snapshot.cookies.some(cookie => cookie.name === "formal-archive-cookie" && cookie.value === "formal-snapshot-value")), "native snapshot name/content Save persists through Local API", 10000);
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-cookie-row="0"] [name="name"]')?.value === 'formal-archive-cookie'`), "saved Cookie rows render before the next snapshot action", 10000);
  const savedSnapshotId = (await requestStorageDetail(connection)).snapshots.find(snapshot => snapshot.name === "Formal Saved Snapshot").id;
  currentStep = "Cookie transfer formats and captured conversion ownership";
  const cookieTransferFormats = await verifyCookieTransfer({ port: debugPort, connection, snapshotId: savedSnapshotId, storageId: "browser-storage-1", primaryProfileId: profileId, secondaryProfileId: createdProfile.id, origin: startupOrigin, storageFile: join(appData, "persistence", "browserStorage.json"), waitFor, onStep: step => { currentStep = "Cookie transfer: " + step; } });
  await writeFile(join(runtimeDir, "cookie-transfer-evidence.json"), JSON.stringify({ validationType: "real product-path", entry: "default visible Electron native Cookie transfer controls -> Local API -> Browser Storage -> owned Chromium", evidence: cookieTransferFormats, fullFormalRunProven: false }, null, 2));
  currentStep = "Cookie archive metadata-only Rename and pending draft ownership";
  const cookieSnapshotMetadataRename = await verifyCookieSnapshotRename({ port: debugPort, connection, snapshotId: savedSnapshotId, storageId: "browser-storage-1", primaryProfileId: profileId, secondaryProfileId: createdProfile.id, waitFor });
  await clickControl(debugPort, '[data-cookie-action="new"]');
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-cookie-set-select]')?.value !== ${JSON.stringify(savedSnapshotId)}`), "second snapshot creation completes its render", 10000);
  const deletedSnapshotId = await evaluate(debugPort, `document.querySelector('[data-cookie-set-select]').value`);
  await waitFor(async () => (await requestStorageDetail(connection)).snapshots.some(snapshot => snapshot.id === deletedSnapshotId), "new snapshot exists before actual Delete", 10000);
  await clickControl(debugPort, '[data-cookie-action="deleteSnapshot"]');
  await waitFor(async () => !(await requestStorageDetail(connection)).snapshots.some(snapshot => snapshot.id === deletedSnapshotId), "native snapshot Delete reaches Local API", 10000);
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-cookie-set-select]')?.value !== ${JSON.stringify(deletedSnapshotId)}`), "snapshot deletion completes its render", 10000);
  await clickControl(debugPort, '[data-view-target="profiles"]');
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.stop"]'))`), "return to running Profile after Cookie operations", 10000);

  currentStep = "user-window close";
  const closedWindowCount = closeProfileWindowWithUserAction(profileId);
  expect(closedWindowCount > 0, "real user-window close validation must post WM_CLOSE to a visible profile browser window");

  await waitFor(async () => {
    const status = await readRuntimeStatus(connection);
    return status.status === "stopped";
  }, "Local API stopped status after user-window close", 15000);

  await waitFor(async () => {
    const ui = await readProfileUiState(debugPort);
    windowCloseUiState = ui;
    return ui.start === true && ui.stop === false && ui.status === "stopped" && ui.statusText === "Stopped";
  }, "formal Desktop UI Start action after user-window close", 6000);

  currentStep = "stopped Cookie workflow";
  const closedStatus = await readRuntimeStatus(connection);
  const closedUi = await readProfileUiState(debugPort);
  expect(closedStatus.status === "stopped", "runtime-status must be stopped after user-window close");
  expect(closedUi.start === true, "formal Desktop UI must render Start after user-window close reconciliation");
  expect(closedUi.stop === false, "formal Desktop UI must not keep rendering Stop after user-window close reconciliation");

  await clickControl(debugPort, '[data-view-target="browserStorage"]');
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-cookie-runtime]'))`), "Cookie controls after user-window close", 10000);
  await selectOptionWithKeys(debugPort, '[data-cookie-set-select]', formalExportedSnapshotId);
  await openLiveCookieControls(debugPort);
  await clickControl(debugPort, '[data-action="browserStorage.importCookies"]');
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-action-feedback="browserStorage"]')?.getAttribute("data-status") === "failed"`), "stopped Profile Cookie operation error feedback", 10000);
  expect(await evaluateBoolean(debugPort, `document.querySelector('[data-cookie-row="0"] [name="value"]')?.value === "formal-live-value"`), "stopped Cookie errors must preserve editor input");
  await clickControl(debugPort, '[data-view-target="profiles"]');
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]'))`), "Profile controls after stopped Cookie feedback", 10000);

  await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.diagnose"]`);
  await waitFor(() => evaluateBoolean(debugPort,
    `document.querySelector('[data-observed-requirement="identity.userAgent"]')?.textContent.includes("No running product browser session") === true`
  ), "unavailable evidence after stopped Profile Diagnose click", 15000);
  await clickControl(debugPort, `[data-view-target="profiles"]`);
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]'))`), "return to stopped Profile after Diagnose", 10000);

  await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.start"]`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.stop"]'))`
  ), "Stop action after second formal UI Start click", 30000);
  await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.stop"]`);
  await waitFor(async () => {
    const ui = await readProfileUiState(debugPort);
    return ui.start === true && ui.startEnabled === true && ui.stop === false && ui.status === "stopped";
  }, "Start action after formal UI Stop click", 15000);

  const stoppedStatus = await readRuntimeStatus(connection);
  const stoppedUi = await readProfileUiState(debugPort);
  expect(stoppedStatus.status === "stopped", "runtime-status must be stopped after formal Desktop UI Stop click");
  expect(stoppedUi.start === true, "formal Desktop UI must render Start after Stop");
  expect(stoppedUi.stop === false, "formal Desktop UI must hide Stop after Stop");

  await clickControl(debugPort, `[data-resource-action="fingerprint"][data-resource-id="fingerprint-1"]`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `document.querySelector('[data-view-target="fingerprints"]')?.getAttribute("aria-current") === "page"`
  ), "fingerprint resource navigation in formal Desktop UI", 10000);
  const resourceNavigation = await evaluateJson(debugPort, `({
    view: document.querySelector('[data-view-target="fingerprints"]')?.getAttribute("aria-current") === "page" ? "fingerprints" : "",
    selection: document.querySelector('[data-row-id="fingerprint-1"][aria-pressed="true"]') ? "fingerprint-1" : ""
  })`);
  expect(resourceNavigation.view === "fingerprints", "fingerprint resource action must navigate to the fingerprint view");
  expect(resourceNavigation.selection === "fingerprint-1", "fingerprint resource action must select the bound fingerprint");
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('#asset-drawer.open [data-editor-kind="fingerprint"]'))`), "bound Fingerprint resource editor", 10000);
  await clickControl(debugPort, '#asset-drawer.open [data-editor-close]');
  await waitFor(() => evaluateBoolean(debugPort, `!document.querySelector('#asset-drawer.open')`), "close bound Fingerprint editor before New Template", 10000);
  const originalFingerprint = (await readFingerprints(connection)).find(fingerprint => fingerprint.id === "fingerprint-1");

  currentStep = "resource controls";
  const fingerprintControls = await evaluateJson(debugPort, `({
    cardEdit: Boolean(document.querySelector('[data-template-list] [data-inline-action="fingerprint.edit"]')),
    cardDuplicate: Boolean(document.querySelector('[data-template-list] [data-template-duplicate]'))
  })`);
  expect(fingerprintControls.cardEdit === true, "formal Fingerprints view must expose per-card Edit controls");
  expect(fingerprintControls.cardDuplicate === true, "formal Fingerprints view must expose per-card Duplicate controls");

  await clickControl(debugPort, `[data-template-create]`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('#asset-drawer.open [data-editor-kind="fingerprint"] input[name="name"]'))`
  ), "Fingerprint New Template drawer in formal Desktop UI", 10000);
  await insertText(debugPort, '#asset-drawer.open [name="name"]', "Formal Created Fingerprint");
  if (await evaluateBoolean(debugPort, `Boolean(document.querySelector('#asset-drawer.open [name="assetName"]'))`)) {
    await insertText(debugPort, '#asset-drawer.open [name="assetName"]', "Formal Created Fingerprint");
  }
  await clickControl(debugPort, '#asset-drawer.open [data-editor-save]');
  await waitFor(async () => {
    const fingerprints = await readFingerprints(connection);
    return fingerprints.some((fingerprint) => fingerprint.name === "Formal Created Fingerprint");
  }, "Local API fingerprint create after formal UI New Template save", 10000);
  const createdFingerprints = await readFingerprints(connection);
  expect(createdFingerprints.some((fingerprint) => fingerprint.name === "Formal Created Fingerprint" && fingerprint.id !== "fingerprint-1"), "Local API must persist a separate record from formal UI Fingerprint New Template");
  expect(JSON.stringify(createdFingerprints.find(fingerprint => fingerprint.id === "fingerprint-1")) === JSON.stringify(originalFingerprint), "New Template must preserve the existing bound Fingerprint");

  await clickControl(debugPort, `[data-view-target="proxies"]`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `document.querySelector('[data-view-target="proxies"]')?.getAttribute("aria-current") === "page"`
  ), "Proxies view in formal Desktop UI", 10000);
  await clickControl(debugPort, `[data-action="proxy.create"]`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('#asset-drawer.open [data-editor-kind="proxy"] input[name="name"]'))`
  ), "Proxy Create drawer in formal Desktop UI", 10000);
  await insertText(debugPort, '#asset-drawer.open [name="name"]', "Formal Created Proxy");
  await replaceInputText(debugPort, '#asset-drawer.open [name="host"]', proxySmokeHost);
  await replaceInputText(debugPort, '#asset-drawer.open [name="port"]', proxySmokePort);
  await clickControl(debugPort, `#asset-drawer.open [data-editor-save]`);
  await waitFor(async () => {
    const proxies = await readProxies(connection);
    return proxies.some((proxy) => proxy.name === "Formal Created Proxy");
  }, "Local API proxy create after formal UI Proxy Create save", 10000);
  const createdProxy = (await readProxies(connection)).find((proxy) => proxy.name === "Formal Created Proxy");
  expect(Boolean(createdProxy?.id), "Local API must persist formal UI Proxy Create");

  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('[data-proxy-select="${createdProxy?.id}"]'))`
  ), "created proxy row in formal Desktop UI", 10000);
  await clickControl(debugPort, `[data-proxy-select="${createdProxy?.id}"]`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `document.querySelector('[data-action="proxy.batchCheck"]')?.disabled === false`
  ), "Proxy Check selected enabled in formal Desktop UI", 10000);
  await clickControl(debugPort, `[data-action="proxy.batchCheck"]`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `document.querySelector('.status-strip')?.textContent?.includes('Check selected completed')`
  ), "Proxy Check selected status in formal Desktop UI", 10000);
  const proxyBatchUi = await evaluateJson(debugPort, `({
    batchEnabled: document.querySelector('[data-action="proxy.batchCheck"]')?.disabled === false,
    directCheckDisabled: document.querySelector('[data-row-id="proxy-2"] [data-inline-action="proxy.check"]')?.disabled !== false,
    rowText: document.querySelector('[data-row-id="${createdProxy?.id}"]')?.innerText || "",
    detailText: document.querySelector('[data-view="proxies"] aside')?.innerText || ""
  })`);
  const checkedProxyReceipt = (await readProxies(connection)).find(row => row.id === createdProxy.id)?.lastCheck;
  await writeFile(join(runtimeDir, "proxy-check-evidence.json"), JSON.stringify({ validationType:"real product-path", entry:"default Electron native Check selected", lastCheck:checkedProxyReceipt ?? null }, null, 2));
  expect(proxyBatchUi.batchEnabled === true, "formal Proxies view must enable Check selected only after selecting a checkable proxy");
  expect(proxyBatchUi.directCheckDisabled === true, "formal Proxies view must not enable Check for Direct or unconfigured proxy rows");
  expect(String(proxyBatchUi.rowText).includes(proxySmokeHost), "formal Proxies view must show the checked proxy endpoint");
  if (requireProxySmokePass) {
    currentStep = "positive proxy Profile start";
    expect(String(proxyBatchUi.rowText).includes("Ready"), `formal Proxies check must pass for ${proxySmokeHost}:${proxySmokePort}`);
    expect(hasPublicIpv4(String(proxyBatchUi.detailText)), "formal Proxies detail must show observed public exit IP evidence");
  }

  let realProxyLaunchCommandLine = "";
  let realProxyBrowserProbe = undefined;
  if (!requireProxySmokePass) {
    console.log(JSON.stringify({ validationType: "unverified", networkCase: "positive", reason: "Approved proxy public-network validation requires MASKPILOT_PROXY_SMOKE_REQUIRE_PASS=1 and configured proxy host/port." }));
  }
  if (requireProxySmokePass) {
    await updateProfileProxy(connection, createdProxy.id, debugPort);
    await waitFor(async () => {
      const profile = await readProfile(connection);
      return profile?.references?.proxyId === createdProxy.id || profile?.proxyId === createdProxy.id;
    }, "Local API profile bound to created proxy", 10000);
    await clickControl(debugPort, `[data-view-target="profiles"]`);
    await clickControl(debugPort, '[data-refresh-view]');
    await waitFor(() => evaluateBoolean(
      debugPort,
      `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]'))`
    ), "formal Desktop UI Start action with created proxy binding", 10000);
    await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.start"]`);
    await waitFor(() => evaluateBoolean(
      debugPort,
      `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.stop"]'))`
    ), "Stop action after formal UI Start click with created proxy", 30000);

    const expectedCreatedProxyArg = `--proxy-server=http://${proxySmokeHost}:${proxySmokePort}`;
    await waitFor(() => {
      realProxyLaunchCommandLine = findProfileMainProcessCommandLine(profileId);
      return realProxyLaunchCommandLine.includes(expectedCreatedProxyArg);
    }, "profile Chromium launch command with created proxy argument", 10000);
    expect(realProxyLaunchCommandLine.includes(expectedCreatedProxyArg), `profile browser command line must include ${expectedCreatedProxyArg}`);
    currentStep = "positive public browser navigation";
    realProxyBrowserProbe = await probeProfileBrowserNetwork(realProxyLaunchCommandLine, "https://api.ipify.org?format=json");
    expect(realProxyBrowserProbe.httpStatus === 200 && !realProxyBrowserProbe.errorText && !realProxyBrowserProbe.blockedByProxy, "configured proxy must load the public HTTPS diagnostic document without a browser error");
    expect(hasPublicIpv4(String(realProxyBrowserProbe.bodyText)), "profile browser navigation through the created proxy must show a public exit IP");
    console.log(JSON.stringify({ validationType: "real product-path", networkCase: "positive", destination: realProxyBrowserProbe.url, httpStatus: realProxyBrowserProbe.httpStatus, browserError: false, validPublicExitIp: true }));

    await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.stop"]`);
    await waitFor(async () => {
      const status = await readRuntimeStatus(connection);
      return status.status === "stopped";
    }, "Local API stopped status after formal UI Stop click with created proxy", 15000);
    await updateProfileProxy(connection, "proxy-1", debugPort);
    await clickControl(debugPort, `[data-view-target="proxies"]`);
    await waitFor(() => evaluateBoolean(
      debugPort,
      `document.querySelector('[data-view-target="proxies"]')?.getAttribute("aria-current") === "page"`
    ), "Proxies view after created-proxy browser validation", 10000);
  }

  await clickControl(debugPort, `[data-inline-row="${createdProxy?.id}"][data-inline-action="proxy.delete"]`);
  await waitFor(async () => {
    const proxies = await readProxies(connection);
    return !proxies.some((proxy) => proxy.id === createdProxy?.id);
  }, "Local API proxy delete after formal UI row Delete", 10000);
  const deletedProxyStillVisible = await evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-row-id="${createdProxy?.id}"]'))`);
  expect(deletedProxyStillVisible === false, "formal Proxies view must remove a proxy after row Delete");

  currentStep = "all view Refresh controls";
  const refreshedViews = [];
  for (const [view, path] of [
    ["profiles", "/v1/profiles"], ["fingerprints", "/v1/fingerprints"],
    ["proxies", "/v1/proxies"], ["browserStorage", "/v1/browser-storage"],
    ["diagnostics", "/v1/diagnostics"], ["logs", "/v1/launch-logs"],
    ["audit", "/v1/audit-events"], ["settings", "/v1/runtime-settings"]
  ]) {
    await clickControl(debugPort, `[data-view-target="${view}"]`);
    await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('.view.active[data-view="${view}"]')) && !document.querySelector('.view.active .status-line-inline')`), `${view} projection ready before Refresh`, 10000);
    const before = projectionReadCounts.get(path) ?? 0;
    await clickControl(debugPort, '.view.active [data-refresh-view]');
    await waitFor(async () => (projectionReadCounts.get(path) ?? 0) > before && await evaluateBoolean(debugPort, `!document.querySelector('.view.active .status-line-inline')`), `${view} actual projection Refresh response`, 10000);
    refreshedViews.push(view);
  }

  currentStep = "unavailable runtime feedback";
  const originalRuntimeSettings = (await readRuntimeSettings(connection)).find(settings => settings.id === "runtime-settings-1");
  expect(Boolean(originalRuntimeSettings?.paths.productExecutablePath), "recovery must retain the actual configured product executable before fault setup");
  const beforeRecovery = await readProfile(connection);
  const unavailableRuntime = await fetch(`${connection.url}/v1/runtime-settings/runtime-settings-1`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "X-MaskPilot-Token": connection.token },
    body: JSON.stringify({ runtimeSettings: { paths: { productExecutablePath: join(appData, "missing-product-browser.exe") } } })
  });
  expect(unavailableRuntime.ok, "failure-path setup must save an unavailable product executable through Runtime Settings");
  await clickControl(debugPort, `[data-view-target="profiles"]`);
  await waitFor(() => evaluateBoolean(debugPort,
    `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]:not([disabled])'))`
  ), "Start action before unavailable-runtime validation", 10000);
  await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.start"]`);
  await waitFor(async () => (await readProfile(connection))?.status === "failed", "failed Profile after unavailable runtime launch", 10000);
  await waitFor(() => evaluateBoolean(debugPort,
    `Boolean(document.querySelector('[data-action-feedback="profile"][data-status="failed"]'))`
  ), "formal UI error feedback after unavailable runtime launch", 10000);

  currentStep = "failed Profile retry and Settings correction";
  await waitFor(() => evaluateBoolean(debugPort,
    `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]:not([disabled])'))`
  ), "failed Profile exposes its Core-owned retry action", 10000);
  const invalidLaunchesBeforeRetry = actionResponses.filter(response => response.path.endsWith("/launch") && response.status === 503).length;
  await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.start"]`);
  await waitFor(() => actionResponses.filter(response => response.path.endsWith("/launch") && response.status === 503).length > invalidLaunchesBeforeRetry,
    "still-invalid retry reports another actual failed launch", 10000);
  await waitFor(() => evaluateBoolean(debugPort,
    `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]:not([disabled])'))`
  ), "retry exclusion is released after another failed launch", 10000);
  expect((await readProfile(connection))?.status === "failed", "invalid retry must retain failed Profile state");

  await clickControl(debugPort, `[data-resource-action="runtimeSettings"][data-resource-id="runtime-settings-1"][data-profile-id="${profileId}"]`);
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('#asset-drawer.open [data-editor-close]'))`), "bound runtime Settings detail", 10000);
  await clickControl(debugPort, '#asset-drawer.open [data-editor-close]');
  await waitFor(() => evaluateBoolean(debugPort,
    `document.querySelector('[data-settings-form] [name="id"]')?.value === "runtime-settings-1" && !document.querySelector('#asset-drawer.open')`
  ), "bound runtime Settings form", 10000);
  await insertText(debugPort, '[data-settings-form] [name="productExecutablePath"]', originalRuntimeSettings.paths.productExecutablePath);
  await clickControl(debugPort, '[data-settings-save]');
  await waitFor(async () => (await readRuntimeSettings(connection)).find(settings => settings.id === "runtime-settings-1")?.paths.productExecutablePath === originalRuntimeSettings.paths.productExecutablePath,
    "real typed Settings correction is persisted by Save", 10000);
  await clickControl(debugPort, '[data-view-target="profiles"]');
  await waitFor(() => evaluateBoolean(debugPort,
    `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]:not([disabled])'))`
  ), "failed Profile retry after saved correction", 10000);
  await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.start"]`);
  await waitFor(async () => {
    const ui = await readProfileUiState(debugPort);
    return ui.status === "running" && ui.stopEnabled && (await readRuntimeStatus(connection)).status === "running";
  }, "corrected failed Profile becomes actually running", 30000);
  const recoveredProfile = await readProfile(connection);
  expect(recoveredProfile.createdAt === beforeRecovery.createdAt && JSON.stringify(recoveredProfile.references) === JSON.stringify(beforeRecovery.references), "recovery must preserve Profile creation and bound resources");
  expect(Boolean(findProfileMainProcessCommandLine(profileId)), "formal retry must launch the owned native Profile browser");
  const unchangedIndependentProfile = (await readProfiles(connection)).find(profile => profile.id === createdProfile.id);
  expect(JSON.stringify(unchangedIndependentProfile) === JSON.stringify(createdProfile), "recovery must not mutate the independent created Profile");
  await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.stop"]`);
  await waitFor(async () => {
    const ui = await readProfileUiState(debugPort);
    return ui.status === "stopped" && ui.startEnabled && (await readRuntimeStatus(connection)).status === "stopped";
  }, "recovered Profile stops through the same formal action", 15000);

  if (failures.length > 0) {
    fail("Desktop UI formal real profile actions smoke failed.", {
      failures,
      initialUi,
      editedProfile,
      editedUi,
      runningStatus,
      runningUi,
      launchCommandLine,
      closedStatus,
      closedUi,
      stoppedStatus,
      stoppedUi,
      resourceNavigation,
      fingerprintControls,
      createdFingerprints,
      createdProxy,
      proxyBatchUi,
      realProxyLaunchCommandLine,
      realProxyBrowserProbe,
      deletedProxyStillVisible
    });
  }

  const stopResponses = actionResponses.filter(response => response.path.endsWith("/stop"));
  expect(stopResponses.length > 0 && stopResponses.every(response => response.status === 202), "formal Stop requests must be observed and accepted, without a pending-command 400 race");
  if (failures.length > 0) fail("Formal interaction evidence is incomplete.", { failures, actionResponses });

  currentStep = "formal Desktop close and reopen";
  const beforeReopen = await readProfilePersistenceSnapshot(connection, createdProfile.id);
  const originalResourcesBeforeReopen = await readProfilePersistenceSnapshot(connection, profileId);
  const editedSeedBeforeReopen = await readProfile(connection);
  const originalDesktopPid = electron.pid;
  actionObserver.close();
  actionObserver = undefined;
  expect(closeWindowsWithUserAction(originalDesktopPid) > 0, "formal Desktop persistence must close its actual visible window through WM_CLOSE");
  await waitFor(() => electron.exitCode !== null, "normal Desktop process exit before reopen", 15000);
  expect(electron.exitCode === 0, "normal Desktop close must exit successfully");
  await rm(readyFile, { force: true });
  await rm(phaseFile, { force: true });
  electron = spawn(electronPath, [`--remote-debugging-port=${debugPort}`, "apps/desktop"], electronOptions);
  electron.stdout.on("data", chunk => { stdout += String(chunk); });
  electron.stderr.on("data", chunk => { stderr += String(chunk); });
  expect(electron.pid !== originalDesktopPid, "reopen must use a new formal Desktop process");
  await waitFor(() => existsSync(readyFile), "fresh formal Desktop readiness after reopen", 45000);
  const reopenedConnection = await readConnectionFromFormalDesktop(debugPort);
  actionObserver = await connectRenderer(debugPort);
  actionObserver.on("Network.responseReceived", event => {
    const url = new URL(event.response.url);
    if (url.origin === reopenedConnection.url && event.response.status === 200) projectionReadCounts.set(url.pathname, (projectionReadCounts.get(url.pathname) ?? 0) + 1);
  });
  await actionObserver.send("Network.enable");
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-inline-row="${createdProfile.id}"][data-inline-action="profile.edit"]'))`), "persisted created Profile in reopened Desktop", 15000);
  const afterReopen = await readProfilePersistenceSnapshot(reopenedConnection, createdProfile.id);
  expect((await requestStorageDetail(reopenedConnection, createdProfile.references.browserStorageId)).initialization?.status === "pending", "pending initial Cookies must survive normal Desktop close/reopen");
  expect(isDeepStrictEqual(beforeReopen, afterReopen), "reopened Desktop API must retain exact Profile and bound resource contents");
  expect(isDeepStrictEqual(originalResourcesBeforeReopen, await readProfilePersistenceSnapshot(reopenedConnection, profileId)), "native Settings Save and Cookie snapshot changes must survive Desktop restart");
  expect(isDeepStrictEqual(editedSeedBeforeReopen, await readProfile(reopenedConnection)), "reopen must preserve the edited seed rather than overwrite it");
  await clickControl(debugPort, `[data-inline-row="${createdProfile.id}"][data-inline-action="profile.edit"]`);
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open input[name="name"]')?.value === 'Formal Created Profile'`), "actual persisted Profile Edit after reopening", 10000);
  const reopenedFields = await evaluateJson(debugPort, `Object.fromEntries(['groupLabel','platformLabel','loginUsername','notes','startupUrl'].map(name => [name, document.querySelector('#profile-drawer.open [name="'+name+'"]')?.value]))`);
  expect(isDeepStrictEqual(reopenedFields, { ...formalAnnotations, startupUrl: configuredStartupUrl }), "all five fields must survive normal Desktop close/reopen and native Edit");

  await clickControl(debugPort, '#profile-drawer.open [data-step="cookies"]');
  expect(await evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [data-cookie="unchanged"]')?.classList.contains('active') && document.querySelector('#profile-drawer.open [name="initialCookies"]')?.disabled`), "existing Profile defaults to preserving initialization with inactive JSON input");
  await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
  await waitFor(() => evaluateBoolean(debugPort, `!document.querySelector('#profile-drawer.open')`), "unchanged initialization saved through real Profile Edit", 10000);
  currentStep = "Profile annotation edit and explicit clear after reopen";
  const initializationBeforeAnnotations = await requestStorageDetail(reopenedConnection, createdProfile.references.browserStorageId);
  await clickControl(debugPort, `[data-inline-row="${createdProfile.id}"][data-inline-action="profile.edit"]`);
  await insertText(debugPort, '#profile-drawer.open [name="groupLabel"]', "");
  await insertText(debugPort, '#profile-drawer.open [name="notes"]', editedAnnotations.notes);
  await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
  await waitFor(async () => isDeepStrictEqual((await readProfiles(reopenedConnection)).find(row => row.id === createdProfile.id)?.annotations, editedAnnotations), "partial annotation edit and clear saved through native UI", 10000);
  expect(isDeepStrictEqual(await requestStorageDetail(reopenedConnection, createdProfile.references.browserStorageId), initializationBeforeAnnotations), "annotation-only Save must preserve queued initial Cookies");
  await clickControl(debugPort, `[data-inline-row="${createdProfile.id}"][data-inline-action="profile.edit"]`);
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open form')?.getAttribute('aria-busy') === 'false'`), "edited annotation fields ready", 10000);
  expect(await evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [name="groupLabel"]').value === '' && document.querySelector('#profile-drawer.open [name="notes"]').value === ${JSON.stringify(editedAnnotations.notes)} && document.querySelector('#profile-drawer.open [name="startupUrl"]').value === ${JSON.stringify(configuredStartupUrl)}`), "cleared group and updated multiline notes reopen without changing startup");
  await clickControl(debugPort, '#profile-drawer.open [data-editor-close]');
  const reopenedUi = await evaluateJson(debugPort, `({ visibility: document.visibilityState, row: document.querySelector('[data-profile-card][data-row-id="${createdProfile.id}"]')?.innerText || '' })`);
  expect(reopenedUi.visibility === "visible" && Object.values(createdProfile.references).every(id => reopenedUi.row.includes(id)), "reopened visible Profile must show every persisted resource binding");
  const reopenedRenderer = await connectRenderer(debugPort);
  try {
    const screenshot = await reopenedRenderer.send("Page.captureScreenshot", { format: "png" });
    await writeFile(join(runtimeDir, "persisted-profile-reopened.png"), Buffer.from(screenshot.result.data, "base64"));
  } finally {
    reopenedRenderer.close();
  }
  await clickControl(debugPort, '[data-view-target="browserStorage"]');
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-cookie-set-select] option[value="${savedSnapshotId}"]'))`), "saved Cookie snapshot in reopened formal controls", 10000);
  await selectOptionWithKeys(debugPort, '[data-cookie-set-select]', savedSnapshotId);
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('#cookie-set-name')?.value === 'Formal Saved Snapshot' && document.querySelector('[data-cookie-row="0"] [name="value"]')?.value === 'formal-snapshot-value'`), "native selection reopens persisted Cookie snapshot contents", 10000);
  const otherStoragePath = `/v1/browser-storage/${createdProfile.references.browserStorageId}`;
  const otherReads = projectionReadCounts.get(otherStoragePath) ?? 0;
  await selectOptionWithKeys(debugPort, '[data-cookie-profile-select]', createdProfile.id);
  await waitFor(async () => (projectionReadCounts.get(otherStoragePath) ?? 0) > otherReads && await evaluateBoolean(debugPort, `!document.querySelector('.view.active .status-line-inline') && document.querySelector('[data-action="browserStorage.importCookies"]')?.getAttribute('data-storage-id') === ${JSON.stringify(createdProfile.references.browserStorageId)}`), "native Profile switch loads its own Storage detail", 10000);
  expect(await evaluateBoolean(debugPort, `!document.querySelector('[data-cookie-set-select] option[value="${savedSnapshotId}"]')`), "another Profile must not expose the original Profile's saved Cookie snapshot");
  const originalStorageReads = projectionReadCounts.get("/v1/browser-storage/browser-storage-1") ?? 0;
  await selectOptionWithKeys(debugPort, '[data-cookie-profile-select]', profileId);
  await waitFor(async () => (projectionReadCounts.get("/v1/browser-storage/browser-storage-1") ?? 0) > originalStorageReads && await evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-cookie-set-select] option[value="${savedSnapshotId}"]')) && !document.querySelector('.view.active .status-line-inline')`), "returning Profile receives its own authoritative Storage detail", 10000);
  await selectOptionWithKeys(debugPort, '[data-cookie-set-select]', savedSnapshotId);
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-cookie-row="0"] [name="value"]')?.value === 'formal-snapshot-value'`), "original Profile snapshot contents survive context switching", 10000);
  expect(!(await requestStorageDetail(reopenedConnection)).snapshots.some(snapshot => snapshot.id === deletedSnapshotId), "deleted snapshot must remain absent after actual Desktop restart");
  await clickControl(debugPort, '[data-view-target="profiles"]');
  const readsBeforeResourceCard = projectionReadCounts.get(otherStoragePath) ?? 0;
  await clickControl(debugPort, `[data-resource-action="browserStorage"][data-profile-id="${createdProfile.id}"][data-resource-id="${createdProfile.references.browserStorageId}"]`);
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('#asset-drawer.open [data-editor-close]'))`), "bound Storage card detail in reopened formal Desktop", 10000);
  await clickControl(debugPort, '#asset-drawer.open [data-editor-close]');
  await waitFor(async () => (projectionReadCounts.get(otherStoragePath) ?? 0) > readsBeforeResourceCard && await evaluateBoolean(debugPort, `document.querySelector('[data-cookie-profile-select]')?.value === ${JSON.stringify(createdProfile.id)} && document.querySelector('[data-action="browserStorage.importCookies"]')?.getAttribute('data-storage-id') === ${JSON.stringify(createdProfile.references.browserStorageId)} && !document.querySelector('[data-cookie-set-select] option[value="${savedSnapshotId}"]')`), "bound Storage card activates its own Profile/editor context", 10000);
  await selectOptionWithKeys(debugPort, '[data-cookie-profile-select]', profileId);
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-cookie-set-select] option[value="${savedSnapshotId}"]'))`), "original snapshot remains after resource-card navigation", 10000);
  await selectOptionWithKeys(debugPort, '[data-cookie-set-select]', savedSnapshotId);
  currentStep = "initial Cookies through formal Start/export/clear/Stop/relaunch";
  const startAndExportInitial = async expectedName => {
    await clickControl(debugPort, '[data-view-target="profiles"]');
    await clickControl(debugPort, `[data-inline-row="${createdProfile.id}"][data-inline-action="profile.start"]`);
    await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-inline-row="${createdProfile.id}"][data-inline-action="profile.stop"]:not([disabled])'))`), "initial Cookie Profile running after native Start", 30000);
    expect((await requestStorageDetail(reopenedConnection, createdProfile.references.browserStorageId)).initialization?.status === "applied", "actual launch must acknowledge its own initial batch");
    if (!startupRequestValidated) {
      expect(startupRequests[0]?.cookie === 'wizard-initial=formal-initial-value', "the first configured startup request must already include initial Cookies");
      expect((await readOwnedPageState(reopenedConnection, createdProfile.id)).url === configuredStartupUrl, "actual native page must navigate to the saved startup URL");
      await clickControl(debugPort, `[data-inline-row="${createdProfile.id}"][data-inline-action="profile.diagnose"]`);
      await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('.view.active')?.textContent.includes('startup-navigation')`), "native Diagnose shows actual startup execution evidence", 15000);
      startupRequestValidated = true;
      console.log(JSON.stringify({ validationType:"real product-path", entry:"default Electron native Start", firstConfiguredRequestCookie:true, savedStartupPageObserved:true, startupDiagnosticEvidenceVisible:true }));
    }

    await clickControl(debugPort, '[data-view-target="browserStorage"]');
    await selectOptionWithKeys(debugPort, '[data-cookie-profile-select]', createdProfile.id);
    await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-action="browserStorage.exportCookies"]')?.getAttribute('data-storage-id') === ${JSON.stringify(createdProfile.references.browserStorageId)} && document.querySelector('[data-cookie-initialization="applied"]')`), "initial Cookie owner and applied state displayed", 10000);
    const beforeExport = await evaluate(debugPort, `document.querySelector('[data-cookie-set-select]').value`);
    await openLiveCookieControls(debugPort);
    await clickControl(debugPort, '[data-action="browserStorage.exportCookies"]');
    await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-cookie-set-select]')?.value !== ${JSON.stringify(beforeExport)} && document.querySelector('[data-action-feedback="browserStorage"]')?.getAttribute('data-status') === 'ready'`), "initial Cookie live export completion", 10000);
    expect(await evaluateBoolean(debugPort, expectedName ? `document.querySelector('[data-cookie-row="0"] [name="name"]')?.value === ${JSON.stringify(expectedName)} && document.querySelector('[data-cookie-row="0"] [name="value"]')?.value === 'formal-initial-value'` : `document.querySelectorAll('[data-cookie-row]').length === 0`), "actual exported initial Cookies must match the selected mode");
  };
  const stopInitialProfile = async () => {
    await clickControl(debugPort, '[data-view-target="profiles"]');
    await clickControl(debugPort, `[data-inline-row="${createdProfile.id}"][data-inline-action="profile.stop"]`);
    await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-inline-row="${createdProfile.id}"][data-inline-action="profile.start"]:not([disabled])'))`), "initial Cookie owner stopped", 30000);
  };
  const clearInitialLiveCookies = async () => {
    await openLiveCookieControls(debugPort);
    await clickControl(debugPort, '[data-action="browserStorage.clear"]');
    await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-action-feedback="browserStorage"]')?.getAttribute('data-status') === 'ready' && !document.querySelector('[data-action="browserStorage.exportCookies"]')?.disabled`), "initial Cookie live clear completion", 10000);
  };
  const configureInitialMode = async (mode, cookies) => {
    await clickControl(debugPort, `[data-inline-row="${createdProfile.id}"][data-inline-action="profile.edit"]`);
    await clickControl(debugPort, '#profile-drawer.open [data-step="cookies"]');
    await clickControl(debugPort, `#profile-drawer.open [data-cookie="${mode}"]`);
    if (cookies) await insertText(debugPort, '#profile-drawer.open [name="initialCookies"]', JSON.stringify(cookies));
    await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
    await waitFor(() => evaluateBoolean(debugPort, `!document.querySelector('#profile-drawer.open')`), "initial Cookie mode saved through real Profile Edit", 10000);
  };
  await startAndExportInitial("wizard-initial");
  await clearInitialLiveCookies();
  await stopInitialProfile();
  await configureInitialMode("json", [{ name: "must-not-import", value: "controlled", domain: "example.test" }]);
  await clickControl(debugPort, '[data-view-target="browserStorage"]');
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-cookie-initialization="pending"]'))`), "pending initialization state is visible after saved replacement", 10000);
  await clickControl(debugPort, '[data-view-target="profiles"]');
  const beforeDiscard = await requestStorageDetail(reopenedConnection, createdProfile.references.browserStorageId);
  await clickControl(debugPort, `[data-inline-row="${createdProfile.id}"][data-inline-action="profile.edit"]`);
  await clickControl(debugPort, '#profile-drawer.open [data-step="cookies"]');
  await clickControl(debugPort, '#profile-drawer.open [data-cookie="clean"]');
  const discardDialog = await connectRenderer(debugPort);
  let discardSeen = false;
  let discardReply;
  try {
    discardDialog.on("Page.javascriptDialogOpening", () => {
      discardSeen = true;
      discardReply = discardDialog.send("Page.handleJavaScriptDialog", { accept: true });
      void discardReply.catch(() => {});
    });
    await discardDialog.send("Page.enable");
    await clickControl(debugPort, '#profile-drawer.open [data-editor-close]');
    await discardReply;
    await waitFor(() => evaluateBoolean(debugPort, `!document.querySelector('#profile-drawer.open')`), "discarded initialization-mode edit closes its real dialog", 10000);
    expect(discardSeen, "changing initialization mode must require real discard confirmation");
  } finally { discardDialog.close(); }
  expect(isDeepStrictEqual(beforeDiscard, await requestStorageDetail(reopenedConnection, createdProfile.references.browserStorageId)), "discarding mode changes must preserve the pending task");
  await configureInitialMode("clean");
  expect((await requestStorageDetail(reopenedConnection, createdProfile.references.browserStorageId)).initialization?.cookieCount === 0, "explicit no-import mode replaces pending input with an empty batch");
  await startAndExportInitial();
  await stopInitialProfile();
  await configureInitialMode("json", [{ name: "wizard-initial-edited", value: "formal-initial-value", domain: "example.test", httpOnly: true }]);
  await startAndExportInitial("wizard-initial-edited");
  await clearInitialLiveCookies();
  await stopInitialProfile();
  await startAndExportInitial();
  await stopInitialProfile();
  currentStep = "explicit startup URL clear through native Profile Edit";
  await clickControl(debugPort, `[data-inline-row="${createdProfile.id}"][data-inline-action="profile.edit"]`);
  await insertText(debugPort, '#profile-drawer.open [name="startupUrl"]', "");
  await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
  await waitFor(async () => (await readProfiles(reopenedConnection)).find(row => row.id === createdProfile.id)?.startupUrl === "", "explicit startup clear persisted", 10000);
  const requestsBeforeBlank = startupRequests.length;
  await clickControl(debugPort, `[data-inline-row="${createdProfile.id}"][data-inline-action="profile.start"]`);
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-inline-row="${createdProfile.id}"][data-inline-action="profile.stop"]'))`), "Profile running after startup clear", 30000);
  expect((await readOwnedPageState(reopenedConnection, createdProfile.id)).url === 'about:blank' && startupRequests.length === requestsBeforeBlank, "native startup clear must restore blank without requesting the previous site");
  await stopInitialProfile();
  if (failures.length > 0) fail("Formal Desktop persistence evidence is incomplete.", { failures });
  await writeFile(join(runtimeDir, "interaction-evidence.json"), JSON.stringify({
    validationType: "real product-path",
    entry: "apps/desktop",
    renderingEvidence,
    interactiveFrame,
    nativePointerReceipts,
    actionResponses,
    actualWindowClose: windowCloseUiState,
    profileResourceCommands: { boundDeleteRejected: true, bindingRouteCommitsProfile: true, currentPickerSelectionRetained: true, nativeDirectSelectionPersists: true, nativeResourceSelectionPersists: true, metadataPatchOnlyChanges: true, activeBindingsImmutable: true, nativeRunningNameSaveRetainsBrowser: true, realDelayedSaveAndDuplicateClick: true, resourceOptionFaultAndNativeRetry: true, pendingCloseCancelledThenConfirmed: true, staleSaveRetainsNewerDraft: true, actualRejectedSaveSettlesWithoutDefocusingNewDraft: true },
    profileAccountFields: { actualTypedCreate:true, unicodeAndMultiline:true, invalidAnnotationNoResources:true, invalidStartupUrlNoResources:true, ownerFieldFeedbackAndFocus:true, normalDesktopReopen:true, partialEditAndExplicitGroupClear:true, annotationEditPreservesInitialization:true, runningStartupDisabled:true, firstConfiguredRequestInitialCookie:true, savedPageUrlObserved:true, startupDiagnosticsVisible:true, explicitStartupClearRestoresBlank:true },
    profileEdit: true,
    cookieSnapshotMetadataRename,
    cookieTransferFormats,
    realisticProfileCreateAndFocus: true,
    liveCookiesAndStoppedFeedback: true,
    cookieEditorFocusAndCompletedRefreshPreserved: true,
    refreshedViews,
    desktopCreateCloseReopen: { normalWindowClose: true, distinctDesktopProcess: true, exactBoundResourcesRetained: true, editedSeedRetained: true, visibleBindings: true, editOpenedThroughNativeClick: true },
    snapshotCrudAndSettingsReopen: { actualCreateRenameSaveDelete: true, invalidSavePreservesInputAndArchives: true, savedSnapshotReopenedByNativeSelection: true, deletedSnapshotRemainsAbsent: true, settingsSavePersists: true, wizardQuickProxyCreatedAndBound: true, profileProxySelectedThroughNativeUi: requireProxySmokePass },
    selectedProfileCookieProjectionIsolation: true,
    initialCookieWizard: { invalidJsonCreatesNoResources: true, invalidBatchCreatesNoResources: true, invalidQuickProxyCreatesNoResources: true, inputSurvivesStepAndModeChanges: true, pendingSurvivesNormalDesktopReopen: true, unchangedEditPreservesIntent: true, discardedModePreservesPending: true, explicitCleanModeApplied: true, visibleInitializationState: true, stoppedProfileEditApplied: true, nativeLaunchAppliesOnlyOwner: true, clearAndRelaunchDoesNotReplay: true },
    storageResourceCardContextIsolation: true,
    resourceNavigationAndFingerprintCreate: true,
    proxyControlsAndNegativeNetwork: true,
    unavailableRuntimeFeedback: true,
    failedRetryAndTypedSettingsRecovery: {
      invalidRetries: actionResponses.filter(response => response.path.endsWith("/launch") && response.status === 503).length,
      savedThroughSettingsUi: true,
      runtimeStates: ["failed", "running", "stopped"],
      originalReferencesPreserved: true,
      independentProfilePreserved: true
    }
  }, null, 2));
  console.log("MASKPILOT_DESKTOP_REAL_ACTIONS_SMOKE_OK");
} catch (error) {
  let failureCaptureError;
  try {
    await readProfileUiState(debugPort);
    const failureRenderer = await connectRenderer(debugPort);
    try {
      const screenshot = await failureRenderer.send("Page.captureScreenshot", { format: "png" });
      await writeFile(join(runtimeDir, "failure.png"), Buffer.from(screenshot.result.data, "base64"));
    } finally { failureRenderer.close(); }
  } catch (captureError) { failureCaptureError = captureError instanceof Error ? captureError.message : String(captureError); }
  try {
    cookieUiAtFailure = await evaluateJson(debugPort, `({
      profile: document.querySelector('[data-cookie-profile-select]')?.value,
      snapshot: document.querySelector('[data-cookie-set-select]')?.value,
      feedbackStatus: document.querySelector('[data-action-feedback="browserStorage"]')?.getAttribute('data-status'),
      bufferLength: document.querySelector('#cookie-buffer')?.value.length,
      rows: document.querySelectorAll('[data-cookie-row]').length,
      activeControl: document.activeElement?.getAttribute('name'),
      importDisabled: document.querySelector('[data-action="browserStorage.importCookies"]')?.disabled
    })`);
  } catch {}
  await writeFile(join(runtimeDir, "failure.json"), JSON.stringify({ currentStep, message: error instanceof Error ? error.message : String(error), stack: error instanceof Error ? error.stack : undefined, latestProfileUi, cookieUiAtFailure, nativePointerReceipts, failureCaptureError }, null, 2));
  fail(error instanceof Error ? error.message : String(error), { stack: error instanceof Error ? error.stack : undefined, failureCaptureError });
} finally {
  clearTimeout(watchdog);
  actionObserver?.close();
  stopProcessTree(electron);
  await new Promise(resolve => startupServer.close(resolve));
}

function expect(condition, message) {
  if (!condition) failures.push(message);
}

function hasPublicIpv4(text) {
  const matches = String(text).match(/\b(?:\d{1,3}\.){3}\d{1,3}\b/gu) || [];
  return matches.some((value) => {
    const parts = value.split(".").map((part) => Number(part));
    if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return false;
    const [a, b] = parts;
    if (a === 10 || a === 127 || a === 0 || a >= 224) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 169 && b === 254) return false;
    return true;
  });
}

async function readConnectionFromFormalDesktop(debugPort) {
  return evaluateJson(debugPort, "window.maskPilotDesktop?.getConnection?.()");
}

async function readProfileUiState(debugPort) {
  latestProfileUi = await evaluateJson(debugPort, `({
    start: Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]')),
    stop: Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.stop"]')),
    startEnabled: document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]')?.disabled === false,
    stopEnabled: document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.stop"]')?.disabled === false,
    status: document.querySelector('[data-profile-card][data-row-id="${profileId}"] .profile-state [data-status]')?.getAttribute("data-status"),
    statusText: document.querySelector('[data-profile-card][data-row-id="${profileId}"] .profile-state [data-status]')?.textContent.trim(),
    row: document.querySelector('[data-row-id="${profileId}"]')?.innerText || "",
    activeControl: { tag: document.activeElement?.tagName, name: document.activeElement?.getAttribute("name") },
    editorOpen: Boolean(document.querySelector('.drawer.open, [data-editor-kind].open')),
    feedback: document.querySelector('[data-action-feedback="profile"]')?.textContent.trim()
  })`);
  return latestProfileUi;
}

async function openLiveCookieControls(debugPort) {
  if (!await evaluateBoolean(debugPort, `document.querySelector('[data-cookie-runtime]')?.open === true`)) {
    await clickControl(debugPort, '[data-cookie-runtime] > summary');
  }
}

async function requestLiveCookies(connection, action, body) {
  const response = await fetch(`${connection.url}/v1/browser-storage/browser-storage-1/${action}`, {
    method: "POST",
    headers: { "X-MaskPilot-Token": connection.token, "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  if (!response.ok) throw new Error(`Formal Cookie verification request returned HTTP ${response.status}.`);
  return response.json();
}

async function requestStorageDetail(connection, storageId = "browser-storage-1") {
  const response = await fetch(`${connection.url}/v1/browser-storage/${encodeURIComponent(storageId)}`, { headers: { "X-MaskPilot-Token": connection.token } });
  if (!response.ok) throw new Error(`Formal storage verification request returned HTTP ${response.status}.`);
  return (await response.json()).browserStorage;
}

async function readOwnedPageState(connection, id) {
  const response = await fetch(`${connection.url}/v1/profiles/${encodeURIComponent(id)}/browser-control`, { method:"POST", headers:{"content-type":"application/json","x-maskpilot-token":connection.token}, body:JSON.stringify({action:"pageState"}) });
  if (response.status !== 200) throw new Error(`Owned startup observation returned HTTP ${response.status}.`);
  return (await response.json()).pageState;
}

async function readRuntimeStatus(connection) {
  const response = await fetch(`${connection.url}/v1/profiles/${profileId}/runtime-status`, {
    headers: { "X-MaskPilot-Token": connection.token }
  });

  return response.json();
}

async function readProfile(connection) {
  const profiles = await readProfiles(connection);
  return profiles.find((profile) => profile.id === profileId);
}

async function readProfiles(connection) {
  const response = await fetch(`${connection.url}/v1/profiles`, {
    headers: { "X-MaskPilot-Token": connection.token }
  });
  const payload = await response.json();
  return payload.profiles ?? payload.items ?? [];
}

async function readFingerprints(connection) {
  const response = await fetch(`${connection.url}/v1/fingerprints`, {
    headers: { "X-MaskPilot-Token": connection.token }
  });
  const payload = await response.json();
  return payload.fingerprints ?? payload.items ?? [];
}

async function readProxies(connection) {
  const response = await fetch(`${connection.url}/v1/proxies`, {
    headers: { "X-MaskPilot-Token": connection.token }
  });
  const payload = await response.json();
  return payload.proxies ?? payload.items ?? [];
}

async function readRuntimeSettings(connection) {
  const response = await fetch(`${connection.url}/v1/runtime-settings`, {
    headers: { "X-MaskPilot-Token": connection.token }
  });
  if (!response.ok) throw new Error(`Runtime Settings read failed: ${response.status}`);
  const payload = await response.json();
  return payload.runtimeSettings ?? payload.items ?? [];
}

async function readProfilePersistenceSnapshot(connection, targetProfileId) {
  const profile = (await readProfiles(connection)).find(row => row.id === targetProfileId);
  if (!profile) throw new Error("Persisted Profile is missing.");
  const [fingerprints, proxies, settings, storageResponse] = await Promise.all([
    readFingerprints(connection), readProxies(connection), readRuntimeSettings(connection),
    fetch(`${connection.url}/v1/browser-storage/${encodeURIComponent(profile.references.browserStorageId)}`, { headers: { "X-MaskPilot-Token": connection.token } })
  ]);
  if (!storageResponse.ok) throw new Error(`Persisted Browser Storage read failed: ${storageResponse.status}`);
  const resources = {
    profile,
    fingerprint: fingerprints.find(row => row.id === profile.references.fingerprintId),
    proxy: proxies.find(row => row.id === profile.references.proxyId),
    runtimeSettings: settings.find(row => row.id === profile.references.runtimeSettingsId),
    browserStorage: (await storageResponse.json()).browserStorage
  };
  if (Object.values(resources).some(value => !value)) throw new Error("A bound persisted resource is missing.");
  return resources;
}

async function updateProfileProxy(connection, proxyId, port) {
  await clickControl(port, '[data-view-target="profiles"]');
  await clickControl(port, `[data-inline-row="${profileId}"][data-inline-action="profile.edit"]`);
  await waitFor(() => evaluateBoolean(port, `Boolean(document.querySelector('#profile-drawer.open [data-step="proxy"]'))`), "Profile Edit proxy step", 10000);
  await clickControl(port, '#profile-drawer.open [data-step="proxy"]');
  await selectOptionWithKeys(port, '#profile-drawer.open select[name="proxyId"]', proxyId);
  await clickControl(port, '#profile-drawer.open [data-editor-save]');
  await waitFor(async () => (await readProfile(connection))?.references.proxyId === proxyId, "native Profile proxy selection Save", 10000);
}

function closeProfileWindowWithUserAction(targetProfileId) {
  if (!/^win/u.test(process.platform)) {
    throw new Error("User-window close smoke currently requires Windows WM_CLOSE support.");
  }

  const pid = findProfileMainProcessId(targetProfileId);
  if (!pid) return 0;

  return closeWindowsWithUserAction(pid);
}

function findProfileMainProcessId(targetProfileId) {
  const processInfo = findProfileMainProcess(targetProfileId);
  return processInfo?.processId ?? "";
}

function findProfileMainProcessCommandLine(targetProfileId) {
  const processInfo = findProfileMainProcess(targetProfileId);
  return processInfo?.commandLine ?? "";
}

function findProfileMainProcess(targetProfileId) {
  const profileDirectory = resolve(appData, "profiles").replaceAll("'", "''");
  const command = [
    "$p = Get-CimInstance Win32_Process | Where-Object {",
    "$_.Name -eq 'chrome.exe'",
    `-and $_.CommandLine -like '*--maskpilot-profile-id=${targetProfileId}*'`,
    `-and $_.CommandLine.Contains('${profileDirectory}')`,
    "-and $_.CommandLine -notlike '*--type=*'",
    "} | Select-Object -First 1;",
    "if ($p) { [Console]::Out.WriteLine(($p.ProcessId.ToString() + \"`t\" + $p.CommandLine)) }"
  ].join(" ");
  const result = spawnSync("powershell", ["-NoProfile", "-Command", command], {
    encoding: "utf8",
    windowsHide: true
  });

  const line = result.stdout.trim();
  if (!line) return undefined;
  const [processId, ...commandLineParts] = line.split("\t");
  return { processId, commandLine: commandLineParts.join("\t") };
}

async function probeProfileBrowserNetwork(commandLine, url) {
  const cdpPort = extractChromiumDebugPort(commandLine);
  const cdp = await connectProfileBrowserPage(cdpPort);
  try {
    await cdp.send("Page.bringToFront");
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    const navigation = await cdp.send("Page.navigate", { url });
    let observed;
    const deadline = Date.now() + 15000;
    do {
      const bodyResult = await cdp.send("Runtime.evaluate", {
        expression: 'JSON.stringify({ bodyText: document.querySelector("pre")?.textContent ?? document.body?.innerText ?? "", url: location.href, readyState: document.readyState, httpStatus: performance.getEntriesByType("navigation")[0]?.responseStatus })',
        awaitPromise: true,
        returnByValue: true
      });
      observed = JSON.parse(bodyResult.result?.result?.value ?? bodyResult.result?.value ?? "{}");
      if (observed.readyState === "complete" && (observed.httpStatus || /ERR_|No Internet/iu.test(observed.bodyText))) break;
      await delay(250);
    } while (Date.now() < deadline);
    const bodyText = observed.bodyText ?? "";
    const errorText = navigation.result?.errorText ?? "";
    const evidence = {
      cdpPort,
      errorText,
      bodyText: String(bodyText).slice(0, 500),
      httpStatus: observed.httpStatus,
      readyState: observed.readyState,
      url: observed.url,
      blockedByProxy: /ERR_PROXY|PROXY_CONNECTION|proxy/i.test(errorText + "\n" + bodyText)
    };
    await writeFile(join(runtimeDir, "browser-network.json"), JSON.stringify(evidence, null, 2));
    const screenshot = await cdp.send("Page.captureScreenshot", { format: "png", fromSurface: false });
    await writeFile(join(runtimeDir, "browser-network.png"), Buffer.from(screenshot.result.data, "base64"));
    return evidence;
  } finally {
    cdp.close();
  }
}

function extractChromiumDebugPort(commandLine) {
  const match = String(commandLine).match(/--remote-debugging-port=(\d+)/u);
  if (!match) {
    throw new Error(`Profile browser command line does not include a remote debugging port: ${commandLine}`);
  }

  return Number(match[1]);
}

async function connectProfileBrowserPage(cdpPort) {
  await waitFor(async () => {
    try {
      const pages = await fetch(`http://127.0.0.1:${cdpPort}/json/list`, { signal: AbortSignal.timeout(5000) }).then((response) => response.json());
      return pages.some((page) => page.type === "page" && page.webSocketDebuggerUrl);
    } catch {
      return false;
    }
  }, "profile browser DevTools page target", 10000);

  const pages = await fetch(`http://127.0.0.1:${cdpPort}/json/list`, { signal: AbortSignal.timeout(5000) }).then((response) => response.json());
  const page = pages.find((entry) => entry.type === "page" && entry.webSocketDebuggerUrl);
  if (!page?.webSocketDebuggerUrl) {
    throw new Error("Profile browser DevTools page target was not found.");
  }

  return connectCdpWebSocket(page.webSocketDebuggerUrl);
}

async function waitFor(predicate, label, limitMs) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < limitMs) {
    if (await predicate()) return;
    if (electron.exitCode !== null) {
      fail(`desktop:electron exited while waiting for ${label}. exitCode=${electron.exitCode}`);
    }

    await delay(250);
  }

  throw new Error(`Timed out waiting for ${label}.`);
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

async function getAvailablePort() {
  return new Promise((resolvePort, rejectPort) => {
    const server = createServer();
    server.on("error", rejectPort);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : undefined;
      server.close((error) => {
        if (error) {
          rejectPort(error);
          return;
        }

        if (!port) {
          rejectPort(new Error("Could not allocate an Electron debugging port."));
          return;
        }

        resolvePort(port);
      });
    });
  });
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

function fail(message, data = {}) {
  stopProcessTree(electron);
  process.stderr.write([
    message,
    "",
    "Diagnostics:",
    JSON.stringify({
      ...data,
      windowCloseUiState,
      latestProfileUi,
      cookieUiAtFailure,
      rendererErrors,
      actionResponses,
      currentStep,
      readyFile: readJsonFileIfPresent(readyFile),
      phaseFile: readJsonFileIfPresent(phaseFile),
      stdout: stdout.trim(),
      stderr: stderr.trim()
    }, null, 2)
  ].join("\n"));
  process.exit(1);
}

function readJsonFileIfPresent(path) {
  if (!existsSync(path)) return undefined;

  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return readFileSync(path, "utf8");
  }
}
