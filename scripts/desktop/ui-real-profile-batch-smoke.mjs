import { artifactDirectory } from "../artifacts/paths.mjs";
import "../artifacts/environment.mjs";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { createNativeDesktopControls, closeWindowsWithUserAction } from "./native-desktop-controls.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const runtimeDir = resolve(artifactDirectory("tests"), "desktop-real-profile-batch-smoke");
assert.equal(dirname(runtimeDir), resolve(artifactDirectory("tests")));
assert.equal(process.platform, "win32", "Formal normal window close currently requires Windows WM_CLOSE.");
const preflight = spawnSync(process.execPath, ["scripts/desktop/verify-electron.mjs"], { cwd: repoRoot, encoding: "utf8", windowsHide: true });
assert.equal(preflight.status, 0, preflight.stderr || preflight.stdout);
await rm(runtimeDir, { recursive: true, force: true });
await mkdir(runtimeDir, { recursive: true });
const debugPort = await availablePort();
const appData = join(runtimeDir, "app-data");
const readyFile = join(runtimeDir, "desktop-ready.json");
const electronRoot = join(repoRoot, "node_modules", "electron");
const electronName = readFileSync(join(electronRoot, "path.txt"), "utf8").trim();
const electronPath = join(process.env.ELECTRON_OVERRIDE_DIST_PATH || join(electronRoot, "dist"), electronName);
const { clickControl, clickDisabledControl, insertText, evaluateJson, evaluateBoolean, connectRenderer, withRequestGate } = createNativeDesktopControls({ waitFor });
const ids = ["profile-1", "batch-failure", "batch-last"];
const goodIds = ["profile-1", "batch-last"];
let electron, connection, observer, stdout = "", stderr = "", step = "bootstrap";
let profileReadResponses = 0;
let profileReadRequests = 0;
const requestIds = new Map(), requests = [], rendererErrors = [], evidence = {};
const nativePointerReceipts = [];
const nativePointerEvents = [];
const watchdog = setTimeout(() => {
  process.stderr.write(`Formal batch deadline exceeded at ${step}.\n`);
  teardown();
  process.exit(1);
}, 600000);

