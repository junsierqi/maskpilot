import "../scripts/artifacts/environment.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";

async function freePort() {
  const server = createPortServer(); await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); });
  const port = server.address().port; await new Promise(done => server.close(done)); return port;
}
async function writeState(value) {
  localStorage.setItem("transfer", value); sessionStorage.setItem("transfer", value);
  const db = await new Promise((done, reject) => { const r = indexedDB.open("transfer", 1); r.onupgradeneeded = () => r.result.createObjectStore("values"); r.onsuccess = () => done(r.result); r.onerror = () => reject(r.error); });
  await new Promise((done, reject) => { const tx = db.transaction("values", "readwrite"); tx.objectStore("values").put({ value, binary: new Uint8Array([0, 127, 255]) }, "data"); tx.oncomplete = done; tx.onerror = () => reject(tx.error); }); db.close();
  await (await caches.open("transfer")).put("/data", new Response(value));
  await navigator.serviceWorker.register(`/sw.js?value=${value}`); await navigator.serviceWorker.ready;
  return true;
}
async function readState() {
  let indexed = null;
  if ((await indexedDB.databases()).some(x => x.name === "transfer")) {
    const db = await new Promise((done, reject) => { const r = indexedDB.open("transfer"); r.onsuccess = () => done(r.result); r.onerror = () => reject(r.error); });
    indexed = await new Promise((done, reject) => { const tx = db.transaction("values", "readonly"), r = tx.objectStore("values").get("data"); tx.oncomplete = () => done(r.result ? { value: r.result.value, binary: Array.from(r.result.binary) } : null); tx.onerror = () => reject(tx.error); }); db.close();
  }
  const cachedResponse = await (await caches.open("transfer")).match("/data");
  const registration = await navigator.serviceWorker.getRegistration("/");
  let worker = null;
  if (registration?.active) worker = await new Promise((done, reject) => { const channel = new MessageChannel(); const timer = setTimeout(() => { channel.port1.close(); reject(Error("Worker acknowledgement unavailable")); }, 5000); channel.port1.onmessage = event => { clearTimeout(timer); channel.port1.close(); done(event.data); }; registration.active.postMessage("read", [channel.port2]); });
  return { local: localStorage.getItem("transfer"), session: sessionStorage.getItem("transfer"), indexed, cached: cachedResponse ? await cachedResponse.text() : null, worker };
}

