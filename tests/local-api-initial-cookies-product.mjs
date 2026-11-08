import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";

test("initial Cookies persist before launch apply only to their owner and do not replay after acknowledgement", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-initial-product-"));
  const received = [];
  const echo = createServer((request, response) => {
    received.push({ path: request.url, cookie: request.headers.cookie ?? "" });
    response.writeHead(200, { "content-type": "text/html" });
    response.end("<!doctype html><title>Initial Cookie acceptance</title>");
  });
  let api;
  const pages = [];
  const running = new Set();
  const seed = id => ({ id, name: id, fingerprintId: `${id}-fp`, browserStorageId: `${id}-bs`, proxyId: `${id}-proxy`, runtimeSettingsId: `${id}-rs` });
  const secret = "initial-cookie-product-private";
  const descriptor = id => api.request(`/v1/browser-storage/${id}-bs`);
  const operation = (id, action, body = {}) => api.request(`/v1/browser-storage/${id}-bs/${action}`, { method: "POST", body });
  try {
    await new Promise(resolve => echo.listen(0, "127.0.0.1", resolve));
    api = await startLocalApi(root);
    const before = await api.request("/v1/profiles");
    const beforeProxies = await api.request("/v1/proxies");
    assert.equal((await api.request("/v1/profiles", { method: "POST", token: null, body: { profile: { ...seed("denied"), initialCookies: [] } } })).status, 401);
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: { ...seed("invalid"), initialCookies: [{ name: "bad name", value: secret, domain: "127.0.0.1" }], quickProxy: { name: "Must not persist", url: "http://127.0.0.1:1" } } } })).status, 400);
    assert.deepEqual((await api.request("/v1/profiles")).body, before.body);
    assert.deepEqual((await api.request("/v1/proxies")).body, beforeProxies.body);
    for (const id of ["initial-a", "initial-b"]) {
      const initialCookies = id === "initial-a" ? [{ name: "initial", value: secret, url: `http://127.0.0.1:${echo.address().port}`, httpOnly: true, expires: Math.floor(Date.now() / 1000) + 86400 }] : undefined;
      const created = await api.request("/v1/profiles", { method: "POST", body: { profile: { ...seed(id), ...(initialCookies ? { initialCookies } : {}) } } });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      assert.ok(!JSON.stringify(created.body).includes(secret));
    }
    assert.deepEqual((await descriptor("initial-a")).body.browserStorage.initialization, { status: "pending", cookieCount: 1 });
    assert.ok(!JSON.stringify((await descriptor("initial-a")).body).includes(secret));
    assert.ok(!JSON.stringify((await api.request("/v1/browser-storage")).body).includes(secret));
    await api.stop(); api = await startLocalApi(root);
    assert.deepEqual((await descriptor("initial-a")).body.browserStorage.initialization, { status: "pending", cookieCount: 1 });
    const settings = (await api.request("/v1/runtime-settings")).body.runtimeSettings.find(row => row.id === "initial-a-rs");
    const executable = settings.paths.productExecutablePath;
    assert.ok(executable, "product dependency must be configured rather than skipped");
    assert.equal((await api.request("/v1/runtime-settings/initial-a-rs", { method: "PATCH", body: { runtimeSettings: { paths: { productExecutablePath: join(root, "missing.exe") } } } })).status, 200);
    assert.equal((await api.request("/v1/profiles/initial-a/launch", { method: "POST", body: {} })).status, 503);
    assert.equal((await descriptor("initial-a")).body.browserStorage.initialization.status, "pending");
    assert.equal((await api.request("/v1/runtime-settings/initial-a-rs", { method: "PATCH", body: { runtimeSettings: { paths: { productExecutablePath: executable } } } })).status, 200);
    const diagnosticFile = join(root, "persistence", "diagnosticReports.json");
    const existingDiagnosticData = await readFile(diagnosticFile).catch(error => { if (error.code !== "ENOENT") throw error; });
    await writeFile(diagnosticFile, "{controlled-invalid-data");
    assert.equal((await api.request("/v1/profiles/initial-a/launch", { method: "POST", body: {} })).status, 503);
    assert.equal((await descriptor("initial-a")).body.browserStorage.initialization.status, "pending", "diagnostic persistence failure must not acknowledge initial Cookies");
    if (existingDiagnosticData) await writeFile(diagnosticFile, existingDiagnosticData);
    else await rm(diagnosticFile);
    for (const id of ["initial-b", "initial-a"]) {
      const listener = createPortServer();
      await new Promise(resolve => listener.listen(0, "127.0.0.1", resolve));
      const port = listener.address().port;
      await new Promise(resolve => listener.close(resolve));
      assert.equal((await api.request(`/v1/runtime-settings/${id}-rs`, { method: "PATCH", body: { runtimeSettings: { mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] } } } })).status, 200);
      const launch = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
      if (launch.body.profile?.status === "running") running.add(id);
      assert.equal(launch.status, 202, JSON.stringify(launch.body));
      const page = await connectChromiumPage(port);pages.push(page);
      await page.send("Page.navigate", { url: `http://127.0.0.1:${echo.address().port}/${id}` });
      const deadline = Date.now() + 5000;
      while (!received.some(row => row.path === `/${id}`) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25));
      assert.equal(received.find(row => row.path === `/${id}`)?.cookie, id === "initial-a" ? `initial=${secret}` : "");
      assert.equal(await page.evaluate("document.cookie"), "", "initial HTTP-only value stays hidden from page JavaScript");
    }
    assert.deepEqual((await descriptor("initial-a")).body.browserStorage.initialization, { status: "applied", cookieCount: 1 });
    assert.ok(!JSON.stringify((await descriptor("initial-a")).body).includes(secret));
    assert.equal((await api.request("/v1/profiles/initial-a", { method: "PATCH", body: { profile: { initialCookies: [] } } })).status, 400);
    assert.equal((await operation("initial-a", "clear", { areas: ["cookies"] })).status, 202);
    for (const id of running) assert.equal((await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} })).status, 202);
    running.clear(); pages.forEach(page => page.close());pages.length = 0;
    await api.stop(); api = await startLocalApi(root);
    assert.equal((await descriptor("initial-a")).body.browserStorage.initialization.status, "applied");
    const relaunch = await api.request("/v1/profiles/initial-a/launch", { method: "POST", body: {} });
    if (relaunch.body.profile?.status === "running") running.add("initial-a");
    assert.equal(relaunch.status, 202, JSON.stringify(relaunch.body));
    assert.deepEqual((await operation("initial-a", "export-cookies")).body.result.cookies, [], "cleared applied initialization must not replay after actual service/browser restart");
    console.log(JSON.stringify({ validationType: "real product-path", pendingSurvivesApiRestart: true, invalidInputWritesNoProfileOrProxy: true, unavailableLaunchRetainsPending: true, failedDiagnosticWriteRetainsPending: true, cookieHeaderObserved: true, httpOnlyHidden: true, profileIsolation: true, appliedStateSurvivesRestart: true, clearedCookieDoesNotReplay: true, publicValuesRedacted: true }));
  } finally {
    pages.forEach(page => page.close());
    for (const id of running) await api?.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }).catch(() => {});
    await api?.stop();
    await new Promise(resolve => echo.close(resolve));
    await rm(root, { recursive: true, force: true });
  }
});
