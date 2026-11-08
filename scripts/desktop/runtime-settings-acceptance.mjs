import assert from "node:assert/strict";
import { readFile, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { createServer } from "node:net";
import { spawnSync } from "node:child_process";
import { closeWindowsWithUserAction } from "./native-desktop-controls.mjs";

export async function acceptRuntimeSettings({ appData, debugPort, controls, startDesktop, request, normalExit, capture, waitFor, getDesktop, setStep }) {
  const { clickControl, clickDisabledControl, replaceInputText, selectOptionWithKeys, evaluateBoolean, evaluateJson, withRequestGate } = controls;
  const form = "[data-settings-form]", save = "[data-settings-save]", locale = `${form} [name="browserUiLocale"]`;
  const first = "runtime-settings-1", second = "settings-other-runtime";
  const file = join(appData, "persistence", "runtimeSettings.json");
  const start = '[data-inline-row="profile-1"][data-inline-action="profile.start"]', stop = '[data-inline-row="profile-1"][data-inline-action="profile.stop"]';
  const evidence = {};
  await startDesktop();
  const initial = await settings(first);
  assert.equal((await request("/v1/profiles", "POST", { profile: { id: "settings-other", name: "Settings other", fingerprintId: "fingerprint-1", proxyId: "proxy-1", browserStorageId: "settings-other-storage", runtimeSettingsId: second } })).status, 201);
  setStep("Settings native Cookie positive control");
  await clickControl(debugPort, start); await runtime("running", stop);
  assert.equal((await request("/v1/browser-storage/browser-storage-1/import-cookies", "POST", { cookies: [{ name: "settingsNative", value: "retained", url: "https://settings.example.test/", expires: Math.floor(Date.now() / 1000) + 86400 }] })).status, 202);
  await clickControl(debugPort, stop); await runtime("stopped", start);
  await clickControl(debugPort, start); await runtime("running", stop); await cookie();
  await clickControl(debugPort, stop); await runtime("stopped", start);

  setStep("native Settings field errors, Revert and lossless arguments");
  await openSettings();
  evidence.pristineSaveDisabled = await clickDisabledControl(debugPort, save);
  evidence.pristineToolbarSaveDisabled = await clickDisabledControl(debugPort, '[data-action="settings.update"]');
  await replaceInputText(debugPort, locale, "en_US"); await clickControl(debugPort, save); await feedback("invalid");
  assert.equal(await evaluateBoolean(debugPort, `document.activeElement === document.querySelector(${JSON.stringify(locale)}) && document.activeElement.value === 'en_US' && document.activeElement.getAttribute('aria-invalid') === 'true'`), true);
  assert.equal((await settings(first)).browserUiLocale, initial.browserUiLocale);
  await capture("settings-invalid-field.png");
  await clickControl(debugPort, "[data-settings-revert]"); await value(locale, initial.browserUiLocale ?? "");
  await replaceInputText(debugPort, locale, "en-US");
  await selectOptionWithKeys(debugPort, `${form} [name="mode"]`, "headless");
  await selectOptionWithKeys(debugPort, `${form} [name="certificateErrorPolicy"]`, "ignore");
  const port = await unusedPort(), args = ["--disable-features=Translate,MediaRouter", `--remote-debugging-port=${port}`];
  await replaceInputText(debugPort, `${form} [name="extraArgs"]`, args.join("\n"));
  await clickControl(debugPort, '[data-action="settings.update"]'); await feedback("saved");
  let current = await settings(first); assert.deepEqual(current.launchArgs.extraArgs, args); assert.equal(current.mode, "headless"); assert.equal(current.browserUiLocale, "en-US"); assert.equal(current.certificateErrorPolicy, "ignore"); metadata(current);
  setStep("Settings canonical acknowledgement rejects an older held GET snapshot");
  await replaceInputText(debugPort, locale, "nl-NL");
  await withRequestGate(debugPort, [{ urlPattern: "*/v1/runtime-settings*", requestStage: "Request" }, { urlPattern: "*/v1/runtime-settings*", requestStage: "Response" }], async gate => {
    let patchRequest, staleRead;
    gate.handle(async event => {
      if (event.request.method === "PATCH" && event.responseStatusCode === undefined && !patchRequest) patchRequest = event;
      else if (event.request.method === "GET" && event.responseStatusCode === 200 && !staleRead) staleRead = event;
      else await gate.continue(event);
    });
    await clickControl(debugPort, '[data-action="settings.update"]'); await waitFor(() => patchRequest, "actual Settings PATCH held before execution", 10000);
    evidence.pendingToolbarSaveDisabled = await clickDisabledControl(debugPort, '[data-action="settings.update"]');
    await clickControl(debugPort, ".view.active [data-refresh-view]"); await waitFor(() => staleRead, "actual older Settings read response held", 10000);
    await gate.continue(patchRequest); await feedback("saved"); assert.equal((await settings(first)).browserUiLocale, "nl-NL");
    await gate.continue(staleRead); await gate.waitForResponse(staleRead, 200); await value(locale, "nl-NL");
    assert.equal(await evaluateBoolean(debugPort, "!document.querySelector('.view.active .status-line-inline')"), true);
  });
  evidence.toolbarAndFormShareSaveAndStaleReadCannotOverwriteAck = true;
  await replaceInputText(debugPort, locale, ""); await clickControl(debugPort, save); await feedback("saved"); assert.equal((await settings(first)).browserUiLocale, undefined);
  await replaceInputText(debugPort, locale, "de-DE");
  setStep("held actual Settings acknowledgement preserves another record and focus");
  await withRequestGate(debugPort, [{ urlPattern: "*/v1/runtime-settings/*", requestStage: "Response" }], async gate => {
    let held; gate.handle(async event => { if (event.request.method === "PATCH" && !held) held = event; else await gate.continue(event); });
    await clickControl(debugPort, save); await waitFor(() => held, "actual saved Settings response held", 10000);
    evidence.duplicateSaveDisabled = await clickDisabledControl(debugPort, save);
    assert.equal((await settings(first)).browserUiLocale, "de-DE");
    await selectOptionWithKeys(debugPort, "[data-settings-record]", second);
    await replaceInputText(debugPort, locale, "ja-JP");
    await gate.continue(held); await gate.waitForResponse(held, 200);
    assert.equal(await evaluateBoolean(debugPort, `document.activeElement === document.querySelector(${JSON.stringify(locale)}) && document.activeElement.value === 'ja-JP' && document.querySelector('${form}').dataset.settingsId === '${second}'`), true);
  });
  await clickControl(debugPort, "[data-settings-revert]");
  await selectOptionWithKeys(debugPort, "[data-settings-record]", first); await value(locale, "de-DE");

  setStep("actual Settings storage lock and corruption retain drafts");
  await replaceInputText(debugPort, locale, "fr-FR");
  const beforeLock = await readFile(file), lock = `${file}.lock`;
  await writeFile(lock, "native-settings-test-owned-lock");
  try {
    await clickControl(debugPort, save); await feedback("uncertain");
    assert.deepEqual(await readFile(file), beforeLock); assert.equal(await readFile(lock, "utf8"), "native-settings-test-owned-lock"); await value(locale, "fr-FR");
    await capture("settings-write-uncertain.png");
  } finally { await rm(lock); }
  try {
    await writeFile(file, "{controlled-settings-read-unavailable"); await clickControl(debugPort, ".view.active [data-refresh-view]");
    await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('.view.active .status-line-inline'))"), "actual Settings unavailable read", 10000);
    evidence.unavailableSaveDisabled = await clickDisabledControl(debugPort, save); await value(locale, "fr-FR");
  } finally { await writeFile(file, beforeLock); }
  await refreshSettings(); await value(locale, "fr-FR"); await clickControl(debugPort, "[data-settings-revert]"); await value(locale, "de-DE");

  setStep("actual held Settings response reaches the shared request deadline");
  await replaceInputText(debugPort, locale, "it-IT");
  await withRequestGate(debugPort, [{ urlPattern: "*/v1/runtime-settings/*", requestStage: "Response" }], async gate => {
    let held; gate.handle(async event => { if (event.request.method === "PATCH" && !held) held = event; else await gate.continue(event); });
    const requestedAt = Date.now();
    await clickControl(debugPort, save); await waitFor(() => held, "actual saved Settings response withheld until deadline", 10000);
    assert.equal((await settings(first)).browserUiLocale, "it-IT");
    await waitFor(() => evaluateBoolean(debugPort, "document.querySelector('[data-settings-feedback]')?.dataset.status === 'uncertain'"), "shared60-second response deadline reports uncertainty", 65000);
    assert.ok(Date.now() - requestedAt >= 55000, "The actual default deadline must run, not an immediate injected failure");
    await value(locale, "it-IT");
    assert.equal(await evaluateBoolean(debugPort, "!document.querySelector('[data-settings-fields]').disabled && !document.querySelector('[data-settings-save]').disabled"), true);
    await capture("settings-response-deadline.png");
  });
  evidence.actualResponseDeadlineRetainsDraftAndCommittedValue = true;
  await refreshSettings(); await clickControl(debugPort, "[data-settings-revert]"); await value(locale, "it-IT");
  await replaceInputText(debugPort, locale, "de-DE"); await clickControl(debugPort, save); await feedback("saved");

  setStep("actual lost Settings response preserves newer Profile editor");
  await replaceInputText(debugPort, locale, "en-US");
  await withRequestGate(debugPort, [{ urlPattern: "*/v1/runtime-settings/*", requestStage: "Response" }], async gate => {
    let held, networkFailure = false;
    gate.on("Network.loadingFailed", event => { if (event.requestId === held?.networkId) networkFailure = true; });
    gate.handle(async event => { if (event.request.method === "PATCH" && !held) held = event; else await gate.continue(event); });
    await clickControl(debugPort, save); await waitFor(() => held, "actual lost acknowledgement held after write", 10000);
    assert.equal((await settings(first)).browserUiLocale, "en-US");
    await clickControl(debugPort, '[data-view-target="profiles"]');
    await clickControl(debugPort, '[data-action="profile.create"]');
    const name = '[data-editor-kind="profile"] [name="name"]';
    await replaceInputText(debugPort, name, "Newer unsaved Profile editor");
    await gate.fail(held);
    await waitFor(() => networkFailure, "actual lost Settings response network failure delivered", 10000);
    assert.equal(await evaluateBoolean(debugPort, `document.activeElement === document.querySelector(${JSON.stringify(name)}) && document.activeElement.value === 'Newer unsaved Profile editor'`), true);
  });
  await capture("settings-lost-ack-newer-editor.png");
  assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit();
  await startDesktop(); await openSettings(); await value(locale, "en-US");
  assert.equal((await request("/v1/profiles")).body.profiles.some(row => row.name === "Newer unsaved Profile editor"), false);
  current = await settings(first); metadata(current); assert.deepEqual(current.launchArgs.extraArgs, args);

  setStep("native explicit supported-invalid Settings repair");
  assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit();
  const valid = await readFile(file), records = JSON.parse(valid.toString("utf8")), record = records.find(row => row.data.kind === "settings" && row.data.id === first);
  Object.assign(record.data, { mode: "historical-invalid", target: "historical-invalid", certificateErrorPolicy: "historical-invalid", allowedCarriers: ["historical-invalid"] });
  const profilesFile = join(appData, "persistence", "profiles.json"), profilesBefore = await readFile(profilesFile);
  const invalid = JSON.stringify(records); await writeFile(file, invalid);
  await startDesktop({ expectedProfilesUnavailable: true });
  assert.equal(await readFile(file, "utf8"), invalid);
  assert.deepEqual(await readFile(profilesFile), profilesBefore);
  await capture("settings-invalid-bootstrap.png");
  await clickControl(debugPort, '[data-view-target="settings"]');
  const repair = `${form} [name="repairJson"]`;
  await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector(${JSON.stringify(repair)}))`), "native historical repair editor", 10000);
  evidence.invalidStoredSettingsBootstrapIsReadOnlyAndRepairReachable = true;
  assert.equal(await readFile(file, "utf8"), invalid); assert.equal(await evaluateBoolean(debugPort, `${JSON.stringify(invalid)}.includes('historical-invalid') && !document.querySelector('${form} [name="mode"]')`), true);
  await replaceInputText(debugPort, repair, "{"); await clickControl(debugPort, save); await feedback("invalidJson");
  assert.equal(await evaluateBoolean(debugPort, `document.activeElement === document.querySelector(${JSON.stringify(repair)})`), true);
  const draft = (await settings(first)).repairDraft; assert.ok(draft);
  draft.mode = "headless"; draft.target = "chromium"; draft.certificateErrorPolicy = "default"; draft.allowedCarriers = initial.allowedCarriers;
  await replaceInputText(debugPort, repair, JSON.stringify(draft)); await clickControl(debugPort, save); await feedback("saved");
  current = await settings(first); metadata(current); assert.deepEqual(current.paths, initial.paths); assert.deepEqual(current.launchArgs.extraArgs, args);
  await capture("settings-explicit-repair.png");
  const repaired = await readFile(file), unsupported = JSON.parse(repaired.toString("utf8")); unsupported.find(row => row.data.id === first).data.schemaVersion = 2;
  try {
    await writeFile(file, JSON.stringify(unsupported)); await refreshSettings();
    assert.equal(await evaluateBoolean(debugPort, "document.querySelector('[data-settings-validation]')?.dataset.settingsValidation === 'unavailable' && document.querySelector('[data-settings-fields]').disabled"), true);
    evidence.unsupportedSaveDisabled = await clickDisabledControl(debugPort, save);
  } finally { await writeFile(file, repaired); }
  await refreshSettings();

  setStep("native live resource initial, empty and failed read honesty");
  const fingerprintsFile = join(appData, "persistence", "fingerprints.json"), fingerprints = await readFile(fingerprintsFile);
  try {
    await writeFile(fingerprintsFile, "[]");
    await withRequestGate(debugPort, [{ urlPattern: "*/v1/fingerprints", requestStage: "Request" }], async gate => {
      let held; gate.handle(async event => { if (!held) held = event; else await gate.continue(event); });
      await clickControl(debugPort, '[data-view-target="fingerprints"]'); await waitFor(() => held, "actual first resource read held", 10000);
      assert.equal(await evaluateBoolean(debugPort, "document.querySelectorAll('[data-template-list] [data-template-select]').length === 0"), true);
      await gate.continue(held); await gate.waitForResponse(held, 200);
    });
    await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('.view.active .status-line-inline') && document.querySelectorAll('[data-template-list] [data-template-select]').length === 0"), "actual empty resource read", 10000);
    await writeFile(fingerprintsFile, "{controlled-first-resource-unavailable"); await clickControl(debugPort, ".view.active [data-refresh-view]");
    await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('.view.active .status-line-inline')) && document.querySelectorAll('[data-template-list] [data-template-select]').length === 0"), "unavailable empty resource stays empty", 10000);
  } finally { await writeFile(fingerprintsFile, fingerprints); }
  await clickControl(debugPort, ".view.active [data-refresh-view]");
  await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('[data-template-select=\"fingerprint-1\"]')) && !document.querySelector('.view.active .status-line-inline')"), "actual template restored", 10000);
  try {
    await writeFile(fingerprintsFile, "{controlled-known-resource-unavailable"); await clickControl(debugPort, ".view.active [data-refresh-view]");
    await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('.view.active .status-line-inline')) && Boolean(document.querySelector('[data-template-select=\"fingerprint-1\"]'))"), "known resource retained with unavailable feedback", 10000);
    await capture("settings-live-resource-unavailable.png");
  } finally { await writeFile(fingerprintsFile, fingerprints); }

  setStep("normal reopen and native launch proves saved repaired Settings");
  assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit(); await startDesktop();
  await openSettings(); await value(`${form} [name="extraArgs"]`, args.join("\n")); await value(locale, "en-US");
  await clickControl(debugPort, '[data-view-target="profiles"]'); await clickControl(debugPort, start); await runtime("running", stop); await cookie();
  const literal = appData.replaceAll("'", "''");
  const inspected = spawnSync("powershell", ["-NoProfile", "-Command", `$root=Get-CimInstance Win32_Process -Filter "name='chrome.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine -notlike '*--type=*' -and $_.CommandLine.Contains('${literal}') -and $_.CommandLine.Contains('--maskpilot-profile-id=profile-1 ') }; @($root | ForEach-Object { [PSCustomObject]@{headless=$_.CommandLine.Contains('--headless=new');locale=$_.CommandLine.Contains('--lang=en-US');comma=$_.CommandLine.Contains('${args[0]}');debug=$_.CommandLine.Contains('${args[1]}')} }) | ConvertTo-Json -Compress`], { encoding: "utf8", windowsHide: true });
  assert.equal(inspected.status, 0, inspected.stderr); const native = JSON.parse(inspected.stdout); assert.deepEqual(Array.isArray(native) ? native : [native], [{ headless: true, locale: true, comma: true, debug: true }]);
  await clickControl(debugPort, stop); await runtime("stopped", start);
  assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit();
  return { ...evidence, fieldErrorFocusAndDraftRetained: true, revertIsLocal: true, commaNewlineArgumentsAndOptionalClear: true, capturedReceiptPreservesOtherRecordAndFocus: true, realStorageLockAndCorruptReadRetainDraft: true, lostActualResponsePreservesNewerEditor: true, normalReopenUsesAcknowledgedStoreNotUnsavedDraft: true, explicitHistoricalRepairPreservesMetadataPathsCookies: true, unsupportedMetadataReadOnly: true, initialEmptyUnavailableAndKnownResourceReadsHonest: true, actualNativeSavedArgumentsObserved: true, normalNativeLaunchStop: true };

  async function settings(id) { const response = await request("/v1/runtime-settings"); assert.equal(response.status, 200); return response.body.items.find(row => row.id === id); }
  function metadata(row) { assert.equal(row.id, initial.id); assert.equal(row.profileId, initial.profileId); assert.equal(row.createdAt, initial.createdAt); }
  async function value(selector, expected) { await waitFor(() => evaluateBoolean(debugPort, `document.querySelector(${JSON.stringify(selector)})?.value === ${JSON.stringify(expected)}`), "native Settings value", 10000); }
  async function feedback(status) { await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-settings-feedback]')?.dataset.status === ${JSON.stringify(status)}`), "Settings " + status, 10000); }
  async function refreshSettings() { await clickControl(debugPort, ".view.active [data-refresh-view]"); await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('.view.active .status-line-inline')"), "Settings Refresh settles", 10000); }
  async function openSettings() { await clickControl(debugPort, '[data-view-target="settings"]'); await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('[data-settings-form] [name=\"mode\"]')) && !document.querySelector('.view.active .status-line-inline')"), "native Settings loaded", 10000); }
  async function runtime(status, selector) { await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector(${JSON.stringify(selector)})?.matches(':not(:disabled)'))`), "native runtime " + status, 60000); assert.equal((await request("/v1/profiles/profile-1/runtime-status")).body.status, status); }
  async function cookie() { const response = await request("/v1/browser-storage/browser-storage-1/export-cookies", "POST", {}); assert.equal(response.status, 200); assert.equal(response.body.result.cookies.find(row => row.name === "settingsNative")?.value, "retained"); }
}
async function unusedPort() { const server = createServer(); await new Promise(resolve => server.listen(0, "127.0.0.1", resolve)); const port = server.address().port; await new Promise(resolve => server.close(resolve)); return port; }