test("complete encrypted Profile API transfer retains all native cookies and origin storage through normal independent reopen", { timeout: 240000 }, async () => {
  assert.equal(process.env.MASKPILOT_PROFILE_TRANSFER_ACCEPTANCE, "1", "Explicitly enable this owned-runtime acceptance");
  assert.ok(process.env.MASKPILOT_CHROMIUM_PATH, "Select an existing owned runtime explicitly");
  const prefix = "maskpilot-whole-transfer-", sourceRoot = await mkdtemp(join(tmpdir(), prefix)), targetRoot = await mkdtemp(join(tmpdir(), prefix));
  const report = { validationType: "real product-path Local API with lower Native fixture setup/read", formalDesktopProven: false, crossMachineProven: false, phases: [] };
  const servers = [], pages = new Set(); let source, target, failure;
  const receipt = async (phase, value) => { report.phases.push({ phase, ...value }); await writeFile(join(targetRoot, "complete-transfer-acceptance.json"), JSON.stringify(report, null, 2)); };
  const call = async (api, path, method = "GET", body, expected = 200) => {
    const result = await api.request(path, { method, body, timeoutMs: 60000 });
    await receipt("api", { path, method, status: result.status, expected, code: result.body.error?.code, reason: result.body.error?.details?.reason });
    assert.equal(result.status, expected, `Unexpected product response ${path}: ${result.body.error?.message ?? ""}`); return result.body;
  };
  async function launch(api, id, settingsId) {
    const port = await freePort();
    await call(api, `/v1/runtime-settings/${settingsId}`, "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] } } });
    await call(api, `/v1/profiles/${id}/launch`, "POST", {}, 202);
    const page = await connectChromiumPage(port); pages.add(page); return page;
  }
  async function stop(api, id, page) { const result = await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }); await receipt("stop", { id, status: result.status, state: result.body.profile?.status }); assertProfileStopAcknowledged(result, id); page.close(); pages.delete(page); }
  const cookies = async page => (await page.send("Storage.getCookies")).cookies.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  try {
    const origins = [];
    for (let n = 0; n < 2; n++) {
      const server = createServer((request, response) => {
        const url = new URL(request.url, "http://fixture.invalid");
        response.writeHead(200, { "content-type": url.pathname === "/sw.js" ? "text/javascript" : "text/html", "cache-control": "no-store" });
        response.end(url.pathname === "/sw.js" ? `const value=${JSON.stringify(url.searchParams.get("value"))};self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('message',e=>e.ports[0].postMessage(value));` : "<!doctype html><title>Complete transfer controlled origin</title>");
      }); servers.push(server); await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); }); origins.push(`http://127.0.0.1:${server.address().port}`);
    }
    source = await startLocalApi(sourceRoot, { ipc: true }); target = await startLocalApi(targetRoot, { ipc: true });
    await receipt("runtime", { executable: source.connection.productExecutablePath });
    for (const [api, id] of [[source, "transfer-source"], [target, "local-blueprint"]]) await call(api, "/v1/profiles", "POST", { profile: { id, name: id, fingerprintId: id + "-fp", proxyId: id + "-proxy", browserStorageId: id + "-bs", runtimeSettingsId: id + "-rs" } }, 201);
    let page = await launch(source, "transfer-source", "transfer-source-rs");
    const product = (await page.send("Browser.getVersion")).product, major = Number(/Chrome\/(\d+)\./u.exec(product)?.[1]);
    assert.ok([122, 149].includes(major)); await receipt("native-product", { product });
    const originalCookies = [];
    for (const [i, origin] of origins.entries()) {
      await navigateChromiumFixture(page, origin + "/state"); assert.equal(await page.evaluate(`(${writeState.toString()})(${JSON.stringify("origin-" + i)})`), true);
      originalCookies.push({ name: "persistent-" + i, value: "persistent-value-" + i, url: origin + "/", httpOnly: true, expires: Math.floor(Date.now() / 1000) + 86400 }, { name: "session-" + i, value: "session-value-" + i, url: origin + "/", httpOnly: true });
    }
    originalCookies.push({ name: "partitioned", value: "partitioned-value", url: "https://partitioned.example/", secure: true, sameSite: "None", partitionKey: major === 122 ? "https://top.example" : { topLevelSite: "https://top.example", hasCrossSiteAncestor: true } });
    await page.send("Storage.setCookies", { cookies: originalCookies });
    const expectedCookies = await cookies(page); assert.equal(expectedCookies.length, 5); assert.ok(expectedCookies.find(x => x.name === "partitioned")?.partitionKey);
    const password = randomBytes(32).toString("hex"); await call(source, "/v1/profiles/transfer-source/export", "POST", { password }, 400);
    await stop(source, "transfer-source", page);
    if (process.env.MASKPILOT_TRANSFER_LEGACY_PATH) {
      await call(source, "/v1/runtime-settings/transfer-source-rs", "PATCH", { runtimeSettings: { paths: { productExecutablePath: resolve(process.env.MASKPILOT_TRANSFER_LEGACY_PATH) } } });
      await receipt("legacy-source-read-only", { legacyBinaryNotLaunched: true });
    }
    const exported = (await call(source, "/v1/profiles/transfer-source/export", "POST", { password })).result;
    if (process.env.MASKPILOT_TRANSFER_LEGACY_PATH) await call(source, "/v1/runtime-settings/transfer-source-rs", "PATCH", { runtimeSettings: { paths: { productExecutablePath: resolve(process.env.MASKPILOT_CHROMIUM_PATH) } } });
    assert.equal(exported.summary.fingerprintId, "transfer-source-fp");
    const request = { data: exported.data, password, targetRuntimeSettingsId: "local-blueprint-rs" };
    const targetCountBeforeImport = (await call(target, "/v1/profiles")).profiles.length;
    await call(target, "/v1/profiles/import-preview", "POST", { ...request, password: password + "wrong" }, 400);
    const bytes = Buffer.from(exported.data, "base64"); bytes[bytes.length - 1] ^= 1;
    await call(target, "/v1/profiles/import-preview", "POST", { ...request, data: bytes.toString("base64") }, 400);
    if (process.env.MASKPILOT_TRANSFER_INCOMPATIBLE_PATH) {
      await call(target, "/v1/runtime-settings/local-blueprint-rs", "PATCH", { runtimeSettings: { paths: { productExecutablePath: resolve(process.env.MASKPILOT_TRANSFER_INCOMPATIBLE_PATH) } } });
      await call(target, "/v1/profiles/import-preview", "POST", request, 400);
      await call(target, "/v1/runtime-settings/local-blueprint-rs", "PATCH", { runtimeSettings: { paths: { productExecutablePath: resolve(process.env.MASKPILOT_CHROMIUM_PATH) } } });
    }
    if (process.env.MASKPILOT_TRANSFER_LEGACY_PATH) {
      await call(target, "/v1/runtime-settings/local-blueprint-rs", "PATCH", { runtimeSettings: { paths: { productExecutablePath: resolve(process.env.MASKPILOT_TRANSFER_LEGACY_PATH) } } });
      await call(target, "/v1/profiles/import-preview", "POST", request, 400);
      await call(target, "/v1/runtime-settings/local-blueprint-rs", "PATCH", { runtimeSettings: { paths: { productExecutablePath: resolve(process.env.MASKPILOT_CHROMIUM_PATH) } } });
    }
    assert.equal((await call(target, "/v1/profiles")).profiles.length, targetCountBeforeImport);
    await call(target, "/v1/profiles/import-preview", "POST", request);
    const input = { ...request, importId: randomUUID() }, imported = (await call(target, "/v1/profiles/import", "POST", input, 201)).result.profile;
    assert.equal((await call(target, "/v1/profiles/import", "POST", input, 201)).result.profile.id, imported.id);
    await call(target, "/v1/profiles/import", "POST", { ...input, data: bytes.toString("base64") }, 400);
    assert.equal(imported.references.fingerprintId, "transfer-source-fp"); assert.notEqual(imported.references.browserStorageId, "transfer-source-bs");
    for (const phase of ["first-import", "normal-target-reopen"]) {
      page = await launch(target, imported.id, imported.references.runtimeSettingsId);
      assert.deepEqual(await cookies(page), expectedCookies);
      for (const [i, origin] of origins.entries()) {
        await navigateChromiumFixture(page, origin + "/state"); const state = await page.evaluate(`(${readState.toString()})()`);
        await receipt("storage", { phase, originIndex: i, value: state });
        assert.equal(state.local, "origin-" + i); assert.equal(state.cached, "origin-" + i); assert.equal(state.worker, "origin-" + i); assert.deepEqual(state.indexed, { value: "origin-" + i, binary: [0, 127, 255] });
        if (phase === "first-import") await page.evaluate('localStorage.setItem("target-only","yes")');
      }
      await stop(target, imported.id, page);
    }
    page = await launch(source, "transfer-source", "transfer-source-rs"); assert.deepEqual(await cookies(page), expectedCookies);
    for (const origin of origins) { await navigateChromiumFixture(page, origin + "/state"); assert.equal(await page.evaluate('localStorage.getItem("target-only")'), null); }
    await stop(source, "transfer-source", page); await receipt("accepted", { allNativeCookieFieldsEqual: true, sourceIndependent: true, normalReopen: true });
  } catch (error) { failure = error; await receipt("failed", { name: error.name, message: error.message }); throw error; }
  finally {
    for (const page of pages) page.close();
    const outcomes = await Promise.allSettled([[source, sourceRoot], [target, targetRoot]].filter(([api]) => api).map(([api, root]) => cleanupNativeApiFixture({ api, root, prefix, failure, retainReason: "complete-profile-transfer-evidence" })));
    await receipt("cleanup", { confirmed: outcomes.every(x => x.status === "fulfilled") });
    for (const server of servers) await new Promise(done => server.close(done));
    for (const outcome of outcomes) if (outcome.status === "rejected") throw outcome.reason;
  }
});
