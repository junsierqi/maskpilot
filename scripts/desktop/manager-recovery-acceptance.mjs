import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { startLocalApi } from "../../tests/helpers/local-api-process.mjs";
import { closeWindowsWithUserAction } from "./native-desktop-controls.mjs";

/** Uses the same visible default Electron host and checked native input as normal Quit acceptance. */
export async function acceptManagerRecovery(context) {
  const { appData, debugPort, controls, startDesktop, refresh, profiles, request, normalExit, capture, waitFor, getDesktop, setExternal, setStep } = context;
  const { clickControl, clickDisabledControl, evaluateBoolean } = controls;
  const id = "manager profile \u03b1", storageId = "manager-storage", settingsId = "manager-settings";
  const row = `[data-inline-row="${id}"]`, start = `${row}[data-inline-action="profile.start"]`, stop = `${row}[data-inline-action="profile.stop"]`;
  const external = await startLocalApi(appData); setExternal(external);
  const call = (path, method = "GET", body) => external.request(path, { method, body });
  const userDataRoot = join(appData, "browser data with spaces");
  const profileFile = join(appData, "persistence", "profiles.json");
  let inspectionExecutable, inspectionFaultActive = false;
  try {
    setStep("other manager launch and durable Cookie positive control");
    assert.equal((await call("/v1/profiles", "POST", { profile: { id, name: "Manager recovery", fingerprintId: "fingerprint-1", proxyId: "proxy-1", browserStorageId: storageId, runtimeSettingsId: settingsId, annotations: { notes: "Keep recovery metadata" } } })).status, 201);
    assert.equal((await call(`/v1/runtime-settings/${settingsId}`, "PATCH", { runtimeSettings: { paths: { userDataRoot } } })).status, 200);
    assert.equal((await call(`/v1/profiles/${encodeURIComponent(id)}/launch`, "POST", {})).status, 202);
    const cookie = { name: "managerPersistent", value: "durable-before-fault", domain: "127.0.0.1", path: "/", httpOnly: true, expires: Math.floor(Date.now() / 1000) + 86400 };
    assert.equal((await call(`/v1/browser-storage/${storageId}/import-cookies`, "POST", { cookies: [cookie] })).status, 202);
    assert.equal((await call(`/v1/profiles/${encodeURIComponent(id)}/stop`, "POST", {})).status, 202);
    assert.equal((await call(`/v1/profiles/${encodeURIComponent(id)}/launch`, "POST", {})).status, 202);
    assert.equal((await call(`/v1/browser-storage/${storageId}/export-cookies`, "POST", {})).body.result.cookies.find(value => value.name === cookie.name)?.value, cookie.value);
    const before = (await call("/v1/profiles")).body.profiles.find(value => value.id === id);
    const root = processRoots(userDataRoot); assert.equal(root.length, 1);
    const profileBytesBeforeInspection = await readFile(profileFile);
    await startDesktop();
    const ownershipObservations = [];
    async function observeOwnership(phase) {
      const value = (await profiles()).find(value => value.id === id);
      ownershipObservations.push({ phase, status: value.status, availability: value.runtimeAvailability, actions: value.availableActions });
      await writeFile(join(dirname(appData), "manager-ownership-observations.json"), JSON.stringify(ownershipObservations, null, 2));
      assert.equal(value.status, "running"); assert.deepEqual(value.availableActions, []);
      assert.deepEqual(await readFile(profileFile), profileBytesBeforeInspection, "read-only ownership observations cannot rewrite the active Profile");
      assert.ok(root.every(alive), "the original manager's browser must remain alive");
      return value;
    }
    // This controlled dependency failure is separate from any unexplained earlier observation.
    setStep("unavailable inspection dependency and safe blocked ownership");
    const settings = (await call("/v1/runtime-settings")).body.items.find(value => value.id === settingsId);
    inspectionExecutable = settings.paths.productExecutablePath; assert.ok(inspectionExecutable);
    assert.equal((await call(`/v1/runtime-settings/${settingsId}`, "PATCH", { runtimeSettings: { paths: { productExecutablePath: join(appData, "missing-inspection-browser.exe") } } })).status, 200);
    inspectionFaultActive = true;
    await refresh();
    assert.equal((await observeOwnership("missing-configured-executable")).runtimeAvailability, "unavailable");
    assert.equal(await evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-profile-card][data-row-id="${id}"] [data-runtime-availability="unavailable"]')) && document.querySelector(${JSON.stringify(start)}).matches(':disabled')`), true);
    const unavailablePointer = await clickDisabledControl(debugPort, start);
    await capture("manager-inspection-unavailable.png");
    setStep("restored dependency and positive fresh unowned evidence");
    assert.equal((await call(`/v1/runtime-settings/${settingsId}`, "PATCH", { runtimeSettings: { paths: { productExecutablePath: inspectionExecutable } } })).status, 200);
    inspectionFaultActive = false;
    let projection;
    await waitFor(async () => {
      await refresh();
      projection = await observeOwnership("restored-fresh-native-refresh");
      assert.ok(["unowned", "unavailable", "unknown"].includes(projection.runtimeAvailability));
      return projection.runtimeAvailability === "unowned" && await evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-profile-card][data-row-id="${id}"] [data-runtime-availability="unowned"]'))`);
    }, "confirmed other-manager ownership after a fresh native Refresh", 15000);
    setStep("other-manager exclusion and slow native Refresh");
    const discovery = await request("/v1/capabilities"); assert.equal(discovery.status, 200);
    for (const operation of discovery.body.capabilities.operations.filter(value => ["profile.create", "profile.update", "profile.launch", "profile.stop"].includes(value.id))) {
      assert.deepEqual(operation.responseSchema.properties.profile.properties.runtimeAvailability.enum, ["owned", "unowned", "unavailable", "inactive", "unknown"]);
      assert.equal(operation.responseSchema.properties.profile.required.includes("runtimeAvailability"), false, "additive capability remains optional for custom Profile ports");
    }
    assert.equal(projection.status, "running"); assert.equal(projection.runtimeAvailability, "unowned"); assert.deepEqual(projection.availableActions, []);
    const disabledPointer = await clickDisabledControl(debugPort, start);
    assert.equal(await evaluateBoolean(debugPort, `!document.querySelector(${JSON.stringify(stop)}) && document.querySelector(${JSON.stringify(start)}).matches(':disabled')`), true);
    await capture("manager-unowned.png");
    await controls.withRequestGate(debugPort, [{urlPattern:"*/v1/profiles",requestStage:"Request"}], async gate => {
      const held=[]; gate.handle(event => { held.push(event); });
      await clickControl(debugPort, ".view.active [data-refresh-view]");
      await waitFor(() => held.length === 1, "native Refresh read held", 10000);
      await delay(2500);
      assert.equal(held.length, 1, "automatic polls must not overlap a slow explicit read");
      await gate.continue(held[0]); await gate.waitForResponse(held[0], 200);
      await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('.view.active .status-line-inline')"), "actual delayed projection settles without starvation", 10000);
      gate.handle(event => gate.continue(event));
    });
    const bytes = await readFile(profileFile);
    assert.equal((await request(`/v1/profiles/${encodeURIComponent(id)}/stop`, "POST", {})).status, 503);
    assert.deepEqual(await readFile(profileFile), bytes, "unowned Stop must not rewrite persisted state");
    assert.equal((await call(`/v1/profiles/${encodeURIComponent(id)}/browser-control`, "POST", { action: "pageState" })).status, 200);

    setStep("explicit other-manager service-loss fault and native absence recovery");
    const faultedManagerPid = external.child.pid;
    external.child.kill();
    await waitFor(() => external.child.exitCode !== null || external.child.signalCode !== null, "injected manager loss", 10000);
    const remaining = root.filter(alive);
    for (const pid of remaining) assert.ok(closeWindowsWithUserAction(pid) > 0, "close remaining browser window as separately named precondition");
    await waitFor(() => root.every(pid => !alive(pid)), "independently observed native roots absent", 15000);
    await refresh();
    await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector(${JSON.stringify(start)})?.matches(':not(:disabled)'))`), "native Refresh restores Start", 15000);
    projection = (await profiles()).find(value => value.id === id);
    assert.equal(await evaluateBoolean(debugPort, `document.querySelector('[data-profile-card][data-row-id="${id}"] .profile-state [data-status="crashed"]')?.textContent === 'Crashed'`), true);
    assert.equal(projection.status, "crashed"); assert.equal(projection.runtimeAvailability, "inactive"); assert.deepEqual(projection.availableActions, ["launch"]);
    assert.deepEqual(projection.references, before.references); assert.deepEqual(projection.annotations, before.annotations);
    await capture("manager-recovered.png");
    const firstDesktop = getDesktop().pid;
    assert.ok(closeWindowsWithUserAction(firstDesktop) > 0); await normalExit();
    await startDesktop(); assert.notEqual(getDesktop().pid, firstDesktop);
    assert.equal((await profiles()).find(value => value.id === id).status, "crashed");
    await clickControl(debugPort, start);
    await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector(${JSON.stringify(stop)})?.matches(':not(:disabled)'))`), "native Start after recovery", 60000);
    projection = (await profiles()).find(value => value.id === id);
    assert.equal(projection.status, "running"); assert.equal(projection.runtimeAvailability, "owned");
    assert.deepEqual(projection.references, before.references); assert.deepEqual(projection.annotations, before.annotations);
    const exported = await request(`/v1/browser-storage/${storageId}/export-cookies`, "POST", {});
    assert.equal(exported.status, 200); assert.equal(exported.body.result.cookies.find(value => value.name === cookie.name)?.value, cookie.value);
    await clickControl(debugPort, stop);
    await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector(${JSON.stringify(start)})?.matches(':not(:disabled)'))`), "native recovered Stop", 15000);
    assert.equal((await profiles()).find(value => value.id === id).status, "stopped");
    assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit();
    await startDesktop(); assert.equal((await profiles()).find(value => value.id === id).status, "stopped");
    assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit();
    return { discoveredProjectionMatchesAvailability: true, unavailableInspectionKeepsOriginalBrowserAndProfile: true, restoredDependencyRequiresVisiblePositiveUnownedEvidence: true, ownershipObservations, unavailablePointer, otherManagerPreservedAndStopRejectedBeforeWrite: true, disabledPointer, faultedManagerPid, injectedServiceKillIsNotNormalCloseEvidence: true, remainingBrowserWindowClosePreconditionCount: remaining.length, unicodeIdAndSpacedRootNativeInspection: true, slowActualReadCompletesWithoutOverlappingAutomaticPolls: true, absentRecoveryPersistsAcrossNormalDesktopReopen: true, actualCrashedLabelMatchesCore: true, nativeStartStopAndDurableCookieResourcesPreserved: true };
  } finally {
    if (inspectionFaultActive && external.child.exitCode === null && external.child.signalCode === null) {
      await call(`/v1/runtime-settings/${settingsId}`, "PATCH", { runtimeSettings: { paths: { productExecutablePath: inspectionExecutable } } }).catch(() => {});
    }
    if (external.child.exitCode === null && external.child.signalCode === null) await call(`/v1/profiles/${encodeURIComponent(id)}/stop`, "POST", {}).catch(() => {});
  }
}

function alive(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }
function processRoots(root) {
  const encoded = Buffer.from(root, "utf8").toString("base64");
  const script = `$root=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}')); @(Get-CimInstance Win32_Process -Filter "name='chrome.exe'" | Where-Object {$_.CommandLine -and $_.CommandLine.Contains($root) -and $_.CommandLine -notlike '*--type=*'} | ForEach-Object {[int]$_.ProcessId}) | ConvertTo-Json -Compress`;
  const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { encoding: "utf8", windowsHide: true });
  assert.equal(result.status, 0, result.stderr); const value = result.stdout.trim() ? JSON.parse(result.stdout) : [];
  return Array.isArray(value) ? value : [value];
}