try {
  await startDesktop();
  for (const id of ids.slice(1)) {
    const created = await request("/v1/profiles", "POST", { profile: {
      id, name: id, fingerprintId: "fingerprint-1", proxyId: "proxy-1",
      browserStorageId: `${id}-storage`, runtimeSettingsId: `${id}-settings`
    } });
    assert.equal(created.status, 201);
  }
  assert.equal((await request("/v1/runtime-settings/batch-failure-settings", "PATCH", {
    runtimeSettings: { paths: { productExecutablePath: join(appData, "missing-product-browser.exe") } }
  })).status, 200);
  await clickControl(debugPort, ".view.active [data-refresh-view]");
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelectorAll('[data-profile-select]').length === 3`), "three real Profile rows", 10000);

  step = "native pointer observation failure releases input and preserves its cause";
  const observationFailure = new Error("Controlled native pointer observation failure");
  const beforeObservationCommands = requests.length;
  await assert.rejects(clickControl(debugPort, '[data-profile-select="profile-1"]', async () => {
    assert.equal(await evaluateBoolean(debugPort, `document.querySelector('[data-profile-select="profile-1"]').checked`), false);
    throw observationFailure;
  }), error => error === observationFailure);
  assert.equal(await evaluateBoolean(debugPort, `document.querySelector('[data-profile-select="profile-1"]').checked`), true,
    "Native release completes the original checkbox activation even when its observer fails; no rollback is claimed.");
  assert.equal(requests.length, beforeObservationCommands, "Selection cannot issue a runtime command.");
  await selectProfiles([]);
  evidence.pointerObservationFailureReleasesInputAndPreservesCause = true;

  step = "captured mixed batch, duplicate native click and newer draft";
  await selectProfiles(ids);
  const firstLaunch = `${connection.url}/v1/profiles/profile-1/launch`;
  await withNetworkGate([{ urlPattern: firstLaunch, requestStage: "Request" }], async gate => {
    let held, deliveries = 0;
    gate.handle(event => { held = event; deliveries++; });
    await clickControl(debugPort, '[data-action="profile.batchStart"]');
    await waitFor(() => Boolean(held), "actual launch held before backend delivery", 10000);
    assert.equal(await evaluateBoolean(debugPort, `document.querySelector('[data-action="profile.batchStart"]').disabled && document.querySelector('[data-action="profile.batchStop"]').disabled && document.querySelector('[data-action="profile.batchDiagnose"]').disabled`), true);
    assert.equal(await evaluateBoolean(debugPort, `document.querySelector('.view.active [data-refresh-view]').disabled`), true);
    const readsBeforeDuplicate = profileReadRequests;
    nativePointerReceipts.push(await clickDisabledControl(debugPort, '.view.active [data-refresh-view]'));
    await delay(1300);
    assert.equal(profileReadRequests, readsBeforeDuplicate, "disabled native Refresh and the timer cannot supersede the command's final read");
    nativePointerReceipts.push(await clickDisabledControl(debugPort, '[data-action="profile.batchStart"]'));
    await clickControl(debugPort, '[data-profile-select="batch-last"]');
    await clickControl(debugPort, '[data-action="profile.create"]');
    await insertText(debugPort, '#profile-drawer.open [name="name"]', "Newer batch draft");
    await gate.continue(held);
    await waitFor(async () => {
      const rows = await profiles();
      return goodIds.every(id => rows.find(row => row.id === id)?.status === "running") && rows.find(row => row.id === "batch-failure")?.status === "failed";
    }, "captured earlier and later targets settle independently", 60000);
    assert.equal(deliveries, 1, "duplicate native pointer input must not duplicate the held request");
    assert.equal(await evaluateBoolean(debugPort, `document.querySelector('#profile-drawer.open [name="name"]')?.value === 'Newer batch draft' && document.activeElement === document.querySelector('#profile-drawer.open [name="name"]')`), true);
    await discardDraft();
  });
  await settledResults({ "profile-1": "succeeded", "batch-failure": "failed", "batch-last": "succeeded" });
  for (const id of goodIds) assert.equal(await evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-inline-row="${id}"][data-inline-action="profile.stop"]:not(:disabled)'))`), true);
  evidence.capturedTargetsDuplicateGuardAndDraft = true;
  evidence.middleFailureRetainsPriorAndLaterSuccess = true;

  step = "positive batch Stop and empty selection";
  await selectProfiles(goodIds);
  await runBatch("profile.batchStop", { "profile-1": "succeeded", "batch-last": "succeeded" });
  const stoppedRows = await profiles();
  assert.equal(goodIds.every(id => stoppedRows.find(row => row.id === id)?.status === "stopped"), true);
  await selectProfiles([]);
  assert.equal(await evaluateBoolean(debugPort, `["profile.batchStart","profile.batchStop","profile.batchDiagnose"].every(id=>document.querySelector('[data-action="'+id+'"]')?.disabled)`), true);
  evidence.positiveStopAndEmptySelection = true;

  step = "uncertain first request, later native Start and mixed eligibility Stop";
  await selectProfiles(["batch-failure", "batch-last"]);
  await withNetworkGate([{ urlPattern: `${connection.url}/v1/profiles/batch-failure/launch`, requestStage: "Request" }], async gate => {
    gate.handle(event => gate.fail(event));
    await runBatch("profile.batchStart", { "batch-failure": "uncertain", "batch-last": "succeeded" });
  });
  assert.equal((await profiles()).find(row => row.id === "batch-last")?.status, "running");
  await runBatch("profile.batchStop", { "batch-failure": "skipped", "batch-last": "succeeded" });
  evidence.transportUncertaintyAndMixedEligibility = true;

  step = "partial Diagnose keeps actual successful report";
  await withNetworkGate([{ urlPattern: `${connection.url}/v1/profiles/batch-failure/diagnostics`, requestStage: "Request" }], async gate => {
    gate.handle(event => gate.fail(event));
    await runBatch("profile.batchDiagnose", { "batch-failure": "uncertain", "batch-last": "succeeded" });
  });
  assert.equal(await evaluateBoolean(debugPort, `document.querySelector('.view.active')?.dataset.view === 'profiles'`), true);
  const partialReports = await reports("batch-last");
  assert.ok(partialReports.length);
  await clickControl(debugPort, '[data-view-target="diagnostics"]');
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('.view.active [data-row-id="${partialReports.at(-1).reportId}"]'))`), "actual successful partial-batch report row", 10000);
  await clickControl(debugPort, `.view.active [data-row-id="${partialReports.at(-1).reportId}"]`);
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('.view.active')?.textContent.includes(${JSON.stringify(partialReports.at(-1).reportId)})`), "successful actual partial-batch report accessible through native navigation", 10000);
  evidence.partialDiagnosePreservesSuccessfulReport = true;

  step = "pending Diagnose retains a newer view";
  await clickControl(debugPort, '[data-view-target="profiles"]');
  await selectProfiles(goodIds);
  await withNetworkGate([{ urlPattern: `${connection.url}/v1/profiles/profile-1/diagnostics`, requestStage: "Request" }], async gate => {
    let held;
    gate.handle(event => { held = event; });
    await clickControl(debugPort, '[data-action="profile.batchDiagnose"]');
    await waitFor(() => Boolean(held), "actual Diagnose held before native navigation", 10000);
    await clickControl(debugPort, '[data-view-target="proxies"]');
    await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('.view.active')?.dataset.view === 'proxies' && !document.querySelector('.view.active .status-line-inline')`), "newer Proxies view loaded", 10000);
    const beforeRefresh = profileReadResponses;
    const beforeResults = requests.filter(row => row.path.endsWith('/diagnostics') && row.status === 202).length;
    await gate.continue(held);
    await waitFor(() => profileReadResponses > beforeRefresh && requests.filter(row => row.path.endsWith('/diagnostics') && row.status === 202).length === beforeResults + 2, "background Diagnose and originating Profile refresh completed", 30000);
    await delay(250);
    assert.equal(await evaluateBoolean(debugPort, `document.querySelector('.view.active')?.dataset.view === 'proxies'`), true);
  });
  evidence.newerViewRetainedAfterDiagnose = true;

  step = "all-positive native Start and Diagnose";
  await clickControl(debugPort, '[data-view-target="profiles"]');
  await selectProfiles(goodIds);
  await runBatch("profile.batchStart", { "profile-1": "succeeded", "batch-last": "succeeded" });
  for (const id of goodIds) {
    const page = await request(`/v1/profiles/${id}/browser-control`, "POST", { action: "pageState" });
    assert.equal(page.status, 200);
    assert.equal(page.body.pageState.url, "about:blank");
  }
  const beforeDiagnoseCounts = await Promise.all(goodIds.map(async id => (await reports(id)).length));
  nativePointerReceipts.push(await clickControl(debugPort, '[data-action="profile.batchDiagnose"]'));
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('.view.active')?.dataset.view === 'diagnostics' && document.querySelector('.view.active')?.textContent.includes('batch-last') && document.querySelector('.view.active')?.textContent.includes('profile-1')`), "both actual successful Diagnose results", 30000);
  for (const [index, id] of goodIds.entries()) assert.ok((await reports(id)).length > beforeDiagnoseCounts[index]);
  evidence.twoOwnedBrowsersAndPositiveDiagnose = true;

  step = "automatic Profile read preserves native press and Diagnose activation";
  await clickControl(debugPort, '[data-view-target="profiles"]'); await selectProfiles(goodIds);
  const beforeRacingReports = await Promise.all(goodIds.map(async id => (await reports(id)).length));
  await withNetworkGate([{ urlPattern: `${connection.url}/v1/profiles`, requestStage: "Response" }], async gate => {
    let held;
    gate.handle(event => { if (event.request.method === "GET" && !held) held = event; else gate.continue(event); });
    await waitFor(() => held, "actual automatic Profile response", 10000); assert.equal(held.responseStatusCode, 200);
    let originalNodeRetained;
    const receipt = await clickControl(debugPort, '[data-action="profile.batchDiagnose"]', async pressed => {
      await gate.continue(held); await gate.waitForResponse(held, 200);
      const cdp = await connectRenderer(debugPort);
      try { await cdp.send("Runtime.evaluate", { expression: "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))", awaitPromise: true }); }
      finally { cdp.close(); }
      originalNodeRetained = await pressed.isOriginalTargetConnected();
      assert.equal(originalNodeRetained, true, "Actual response completion must not replace the pressed control before native release.");
    });
    nativePointerReceipts.push({ ...receipt, originalNodeRetained });
  });
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('.view.active')?.dataset.view === 'diagnostics' && document.querySelector('.view.active')?.textContent.includes('batch-last') && document.querySelector('.view.active')?.textContent.includes('profile-1')`), "both actual Diagnose receipts after controlled native release", 30000);
  for (const [index, id] of goodIds.entries()) assert.ok((await reports(id)).length > beforeRacingReports[index]);
  evidence.automaticReadPreservesNativePressAndDiagnose = true;

  step = "failed final refresh keeps records, disables stale actions and retries";
  await clickControl(debugPort, '[data-view-target="profiles"]');
  await selectProfiles(goodIds);
  await withNetworkGate([
    { urlPattern: `${connection.url}/v1/profiles/profile-1/stop`, requestStage: "Request" },
    { urlPattern: `${connection.url}/v1/profiles`, requestStage: "Request" }
  ], async gate => {
    let held;
    gate.handle(event => event.request.method === "GET" ? gate.fail(event) : (held = event));
    await clickControl(debugPort, '[data-action="profile.batchStop"]');
    await waitFor(() => Boolean(held), "real Stop held while projection becomes unavailable", 10000);
    await gate.continue(held);
    await settledResults({ "profile-1": "succeeded", "batch-last": "succeeded" });
    assert.equal(await evaluateBoolean(debugPort, `document.querySelectorAll('[data-profile-card]').length === 3 && document.querySelector('[data-action="profile.batchStart"]')?.disabled && document.querySelector('.status-strip')?.textContent.includes('Refresh before another action')`), true);
  });
  await clickControl(debugPort, ".view.active [data-refresh-view]");
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-action="profile.batchStart"]')?.disabled === false`), "native Refresh restores actual valid actions", 10000);
  const refreshedRows = await profiles();
  assert.equal(goodIds.every(id => refreshedRows.find(row => row.id === id)?.status === "stopped"), true);
  evidence.unavailableRefreshPreservesRowsAndRecovers = true;

  step = "normal stopped-Profile Desktop close and reopen";
  const before = (await profiles()).map(({ id, status, references }) => ({ id, status, references }));
  const reportIds = (await reports("batch-last")).map(row => row.reportId).sort();
  const firstPid = electron.pid;
  nativePointerEvents.push(...await evaluateJson(debugPort, "window.maskPilotBatchPointerEvidence || []"));
  assert.ok(closeWindowsWithUserAction(firstPid) > 0);
  await waitFor(() => electron.exitCode !== null, "normal Desktop exit", 15000, false);
  assert.equal(electron.exitCode, 0);
  observer.close();
  await startDesktop();
  assert.notEqual(electron.pid, firstPid);
  assert.deepEqual((await profiles()).map(({ id, status, references }) => ({ id, status, references })), before);
  assert.deepEqual((await reports("batch-last")).map(row => row.reportId).sort(), reportIds);
  evidence.normalStoppedDesktopReopen = true;
  assert.deepEqual(rendererErrors, []);
  await writeFile(join(runtimeDir, "interaction-evidence.json"), JSON.stringify({ validationType: "real product-path", entry: "default visible Electron native Profile batch controls", evidence, nativePointerReceipts, nativePointerEvents, requests, rendererErrors, runningDesktopCloseProven: false, transportFaultSetup: "actual held/failed renderer requests; no fabricated server responses", finalProfiles: before }, null, 2));
  console.log("MASKPILOT_DESKTOP_PROFILE_BATCH_SMOKE_OK");
} catch (error) {
  let observedState;
  try {
    observedState = await evaluateJson(debugPort, `({
      view: document.querySelector('.view.active')?.dataset.view,
      selected: [...document.querySelectorAll('[data-profile-select]:checked')].map(row=>row.dataset.profileSelect),
      pending: document.querySelector('[data-profile-action-results]')?.getAttribute('aria-busy'),
      actions: [...document.querySelectorAll('[data-action^="profile.batch"]')].map(button=>({action:button.dataset.action,disabled:button.disabled})),
      results: [...document.querySelectorAll('[data-profile-action-result]')].map(row=>({id:row.dataset.profileActionResult,status:row.dataset.result})),
      pointerEvents: window.maskPilotBatchPointerEvidence
    })`);
    const image = await observer.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false });
    await writeFile(join(runtimeDir, "failure.png"), Buffer.from(image.result.data, "base64"));
  } catch (observationError) { observedState = { unavailable: observationError.name }; }
  await writeFile(join(runtimeDir, "failure.json"), JSON.stringify({ step, message: error.message, stack: error.stack, requests, nativePointerReceipts, observedState, rendererErrors, stdout, stderr }, null, 2));
  throw error;
} finally {
  clearTimeout(watchdog);
  observer?.close();
  teardown();
}

