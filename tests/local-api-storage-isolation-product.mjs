import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";

async function availablePort() {
  const server = createPortServer();
  await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); });
  const port = server.address().port; await new Promise((done, reject) => server.close(error => error ? reject(error) : done())); return port;
}

async function writeSiteState(owner) {
  window.storageWriteProgress = ["begin"];
  localStorage.setItem("isolation-owner", owner); sessionStorage.setItem("isolation-owner", owner);
  document.cookie = `script-owner=${owner}; Path=/; Max-Age=86400; SameSite=Lax`;
  window.storageWriteProgress.push("dom-storage-and-cookie");
  const db = await new Promise((done, reject) => {
    const request = indexedDB.open("isolation-owner", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("state");
    request.onsuccess = () => done(request.result); request.onerror = () => reject(request.error);
  });
  try {
    await new Promise((done, reject) => {
      const transaction = db.transaction("state", "readwrite");
      transaction.oncomplete = done; transaction.onabort = transaction.onerror = () => reject(transaction.error);
      transaction.objectStore("state").put({ owner, bytes: new Uint8Array([0, 127, 255]) }, "owner");
    });
  } finally { db.close(); }
  window.storageWriteProgress.push("indexedDB-transaction-complete");
  const cache = await caches.open("isolation-owner"); await cache.put("/cached-owner", new Response(owner));
  window.storageWriteProgress.push("cacheStorage-put-complete");
  await navigator.serviceWorker.register(`/sw.js?owner=${encodeURIComponent(owner)}`, { scope: "/" });
  await navigator.serviceWorker.ready;
  window.storageWriteProgress.push("serviceWorker-ready");
  return true;
}

async function readSiteState() {
  const databaseNames = (await indexedDB.databases()).map(database => database.name);
  let indexed = null;
  if (databaseNames.includes("isolation-owner")) {
    const db = await new Promise((done, reject) => {
      const request = indexedDB.open("isolation-owner"); request.onsuccess = () => done(request.result); request.onerror = () => reject(request.error);
    });
    try {
      indexed = await new Promise((done, reject) => {
        const transaction = db.transaction("state", "readonly"), request = transaction.objectStore("state").get("owner");
        transaction.oncomplete = () => done({ owner: request.result.owner, bytes: Array.from(request.result.bytes) });
        transaction.onabort = transaction.onerror = () => reject(transaction.error);
      });
    } finally { db.close(); }
  }
  const cacheNames = await caches.keys(); let cached = null;
  if (cacheNames.includes("isolation-owner")) { const response = await (await caches.open("isolation-owner")).match("/cached-owner"); cached = response ? await response.text() : null; }
  const registration = await navigator.serviceWorker.getRegistration("/"); let worker = null;
  if (registration?.active) {
    worker = await new Promise((done, reject) => {
      const channel = new MessageChannel();
      const release = () => { clearTimeout(timer); channel.port1.close(); channel.port2.close(); };
      const timer = setTimeout(() => { release(); reject(new Error("Native service worker did not acknowledge its owner.")); }, 5000);
      channel.port1.onmessage = event => { const value = event.data; release(); done(value); };
      registration.active.postMessage("read-owner", [channel.port2]);
    });
  }
  return { local: localStorage.getItem("isolation-owner"), session: sessionStorage.getItem("isolation-owner"), indexed, cached, worker,
    documentCookie: document.cookie, requestCookie: window.requestCookie };
}

test("same-origin native storage remains Profile-isolated and Cookie-only clear preserves other areas across normal reopen", { timeout: 180000 }, async () => {
  const shortPathControl = process.env.MASKPILOT_STORAGE_ISOLATION_SHORT_PATH_CONTROL === "1";
  const prefix = shortPathControl ? "maskpilot-si-" : "maskpilot-storage-isolation-", root = await mkdtemp(join(tmpdir(), prefix));
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://fixture.invalid");
    response.writeHead(200, { "content-type": url.pathname === "/sw.js" ? "text/javascript" : "text/html", "cache-control": "no-store" });
    if (url.pathname === "/sw.js") response.end(`const owner=${JSON.stringify(url.searchParams.get("owner"))}; self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('message',e=>{if(e.data==='read-owner')e.ports[0].postMessage(owner);});`);
    else response.end(`<!doctype html><title>Native storage isolation</title><script>window.requestCookie=${JSON.stringify(request.headers.cookie ?? "")}</script>`);
  });
  let api, failure, origin; const pages = new Map(), running = new Set(), configs = new Map();
  const ids = ["Case-Owner", "case-owner", "../opaque-owner"], receipts = [];
  const path = id => `/v1/profiles/${encodeURIComponent(id)}`;
  async function call(url, method = "GET", body, expected = 200) {
    const response = await api.request(url, { method, body }); assert.equal(response.status, expected, JSON.stringify(response.body)); return response.body;
  }
  async function receipt(phase, details) {
    const record = { phase, details, at: new Date().toISOString() }; receipts.push(record);
    console.log(JSON.stringify({ nativeStorageIsolation: record })); await writeFile(join(root, "storage-acceptance.json"), JSON.stringify(receipts, null, 2));
  }
  async function launch(id) {
    const launched = await call(path(id) + "/launch", "POST", {}, 202); assert.equal(launched.profile.status, "running"); running.add(id);
    const page = await connectChromiumPage(configs.get(id).port); pages.set(id, page);
    await navigateChromiumFixture(page, origin + "/state"); return page;
  }
  async function stopAll() {
    for (const id of [...running]) {
      const stopped = await api.request(path(id) + "/stop", { method: "POST", body: {} });
      await receipt("stop-outcome", { id, status: stopped.status, body: stopped.body });
      assertProfileStopAcknowledged(stopped, id); running.delete(id); pages.get(id)?.close(); pages.delete(id);
    }
  }
  async function observe(id, expectedOwner, session, cookiesPresent = true) {
    const actual = await pages.get(id).evaluate(`(${readSiteState.toString()})()`);
    await receipt("observed", { id, actual });
    assert.equal(actual.local, expectedOwner); assert.equal(actual.session, session);
    assert.deepEqual(actual.indexed, { owner: expectedOwner, bytes: [0, 127, 255] }); assert.equal(actual.cached, expectedOwner); assert.equal(actual.worker, expectedOwner);
    assert.equal(actual.documentCookie, cookiesPresent ? `script-owner=${expectedOwner}` : "");
    const cookies = (await call(`/v1/browser-storage/${configs.get(id).storage}/export-cookies`, "POST", {})).result.cookies;
    assert.equal(cookies.find(cookie => cookie.name === "http-owner")?.value, cookiesPresent ? expectedOwner : undefined);
    assert.equal(cookies.find(cookie => cookie.name === "http-owner")?.httpOnly, cookiesPresent ? true : undefined);
    assert.equal(actual.requestCookie.includes(`http-owner=${expectedOwner}`), cookiesPresent);
  }
  try {
    await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); }); origin = `http://127.0.0.1:${server.address().port}`;
    api = await startLocalApi(root, { ipc: true });
    await receipt("runtime", { executable: api.connection.productExecutablePath, root, shortPathControl });
    for (const [index, id] of ids.entries()) {
      const suffix = String(index), config = { storage: "isolation-storage-" + suffix, settings: "isolation-settings-" + suffix, port: await availablePort(), owner: "owner-" + suffix }; configs.set(id, config);
      await call("/v1/profiles", "POST", { profile: { id, name: "Storage owner " + suffix, fingerprintId: "isolation-fingerprint-" + suffix, proxyId: "isolation-proxy-" + suffix, browserStorageId: config.storage, runtimeSettingsId: config.settings } }, 201);
      await call(`/v1/runtime-settings/${config.settings}`, "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${config.port}`] } } });
      const page = await launch(id), initial = await page.evaluate(`(${readSiteState.toString()})()`);
      await receipt("empty-new-profile", { id, actual: initial });
      assert.deepEqual(initial, { local: null, session: null, indexed: null, cached: null, worker: null, documentCookie: "", requestCookie: "" });
      assert.equal(await page.evaluate(`(${writeSiteState.toString()})(${JSON.stringify(config.owner)})`), true);
      await call(`/v1/browser-storage/${config.storage}/import-cookies`, "POST", { cookies: [{ name: "http-owner", value: config.owner, url: origin + "/", httpOnly: true, expires: Math.floor(Date.now() / 1000) + 86400 }] }, 202);
    }
    for (const id of ids) { await navigateChromiumFixture(pages.get(id), origin + "/state"); await observe(id, configs.get(id).owner, configs.get(id).owner); }
    const clearPath = `/v1/browser-storage/${configs.get(ids[0]).storage}/clear`;
    for (const areas of [["all"], ["localStorage"], ["indexedDB"], [], ["cookies", "cacheStorage"]]) {
      await call(clearPath, "POST", { areas }, 400); await observe(ids[0], configs.get(ids[0]).owner, configs.get(ids[0]).owner);
    }
    await call(clearPath, "POST", { areas: ["cookies"] }, 202);
    for (const [index, id] of ids.entries()) { await navigateChromiumFixture(pages.get(id), origin + "/state"); await observe(id, configs.get(id).owner, configs.get(id).owner, index !== 0); }
    await stopAll(); await api.shutdown(); await api.stop(); api = undefined;
    api = await startLocalApi(root, { ipc: true });
    for (const [index, id] of ids.entries()) { await launch(id); await observe(id, configs.get(id).owner, null, index !== 0); }
    await receipt("accepted", { profiles: ids.length, sameOrigin: true, persistentAreas: ["cookies", "localStorage", "indexedDB", "cacheStorage", "serviceWorker"], newTabSessionStorageEmpty: true, declaredClearArea: "cookies", unsupportedClearRejected: true });
  } catch (error) {
    failure = error;
    try { const response = await api?.request("/v1/profiles"); await receipt("failure-profile-state", { status: response?.status, body: response?.body }); }
    catch (observationError) { console.log(JSON.stringify({ storageFailureStateUnavailable: true, error: observationError.message })); }
    for (const [id, page] of pages) {
      try { await receipt("failed-write-progress", { id, progress: await page.evaluate("window.storageWriteProgress ?? []") }); }
      catch (observationError) { console.log(JSON.stringify({ storageFailureObservationUnavailable: id, error: observationError.message })); }
    }
    throw error;
  }
  finally {
    await cleanupNativeApiFixture({ root, prefix, api, failure, before: [stopAll, ...[...pages.values()].map(page => () => page.close())], after: [() => new Promise((done, reject) => server.close(error => error ? reject(error) : done()))] });
  }
});
