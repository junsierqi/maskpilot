import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { connectChromiumWebSocket } from "../../tests/helpers/chromium-cdp.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const runtimeDir = resolve(repoRoot, "runtime", "desktop-real-profile-actions-smoke");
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

const debugPort = await getAvailablePort();
const electronPath = resolveElectronPath();
const electron = spawn(electronPath, [`--remote-debugging-port=${debugPort}`, "apps/desktop"], {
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
});

let stdout = "";
let stderr = "";
const failures = [];
let windowCloseUiState;
let currentStep = "startup";

electron.stdout.on("data", (chunk) => {
  stdout += String(chunk);
});

electron.stderr.on("data", (chunk) => {
  stderr += String(chunk);
});
const watchdog = setTimeout(() => fail("Formal Desktop interaction exceeded its configured deadline."), timeoutMs);

try {
  await waitFor(() => existsSync(readyFile), "formal desktop ready marker", 45000);
  const connection = await readConnectionFromFormalDesktop(debugPort);
  const interactiveFrame = await evaluate(debugPort, `new Promise(resolve => {
    const timeout = setTimeout(() => resolve(false), 2000);
    requestAnimationFrame(() => { clearTimeout(timeout); resolve(true); });
  })`);
  if (!interactiveFrame) fail("Formal Desktop interaction requires a visible rendering window; no interactive animation frame was available.");

  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]'))`
  ), "initial Start action in formal Desktop UI", 20000);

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

  currentStep = "profile create";
  const editedProfile = await readProfile(connection);
  const editedUi = await readProfileUiState(debugPort);
  expect(editedProfile?.name === "Research Desktop Edited", "Local API must persist the formal UI Profile Edit name change");
  expect(editedUi.row.includes("Research Desktop Edited"), "formal Desktop UI must render the edited profile name");
  expect(editedProfile.references.browserStorageId === "browser-storage-1" && editedProfile.references.runtimeSettingsId === "runtime-settings-1", "Profile name edits must retain existing owned resource IDs");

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
  await clickControl(debugPort, `#profile-drawer.open [data-editor-save]`);
  await waitFor(async () => {
    const profiles = await readProfiles(connection);
    return profiles.some((profile) => profile.name === "Formal Created Profile");
  }, "Local API profile create after formal UI Profile Create save", 10000);
  currentStep = "first profile start";
  const createdProfiles = await readProfiles(connection);
  expect(createdProfiles.some((profile) => profile.name === "Formal Created Profile"), "Local API must persist formal UI Profile Create");
  const createdProfile = createdProfiles.find((profile) => profile.name === "Formal Created Profile");
  expect(createdProfile.references.browserStorageId !== "browser-storage-1" && createdProfile.references.runtimeSettingsId !== "runtime-settings-1", "new Profiles must allocate separate owned resource IDs");

  await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.start"]`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.stop"]'))`
  ), "Stop action after formal UI Start click", 30000);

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
    unsupported: [...document.querySelectorAll('[data-observed-requirement]')].some(row => row.textContent.includes("outside the current page snapshot"))
  })`);
  expect(observedUi.userAgent.includes("Mozilla/") && observedUi.userAgent.includes("Runtime Adapter page snapshot"), "formal Diagnose must display actual browser UA and runtime provenance");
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
  await replaceInputText(debugPort, '[data-cookie-row="0"] [name="value"]', "unsaved-editor-value");
  await openLiveCookieControls(debugPort);
  await clickControl(debugPort, '[data-action="browserStorage.exportCookies"]');
  await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-cookie-row="0"] [name="value"]')?.value === "formal-live-value"`), "formal live export loads actual browser Cookie", 10000);
  const formalExportedSnapshotId = await evaluate(debugPort, `document.querySelector('[data-cookie-set-select]').value`);
  await openLiveCookieControls(debugPort);
  await clickControl(debugPort, '[data-action="browserStorage.clear"]');
  await waitFor(async () => (await requestLiveCookies(connection, "export-cookies", {})).result?.cookies.length === 0, "formal clear removes actual browser Cookies", 10000);
  const storageAfterClear = await requestStorageDetail(connection);
  expect(storageAfterClear.reference.id === "browser-storage-1" && storageAfterClear.snapshots.some(snapshot => snapshot.id === formalExportedSnapshotId), "formal live clear must retain the binding and archived export");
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
    return ui.start === true && ui.stop === false;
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
    await updateProfileProxy(connection, createdProxy.id);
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
    await updateProfileProxy(connection, "proxy-1");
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

  currentStep = "unavailable runtime feedback";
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

  console.log("MASKPILOT_DESKTOP_REAL_ACTIONS_SMOKE_OK");
} catch (error) {
  fail(error instanceof Error ? error.message : String(error));
} finally {
  clearTimeout(watchdog);
  stopProcessTree(electron);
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
  return evaluateJson(debugPort, `({
    start: Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]')),
    stop: Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.stop"]')),
    status: document.querySelector('[data-profile-card][data-row-id="${profileId}"] .profile-state [data-status]')?.getAttribute("data-status"),
    statusText: document.querySelector('[data-profile-card][data-row-id="${profileId}"] .profile-state [data-status]')?.textContent.trim(),
    row: document.querySelector('[data-row-id="${profileId}"]')?.innerText || "",
    activeControl: { tag: document.activeElement?.tagName, name: document.activeElement?.getAttribute("name") },
    editorOpen: Boolean(document.querySelector('.drawer.open, [data-editor-kind].open'))
  })`);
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

async function requestStorageDetail(connection) {
  const response = await fetch(`${connection.url}/v1/browser-storage/browser-storage-1`, { headers: { "X-MaskPilot-Token": connection.token } });
  if (!response.ok) throw new Error(`Formal storage verification request returned HTTP ${response.status}.`);
  return (await response.json()).browserStorage;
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

async function updateProfileProxy(connection, proxyId) {
  const profile = await readProfile(connection);
  const response = await fetch(`${connection.url}/v1/profiles/${profileId}`, {
    method: "PATCH",
    headers: {
      "Content-Type": "application/json",
      "X-MaskPilot-Token": connection.token
    },
    body: JSON.stringify({
      profile: {
        name: profile?.name ?? "Research Desktop Edited",
        fingerprintId: profile?.fingerprintId ?? "fingerprint-1",
        proxyId,
        browserStorageId: profile?.browserStorageId ?? "browser-storage-1",
        runtimeSettingsId: profile?.runtimeSettingsId ?? "runtime-settings-1"
      }
    })
  });

  if (!response.ok) {
    throw new Error(`Profile proxy update failed: ${response.status} ${await response.text()}`);
  }
}

async function evaluateBoolean(debugPort, expression) {
  return Boolean(await evaluate(debugPort, expression));
}

async function evaluateJson(debugPort, expression) {
  const value = await evaluate(debugPort, `JSON.stringify((${expression}))`);
  return JSON.parse(value);
}

async function evaluate(debugPort, expression) {
  const cdp = await connectRenderer(debugPort);
  try {
    await cdp.send("Runtime.enable");
    const result = await cdp.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (result.result.exceptionDetails) {
      throw new Error(JSON.stringify(result.result.exceptionDetails));
    }

    return result.result.result.value;
  } finally {
    cdp.close();
  }
}

async function clickControl(debugPort, selector) {
  const cdp = await connectRenderer(debugPort);
  try {
    await cdp.send("Page.bringToFront");
    const geometry = await cdp.send("Runtime.evaluate", {
      expression: `(() => {
        const selector = ${JSON.stringify(selector)};
        const control = document.querySelector(selector);
        if (!control) throw new Error("Click target was not found: " + selector);
        control.scrollIntoView({ block: "center", behavior: "instant" });
        const rect = control.getBoundingClientRect();
        if (control.disabled || rect.width <= 0 || rect.height <= 0) throw new Error("Click target is unavailable or hidden: " + selector);
        const point = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        const hit = document.elementFromPoint(point.x, point.y);
        if (!hit || !control.contains(hit)) throw new Error("Click target is covered: " + selector + "; hit=" + hit?.tagName + "." + hit?.className);
        return point;
      })()`, awaitPromise: true, returnByValue: true
    });
    if (geometry.result.exceptionDetails) throw new Error(JSON.stringify(geometry.result.exceptionDetails));
    const point = geometry.result.result.value;
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...point, button: "none" });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", ...point, button: "left", clickCount: 1 });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...point, button: "left", clickCount: 1 });
  } finally {
    cdp.close();
  }
}