async function runBatch(actionId, expected) {
  await clickControl(debugPort, `[data-action="${actionId}"]`);
  await settledResults(expected);
}

async function settledResults(expected) {
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-profile-action-results]')?.getAttribute('aria-busy') === 'false' && Object.entries(${JSON.stringify(expected)}).every(([id,status])=>document.querySelector('[data-profile-action-result="'+id+'"]')?.dataset.result === status)`), "settled independent Profile results", 60000);
}

async function selectProfiles(selected) {
  for (const id of ids) {
    const checked = await evaluateBoolean(debugPort, `document.querySelector('[data-profile-select="${id}"]')?.checked`);
    if (checked !== selected.includes(id)) await clickControl(debugPort, `[data-profile-select="${id}"]`);
  }
}

async function discardDraft() {
  const cdp = await connectRenderer(debugPort);
  let reply;
  const off = cdp.on("Page.javascriptDialogOpening", () => { reply = cdp.send("Page.handleJavaScriptDialog", { accept: true }); });
  try {
    await cdp.send("Page.enable");
    await clickControl(debugPort, '#profile-drawer.open [data-editor-close]');
    await waitFor(() => Boolean(reply), "real dirty-draft discard dialog", 10000);
    await reply;
    await waitFor(() => evaluateBoolean(debugPort, `!document.querySelector('#profile-drawer.open')`), "newer draft discarded by native close", 10000);
  } finally { off(); cdp.close(); }
}

