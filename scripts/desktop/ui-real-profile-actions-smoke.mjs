import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const runtimeDir = resolve(repoRoot, "runtime", "desktop-real-profile-actions-smoke");
const appData = join(runtimeDir, "app-data");
const electronUserData = join(runtimeDir, "electron-user-data");
const readyFile = join(runtimeDir, "desktop-ready.json");
const phaseFile = join(runtimeDir, "desktop-phase.json");
const timeoutMs = Number(process.env.MASKPILOT_DESKTOP_REAL_ACTIONS_TIMEOUT_MS ?? 90000);
const profileId = "profile-1";
const expectedProfileProxyArg = "--proxy-server=http://127.0.0.1:18080";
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

electron.stdout.on("data", (chunk) => {
  stdout += String(chunk);
});

electron.stderr.on("data", (chunk) => {
  stderr += String(chunk);
});

try {
  await waitFor(() => existsSync(readyFile), "formal desktop ready marker", 45000);
  const connection = await readConnectionFromFormalDesktop(debugPort);

  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]'))`
  ), "initial Start action in formal Desktop UI", 20000);

  const initialUi = await readProfileUiState(debugPort);
  expect(initialUi.start === true, "formal Desktop UI must render Start before launch");
  expect(initialUi.stop === false, "formal Desktop UI must not render Stop before launch");
  expect(initialUi.status === "ready" && initialUi.statusText === "Ready", "formal Desktop UI must render the ready profile state before launch");

  await evaluate(debugPort, `document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.edit"]').click(); true`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('[data-editor-kind="profile"] input[name="name"]'))`
  ), "Profile Edit panel in formal Desktop UI", 10000);
  await evaluate(debugPort, `
    const input = document.querySelector('[data-editor-kind="profile"] input[name="name"]');
    input.value = "Research Desktop Edited";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    document.querySelector('[data-editor-kind="profile"] [data-editor-save]').click();
    true
  `);
  await waitFor(async () => {
    const profile = await readProfile(connection);
    return profile?.name === "Research Desktop Edited";
  }, "Local API profile update after formal UI Profile Edit save", 10000);
  await waitFor(async () => {
    const ui = await readProfileUiState(debugPort);
    return ui.row.includes("Research Desktop Edited");
  }, "formal Desktop UI row refresh after Profile Edit save", 10000);

  const editedProfile = await readProfile(connection);
  const editedUi = await readProfileUiState(debugPort);
  expect(editedProfile?.name === "Research Desktop Edited", "Local API must persist the formal UI Profile Edit name change");
  expect(editedUi.row.includes("Research Desktop Edited"), "formal Desktop UI must render the edited profile name");

  await evaluate(debugPort, `document.querySelector('[data-action="profile.create"]').click(); true`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('#profile-drawer.open [data-editor-kind="profile"] input[name="name"]'))`
  ), "Profile Create wizard in formal Desktop UI", 10000);
  await evaluate(debugPort, `
    document.querySelector('#profile-drawer.open [data-editor-save]').click();
    true
  `);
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
  await evaluate(debugPort, `document.querySelector('#profile-drawer.open [data-editor-save]').click(); true`);
  await waitFor(async () => {
    const profiles = await readProfiles(connection);
    return profiles.some((profile) => profile.name === "Formal Created Profile");
  }, "Local API profile create after formal UI Profile Create save", 10000);
  const createdProfiles = await readProfiles(connection);
  expect(createdProfiles.some((profile) => profile.name === "Formal Created Profile"), "Local API must persist formal UI Profile Create");

  await evaluate(debugPort, `document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]').click(); true`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.stop"]'))`
  ), "Stop action after formal UI Start click", 30000);

  const runningStatus = await readRuntimeStatus(connection);
  const runningUi = await readProfileUiState(debugPort);
  expect(runningStatus.status === "running", "runtime-status must be running after formal Desktop UI Start click");
  expect(runningUi.start === false, "formal Desktop UI must hide Start after launch");
  expect(runningUi.stop === true, "formal Desktop UI must render Stop after launch");
  expect(runningUi.status === "running" && runningUi.statusText === "Running", "formal Desktop UI must render the running profile state after launch");

  let launchCommandLine = "";
  await waitFor(() => {
    launchCommandLine = findProfileMainProcessCommandLine(profileId);
    return launchCommandLine.includes(expectedProfileProxyArg);
  }, "profile Chromium launch command with bound proxy argument", 10000);
  expect(launchCommandLine.includes(expectedProfileProxyArg), `profile browser command line must include ${expectedProfileProxyArg}`);
  const browserNetworkProbe = await probeProfileBrowserNetwork(launchCommandLine, "http://api.ipify.org?format=json");
  expect(browserNetworkProbe.blockedByProxy === true, "profile browser navigation through dead default proxy must fail instead of bypassing proxy settings");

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
    const screenshot = await screenshotConnection.send("Page.captureScreenshot", { format: "png" });
    await writeFile(join(runtimeDir, "diagnostics-observed.png"), Buffer.from(screenshot.result.data, "base64"));
  } finally {
    screenshotConnection.close();
  }
  await evaluate(debugPort, `document.querySelector('[data-view-target="profiles"]').click(); true`);
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.stop"]'))`), "return to running Profile after Diagnose", 10000);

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

  const closedStatus = await readRuntimeStatus(connection);
  const closedUi = await readProfileUiState(debugPort);
  expect(closedStatus.status === "stopped", "runtime-status must be stopped after user-window close");
  expect(closedUi.start === true, "formal Desktop UI must render Start after user-window close reconciliation");
  expect(closedUi.stop === false, "formal Desktop UI must not keep rendering Stop after user-window close reconciliation");

  await clickControl(debugPort, `[data-inline-row="${profileId}"][data-inline-action="profile.diagnose"]`);
  await waitFor(() => evaluateBoolean(debugPort,
    `document.querySelector('[data-observed-requirement="identity.userAgent"]')?.textContent.includes("No running product browser session") === true`
  ), "unavailable evidence after stopped Profile Diagnose click", 15000);
  await evaluate(debugPort, `document.querySelector('[data-view-target="profiles"]').click(); true`);
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]'))`), "return to stopped Profile after Diagnose", 10000);

  await evaluate(debugPort, `document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]').click(); true`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.stop"]'))`
  ), "Stop action after second formal UI Start click", 30000);
  await evaluate(debugPort, `document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.stop"]').click(); true`);
  await waitFor(async () => {
    const ui = await readProfileUiState(debugPort);
    return ui.start === true && ui.stop === false;
  }, "Start action after formal UI Stop click", 15000);

  const stoppedStatus = await readRuntimeStatus(connection);
  const stoppedUi = await readProfileUiState(debugPort);
  expect(stoppedStatus.status === "stopped", "runtime-status must be stopped after formal Desktop UI Stop click");
  expect(stoppedUi.start === true, "formal Desktop UI must render Start after Stop");
  expect(stoppedUi.stop === false, "formal Desktop UI must hide Stop after Stop");

  await evaluate(debugPort, `document.querySelector('[data-resource-action="fingerprint"][data-resource-id="fingerprint-1"]').click(); true`);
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

  const fingerprintControls = await evaluateJson(debugPort, `({
    cardEdit: Boolean(document.querySelector('[data-template-list] [data-inline-action="fingerprint.edit"]')),
    cardDuplicate: Boolean(document.querySelector('[data-template-list] [data-template-duplicate]'))
  })`);
  expect(fingerprintControls.cardEdit === true, "formal Fingerprints view must expose per-card Edit controls");
  expect(fingerprintControls.cardDuplicate === true, "formal Fingerprints view must expose per-card Duplicate controls");

  await evaluate(debugPort, `document.querySelector('[data-template-create]').click(); true`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('#asset-drawer.open [data-editor-kind="fingerprint"] input[name="name"]'))`
  ), "Fingerprint New Template drawer in formal Desktop UI", 10000);
  await insertText(debugPort, '#asset-drawer.open [name="name"]', "Formal Created Fingerprint");
  await evaluate(debugPort, `
    const assetName = document.querySelector('#asset-drawer.open [name="assetName"]');
    if (assetName) {
      assetName.value = "Formal Created Fingerprint";
      assetName.dispatchEvent(new Event("input", { bubbles: true }));
    }
    document.querySelector('#asset-drawer.open [data-editor-save]').click();
    true
  `);
  await waitFor(async () => {
    const fingerprints = await readFingerprints(connection);
    return fingerprints.some((fingerprint) => fingerprint.name === "Formal Created Fingerprint");
  }, "Local API fingerprint create after formal UI New Template save", 10000);
  const createdFingerprints = await readFingerprints(connection);
  expect(createdFingerprints.some((fingerprint) => fingerprint.name === "Formal Created Fingerprint"), "Local API must persist formal UI Fingerprint New Template");

  await evaluate(debugPort, `document.querySelector('[data-view-target="proxies"]').click(); true`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `document.querySelector('[data-view-target="proxies"]')?.getAttribute("aria-current") === "page"`
  ), "Proxies view in formal Desktop UI", 10000);
  await evaluate(debugPort, `document.querySelector('[data-action="proxy.create"]').click(); true`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `Boolean(document.querySelector('#asset-drawer.open [data-editor-kind="proxy"] input[name="name"]'))`
  ), "Proxy Create drawer in formal Desktop UI", 10000);
  await insertText(debugPort, '#asset-drawer.open [name="name"]', "Formal Created Proxy");
  await replaceInputText(debugPort, '#asset-drawer.open [name="host"]', proxySmokeHost);
  await replaceInputText(debugPort, '#asset-drawer.open [name="port"]', proxySmokePort);
  await evaluate(debugPort, `document.querySelector('#asset-drawer.open [data-editor-save]').click(); true`);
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
  await evaluate(debugPort, `document.querySelector('[data-proxy-select="${createdProxy?.id}"]').click(); true`);
  await waitFor(() => evaluateBoolean(
    debugPort,
    `document.querySelector('[data-action="proxy.batchCheck"]')?.disabled === false`
  ), "Proxy Check selected enabled in formal Desktop UI", 10000);
  await evaluate(debugPort, `document.querySelector('[data-action="proxy.batchCheck"]').click(); true`);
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
    expect(String(proxyBatchUi.rowText).includes("Ready"), `formal Proxies check must pass for ${proxySmokeHost}:${proxySmokePort}`);
    expect(hasPublicIpv4(String(proxyBatchUi.detailText)), "formal Proxies detail must show observed public exit IP evidence");
  }

  let realProxyLaunchCommandLine = "";
  let realProxyBrowserProbe = undefined;
  if (requireProxySmokePass) {
    await updateProfileProxy(connection, createdProxy.id);
    await waitFor(async () => {
      const profile = await readProfile(connection);
      return profile?.references?.proxyId === createdProxy.id || profile?.proxyId === createdProxy.id;
    }, "Local API profile bound to created proxy", 10000);
    await evaluate(debugPort, `document.querySelector('[data-view-target="profiles"]').click(); true`);
    await evaluate(debugPort, `document.querySelector('[data-refresh-view]')?.click(); true`);
    await waitFor(() => evaluateBoolean(
      debugPort,
      `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]'))`
    ), "formal Desktop UI Start action with created proxy binding", 10000);
    await evaluate(debugPort, `document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]').click(); true`);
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
    realProxyBrowserProbe = await probeProfileBrowserNetwork(realProxyLaunchCommandLine, "http://api.ipify.org?format=json");
    expect(hasPublicIpv4(String(realProxyBrowserProbe.bodyText)), "profile browser navigation through the created proxy must show a public exit IP");

    await evaluate(debugPort, `document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.stop"]').click(); true`);
    await waitFor(async () => {
      const status = await readRuntimeStatus(connection);
      return status.status === "stopped";
    }, "Local API stopped status after formal UI Stop click with created proxy", 15000);
    await updateProfileProxy(connection, "proxy-1");
    await evaluate(debugPort, `document.querySelector('[data-view-target="proxies"]').click(); true`);
    await waitFor(() => evaluateBoolean(
      debugPort,
      `document.querySelector('[data-view-target="proxies"]')?.getAttribute("aria-current") === "page"`
    ), "Proxies view after created-proxy browser validation", 10000);
  }

  await evaluate(debugPort, `document.querySelector('[data-inline-row="${createdProxy?.id}"][data-inline-action="proxy.delete"]').click(); true`);
  await waitFor(async () => {
    const proxies = await readProxies(connection);
    return !proxies.some((proxy) => proxy.id === createdProxy?.id);
  }, "Local API proxy delete after formal UI row Delete", 10000);
  const deletedProxyStillVisible = await evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-row-id="${createdProxy?.id}"]'))`);
  expect(deletedProxyStillVisible === false, "formal Proxies view must remove a proxy after row Delete");

  const unavailableRuntime = await fetch(`${connection.url}/v1/runtime-settings/runtime-settings-1`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json", "X-MaskPilot-Token": connection.token },
    body: JSON.stringify({ runtimeSettings: { paths: { productExecutablePath: join(appData, "missing-product-browser.exe") } } })
  });
  expect(unavailableRuntime.ok, "failure-path setup must save an unavailable product executable through Runtime Settings");
  await evaluate(debugPort, `document.querySelector('[data-view-target="profiles"]').click(); true`);
  await waitFor(() => evaluateBoolean(debugPort,
    `Boolean(document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]:not([disabled])'))`
  ), "Start action before unavailable-runtime validation", 10000);
  await evaluate(debugPort, `document.querySelector('[data-inline-row="${profileId}"][data-inline-action="profile.start"]').click(); true`);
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
      browserNetworkProbe,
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
  const point = await evaluateJson(debugPort, `(() => {
    const control = document.querySelector(${JSON.stringify(selector)});
    if (!control) throw new Error("Click target was not found.");
    control.scrollIntoView({ block: "center" });
    const rect = control.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  })()`);
  const cdp = await connectRenderer(debugPort);
  try {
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
    await cdp.send("Runtime.enable");
    const focusResult = await cdp.send("Runtime.evaluate", {
      expression: `
        JSON.stringify((() => {
          const input = document.querySelector(${JSON.stringify(selector)});
          if (!input) throw new Error(${JSON.stringify(`Missing input selector: ${selector}`)});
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
    await cdp.send("Runtime.evaluate", {
      expression: `
        (() => {
          const input = document.querySelector(${JSON.stringify(selector)});
          input.value = "";
          input.dispatchEvent(new Event("input", { bubbles: true }));
          return true;
        })()
      `,
      awaitPromise: true,
      returnByValue: true
    });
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
  await evaluate(debugPort, `
    (() => {
      const input = document.querySelector(${JSON.stringify(selector)});
      if (!input) throw new Error(${JSON.stringify(`Missing input selector: ${selector}`)});
      input.value = "";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.value = ${JSON.stringify(text)};
      input.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    })()
  `);
}

async function connectRenderer(debugPort) {
  await waitFor(async () => {
    try {
      const pages = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((response) => response.json());
      return pages.some((page) => String(page.url || "").includes("index.html"));
    } catch {
      return false;
    }
  }, "formal Desktop UI DevTools target", 20000);

  const pages = await fetch(`http://127.0.0.1:${debugPort}/json/list`).then((response) => response.json());
  const page = pages.find((entry) => String(entry.url || "").includes("index.html"));
  if (!page?.webSocketDebuggerUrl) {
    throw new Error("Formal Desktop UI DevTools target was not found.");
  }

  return connectCdpWebSocket(page.webSocketDebuggerUrl);
}

async function connectCdpWebSocket(webSocketDebuggerUrl) {
  const socket = new WebSocket(webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const callbacks = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) callbacks.reject(new Error(JSON.stringify(message.error)));
      else callbacks.resolve(message);
    }
  };

  await new Promise((resolveOpen, rejectOpen) => {
    socket.onopen = resolveOpen;
    socket.onerror = rejectOpen;
  });

  return {
    send(method, params = {}) {
      return new Promise((resolveSend, rejectSend) => {
        const messageId = ++id;
        pending.set(messageId, { resolve: resolveSend, reject: rejectSend });
        socket.send(JSON.stringify({ id: messageId, method, params }));
      });
    },
    close() {
      socket.close();
    }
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
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    const navigation = await cdp.send("Page.navigate", { url });
    await delay(2500);
    const bodyResult = await cdp.send("Runtime.evaluate", {
      expression: "document.body ? document.body.innerText : ''",
      awaitPromise: true,
      returnByValue: true
    });
    const bodyText = bodyResult.result?.result?.value ?? bodyResult.result?.value ?? "";
    const errorText = navigation.result?.errorText ?? "";
    return {
      cdpPort,
      errorText,
      bodyText: String(bodyText).slice(0, 500),
      blockedByProxy: /ERR_PROXY|PROXY_CONNECTION|proxy/i.test(`${errorText}\n${bodyText}`)
    };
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
      const pages = await fetch(`http://127.0.0.1:${cdpPort}/json/list`).then((response) => response.json());
      return pages.some((page) => page.type === "page" && page.webSocketDebuggerUrl);
    } catch {
      return false;
    }
  }, "profile browser DevTools page target", 10000);

  const pages = await fetch(`http://127.0.0.1:${cdpPort}/json/list`).then((response) => response.json());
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
