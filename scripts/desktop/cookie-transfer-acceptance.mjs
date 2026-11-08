import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { basename, dirname } from "node:path";
import { createNativeDesktopControls } from "./native-desktop-controls.mjs";

export async function verifyCookieTransfer({ port, connection, snapshotId, storageId, primaryProfileId, secondaryProfileId, origin, storageFile, waitFor, onStep = () => {} }) {
  const { clickControl, clickDisabledControl, insertText, evaluate, evaluateBoolean, selectOptionWithKeys, withRequestGate } = createNativeDesktopControls({ waitFor });
  const original = await readSnapshot();
  const nativePointerReceipts = [];
  const formatSelector = "[data-cookie-buffer-format]";
  const expiry = Math.floor(Date.now() / 1000) + 86400;
  onStep("Netscape conversion and Save");
  await openBuffer();
  await insertText(port, "#cookie-origin", origin + "/account/login");
  await selectOptionWithKeys(port, formatSelector, "netscape");
  await settled();
  assert.match(await evaluate(port, "document.querySelector('#cookie-buffer').value"), /\tFALSE\t/);
  assert.deepEqual(await readSnapshot(), original, "presentation conversion cannot write the archive");
  const jar = `#HttpOnly_127.0.0.1\tFALSE\t/\tFALSE\t${expiry}\tformal-format\tjar-value\n`;
  await typeBuffer(jar);
  assert.equal(await evaluateBoolean(port, `document.querySelector('[data-cookie-row="0"] input')?.matches(':disabled') && document.querySelector('[data-cookie-action="add"]')?.disabled`), true);
  await clickControl(port, '[data-cookie-action="save"]');
  await waitFor(async () => (await readSnapshot()).cookies[0]?.value === "jar-value", "native Netscape Save persists owner-parsed Cookie", 10000);
  await settled();
  assert.equal((await readSnapshot()).cookies[0].httpOnly, true);
  assert.equal((await readSnapshot()).cookies[0].url, "http://127.0.0.1/");
  assert.equal((await readSnapshot()).cookies[0].expires, expiry);
  assert.equal(await evaluate(port, `document.querySelector('${formatSelector}').value`), "netscape");
  await insertText(port, '[data-cookie-row="0"] [name="value"]', "row-value");
  assert.equal(await evaluateBoolean(port, "document.querySelector('#cookie-buffer').disabled"), true);
  onStep("explicit row preview refresh");
  await openBuffer();
  await clickControl(port, '[data-cookie-action="convert"]');
  await settled();
  assert.match(await evaluate(port, "document.querySelector('#cookie-buffer').value"), /row-value/);
  assert.equal((await readSnapshot()).cookies[0].value, "jar-value");
  await clickControl(port, '[data-cookie-action="save"]');
  await waitFor(async () => (await readSnapshot()).cookies[0]?.value === "row-value", "row Save retains selected transfer format", 10000);
  await settled();
  await selectOptionWithKeys(port, formatSelector, "set-cookie");
  onStep("Set-Cookie Save and lossy conversion rejection");
  await settled();
  const header = "Set-Cookie: formal-format=header-value; Path=/; HttpOnly; SameSite=Lax; Max-Age=600\n";
  await typeBuffer(header);
  await clickControl(port, '[data-cookie-action="save"]');
  await waitFor(async () => (await readSnapshot()).cookies[0]?.value === "header-value", "native Set-Cookie Save persists owner flags", 10000);
  await settled();
  assert.equal((await readSnapshot()).cookies[0].sameSite, "Lax");
  const beforeLoss = await readSnapshot();
  await selectOptionWithKeys(port, formatSelector, "netscape", "set-cookie");
  await failed();
  assert.equal(await evaluate(port, `document.querySelector('${formatSelector}').value`), "set-cookie");
  assert.deepEqual(await readSnapshot(), beforeLoss);
  await typeBuffer("invalid=x; Partitioned\n");
  await clickControl(port, '[data-cookie-action="save"]');
  await failed();
  assert.equal(await evaluateBoolean(port, "document.querySelector('#cookie-buffer').value === 'invalid=x; Partitioned\\n' && document.querySelector('#cookie-buffer').getAttribute('aria-invalid') === 'true' && document.activeElement === document.querySelector('#cookie-buffer')"), true);
  assert.deepEqual(await readSnapshot(), beforeLoss);

  for (const outcome of ["success", "rejection", "unavailable", "context", "navigation"]) {
    onStep("held conversion " + outcome);
    await openBuffer();
    await typeBuffer(outcome === "rejection" ? "invalid=x; Partitioned\n" : header);
    let held, count = 0;
    await withRequestGate(port, [{ urlPattern: `${connection.url}/v1/browser-storage/${storageId}/cookie-transfer`, requestStage: "Request" }], async gate => {
      gate.handle(event => { held = event; count++; });
      await selectOptionWithKeys(port, formatSelector, "json", "set-cookie");
      await waitFor(() => Boolean(held), "actual owner conversion held", 10000);
      assert.equal(JSON.parse(held.request.postData).format, "json");
      nativePointerReceipts.push({ outcome, ...await clickDisabledControl(port, '[data-cookie-action="convert"]') });
      if (outcome === "context") {
        await selectOptionWithKeys(port, "[data-cookie-profile-select]", secondaryProfileId);
        await waitFor(() => evaluateBoolean(port, "!document.querySelector('.view.active .status-line-inline')"), "newer Cookie context loaded", 10000);
        await openBuffer();
        await typeBuffer("other Profile raw draft");
      } else if (outcome === "navigation") {
        await clickControl(port, '[data-view-target="proxies"]');
        await waitFor(() => evaluateBoolean(port, "document.querySelector('.view.active')?.dataset.view === 'proxies' && !document.querySelector('.view.active .status-line-inline')"), "newer view loaded during conversion", 10000);
      } else {
        await insertText(port, "#cookie-origin", origin + "/newer");
        await typeBuffer(`newer ${outcome} raw draft`);
      }
      let storedBytes;
      if (outcome === "unavailable") {
        assert.equal(basename(storageFile), "browserStorage.json"); assert.equal(basename(dirname(storageFile)), "persistence");
        storedBytes = await readFile(storageFile);
        await writeFile(storageFile, "{controlled-unavailable-transfer-store");
      }
      try {
        await gate.continue(held);
        await gate.waitForResponse(held, outcome === "rejection" ? 400 : outcome === "unavailable" ? 503 : 200);
      } finally { if (storedBytes) await writeFile(storageFile, storedBytes); }
      await evaluate(port, "new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))");
      assert.equal(count, 1);
      assert.deepEqual(await readSnapshot(), beforeLoss);
      if (outcome === "context") assert.equal(await evaluateBoolean(port, `document.querySelector('[data-cookie-profile-select]').value === ${JSON.stringify(secondaryProfileId)} && document.querySelector('#cookie-buffer').value === 'other Profile raw draft' && document.activeElement === document.querySelector('#cookie-buffer')`), true);
      else if (outcome === "navigation") assert.equal(await evaluateBoolean(port, "document.querySelector('.view.active')?.dataset.view === 'proxies'"), true);
      else {
        await settled();
        assert.equal(await evaluateBoolean(port, `document.querySelector('${formatSelector}').value === 'set-cookie' && document.querySelector('#cookie-origin').value === ${JSON.stringify(origin + "/newer")} && document.querySelector('#cookie-buffer').value === ${JSON.stringify(`newer ${outcome} raw draft`)} && document.activeElement === document.querySelector('#cookie-buffer')`), true);
        if (outcome === "unavailable") assert.equal(await evaluateBoolean(port, "document.querySelector('[data-action-feedback=\"browserStorage\"]')?.textContent.includes('conversion is unavailable')"), true);
      }
    });
    if (outcome === "navigation") await clickControl(port, '[data-view-target="browserStorage"]');
    if (outcome === "context") await selectOptionWithKeys(port, "[data-cookie-profile-select]", primaryProfileId);
    await waitFor(() => evaluateBoolean(port, `Boolean(document.querySelector('[data-cookie-set-select] option[value="${snapshotId}"]')) && !document.querySelector('.view.active .status-line-inline')`), "origin archive selectable after conversion", 10000);
    await selectOptionWithKeys(port, "[data-cookie-set-select]", snapshotId);
    // Each case restores its source format through the owner, rather than retargeting a stale result.
    const current = await evaluate(port, `document.querySelector('${formatSelector}').value`);
    if (current === "json") { await selectOptionWithKeys(port, formatSelector, "set-cookie"); await settled(); }
  }

  await typeBuffer(header);
  onStep("formatted live Import and Export");
  await openRuntime();
  await clickControl(port, '[data-action="browserStorage.importCookies"]');
  await waitFor(() => evaluateBoolean(port, "document.querySelector('[data-action-feedback=\"browserStorage\"]')?.dataset.status === 'ready' && !document.querySelector('[data-action=\"browserStorage.importCookies\"]').disabled"), "native formatted live Import acknowledged", 10000);
  const actual = await api("/export-cookies", {});
  assert.equal(actual.result.cookies.find(cookie => cookie.name === "formal-format")?.value, "header-value");
  assert.equal(actual.result.cookies.find(cookie => cookie.name === "formal-format")?.httpOnly, true);
  assert.equal(await evaluate(port, `document.querySelector('${formatSelector}').value`), "set-cookie");
  assert.deepEqual(await readSnapshot(), beforeLoss, "live import does not save the archive");
  await openRuntime();
  await clickControl(port, '[data-action="browserStorage.exportCookies"]');
  await waitFor(() => evaluateBoolean(port, "document.querySelector('[data-cookie-set-select]').value !== " + JSON.stringify(snapshotId) + " && !document.querySelector('[data-action=\"browserStorage.exportCookies\"]').disabled"), "native formatted Export selects persisted archive", 10000);
  assert.equal(await evaluate(port, `document.querySelector('${formatSelector}').value`), "set-cookie");
  await openBuffer();
  assert.match(await evaluate(port, "document.querySelector('#cookie-buffer').value"), /HttpOnly/);
  await selectOptionWithKeys(port, "[data-cookie-set-select]", snapshotId);
  onStep("restore original archive and native Cookies");
  await clickControl(port, '[data-cookie-action="revert"]');
  await selectOptionWithKeys(port, formatSelector, "json");
  await settled();
  await openBuffer();
  onStep("exact JSON archive path and refused lossy Set-Cookie conversion");
  const exactPathCookie = { name: "formal-path", value: "path-value", url: origin + "/", path: "/account\u00a0" };
  await typeBuffer(JSON.stringify([exactPathCookie]));
  await clickControl(port, '[data-cookie-action="save"]');
  await waitFor(async () => (await readSnapshot()).cookies[0]?.name === exactPathCookie.name, "native exact-path JSON archive Save", 10000);
  await settled(); assert.equal((await readSnapshot()).cookies[0].path, exactPathCookie.path);
  const exactPathSnapshot = await readSnapshot();
  await selectOptionWithKeys(port, formatSelector, "set-cookie", "json"); await failed();
  assert.deepEqual(await readSnapshot(), exactPathSnapshot);
  assert.equal(await evaluate(port, `document.querySelector('${formatSelector}').value`), "json");
  await typeBuffer(JSON.stringify(original.cookies));
  await clickControl(port, '[data-cookie-action="save"]');
  await waitFor(async () => JSON.stringify((await readSnapshot()).cookies) === JSON.stringify(original.cookies), "native JSON Save restores original archive", 10000);
  await settled();
  await openRuntime();
  await clickControl(port, '[data-action="browserStorage.clear"]');
  await waitFor(async () => (await api("/export-cookies", {})).result.cookies.length === 0, "native Clear restores blank browser Cookies", 10000);
  await waitFor(() => evaluateBoolean(port, "!document.querySelector('[data-action=\"browserStorage.clear\"]').disabled"), "live controls settle", 10000);
  return { nativeNetscapeSave: true, nativeHeaderSave: true, perSnapshotFormatOriginPreserved: true, lossyConversionRejected: true, exactPathArchiveAndLossRefusal: true, invalidSaveNoWritesAndFocus: true, unavailableStoragePreservesDraftAndReportsUnavailable: true, explicitRowPreviewRefresh: true, delayedConversionAndDuplicateClicks: true, newerInputContextAndViewRetained: true, formattedLiveImportExport: true, originalArchiveRestored: true, nativePointerReceipts };

  async function settled() { await waitFor(() => evaluateBoolean(port, "document.querySelector('[data-cookie-snapshot]')?.getAttribute('aria-busy') === 'false'"), "Cookie write settles", 10000); }
  async function failed() { await waitFor(() => evaluateBoolean(port, "document.querySelector('[data-action-feedback=\"browserStorage\"]')?.dataset.status === 'failed' && document.querySelector('[data-cookie-snapshot]')?.getAttribute('aria-busy') === 'false'"), "owner rejection visible", 10000); }
  async function typeBuffer(text) { await openBuffer(); await insertText(port, "#cookie-buffer", text); }
  async function openBuffer() { if (!await evaluateBoolean(port, "document.querySelector('.view.active .cookie-json')?.open")) await clickControl(port, ".view.active .cookie-json > summary"); }
  async function openRuntime() { if (!await evaluateBoolean(port, "document.querySelector('.view.active [data-cookie-runtime]')?.open")) await clickControl(port, ".view.active [data-cookie-runtime] > summary"); }
  async function api(suffix = "", body) {
    const response = await fetch(`${connection.url}/v1/browser-storage/${storageId}${suffix}`, { method: body === undefined ? "GET" : "POST", headers: { "x-maskpilot-token": connection.token, "content-type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: AbortSignal.timeout(10000) });
    assert.equal(response.status, 200); return response.json();
  }
  async function readSnapshot() { const snapshot = (await api()).browserStorage.snapshots.find(row => row.id === snapshotId); assert.ok(snapshot); return snapshot; }
}
