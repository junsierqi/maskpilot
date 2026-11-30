import "../scripts/artifacts/environment.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { runNativeObservationCommand } from "./helpers/native-command.mjs";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";

test("formatted Cookie imports preserve actual host scope, HttpOnly, expiry and Profile isolation", { timeout: 150000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-cookie-formats-product-"));
  const received = [];
  const echo = createServer((request, response) => {
    received.push({ host: request.headers.host, path: request.url, cookie: request.headers.cookie ?? "" });
    response.writeHead(200, { "content-type": "text/html" }); response.end("<!doctype html><title>Cookie formats</title>");
  });
  let api;
  const pages = [], running = new Set();
  let fixtureFailure;
  try {
    await new Promise(resolve => echo.listen(0, "127.0.0.1", resolve));
    const echoPort = echo.address().port;
    api = await startLocalApi(root, { ipc: true });
    for (const id of ["format-a", "format-b"]) {
      assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: { id, name: id, fingerprintId: id + "-fp", browserStorageId: id + "-bs", proxyId: id + "-proxy", runtimeSettingsId: id + "-rs" } } })).status, 201);
      const listener = createPortServer(); await new Promise(resolve => listener.listen(0, "127.0.0.1", resolve));
      const port = listener.address().port; await new Promise(resolve => listener.close(resolve));
      assert.equal((await api.request(`/v1/runtime-settings/${id}-rs`, { method: "PATCH", body: { runtimeSettings: { mode: "headless", launchArgs: {
        allowlist: ["--remote-debugging-port=*", "--host-resolver-rules=*"],
        extraArgs: [`--remote-debugging-port=${port}`, "--host-resolver-rules=MAP *.local.test 127.0.0.1"]
      } } } })).status, 200);
      const launched = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
      if (launched.body.profile?.status === "running") running.add(id);
      assert.equal(launched.status, 202, JSON.stringify(launched.body)); pages.push(await connectChromiumPage(port));
      if (process.platform === "win32") {
        const command = await runNativeObservationCommand("powershell", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter "name='chrome.exe'" | Where-Object { $_.CommandLine -like '*--maskpilot-profile-id=${id}*' -and $_.CommandLine -notlike '*--type=*' } | ForEach-Object { $_.CommandLine }`], { encoding: "utf8", windowsHide: true, timeout: 10000 });
        console.log(JSON.stringify({ taskProfile: id, launchHasHostResolver: command.includes("--host-resolver-rules=MAP *.local.test 127.0.0.1"), launchHasNoProxy: command.includes("--no-proxy-server"), proxyServerPresent: command.includes("--proxy-server") }));
        assert.equal(command.includes("--host-resolver-rules=MAP *.local.test 127.0.0.1"), true);
        assert.equal(command.includes("--no-proxy-server"), true);
      }
    }
    const storage = (id, action, body = {}) => api.request(`/v1/browser-storage/${id}-bs/${action}`, { method: "POST", body });
    const expiry = Math.floor(Date.now() / 1000) + 86400;
    const jar = `#HttpOnly_a.local.test\tFALSE\t/account\tFALSE\t${expiry}\thostSecret\towner-a\n.local.test\tTRUE\t/\tFALSE\t0\tsharedDomain\tdomain-a\n`;
    const imported = await storage("format-a", "import-cookies", { transfer: { format: "netscape", text: jar } });
    assert.equal(imported.status, 202, JSON.stringify(imported.body));
    const origin = `http://a.local.test:${echoPort}`;
    assert.equal((await storage("format-a", "import-cookies", { transfer: { format: "set-cookie", origin: origin + "/account/login", text: "Set-Cookie: visible=header-a; Path=/; SameSite=Lax\nSet-Cookie: deleted=x; Path=/; Max-Age=0\n" } })).status, 202);
    assert.equal((await storage("format-a", "import-cookies", { transfer: { format: "set-cookie", origin: "https://secure.local.test/", text: `Set-Cookie: secureFlag=secure-a; Path=/; Secure; HttpOnly; SameSite=None; Expires=${new Date(expiry * 1000).toUTCString()}\n` } })).status, 202);
    assert.equal((await storage("format-b", "import-cookies", { transfer: { format: "set-cookie", origin, text: "visible=owner-b; Path=/" } })).status, 202);
    const exported = await storage("format-a", "export-cookies"); assert.equal(exported.status, 200, JSON.stringify(exported.body));
    const cookies = exported.body.result.cookies;
    assert.equal(cookies.find(row => row.name === "hostSecret").url, "http://a.local.test/");
    assert.equal(cookies.find(row => row.name === "hostSecret").httpOnly, true);
    assert.equal(cookies.find(row => row.name === "hostSecret").expires, expiry);
    assert.equal(cookies.find(row => row.name === "sharedDomain").domain, ".local.test");
    assert.equal(cookies.some(row => row.name === "deleted"), false);
    const secure = cookies.find(row => row.name === "secureFlag"); assert.equal(secure.secure, true); assert.equal(secure.httpOnly, true); assert.equal(secure.sameSite, "None");
    const jsonExport = await storage("format-a", "export-cookies", { format: "json" });
    assert.equal(jsonExport.status, 200); assert.deepEqual(JSON.parse(jsonExport.body.result.transfer.text), jsonExport.body.result.cookies);
    const archiveCount = (await api.request("/v1/browser-storage/format-a-bs")).body.browserStorage.snapshots.length;
    for (const body of [{ format: "netscape" }, { format: "set-cookie", origin }, { format: "unknown" }]) {
      assert.equal((await storage("format-a", "export-cookies", body)).status, 400);
      assert.equal((await api.request("/v1/browser-storage/format-a-bs")).body.browserStorage.snapshots.length, archiveCount, "unsupported formatted export must not create an archive");
    }
    await navigate(pages[0], origin + "/account/read", "a.local.test", "/account/read");
    const hostHeader = received.find(row => row.path === "/account/read").cookie;
    assert.match(hostHeader, /hostSecret=owner-a/); assert.match(hostHeader, /sharedDomain=domain-a/); assert.match(hostHeader, /visible=header-a/);
    assert.doesNotMatch(await pages[0].evaluate("document.cookie"), /hostSecret|secureFlag/);
    await navigate(pages[0], `http://b.local.test:${echoPort}/other`, "b.local.test", "/other");
    assert.equal(received.find(row => row.path === "/other").cookie, "sharedDomain=domain-a");
    await navigate(pages[1], origin + "/isolated", "a.local.test", "/isolated");
    assert.equal(received.find(row => row.path === "/isolated").cookie, "visible=owner-b");
    const bad = await storage("format-a", "import-cookies", { transfer: { format: "set-cookie", origin, text: "mustNotApply=x; Path=/\ninvalid=x; Partitioned\n" } });
    assert.equal(bad.status, 400);
    assert.equal((await storage("format-a", "export-cookies")).body.result.cookies.some(row => row.name === "mustNotApply"), false);
    const converted = await storage("format-a", "cookie-transfer", { cookies: cookies.filter(row => row.name === "hostSecret" || row.name === "sharedDomain"), format: "netscape" });
    assert.equal(converted.status, 200, JSON.stringify(converted.body));
    assert.equal((await storage("format-a", "clear", { areas: ["cookies"] })).status, 202);
    assert.equal((await storage("format-a", "import-cookies", { transfer: { format: "netscape", text: converted.body.transfer.text } })).status, 202);
    const roundtrip = (await storage("format-a", "export-cookies")).body.result.cookies;
    assert.equal(roundtrip.find(row => row.name === "hostSecret").url, "http://a.local.test/");
    assert.equal(roundtrip.find(row => row.name === "sharedDomain").domain, ".local.test");
    const headerExport = await storage("format-a", "export-cookies", { format: "set-cookie", origin });
    assert.equal(headerExport.status, 200, JSON.stringify(headerExport.body));
    assert.match(headerExport.body.result.transfer.text, /HttpOnly/);
    assert.equal((await storage("format-a", "clear", { areas: ["cookies"] })).status, 202);
    assert.equal((await storage("format-a", "import-cookies", { transfer: { format: "set-cookie", origin, text: headerExport.body.result.transfer.text } })).status, 202);
    await navigate(pages[0], origin + "/account/header-roundtrip", "a.local.test", "/account/header-roundtrip");
    assert.match(received.find(row => row.path === "/account/header-roundtrip").cookie, /hostSecret=owner-a/);
    const spacedPath = { name: "spacedPath", value: "native-path", url: origin, path: "/account\u00a0", expires: expiry };
    const invalidPath = await storage("format-a", "import-cookies", { cookies: [{ ...spacedPath, name: "mustNotApply" }, { ...spacedPath, path: "/account " }] });
    assert.equal(invalidPath.status, 400);
    assert.equal((await storage("format-a", "export-cookies")).body.result.cookies.some(row => row.name === "mustNotApply"), false);
    assert.equal((await storage("format-a", "import-cookies", { cookies: [spacedPath] })).status, 202);
    const exactPathExport = await storage("format-a", "export-cookies", { format: "json" });
    assert.equal(exactPathExport.status, 200); assert.equal(exactPathExport.body.result.cookies.find(row => row.name === "spacedPath").path, "/account%C2%A0");
    assert.equal(JSON.parse(exactPathExport.body.result.transfer.text).find(row => row.name === "spacedPath").path, "/account%C2%A0");
    for (const id of running) { assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id); running.delete(id); }
    pages.forEach(page => page.close());
    await api.stop(); api = await startLocalApi(root, { ipc: true });
    const relaunched = await api.request("/v1/profiles/format-a/launch", { method: "POST", body: {} });
    if (relaunched.body.profile?.status === "running") running.add("format-a");
    assert.equal(relaunched.status, 202, JSON.stringify(relaunched.body));
    assert.equal((await storage("format-a", "export-cookies")).body.result.cookies.find(row => row.name === "hostSecret")?.value, "owner-a");
    assert.equal((await storage("format-a", "export-cookies")).body.result.cookies.find(row => row.name === "spacedPath")?.path, "/account%C2%A0");
    const archives = (await api.request("/v1/browser-storage/format-a-bs")).body.browserStorage.snapshots;
    assert.ok(archives.some(row => row.id === exported.body.result.id));
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API -> Browser Storage -> Profile runtime -> owned Chromium", netscapeAndHeaderImported: true, hostOnlyAndDomainHeaders: true, httpOnlyHidden: true, sameSiteSecureExpiryObserved: true, wholeBatchRejection: true, profileIsolation: true, nativeRoundtripScopePreserved: true, persistentCookieAndArchivesSurviveRestart: true, formalDesktopWorkflowProven: false }));
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-cookie-formats-product-",api,failure:fixtureFailure,before:[
      ...pages.map(page=>()=>page.close()),
      ...[...running].map(id=>async()=>assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}}),id))
    ],after:[()=>new Promise(done=>echo.close(done))]});
  }
  async function navigate(page, url, host, path) {
    const responses = [];
    const off = page.on("Network.responseReceived", event => { responses.push({ url: event.response.url, status: event.response.status, remoteIP: event.response.remoteIPAddress }); });
    await page.send("Network.enable");
    const navigation = await page.send("Page.navigate", { url });
    off();
    assert.equal(navigation.errorText, undefined, JSON.stringify({ url, navigation, received, responses, document: await page.evaluate("({url:location.href,title:document.title,text:document.body?.innerText.slice(0,500)})") }));
    const deadline = Date.now() + 10000;
    while (!received.some(row => row.path === path && row.host.startsWith(host + ":")) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 50));
    assert.ok(received.some(row => row.path === path && row.host.startsWith(host + ":")), JSON.stringify({ message: "owned browser must make the actual controlled request", url, navigation, received, document: await page.evaluate("({url:location.href,title:document.title,text:document.body?.innerText.slice(0,500)})") }));
  }
});
