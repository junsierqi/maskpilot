import assert from "node:assert/strict";
import { createNativeDesktopControls } from "./native-desktop-controls.mjs";

/** Expands the formal flow at its existing real, populated Cookie archive. */
export async function verifyCookieSnapshotRename({ port, connection, snapshotId, storageId, primaryProfileId, secondaryProfileId, waitFor }) {
  const { clickControl, clickDisabledControl, insertText, evaluate, evaluateBoolean, selectOptionWithKeys, withRequestGate } = createNativeDesktopControls({ waitFor });
  const nativePointerReceipts = [];
  const endpoint = `${connection.url}/v1/browser-storage/${storageId}/snapshots/${snapshotId}`;
  const original = await readSnapshot();
  const rawDraft = "{unsaved transfer draft}";
  await openBuffer();
  await insertText(port, "#cookie-buffer", rawDraft);
  await insertText(port, "#cookie-set-name", "Name only");
  await clickControl(port, "#rename-cookie-set");
  await waitFor(async () => (await readSnapshot()).name === "Name only", "metadata-only native Rename persisted", 10000);
  await waitFor(() => evaluateBoolean(port, `document.querySelector('[data-cookie-snapshot]')?.getAttribute('aria-busy') === 'false'`), "metadata Rename acknowledgement", 10000);
  assert.equal(await evaluate(port, "document.querySelector('#cookie-buffer').value"), rawDraft);
  assert.deepEqual((await readSnapshot()).cookies, original.cookies);

  for (const outcome of ["success", "rejection", "context", "navigation"]) {
    const requested = outcome === "rejection" ? "" : `Held ${outcome}`;
    await insertText(port, "#cookie-set-name", requested);
    const before = await readSnapshot();
    await withRequestGate(port, [{ urlPattern: endpoint, requestStage: "Request" }], async gate => {
      let held, deliveries = 0, body;
      let networkId, loaded = false, responseStatus;
      await gate.send("Network.enable");
      gate.on("Network.requestWillBeSent", event => { if (event.request.url === endpoint && event.request.method === "PATCH") networkId = event.requestId; });
      gate.on("Network.responseReceived", event => { if (event.requestId === networkId) responseStatus = event.response.status; });
      gate.on("Network.loadingFinished", event => { if (event.requestId === networkId) loaded = true; });
      gate.handle(event => { held = event; deliveries++; body = JSON.parse(event.request.postData); });
      await clickControl(port, "#rename-cookie-set");
      await waitFor(() => Boolean(held), "real snapshot PATCH held before backend delivery", 10000);
      assert.deepEqual(body, { snapshot: { name: requested } }, "metadata requests must not carry Cookie contents");
      assert.equal(await evaluateBoolean(port, `['rename','save','new','deleteSnapshot'].every(action=>document.querySelector('[data-cookie-action="'+action+'"]')?.disabled)`), true);
      nativePointerReceipts.push({ outcome, ...await clickDisabledControl(port, "#rename-cookie-set") });
      if (outcome === "context") {
        await selectOptionWithKeys(port, "[data-cookie-profile-select]", secondaryProfileId);
        await waitFor(() => evaluateBoolean(port, `!document.querySelector('.view.active .status-line-inline')`), "other real Storage context loaded", 10000);
        await openBuffer();
        await insertText(port, "#cookie-buffer", "Other context unsaved text");
      } else if (outcome === "navigation") {
        await clickControl(port, '[data-view-target="proxies"]');
        await waitFor(() => evaluateBoolean(port, `document.querySelector('.view.active')?.dataset.view === 'proxies' && !document.querySelector('.view.active .status-line-inline')`), "newer real view loaded", 10000);
      } else {
        await insertText(port, "#cookie-set-name", `Newer ${outcome} name`);
        await insertText(port, "#cookie-buffer", `Newer ${outcome} raw text`);
      }
      await gate.continue(held);
      await waitFor(() => loaded && responseStatus === (outcome === "rejection" ? 400 : 200), "actual metadata response body delivered", 10000);
      await evaluate(port, "new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
      await waitFor(async () => {
        const snapshot = await readSnapshot();
        if (outcome === "rejection") return snapshot.name === before.name && await evaluateBoolean(port, `document.querySelector('[data-action-feedback="browserStorage"]')?.dataset.status === 'failed'`);
        return snapshot.name === requested;
      }, "actual accepted or rejected metadata response", 10000);
      assert.equal(deliveries, 1, "duplicate native pointer input cannot dispatch another PATCH");
      assert.deepEqual((await readSnapshot()).cookies, original.cookies);
      assert.equal((await readSnapshot()).createdAt, original.createdAt);
      if (outcome === "context") {
        assert.equal(await evaluateBoolean(port, `document.querySelector('[data-cookie-profile-select]')?.value === ${JSON.stringify(secondaryProfileId)} && document.querySelector('#cookie-buffer')?.value === 'Other context unsaved text' && document.activeElement === document.querySelector('#cookie-buffer')`), true);
      } else if (outcome === "navigation") {
        assert.equal(await evaluateBoolean(port, `document.querySelector('.view.active')?.dataset.view === 'proxies'`), true);
      } else {
        await waitFor(() => evaluateBoolean(port, `document.querySelector('[data-cookie-snapshot]')?.getAttribute('aria-busy') === 'false'`), "pending rename controls settle without remounting", 10000);
        assert.equal(await evaluateBoolean(port, `document.querySelector('#cookie-set-name')?.value === ${JSON.stringify(`Newer ${outcome} name`)} && document.querySelector('#cookie-buffer')?.value === ${JSON.stringify(`Newer ${outcome} raw text`)} && document.activeElement === document.querySelector('#cookie-buffer')`), true);
      }
    });
    if (outcome === "navigation") await clickControl(port, '[data-view-target="browserStorage"]');
    if (outcome === "context") await selectOptionWithKeys(port, "[data-cookie-profile-select]", primaryProfileId);
    await waitFor(() => evaluateBoolean(port, `Boolean(document.querySelector('[data-cookie-set-select] option[value="${snapshotId}"]')) && !document.querySelector('.view.active .status-line-inline')`), "original archive remains selectable", 10000);
    await selectOptionWithKeys(port, "[data-cookie-set-select]", snapshotId);
  }

  const beforeInvalid = await readSnapshot();
  await insertText(port, "#cookie-set-name", "");
  await clickControl(port, "#rename-cookie-set");
  await waitFor(() => evaluateBoolean(port, `document.querySelector('#cookie-set-name')?.getAttribute('aria-invalid') === 'true' && document.activeElement === document.querySelector('#cookie-set-name')`), "owner name error preserves invalid input and native focus", 10000);
  assert.equal(await evaluate(port, "document.querySelector('#cookie-set-name').value"), "");
  assert.deepEqual(await readSnapshot(), beforeInvalid);
  await insertText(port, "#cookie-set-name", original.name);
  await clickControl(port, "#rename-cookie-set");
  await waitFor(async () => (await readSnapshot()).name === original.name, "native Rename restores original archive name", 10000);
  await waitFor(() => evaluateBoolean(port, `document.querySelector('[data-cookie-snapshot]')?.getAttribute('aria-busy') === 'false'`), "restored metadata request completed", 10000);
  await clickControl(port, '[data-cookie-action="revert"]');
  await waitFor(() => evaluateBoolean(port, `document.querySelector('[data-cookie-row="0"] [name="value"]')?.value === ${JSON.stringify(original.cookies[0].value)}`), "explicit native Revert clears only the unsaved draft", 10000);
  assert.deepEqual((await readSnapshot()).cookies, original.cookies);
  return { metadataOnly: true, dirtyRawPreserved: true, delayedSuccessAndActualRejection: true, duplicateNativeClickBlocked: true, nativePointerReceipts, newerNameRawAndFocusPreserved: true, otherProfileContextPreserved: true, newerViewPreserved: true, ownerNameErrorFocused: true, explicitRevertAndOriginalArchiveRestored: true };

  async function openBuffer() {
    if (!await evaluateBoolean(port, "document.querySelector('.view.active .cookie-json')?.open")) await clickControl(port, ".view.active .cookie-json > summary");
  }
  async function readSnapshot() {
    const response = await fetch(`${connection.url}/v1/browser-storage/${storageId}`, { headers: { "x-maskpilot-token": connection.token }, signal: AbortSignal.timeout(10000) });
    assert.equal(response.status, 200);
    const snapshot = (await response.json()).browserStorage.snapshots.find(snapshot => snapshot.id === snapshotId);
    assert.ok(snapshot);
    return snapshot;
  }
}
