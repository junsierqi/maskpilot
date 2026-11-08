import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { closeWindowsWithUserAction } from "./native-desktop-controls.mjs";

/** Drop real committed replies; never replace server data or simulate a commit. */
export async function acceptWriteReceipts(context) {
  const { appData, debugPort, controls, startDesktop, request, normalExit, capture, waitFor, getDesktop, setStep } = context;
  const { clickControl, replaceInputText, selectOptionWithKeys, evaluateBoolean, evaluateJson, withRequestGate } = controls;
  const receipts = [], network = [];
  const server = createServer((req, res) => {
    network.push({ path: req.url, cookie: req.headers.cookie || "" });
    res.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" }); res.end("<title>Receipt verification</title>");
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  async function dropReply(name, path, method, status, action, committed, settled) {
    setStep(name);
    await withRequestGate(debugPort, [{ urlPattern: `*${path}`, requestStage: "Response" }], async gate => {
      let held;
      gate.handle(event => event.request.method === method ? (held = event) : gate.continue(event));
      await action(); await waitFor(() => held, `${name} real committed response`, 10000);
      assert.equal(held.responseStatusCode, status); await committed(held);
      await gate.fail(held); await waitFor(settled, `${name} error receipt presented`, 10000);
      await capture(`write-receipt-${receipts.length + 1}.png`);
      assert.match(await evaluateJson(debugPort, "document.querySelector('.status-strip').textContent"), /could not be confirmed/i, name);
      receipts.push({ name, method, status, actualEffectObservedBeforeReplyLoss: true, unconfirmedFeedback: true });
    });
  }
  const cookieSettled = () => evaluateBoolean(debugPort, "Boolean(document.querySelector('[data-action-feedback=\"browserStorage\"][data-status=\"failed\"]')) && !document.querySelector('[data-cookie-snapshot][aria-busy=\"true\"]')");
  const detail = async () => { const response = await request("/v1/browser-storage/browser-storage-1"); assert.equal(response.status, 200); return response.body.browserStorage; };
  async function closeDraft(drawer) {
    const cdp = await controls.connectRenderer(debugPort); let replied;
    const off = cdp.on("Page.javascriptDialogOpening", () => { replied = cdp.send("Page.handleJavaScriptDialog", { accept: true }); });
    try {
      await cdp.send("Page.enable"); await clickControl(debugPort, `${drawer} [data-editor-close]`);
      await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('.drawer.open')"), "native draft discard has closed", 10000);
      if (replied) await replied;
    } finally { off(); cdp.close(); }
  }
  async function navigateForCookie(path) {
    const response = await request("/v1/profiles/profile-1/browser-control", "POST", { action: "navigate", url: origin + path });
    assert.equal(response.status, 200); return network.filter(row => row.path === path).at(-1)?.cookie;
  }
  async function openRuntime() {
    if (!await evaluateBoolean(debugPort, "document.querySelector('[data-cookie-runtime]')?.open === true")) await clickControl(debugPort, '[data-cookie-runtime] > summary');
  }
  try {
    await startDesktop();
    setStep("metadata Save committed but its actual response is lost");
    await clickControl(debugPort, '[data-inline-row="profile-1"][data-inline-action="profile.edit"]');
    await replaceInputText(debugPort, '#profile-drawer.open [name="name"]', "Unconfirmed metadata commit");
    await dropReply("Profile metadata Save", "/v1/profiles/profile-1", "PATCH", 200,
      () => clickControl(debugPort, '#profile-drawer.open [data-editor-save]'),
      async () => assert.equal((await request("/v1/profiles")).body.profiles.find(row => row.id === "profile-1").name, "Unconfirmed metadata commit"),
      () => evaluateBoolean(debugPort, "Boolean(document.querySelector('#profile-drawer.open [data-editor-save]:not(:disabled)'))"));
    assert.equal(await evaluateBoolean(debugPort, "document.querySelector('#profile-drawer.open [name=\"name\"]').value === 'Unconfirmed metadata commit'"), true);
    const profileBytes = await readFile(join(appData, "persistence", "profiles.json"));
    await clickControl(debugPort, '#profile-drawer.open [data-step="cookies"]');
    await clickControl(debugPort, '#profile-drawer.open [data-cookie="json"]');
    await replaceInputText(debugPort, '#profile-drawer.open [name="initialCookies"]', "{invalid");
    await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
    await waitFor(() => evaluateBoolean(debugPort, "document.activeElement?.name === 'initialCookies' && document.activeElement.getAttribute('aria-invalid') === 'true'"), "local invalid JSON remains a definitive validation error", 10000);
    assert.doesNotMatch(await evaluateJson(debugPort, "document.querySelector('.status-strip').textContent"), /could not be confirmed/i);
    assert.deepEqual(await readFile(join(appData, "persistence", "profiles.json")), profileBytes);
    await closeDraft("#profile-drawer.open");
    await clickControl(debugPort, '[data-action="profile.create"]');
    await replaceInputText(debugPort, '#profile-drawer.open [name="name"]', "Unconfirmed Profile create");
    let createdId;
    await dropReply("Profile create", "/v1/profiles", "POST", 201,
      () => clickControl(debugPort, '#profile-drawer.open [data-editor-save]'),
      async held => {
        createdId = JSON.parse(held.request.postData).profile.id;
        const created = (await request("/v1/profiles")).body.profiles.filter(row => row.name === "Unconfirmed Profile create");
        assert.equal(created.length, 1); assert.equal(created[0].id, createdId);
        assert.notEqual(created[0].references.browserStorageId, "browser-storage-1");
      },
      () => evaluateBoolean(debugPort, "Boolean(document.querySelector('#profile-drawer.open [data-editor-save]:not(:disabled)'))"));
    await withRequestGate(debugPort, [{ urlPattern: "*/v1/profiles", requestStage: "Response" }], async gate => {
      let held; gate.handle(event => event.request.method === "POST" ? (held = event) : gate.continue(event));
      await clickControl(debugPort, '#profile-drawer.open [data-editor-save]');
      await waitFor(() => held, "explicit checked retry after independent commit inspection", 10000);
      assert.equal(held.responseStatusCode, 201);
      assert.equal(held.responseHeaders.find(header => header.name.toLowerCase() === "x-maskpilot-idempotency-replay")?.value, "true");
      await gate.continue(held); await gate.waitForResponse(held, 201);
      await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#profile-drawer.open')"), "replayed creation acknowledgement closes its own draft", 10000);
    });
    assert.equal((await request("/v1/profiles")).body.profiles.filter(row => row.id === createdId).length, 1);

    await clickControl(debugPort, '[data-view-target="proxies"]');
    await clickControl(debugPort, '[data-action="proxy.create"]');
    await replaceInputText(debugPort, '#asset-drawer.open [name="name"]', "Unconfirmed Proxy create");
    await replaceInputText(debugPort, '#asset-drawer.open [name="host"]', "127.0.0.1");
    await replaceInputText(debugPort, '#asset-drawer.open [name="port"]', "9017");
    await dropReply("Proxy editor create", "/v1/proxies", "POST", 201,
      () => clickControl(debugPort, '#asset-drawer.open [data-editor-save]'),
      async () => assert.ok((await request("/v1/proxies")).body.proxies.some(row => row.name === "Unconfirmed Proxy create")),
      () => evaluateBoolean(debugPort, "Boolean(document.querySelector('#asset-drawer.open [data-editor-save]:not(:disabled)'))"));
    await closeDraft("#asset-drawer.open");
    assert.equal((await request("/v1/fingerprints/fingerprint-1", "PATCH", { fingerprint: { schema: { locale: { locale: "fr-FR", languages: ["fr-FR", "fr"], timezone: "Europe/Paris" } } } })).status, 200);
    const fingerprintBefore = (await request("/v1/fingerprints")).body.fingerprints.find(row => row.id === "fingerprint-1");
    await clickControl(debugPort, '[data-view-target="fingerprints"]');
    await clickControl(debugPort, '[data-inline-row="fingerprint-1"][data-inline-action="fingerprint.edit"]');
    assert.equal(await evaluateBoolean(debugPort, "document.querySelectorAll('#asset-drawer.open [name=\"name\"]').length === 1 && !document.querySelector('#asset-drawer.open [name=\"assetName\"]')"), true);
    const fingerprintBytes = await readFile(join(appData, "persistence", "fingerprints.json"));
    await replaceInputText(debugPort, '#asset-drawer.open [name="name"]', "");
    await clickControl(debugPort, '#asset-drawer.open [data-editor-save]');
    await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('#asset-drawer.open [data-editor-save]:not(:disabled)')) && document.querySelector('.status-strip').getAttribute('data-status') === 'error'"), "actual empty fingerprint name rejected", 10000);
    assert.doesNotMatch(await evaluateJson(debugPort, "document.querySelector('.status-strip').textContent"), /could not be confirmed/i);
    assert.deepEqual(await readFile(join(appData, "persistence", "fingerprints.json")), fingerprintBytes);
    await replaceInputText(debugPort, '#asset-drawer.open [name="name"]', "Unconfirmed Fingerprint name");
    await dropReply("Fingerprint editor Save", "/v1/fingerprints/fingerprint-1", "PATCH", 200,
      () => clickControl(debugPort, '#asset-drawer.open [data-editor-save]'),
      async () => {
        const actual = (await request("/v1/fingerprints")).body.fingerprints.find(row => row.id === "fingerprint-1");
        assert.equal(actual.name, "Unconfirmed Fingerprint name"); assert.deepEqual(actual.schema, fingerprintBefore.schema);
        assert.equal(actual.createdAt, fingerprintBefore.createdAt); assert.equal(actual.id, fingerprintBefore.id);
      },
      () => evaluateBoolean(debugPort, "Boolean(document.querySelector('#asset-drawer.open [data-editor-save]:not(:disabled)'))"));
    await closeDraft("#asset-drawer.open");
    await clickControl(debugPort, '.view.active [data-refresh-view]');
    await waitFor(() => evaluateBoolean(debugPort, "document.querySelector('.view.active').textContent.includes('Unconfirmed Fingerprint name') && !document.querySelector('.view.active .status-line-inline')"), "current saved fingerprint before native Duplicate", 10000);
    await clickControl(debugPort, '[data-template-duplicate="fingerprint-1"]');
    await replaceInputText(debugPort, '#asset-drawer.open [name="name"]', "Receipt schema copy");
    await dropReply("Fingerprint metadata duplicate", "/v1/fingerprints", "POST", 201,
      () => clickControl(debugPort, '#asset-drawer.open [data-editor-save]'),
      async () => {
        const copy = (await request("/v1/fingerprints")).body.fingerprints.find(row => row.name === "Receipt schema copy");
        assert.ok(copy && copy.id !== fingerprintBefore.id); assert.deepEqual(copy.schema, fingerprintBefore.schema);
      },
      () => evaluateBoolean(debugPort, "Boolean(document.querySelector('#asset-drawer.open [data-editor-save]:not(:disabled)'))"));
    await closeDraft("#asset-drawer.open");
    const deleteId = "receipt-delete-proxy";
    assert.equal((await request("/v1/proxies", "POST", { proxy: { id: deleteId, name: "Delete receipt", type: "http", host: "127.0.0.1", port: 9018 } })).status, 201);
    await clickControl(debugPort, '[data-view-target="proxies"]');
    await clickControl(debugPort, '.view.active [data-refresh-view]');
    await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-inline-row="${deleteId}"]'))`), "actual unbound Proxy row", 10000);
    await dropReply("Proxy Delete", `/v1/proxies/${deleteId}`, "DELETE", 200,
      () => clickControl(debugPort, `[data-inline-row="${deleteId}"][data-inline-action="proxy.delete"]`),
      async () => assert.equal((await request("/v1/proxies")).body.proxies.some(row => row.id === deleteId), false),
      () => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-row-id="${deleteId}"] [data-action-feedback="proxies"][data-status="failed"]'))`));

    const snapshotId = "receipt-snapshot";
    const cookies = [{ name: "receiptCookie", value: "receipt-after-import", domain: "127.0.0.1", path: "/" }];
    assert.equal((await request("/v1/browser-storage/browser-storage-1/snapshots", "POST", { snapshot: { id: snapshotId, name: "Receipt snapshot", cookies: [] } })).status, 200);
    assert.equal((await request("/v1/profiles/profile-1", "PATCH", { profile: { startupUrl: origin + "/initial" } })).status, 200);
    await clickControl(debugPort, '[data-view-target="profiles"]');
    await clickControl(debugPort, '.view.active [data-refresh-view]');
    await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('[data-inline-row=\"profile-1\"][data-inline-action=\"profile.start\"]:not(:disabled)'))"), "current native Start", 10000);
    await clickControl(debugPort, '[data-inline-row="profile-1"][data-inline-action="profile.start"]');
    await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('[data-inline-row=\"profile-1\"][data-inline-action=\"profile.stop\"]:not(:disabled)'))"), "actual owned browser running", 30000);
    const nativeLocale = await request("/v1/profiles/profile-1/browser-control", "POST", { action: "evaluateJson", expression: "navigator.language" });
    assert.equal(nativeLocale.status, 200); assert.equal(nativeLocale.body.evaluation.value, "fr-FR", "Metadata-only rename must retain the configured native locale");
    await clickControl(debugPort, '[data-view-target="browserStorage"]');
    await selectOptionWithKeys(debugPort, '[data-cookie-profile-select]', "profile-1");
    await selectOptionWithKeys(debugPort, '[data-cookie-set-select]', snapshotId);
    await replaceInputText(debugPort, '#cookie-set-name', "Unconfirmed archive name");
    await dropReply("Cookie Rename", `/v1/browser-storage/browser-storage-1/snapshots/${snapshotId}`, "PATCH", 200,
      () => clickControl(debugPort, '#rename-cookie-set'),
      async () => assert.equal((await detail()).snapshots.find(row => row.id === snapshotId).name, "Unconfirmed archive name"), cookieSettled);
    const storageBytes = await readFile(join(appData, "persistence", "browserStorage.json"));
    await replaceInputText(debugPort, '#cookie-set-name', "");
    await clickControl(debugPort, '#rename-cookie-set');
    await waitFor(() => evaluateBoolean(debugPort, "document.querySelector('#cookie-set-name')?.getAttribute('aria-invalid') === 'true'"), "actual owner name rejection", 10000);
    assert.doesNotMatch(await evaluateJson(debugPort, "document.querySelector('.status-strip').textContent"), /could not be confirmed/i);
    assert.deepEqual(await readFile(join(appData, "persistence", "browserStorage.json")), storageBytes);
    await replaceInputText(debugPort, '#cookie-set-name', "Unconfirmed archive name");
    await clickControl(debugPort, '.cookie-json > summary');
    await replaceInputText(debugPort, '#cookie-buffer', JSON.stringify(cookies));
    await dropReply("Cookie archive Save", "/v1/browser-storage/browser-storage-1/snapshots", "POST", 200,
      () => clickControl(debugPort, '[data-cookie-action="save"]'),
      async () => assert.equal((await detail()).snapshots.find(row => row.id === snapshotId).cookies[0].value, cookies[0].value), cookieSettled);
    assert.equal(await evaluateBoolean(debugPort, `document.querySelector('#cookie-buffer').value === ${JSON.stringify(JSON.stringify(cookies))}`), true);
    await openRuntime();
    await withRequestGate(debugPort, [{ urlPattern: "*/cookie-transfer", requestStage: "Response" }], async gate => {
      let held; gate.handle(event => (held = event));
      await clickControl(debugPort, '[data-action="browserStorage.importCookies"]');
      await waitFor(() => held, "actual read-only conversion held before import", 10000); assert.equal(held.responseStatusCode, 200);
      await gate.fail(held); await waitFor(cookieSettled, "conversion failure is explicit", 10000);
      assert.doesNotMatch(await evaluateJson(debugPort, "document.querySelector('.status-strip').textContent"), /could not be confirmed/i);
      assert.equal(await navigateForCookie("/conversion-failed"), "");
    });
    const liveSettled = () => evaluateBoolean(debugPort, "Boolean(document.querySelector('[data-action-feedback=\"browserStorage\"][data-status=\"failed\"]')) && document.querySelector('[data-action=\"browserStorage.importCookies\"]')?.disabled === false");
    await dropReply("Live Cookie Import", "/v1/browser-storage/browser-storage-1/import-cookies", "POST", 202,
      async () => { await openRuntime(); await clickControl(debugPort, '[data-action="browserStorage.importCookies"]'); },
      async () => assert.equal(await navigateForCookie("/import-applied"), "receiptCookie=receipt-after-import"), liveSettled);
    await dropReply("Live Cookie Clear", "/v1/browser-storage/browser-storage-1/clear", "POST", 202,
      async () => { await openRuntime(); await clickControl(debugPort, '[data-action="browserStorage.clear"]'); },
      async () => assert.equal(await navigateForCookie("/clear-applied"), ""), liveSettled);
    const exportIds = (await detail()).snapshots.map(row => row.id);
    await dropReply("Live Cookie Export archive", "/v1/browser-storage/browser-storage-1/export-cookies", "POST", 200,
      async () => { await openRuntime(); await clickControl(debugPort, '[data-action="browserStorage.exportCookies"]'); },
      async () => assert.equal((await detail()).snapshots.filter(row => !exportIds.includes(row.id)).length, 1), liveSettled);
    assert.equal(await evaluateBoolean(debugPort, `document.querySelector('[data-cookie-set-select]').value === '${snapshotId}'`), true);
    await dropReply("Cookie archive Delete", `/v1/browser-storage/browser-storage-1/snapshots/${snapshotId}`, "DELETE", 200,
      () => clickControl(debugPort, '[data-cookie-action="deleteSnapshot"]'),
      async () => assert.equal((await detail()).snapshots.some(row => row.id === snapshotId), false), cookieSettled);
    await dropReply("Cookie archive New", "/v1/browser-storage/browser-storage-1/snapshots", "POST", 200,
      () => clickControl(debugPort, '[data-cookie-action="new"]'),
      async held => assert.ok((await detail()).snapshots.some(row => row.id === JSON.parse(held.request.postData).snapshot.id)), cookieSettled);
    await clickControl(debugPort, '[data-view-target="profiles"]');
    await clickControl(debugPort, '[data-inline-row="profile-1"][data-inline-action="profile.stop"]');
    await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('[data-inline-row=\"profile-1\"][data-inline-action=\"profile.start\"]:not(:disabled)'))"), "native normal Stop after unknown replies", 15000);
    assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit();
    await startDesktop();
    assert.equal((await request("/v1/profiles")).body.profiles.find(row => row.id === "profile-1").name, "Unconfirmed metadata commit");
    const fingerprintAfterReopen = (await request("/v1/fingerprints")).body.fingerprints.find(row => row.id === "fingerprint-1");
    assert.equal(fingerprintAfterReopen.name, "Unconfirmed Fingerprint name"); assert.deepEqual(fingerprintAfterReopen.schema, fingerprintBefore.schema);
    assert.equal((await detail()).snapshots.some(row => row.id === snapshotId), false);
    assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit();
    return { actualCommittedRepliesLost: receipts, localValidationDoesNotClaimRemoteUncertainty: true, definitiveOwnerRejectionNoWrites: true, readOnlyConversionFailureNeverStartsLiveImport: true, nativeCookieHeaderEffectsIndependentlyObserved: true, canonicalFingerprintNameAndSourceSchemaPreserved: true, metadataRenameKeepsNativeConfiguredLocale: true, profileCreateRetryUsesActualIdempotencyReplayWithoutDuplicate: true, selectedDraftRetained: true, normalStopCloseReopenPreservesActualEffects: true };
  } finally { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
}
