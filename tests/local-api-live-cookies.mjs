import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";

test("Local API live Cookie operations isolate actual product browsers and preserve archives", async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-live-cookies-"));
  const received = [];
  const echo = createServer((request, response) => {
    received.push({ path: request.url, cookie: request.headers.cookie ?? "" });
    response.writeHead(200, { "content-type": "text/html" });
    response.end("<!doctype html><title>Cookie acceptance</title>");
  });
  let api;
  const running = new Set();
  const pages = [];
  try {
    await new Promise((complete) => echo.listen(0, "127.0.0.1", complete));
    api = await startLocalApi(root);
    const origin = `http://127.0.0.1:${echo.address().port}`;
    for (const id of ["cookie-a", "cookie-b"]) {
      assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: { id, name: id, fingerprintId: `${id}-fp`, browserStorageId: `${id}-bs`, proxyId: `${id}-proxy`, runtimeSettingsId: `${id}-rs` } } })).status, 201);
      const listener = createPortServer();
      await new Promise((complete) => listener.listen(0, "127.0.0.1", complete));
      const port = listener.address().port;
      await new Promise((complete) => listener.close(complete));
      assert.equal((await api.request(`/v1/runtime-settings/${id}-rs`, { method: "PATCH", body: { runtimeSettings: { mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] } } } })).status, 200);
      const launch = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
      if (launch.body.profile?.status === "running") running.add(id);
      assert.equal(launch.status, 202, JSON.stringify(launch.body));
      const page = await connectChromiumPage(port);
      pages.push(page);
    }
    const storage = (id, action, body = {}) => api.request(`/v1/browser-storage/${id}-bs/${action}`, { method: "POST", body });
    const secret = "cookie-secret-a";
    const expires = Math.floor(Date.now() / 1000) + 86400;
    const imported = await storage("cookie-a", "import-cookies", { cookies: [
      { name: "session", value: secret, domain: "127.0.0.1", path: "/", httpOnly: true },
      { name: "persistent", value: "secure-value", url: "https://example.test/", secure: true, sameSite: "None", expires },
      { name: "__Host-owned", value: "host-scoped", url: "https://host.example.test/", secure: true, path: "/" }
    ] });
    assert.equal(imported.status, 202, JSON.stringify(imported.body));
    assert.equal((await storage("cookie-b", "import-cookies", { cookies: [
      { name: "session", value: "cookie-secret-b", domain: "127.0.0.1", path: "/" },
      { name: "persist-b", value: "persistent-cookie-b", domain: "127.0.0.1", path: "/", expires }
    ] })).status, 202);
    const exported = await storage("cookie-a", "export-cookies");
    assert.equal(exported.status, 200, JSON.stringify(exported.body));
    const cookies = exported.body.result.cookies;
    assert.equal(cookies.find((cookie) => cookie.name === "session").value, secret);
    assert.equal(cookies.find((cookie) => cookie.name === "session").httpOnly, true);
    assert.equal(cookies.find((cookie) => cookie.name === "session").expires, undefined);
    const persistent = cookies.find((cookie) => cookie.name === "persistent");
    assert.equal(persistent.secure, true);
    assert.equal(persistent.sameSite, "None");
    assert.equal(persistent.expires, expires);
    const roundtrip = await storage("cookie-a", "import-cookies", { cookies });
    assert.equal(roundtrip.status, 202, "An exported Cookie batch must retain host-only scope and remain importable");
    const roundtripCookies = (await storage("cookie-a", "export-cookies")).body.result.cookies;
    assert.deepEqual(roundtripCookies.slice().sort((a, b) => a.name.localeCompare(b.name)), cookies.slice().sort((a, b) => a.name.localeCompare(b.name)));
    assert.equal((await storage("cookie-b", "export-cookies")).body.result.cookies.find((cookie) => cookie.name === "session").value, "cookie-secret-b");
    await pages[0].send("Page.navigate", { url: `${origin}/before-clear` });
    const deadline = Date.now() + 5000;
    while (!received.some((entry) => entry.cookie === `session=${secret}`) && Date.now() < deadline) await new Promise((complete) => setTimeout(complete, 50));
    assert.ok(received.some((entry) => entry.cookie === `session=${secret}`), "The browser request must send the actual imported Cookie");
    assert.equal(await pages[0].evaluate("document.cookie"), "", "HTTP-only Cookies must remain hidden from page JavaScript");
    const invalid = await storage("cookie-a", "import-cookies", { cookies: [{ name: "must-not-appear", value: "x", domain: "127.0.0.1" }, { name: "bad name", value: "x", domain: "127.0.0.1" }] });
    assert.equal(invalid.status, 400);
    assert.ok(!(await storage("cookie-a", "export-cookies")).body.result.cookies.some((cookie) => cookie.name === "must-not-appear"));
    assert.equal((await storage("cookie-a", "clear", { areas: ["cookies", "localStorage"] })).status, 400);
    const publicProjection = await api.request("/v1/browser-storage");
    assert.ok(!JSON.stringify(publicProjection.body).includes(secret));
    const archivedId = exported.body.result.id;
    const cleared = await storage("cookie-a", "clear", { areas: ["cookies"] });
    assert.equal(cleared.status, 202, JSON.stringify(cleared.body));
    assert.equal(cleared.body.result.status, "completed");
    assert.deepEqual((await storage("cookie-a", "export-cookies")).body.result.cookies, []);
    await pages[0].send("Page.navigate", { url: `${origin}/after-clear` });
    const clearDeadline = Date.now() + 5000;
    while (!received.some((entry) => entry.path === "/after-clear") && Date.now() < clearDeadline) await new Promise((complete) => setTimeout(complete, 50));
    assert.equal(received.find((entry) => entry.path === "/after-clear")?.cookie, "", "The browser request must omit cleared Cookies");
    assert.equal((await storage("cookie-b", "export-cookies")).body.result.cookies.find((cookie) => cookie.name === "session").value, "cookie-secret-b");
    const archives = await api.request("/v1/browser-storage/cookie-a-bs");
    assert.ok(archives.body.browserStorage.snapshots.some((snapshot) => snapshot.id === archivedId));
    await api.request("/v1/profiles/cookie-a/stop", { method: "POST", body: {} });
    running.delete("cookie-a");
    for (const [action, body] of [["import-cookies", { cookies: [] }], ["export-cookies", {}], ["clear", { areas: ["cookies"] }]]) {
      const unavailable = await storage("cookie-a", action, body);
      assert.equal(unavailable.status, 503, JSON.stringify(unavailable.body));
      assert.ok(unavailable.headers.get("x-maskpilot-request-id"));
      assert.equal((await api.request(`/v1/browser-storage/cookie-a-bs/${action}`, { token: null, method: "POST", body })).status, 401);
    }
    const saved = (await api.request("/v1/browser-storage/cookie-a-bs")).body;
    await api.request("/v1/profiles/cookie-b/stop", { method: "POST", body: {} });
    running.delete("cookie-b");
    await api.stop();
    api = await startLocalApi(root);
    assert.deepEqual((await api.request("/v1/browser-storage/cookie-a-bs")).body, saved);
    const relaunched = await api.request("/v1/profiles/cookie-b/launch", { method: "POST", body: {} });
    if (relaunched.body.profile?.status === "running") running.add("cookie-b");
    assert.equal(relaunched.status, 202);
    assert.equal((await storage("cookie-b", "export-cookies")).body.result.cookies.find((cookie) => cookie.name === "persist-b")?.value, "persistent-cookie-b", "Persistent native Cookies must survive product Stop and relaunch");
    console.log(JSON.stringify({ status: "ok", path: "Local API -> Browser Storage -> owned Profile runtime -> MaskPilot Chromium", cookieHeaderObserved: true, clearedHeaderObserved: true, httpOnlyHidden: true, profileIsolation: true, unsupportedClearRejected: true, nativePersistentCookieReloaded: true, archivesPreservedAcrossRestart: true, stoppedOperations: 503 }));
  } finally {
    for (const page of pages) page.close();
    for (const id of running) await api?.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }).catch(() => {});
    await api?.stop();
    await new Promise((complete) => echo.close(complete));
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});