async function insertText(debugPort, selector, text) {
  const cdp = await connectRenderer(debugPort);
  try {
    await cdp.send("Page.bringToFront");
    await cdp.send("Runtime.enable");
    const focusResult = await cdp.send("Runtime.evaluate", {
      expression: `
        JSON.stringify((() => {
          const input = document.querySelector(${JSON.stringify(selector)});
          if (!input) throw new Error(${JSON.stringify(`Missing input selector: ${selector}`)});
          input.scrollIntoView({ block: "center", inline: "center" });
          const rect = input.getBoundingClientRect();
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        })())
      `,
      awaitPromise: true,
      returnByValue: true
    });
    const pointJson = focusResult.result?.result?.value ?? focusResult.result?.value;
    if (!pointJson) {
      throw new Error(`Could not read input coordinates from CDP response: ${JSON.stringify(focusResult)}`);
    }
    const point = JSON.parse(pointJson);
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y, button: "none" });
    await cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: point.x, y: point.y, button: "left", clickCount: 1 });
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: point.x, y: point.y, button: "left", clickCount: 1 });
    await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "a", code: "KeyA", windowsVirtualKeyCode: 65, modifiers: 2 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "a", code: "KeyA", windowsVirtualKeyCode: 65 });
    await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
    await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Backspace", code: "Backspace", windowsVirtualKeyCode: 8 });
    for (const char of text) {
      await cdp.send("Input.dispatchKeyEvent", {
        type: "char",
        text: char,
        unmodifiedText: char
      });
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const valueResult = await cdp.send("Runtime.evaluate", {
      expression: `document.querySelector(${JSON.stringify(selector)})?.value || ""`,
      awaitPromise: true,
      returnByValue: true
    });
    const typedValue = valueResult.result?.result?.value ?? valueResult.result?.value;
    if (typedValue !== text) {
      throw new Error(`Keyboard text input failed: expected ${text}, got ${typedValue}`);
    }
  } finally {
    cdp.close();
  }
}