async function withNetworkGate(patterns, action) {
  return withRequestGate(debugPort, patterns, action);
}

async function startDesktop() {
  await rm(readyFile, { force: true });
  electron = spawn(electronPath, [`--remote-debugging-port=${debugPort}`, "apps/desktop"], {
    cwd: repoRoot, env: { ...process.env, MASKPILOT_APP_DATA: appData, MASKPILOT_ELECTRON_USER_DATA: join(runtimeDir, "electron-user-data"), MASKPILOT_DESKTOP_READY_FILE: readyFile },
    stdio: ["ignore", "pipe", "pipe"], windowsHide: false
  });
  electron.stdout.on("data", value => { stdout += value; });
  electron.stderr.on("data", value => { stderr += value; });
  await waitFor(() => existsSync(readyFile), "formal default Desktop ready marker", 45000);
  connection = await evaluateJson(debugPort, "window.maskPilotDesktop.getConnection()");
  assert.ok(connection.url && connection.token);
  assert.equal(await evaluateBoolean(debugPort, "document.visibilityState === 'visible'"), true);
  observer = await connectRenderer(debugPort);
  observer.on("Runtime.exceptionThrown", event => rendererErrors.push({ line: event.exceptionDetails.lineNumber, className: event.exceptionDetails.exception?.className }));
  observer.on("Network.requestWillBeSent", event => {
    const url = new URL(event.request.url);
    if (url.origin === connection.url && url.pathname === "/v1/profiles" && event.request.method === "GET") profileReadRequests++;
    if (url.origin === connection.url && /^\/v1\/profiles\/[^/]+\/(launch|stop|diagnostics)$/u.test(url.pathname)) {
      const entry = { path: url.pathname, method: event.request.method };
      requestIds.set(event.requestId, entry); requests.push(entry);
    }
  });
  observer.on("Network.responseReceived", event => {
    const entry = requestIds.get(event.requestId);
    if (entry) entry.status = event.response.status;
    const url = new URL(event.response.url);
    if (url.origin === connection.url && url.pathname === "/v1/profiles" && event.response.status === 200) profileReadResponses++;
  });
  observer.on("Network.loadingFailed", event => { const entry = requestIds.get(event.requestId); if (entry) entry.transportFailed = true; });
  await observer.send("Network.enable");
  await observer.send("Runtime.enable");
  await evaluateJson(debugPort, `(() => {
    window.maskPilotBatchPointerEvidence = [];
    const tokens = new WeakMap(); let sequence = 0, down;
    const token = button => { if (!tokens.has(button)) tokens.set(button, ++sequence); return tokens.get(button); };
    for (const type of ['mousedown','mouseup','click']) document.addEventListener(type, event => {
      const button = event.target.closest?.('[data-action^="profile.batch"]');
      if (type === 'mousedown') down = button ? {button,token:token(button),action:button.dataset.action} : undefined;
      if ((!button && !down) || window.maskPilotBatchPointerEvidence.length >= 90) return;
      window.maskPilotBatchPointerEvidence.push({type,action:button?.dataset.action,nodeToken:button ? token(button) : undefined,
        downToken:down?.token,downAction:down?.action,downConnected:down?.button.isConnected,
        targetTag:event.target.tagName,trusted:event.isTrusted,disabled:button?.disabled,
        pending:document.querySelector('[data-profile-action-results]')?.getAttribute('aria-busy'),
        selected:[...document.querySelectorAll('[data-profile-select]:checked')].map(row=>row.dataset.profileSelect),
        x:event.clientX,y:event.clientY,time:performance.now()});
      if (type === 'click') down = undefined;
    }, true);
    return true;
  })()`);
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-profile-select="profile-1"]')) && !document.querySelector('.view.active .status-line-inline')`), "actual loaded Profile projection", 20000);
}

async function request(path, method = "GET", body) {
  const response = await fetch(connection.url + path, { method, headers: { "content-type": "application/json", "x-maskpilot-token": connection.token }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(10000) });
  return { status: response.status, body: await response.json() };
}
async function profiles() { const response = await request("/v1/profiles"); assert.equal(response.status, 200); return response.body.profiles; }
async function reports(id) { const response = await request(`/v1/profiles/${id}/diagnostics`); assert.equal(response.status, 200); return response.body.reports; }
async function waitFor(predicate, label, limitMs, requireLive = true) {
  const deadline = Date.now() + limitMs;
  do {
    if (await predicate()) return;
    if (requireLive && electron?.exitCode !== null) throw new Error(`Desktop exited while waiting for ${label}.`);
    await delay(100);
  } while (Date.now() < deadline);
  throw new Error(`Timed out waiting for ${label}.`);
}
function teardown() {
  if (electron?.pid && electron.exitCode === null) spawnSync("taskkill", ["/PID", String(electron.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
}
async function availablePort() {
  const server = createServer();
  await new Promise((complete, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", complete); });
  const port = server.address().port;
  await new Promise(complete => server.close(complete));
  return port;
}
