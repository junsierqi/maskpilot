import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { closeWindowsWithUserAction } from "./native-desktop-controls.mjs";

export async function acceptResourceNavigation({ appData, debugPort, controls, startDesktop, request, normalExit, capture, waitFor, getDesktop, setStep }) {
  const { clickControl, replaceInputText, evaluateBoolean, withRequestGate } = controls;
  await startDesktop();
  const file = join(appData, "persistence", "proxies.json");
  setStep("bound resource response cannot replace a newer native Profile draft");
  await withRequestGate(debugPort, [{ urlPattern: "*/v1/proxies", requestStage: "Response" }], async gate => {
    let held;
    gate.handle(async event => { if (!held && event.request.method === "GET") held = event; else await gate.continue(event); });
    await clickControl(debugPort, '[data-resource-action="proxy"][data-profile-id="profile-1"]');
    await waitFor(() => held, "actual resource read response held", 10000);
    assert.equal(held.responseStatusCode, 200);
    await clickControl(debugPort, '[data-view-target="profiles"]');
    await clickControl(debugPort, '[data-action="profile.create"]');
    const input = '#profile-drawer.open [name="name"]';
    await replaceInputText(debugPort, input, "Newer resource-navigation draft");
    await gate.continue(held); await gate.waitForResponse(held, 200);
    await controls.evaluate(debugPort, "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
    await capture("resource-newer-draft.png");
    assert.equal(await evaluateBoolean(debugPort, `document.querySelector(${JSON.stringify(input)})?.value === 'Newer resource-navigation draft' && document.activeElement === document.querySelector(${JSON.stringify(input)}) && !document.querySelector('#asset-drawer.open')`), true);
  });
  setStep("cancelled native navigation retains its draft and current view");
  const observer = await controls.connectRenderer(debugPort);
  let acceptDialog = false, dialogs = 0, closedDialogs = 0;
  const dialogWork = new Set();
  const offOpen = observer.on("Page.javascriptDialogOpening", () => {
    dialogs++;
    const work = observer.send("Page.handleJavaScriptDialog", { accept: acceptDialog });
    dialogWork.add(work); void work.finally(() => dialogWork.delete(work));
  });
  const offClose = observer.on("Page.javascriptDialogClosed", () => { closedDialogs++; });
  try {
    await observer.send("Page.enable");
    await clickControl(debugPort, '[data-view-target="proxies"]');
    await waitFor(() => dialogs === 1 && closedDialogs === 1, "actual declined discard dialog closed", 10000);
    assert.equal(await evaluateBoolean(debugPort, "document.querySelector('.view.active')?.dataset.view === 'profiles' && document.querySelector('#profile-drawer.open [name=\"name\"]')?.value === 'Newer resource-navigation draft'"), true);
    acceptDialog = true;
    await clickControl(debugPort, '[data-view-target="profiles"]');
    await waitFor(() => closedDialogs === 2, "actual confirmed discard dialog closed", 10000);
    await readyProfiles();
  } finally { offOpen(); offClose(); await Promise.all([...dialogWork]); observer.close(); }

  setStep("successful bound resource opens exact current owner data without writes");
  assert.equal((await request("/v1/proxies/proxy-1", "PATCH", { proxy: { name: "Exact resource", type: "http", host: "127.0.0.1", port: 9137 } })).status, 200);
  await clickControl(debugPort, ".view.active [data-refresh-view]"); await readyProfiles();
  const original = await readFile(file);
  await clickControl(debugPort, '[data-resource-action="proxy"][data-profile-id="profile-1"]');
  await waitFor(() => evaluateBoolean(debugPort, "document.querySelector('#asset-drawer.open [name=\"name\"]')?.value === 'Exact resource' && document.querySelector('#asset-drawer.open [name=\"port\"]')?.value === '9137'"), "exact live Proxy editor loaded", 10000);
  assert.deepEqual(await readFile(file), original);
  await clickControl(debugPort, '#asset-drawer.open [data-editor-close]');
  await clickControl(debugPort, '[data-view-target="profiles"]'); await readyProfiles();

  for (const fault of ["unavailable", "missing"]) {
    setStep("actual " + fault + " bound resource cannot open fabricated editor");
    const injected = fault === "unavailable" ? "{controlled-resource-read-failure" : JSON.stringify(JSON.parse(original.toString("utf8")).filter(row => !(row.data.kind === "proxy" && row.data.id === "proxy-1")));
    try {
      await writeFile(file, injected);
      await withRequestGate(debugPort, [{ urlPattern: "*/v1/proxies", requestStage: "Response" }], async gate => {
        let held; gate.handle(event => { held = event; });
        await clickControl(debugPort, '[data-resource-action="proxy"][data-profile-id="profile-1"]');
        await waitFor(() => held, "actual resource failure response held", 10000);
        const status = fault === "unavailable" ? 503 : 200; assert.equal(held.responseStatusCode, status);
        await gate.continue(held); await gate.waitForResponse(held, status);
      });
      await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open') && document.querySelector('.status-strip')?.dataset.status === 'error'"), "resource failure stays unavailable without editable defaults", 10000);
      assert.equal(await readFile(file, "utf8"), injected); await capture(`resource-${fault}.png`);
    } finally { await writeFile(file, original); }
    await clickControl(debugPort, '[data-view-target="profiles"]'); await readyProfiles();
  }

  setStep("late resource response preserves newer Settings view, input and focus");
  const settingsFile = join(appData, "persistence", "runtimeSettings.json"), settingsBefore = await readFile(settingsFile);
  await withRequestGate(debugPort, [{ urlPattern: "*/v1/proxies", requestStage: "Response" }], async gate => {
    let held; gate.handle(event => { held = event; });
    await clickControl(debugPort, '[data-resource-action="proxy"][data-profile-id="profile-1"]');
    await waitFor(() => held, "actual resource read held before newer view", 10000);
    await clickControl(debugPort, '[data-view-target="settings"]');
    const input = '[data-settings-form] [name="browserUiLocale"]';
    await replaceInputText(debugPort, input, "fr-FR");
    await gate.continue(held); await gate.waitForResponse(held, 200);
    await controls.evaluate(debugPort, "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
    assert.equal(await evaluateBoolean(debugPort, `document.querySelector('.view.active')?.dataset.view === 'settings' && document.querySelector(${JSON.stringify(input)})?.value === 'fr-FR' && document.activeElement === document.querySelector(${JSON.stringify(input)}) && !document.querySelector('#asset-drawer.open')`), true);
    assert.deepEqual(await readFile(settingsFile), settingsBefore);
  });

  setStep("newer resource read and editor outrank an older pending read");
  assert.equal((await request("/v1/proxies", "POST", { proxy: { id: "navigation-proxy", name: "Second resource", type: "http", host: "127.0.0.1", port: 9138 } })).status, 201);
  assert.equal((await request("/v1/profiles", "POST", { profile: { id: "navigation-other", name: "Other resource owner", fingerprintId: "fingerprint-1", proxyId: "navigation-proxy", browserStorageId: "navigation-storage", runtimeSettingsId: "navigation-settings" } })).status, 201);
  await clickControl(debugPort, '[data-view-target="profiles"]');
  await clickControl(debugPort, ".view.active [data-refresh-view]"); await readyProfiles();
  const beforePending = await readFile(file);
  await withRequestGate(debugPort, [{ urlPattern: "*/v1/proxies", requestStage: "Response" }], async gate => {
    let first, reads = 0; gate.handle(async event => { reads++; if (!first) first = event; else await gate.continue(event); });
    await clickControl(debugPort, '[data-resource-action="proxy"][data-profile-id="profile-1"]');
    await waitFor(() => first, "first actual resource read held", 10000);
    await clickControl(debugPort, '[data-view-target="profiles"]'); await readyProfiles();
    await clickControl(debugPort, '[data-resource-action="proxy"][data-profile-id="navigation-other"]');
    await waitFor(() => evaluateBoolean(debugPort, "document.querySelector('#asset-drawer.open [name=\"name\"]')?.value === 'Second resource'"), "second actual resource read opens exact newer resource", 10000);
    assert.equal(reads, 2, "A pending automatic read must not substitute for the requested resource read");
    const name = '#asset-drawer.open [name="name"]'; await replaceInputText(debugPort, name, "Newer second resource draft");
    await gate.continue(first); await gate.waitForResponse(first, 200);
    await controls.evaluate(debugPort, "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
    assert.equal(await evaluateBoolean(debugPort, `document.querySelector(${JSON.stringify(name)})?.value === 'Newer second resource draft' && document.activeElement === document.querySelector(${JSON.stringify(name)})`), true);
    assert.deepEqual(await readFile(file), beforePending);
  });
  assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit();
  await startDesktop(); assert.deepEqual(await readFile(file), beforePending);
  assert.equal((await request("/v1/profiles")).body.profiles.some(row => row.name === "Newer resource-navigation draft"), false);
  assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit();
  return { actualHeldResourceReadPreservesNewerDraftAndFocus: true, cancelledNavigationPreservesCurrentViewAndDraft: true, exactLiveResourceOpensWithoutWrites: true,
    failedAndMissingReadsCannotOpenEditableDefaults: true, newerViewInputAndFocusPreserved: true, newerReadAndResourceEditorPreserved: true, normalReopenHasNoUnsavedWrites: true };

  async function readyProfiles() { await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('[data-profile-select=\"profile-1\"]')) && !document.querySelector('.view.active .status-line-inline')"), "actual Profiles loaded", 10000); }
}