async function replaceInputText(debugPort, selector, text) {
  await insertText(debugPort, selector, text);
}

async function connectRenderer(debugPort) {
  await waitFor(async () => {
    try {
      const pages = await fetch(`http://127.0.0.1:${debugPort}/json/list`, { signal: AbortSignal.timeout(5000) }).then((response) => response.json());
      return pages.some((page) => String(page.url || "").includes("index.html"));
    } catch {
      return false;
    }
  }, "formal Desktop UI DevTools target", 20000);

  const pages = await fetch(`http://127.0.0.1:${debugPort}/json/list`, { signal: AbortSignal.timeout(5000) }).then((response) => response.json());
  const page = pages.find((entry) => String(entry.url || "").includes("index.html"));
  if (!page?.webSocketDebuggerUrl) {
    throw new Error("Formal Desktop UI DevTools target was not found.");
  }

  return connectCdpWebSocket(page.webSocketDebuggerUrl);
}

async function connectCdpWebSocket(webSocketDebuggerUrl) {
  const connection = await connectChromiumWebSocket(webSocketDebuggerUrl);
  return {
    async send(method, params = {}) {
      return { result: await connection.send(method, params) };
    },
    close() { connection.close(); }
  };
}

function closeProfileWindowWithUserAction(targetProfileId) {
  if (!/^win/u.test(process.platform)) {
    throw new Error("User-window close smoke currently requires Windows WM_CLOSE support.");
  }

  const pid = findProfileMainProcessId(targetProfileId);
  if (!pid) return 0;

  const command = `Add-Type @"
using System;
using System.Runtime.InteropServices;
public class W {
  public delegate bool E(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(E e, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint p);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
}
"@
$target=[uint32]${pid}
$count=0
[W]::EnumWindows({ param($h,$l)
  if ([W]::IsWindowVisible($h)) {
    $windowPid=[uint32]0
    [void][W]::GetWindowThreadProcessId($h,[ref]$windowPid)
    if ($windowPid -eq $target) {
      [void][W]::PostMessage($h,0x0010,[IntPtr]::Zero,[IntPtr]::Zero)
      $script:count++
    }
  }
  return $true
},[IntPtr]::Zero) | Out-Null
Write-Output $count`;
  const result = spawnSync("powershell", ["-NoProfile", "-Command", command], {
    encoding: "utf8",
    windowsHide: true
  });

  if (result.status !== 0) {
    throw new Error(`Failed to post WM_CLOSE to profile window: ${result.stderr || result.stdout}`);
  }

  return Number(result.stdout.trim() || 0);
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
  const profileDirectory = resolve(appData, "profiles", targetProfileId).replaceAll("'", "''");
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

  fail(`Timed out waiting for ${label}.`);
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
