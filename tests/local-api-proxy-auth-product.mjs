import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { runNativeObservationCommand } from "./helpers/native-command.mjs";
import { createServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { once } from "node:events";
import { connect as connectTls } from "node:tls";
import { createServer as createPortServer, connect } from "node:net";
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, connectChromiumWebSocket } from "./helpers/chromium-cdp.mjs";
import { trackTlsServerSockets } from "./helpers/tls-server-sockets.mjs";
import { cleanupNativeFixture, assertProfileStopAcknowledged, assertNativeProfileAbsent, cleanupNativeApiFixture } from "./helpers/native-fixture-cleanup.mjs";

async function availablePort() {
  const listener = createPortServer();
  await new Promise(done => listener.listen(0, "127.0.0.1", done));
  const port = listener.address().port;
  await new Promise(done => listener.close(done));
  return port;
}

async function filesUnder(root) {
  const entries = await readdir(root, { withFileTypes: true }).catch(error => error.code === "ENOENT" ? [] : Promise.reject(error));
  const lists = await Promise.all(entries.map(entry => entry.isDirectory() ? filesUnder(join(root, entry.name)) : [join(root, entry.name)]));
  return lists.flat();
}

async function browserProcessId(port, secrets = []) {
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const connection = await connectChromiumWebSocket(version.webSocketDebuggerUrl);
  try {
    const result = await connection.send("SystemInfo.getProcessInfo");
    const id = result.processInfo.find(process => process.type === "browser")?.id;
    assert.ok(Number.isInteger(id) && id > 0);
    if (process.platform === "win32") {
      const filter = result.processInfo.map(info => { assert.ok(Number.isInteger(info.id) && info.id > 0); return `ProcessId=${info.id}`; }).join(" OR ");
      const output = await runNativeObservationCommand("powershell", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter '${filter}' | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress`], { encoding: "utf8", windowsHide: true, timeout: 10000 });
      const parsed = JSON.parse(output), processes = Array.isArray(parsed) ? parsed : [parsed];
      assert.ok(processes.some(info => info.ProcessId === id && info.CommandLine));
      for (const info of processes) {
        for (const secret of secrets) assert.equal(info.CommandLine?.includes(secret) ?? false, false, "Native process arguments must not contain proxy passwords");
        if (info.ProcessId !== id) assert.equal(info.CommandLine?.includes("maskpilot-proxy-auth-config") ?? false, false, "Protected auth file reference is browser-only");
      }
    }
    return id;
  } finally { connection.close(); }
}

function processAlive(pid) {
  try { process.kill(pid, 0); return true; }
  catch (error) { if (error.code === "ESRCH") return false; throw error; }
}

test("Profile launch applies native proxy authentication across contexts and preserves its launch snapshot", { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-proxy-auth-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-proxy-auth-product-"));
  const secret = "native-pass:@/?#%", replacement = "updated-native-password";
  const authorization = password => `Basic ${Buffer.from(`native-user:${password}`).toString("base64")}`;
  const requests = [], sockets = new Set();
  const proxy = createServer((request, response) => {
    const url = new URL(request.url);
    requests.push({ path: url.pathname, auth: request.headers["proxy-authorization"], originAuth: request.headers.authorization });
    if (url.pathname === "/unsupported-auth") {
      response.writeHead(407, { "Proxy-Authenticate": 'Digest realm="controlled-proxy", nonce="controlled-nonce", qop="auth"', "Connection": "close" }); response.end(); return;
    }
    if (![authorization(secret), authorization(replacement)].includes(request.headers["proxy-authorization"])) {
      response.writeHead(407, { "Proxy-Authenticate": 'Basic realm="controlled-proxy"', "Connection": "close" }); response.end(); return;
    }
    if (url.pathname === "/origin-auth") {
      response.writeHead(401, { "WWW-Authenticate": 'Basic realm="controlled-origin"' }); response.end(); return;
    }
    if (url.pathname === "/worker.js") {
      response.writeHead(200, { "Content-Type": "application/javascript" });
      response.end('fetch("/worker-fetch").then(r=>r.text()).then(value=>postMessage(value));'); return;
    }
    response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" });
    response.end("<!doctype html><title>Authenticated native proxy</title><body>controlled-success</body>");
  });
  proxy.on("connection", socket => { sockets.add(socket); socket.on("error", () => {}); socket.on("close", () => sockets.delete(socket)); });
  proxy.on("clientError", (_error, socket) => socket.destroy());
  await new Promise(done => proxy.listen(process.env.MASKPILOT_PROXY_DEFAULT_PORT_TEST === "1" ? 80 : 0, "127.0.0.1", done));
  let api, page, running = false;
  const post = async path => api.request(path, { method: "POST", body: {} });
  const patchProxy = async credentials => {
    const response = await api.request("/v1/proxies/proxy-1", { method: "PATCH", body: { proxy: {
      type: "http", host: "127.0.0.1", port: proxy.address().port, credentials
    } } });
    assert.equal(response.status, 200); assert.equal(JSON.stringify(response.body).includes(secret), false);
  };
  async function launch() {
    const response = await post("/v1/profiles/profile-1/launch"); running = response.body.profile?.status === "running";
    assert.equal(response.status, 202, JSON.stringify(response.body)); assert.ok(running);
    page = await connectChromiumPage(port);
  }
  async function stop() {
    page?.close(); page = undefined;
    const response = await post("/v1/profiles/profile-1/stop"); assertProfileStopAcknowledged(response, "profile-1"); running = false;
  }
  async function navigate(path, expected = true) {
    const result = await page.send("Page.navigate", { url: `http://native-proxy.invalid${path}` });
    if (!expected) { assert.match(result.errorText ?? "", /ERR_(INVALID_AUTH_CREDENTIALS|HTTP_RESPONSE_CODE_FAILURE)/); return; }
    assert.equal(result.errorText, undefined, JSON.stringify(result));
    let title;
    for (let i = 0; i < 40; i++) {
      title = await page.evaluate("document.title");
      if (title === "Authenticated native proxy") break;
      await new Promise(done => setTimeout(done, 50));
    }
    assert.equal(title, "Authenticated native proxy");
  }
  const port = await availablePort();
  let fixtureFailure;
  try {
    api = await startLocalApi(root, { ipc: true });
    assert.equal((await api.request("/v1/runtime-settings/runtime-settings-1", { method: "PATCH", body: {
      runtimeSettings: { mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] } }
    } })).status, 200);
    await patchProxy({ username: "native-user", password: secret });
    await launch(); await navigate("/first");
    await page.evaluate('document.cookie="nativeAuthCookie=preserved; Max-Age=3600; Path=/; SameSite=Lax";localStorage.setItem("native-auth-state","retained")');
    assert.match(await page.evaluate("document.cookie"), /nativeAuthCookie=preserved/);
    assert.equal(requests.find(row => row.path === "/first")?.auth, undefined, "Native stack must respond to a proxy challenge, not preemptively leak credentials");
    assert.equal(requests.filter(row => row.path === "/first").at(-1)?.auth, authorization(secret));
    const contextResult = await page.send("Runtime.evaluate", { expression: `(async()=>{
      const frame=document.createElement("iframe");const framed=new Promise(resolve=>frame.onload=()=>resolve(true));frame.src="/frame";document.body.append(frame);await framed;
      const popup=window.open("/popup");
      const worker=await new Promise((resolve,reject)=>{const w=new Worker("/worker.js");w.onmessage=e=>{w.terminate();resolve(e.data)};w.onerror=()=>reject(new Error("worker failed"));});
      return {frame:frame.contentDocument.title,popup:!!popup,worker};
    })()`, awaitPromise: true, returnByValue: true, userGesture: true });
    assert.equal(contextResult.exceptionDetails, undefined, JSON.stringify(contextResult.exceptionDetails));
    const contexts = contextResult.result.value;
    assert.equal(contexts.frame, "Authenticated native proxy"); assert.ok(contexts.popup); assert.match(contexts.worker, /controlled-success/);
    for (const path of ["/frame", "/worker.js", "/worker-fetch"]) assert.equal(requests.filter(row => row.path === path).at(-1)?.auth, authorization(secret), path);
    for (let i = 0; i < 40 && !requests.some(row => row.path === "/popup" && row.auth === authorization(secret)); i++) await new Promise(done => setTimeout(done, 50));
    assert.ok(requests.some(row => row.path === "/popup" && row.auth === authorization(secret)));
    await navigate("/origin-auth", false);
    await patchProxy({ username: "native-user", password: replacement });
    await navigate("/running-snapshot"); assert.equal(requests.filter(row => row.path === "/running-snapshot").at(-1)?.auth, authorization(secret));
    const diagnostics = await post("/v1/profiles/profile-1/diagnostics"); assert.equal(diagnostics.status, 202);
    const publicData = [diagnostics.body, (await api.request("/v1/proxies")).body, (await api.request("/v1/profiles/profile-1/launch-logs")).body];
    assert.equal(JSON.stringify(publicData).includes(secret), false); assert.equal(JSON.stringify(publicData).includes(replacement), false);
    const launchArtifacts = (await filesUnder(join(root, "profiles"))).filter(path => path.includes("maskpilot-auth"));
    assert.deepEqual(launchArtifacts, [], "Browser startup must consume its protected credential file");
    for (const file of await filesUnder(join(root, "runtime-configs"))) {
      const content = await readFile(file, "utf8"); assert.equal(content.includes(secret), false); assert.equal(content.includes(replacement), false);
    }
    await stop(); await api.stop(); api = await startLocalApi(root, { ipc: true });
    await launch(); await navigate("/restarted"); assert.equal(requests.filter(row => row.path === "/restarted").at(-1)?.auth, authorization(replacement));
    assert.equal(await page.evaluate('localStorage.getItem("native-auth-state")'), "retained");
    assert.match(await page.evaluate("document.cookie"), /nativeAuthCookie=preserved/);
    await stop(); await launch(); await navigate("/unsupported-auth", false); await stop();
    assert.ok(requests.filter(row => row.path === "/unsupported-auth").every(row => row.auth === undefined), "Unsupported challenge must not receive configured Basic credentials");
    await patchProxy({ username: "native-user", password: "wrong-password" });
    await launch(); await navigate("/wrong", false); await stop();
    await patchProxy({}); await launch(); await navigate("/absent", false); await stop();
    await patchProxy({ username: " " }); await launch(); await navigate("/blank", false); await stop();
    assert.ok(requests.filter(row => row.path === "/blank").every(row => row.auth === undefined));
    assert.ok(requests.every(row => row.originAuth === undefined), "Proxy secrets must not be used as origin Authorization");
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API Profile launch", browser: "owned Chromium",
      endpointEvidence: "fixture-only authenticating HTTP proxy", firstRequestAndContexts: true, immutableRunningSnapshot: true,
      independentRestart: true, nativeCookieAndLocalStorageRetained: true, wrongAndAbsentRejected: true, originSecretLeak: false, protectedLaunchFileConsumed: true,
      nativeDefaultPort: proxy.address().port === 80, provesPublicInternet: false }));
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-proxy-auth-product-",api,failure:fixtureFailure,before:[
      ()=>page?.close(),
      ...(running?[async()=>assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop",{method:"POST",body:{}}),"profile-1")]:[])
    ],after:[...[...sockets].map(socket=>()=>socket.destroy()),
      ()=>new Promise(done=>proxy.close(done))]});
  }
});

test("native HTTPS proxy authentication preserves CONNECT TLS and secure worker traffic", { timeout: 60000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-proxy-tls-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-proxy-tls-product-"));
  // Public Chromium test certificate; this controlled TLS case explicitly ignores certificate errors.
  const paths = JSON.parse((await readFile("config/chromium/chromium-paths.local.json", "utf8")).replace(/^\uFEFF/, ""));
  const pem = await readFile(join(paths.sourceDir, "net/data/ssl/certificates/ok_cert.pem"));
  const secret = "tls-native-password", auth = `Basic ${Buffer.from(`tls-user:${secret}`).toString("base64")}`;
  const requests = [], origins = [], sockets = new Set();
  const origin = createHttpsServer({ key: pem, cert: pem }, (request, response) => {
    origins.push({ path: request.url, authorization: request.headers.authorization, proxyAuthorization: request.headers["proxy-authorization"] });
    response.writeHead(200, { "Content-Type": request.url.endsWith(".js") ? "application/javascript" : "text/html", "Cache-Control": "no-store" });
    if (request.url === "/shared.js") response.end('onconnect=e=>{const port=e.ports[0];fetch("/shared-fetch").then(r=>r.text()).then(value=>port.postMessage(value));};');
    else if (request.url === "/service.js") response.end('self.addEventListener("install",e=>e.waitUntil(skipWaiting()));self.addEventListener("activate",e=>e.waitUntil(clients.claim()));self.addEventListener("message",e=>e.waitUntil(fetch("/service-fetch").then(r=>r.text()).then(value=>e.source.postMessage(value))));');
    else response.end("<!doctype html><title>Secure native proxy</title><body>secure-success</body>");
  });
  const proxy = createHttpsServer({ key: pem, cert: pem }, (_request, response) => { response.writeHead(502); response.end(); });
  const socketObservers = [origin, proxy].map(server => trackTlsServerSockets(server, sockets));
  proxy.on("connect", (request, socket, head) => {
    if (request.url === "fixture-reset.invalid:443" && request.headers["x-maskpilot-reset-probe"] === "1") return;
    requests.push({ target: request.url, auth: request.headers["proxy-authorization"] });
    if (request.headers["proxy-authorization"] !== auth) {
      socket.end('HTTP/1.1 407 Proxy Authentication Required\r\nProxy-Authenticate: Basic realm="secure-proxy"\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); return;
    }
    if (request.url !== "native-secure.invalid:443") { socket.end("HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n"); return; }
    const upstream = connect(origin.address().port, "127.0.0.1", () => {
      socket.write("HTTP/1.1 200 Connection Established\r\n\r\n"); if (head.length) upstream.write(head); socket.pipe(upstream); upstream.pipe(socket);
    });
    sockets.add(upstream); upstream.on("error", () => socket.destroy()); socket.on("error", () => upstream.destroy());
    socket.on("close", () => upstream.destroy()); upstream.on("close", () => { sockets.delete(upstream); socket.destroy(); });
  });
  await new Promise(done => origin.listen(0, "127.0.0.1", done));
  await new Promise(done => proxy.listen(process.env.MASKPILOT_PROXY_DEFAULT_PORT_TEST === "1" ? 443 : 0, "127.0.0.1", done));
  let api, page, running = false;
  const fixtureClientErrors = [];
  let fixtureFailure;
  try {
    const connected = once(proxy, "connect"), rawClient = connect(proxy.address().port, "127.0.0.1");
    const tlsClient = connectTls({ socket: rawClient, rejectUnauthorized: false });
    const observeClientError = error => { if (error.code !== "ECONNRESET") fixtureClientErrors.push(error); };
    rawClient.on("error", observeClientError); tlsClient.on("error", observeClientError);
    try {
      await once(tlsClient, "secureConnect");
      tlsClient.write("CONNECT fixture-reset.invalid:443 HTTP/1.1\r\nHost:fixture-reset.invalid:443\r\nX-MaskPilot-Reset-Probe:1\r\n\r\n");
      const [, peer] = await connected; rawClient.resetAndDestroy();
      for (let i = 0; i < 40 && sockets.has(peer); i++) await new Promise(done => setTimeout(done, 25));
      assert.equal(sockets.has(peer), false); assert.ok(socketObservers.some(observer => observer.peerResets > 0), "Controlled CONNECT peer reset must actually be observed");
    } finally { tlsClient.destroy(); rawClient.destroy(); }
    api = await startLocalApi(root, { ipc: true }); const port = await availablePort();
    assert.equal((await api.request("/v1/proxies/proxy-1", { method: "PATCH", body: { proxy: {
      type: "https", host: "127.0.0.1", port: proxy.address().port, credentials: { username: "tls-user", password: secret }
    } } })).status, 200);
    assert.equal((await api.request("/v1/runtime-settings/runtime-settings-1", { method: "PATCH", body: { runtimeSettings: {
      mode: "headless", certificateErrorPolicy: "ignore", launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] }
    } } })).status, 200);
    const launch = await api.request("/v1/profiles/profile-1/launch", { method: "POST", body: {} }); running = launch.body.profile?.status === "running";
    assert.equal(launch.status, 202); assert.ok(running); page = await connectChromiumPage(port);
    const navigation = await page.send("Page.navigate", { url: "https://native-secure.invalid/" }); assert.equal(navigation.errorText, undefined, JSON.stringify(navigation));
    let ready;
    for (let i = 0; i < 40; i++) {
      ready = await page.evaluate('document.title === "Secure native proxy"'); if (ready) break;
      await new Promise(done => setTimeout(done, 50));
    }
    assert.ok(ready);
    const worker = await page.evaluate(`(async()=>{
      const shared=await new Promise((resolve,reject)=>{const w=new SharedWorker("/shared.js");w.port.onmessage=e=>{w.port.close();resolve(e.data)};w.onerror=()=>reject(new Error("shared worker failed"));w.port.start();});
      const registration=await navigator.serviceWorker.register("/service.js");await navigator.serviceWorker.ready;
      const service=await new Promise(resolve=>{navigator.serviceWorker.onmessage=e=>resolve(e.data);registration.active.postMessage("fetch");});
      await registration.unregister();return {shared,service};
    })()`);
    assert.match(worker.shared, /secure-success/); assert.match(worker.service, /secure-success/);
    assert.ok(requests.some(row => row.auth === auth && row.target === "native-secure.invalid:443"));
    assert.ok(origins.some(row => row.path === "/shared-fetch")); assert.ok(origins.some(row => row.path === "/service-fetch"));
    assert.ok(origins.every(row => row.authorization === undefined && row.proxyAuthorization === undefined), "Tunnel target must never receive proxy credentials");
    assert.deepEqual(socketObservers.flatMap(observer => observer.failures), [], "Unexpected fixture TLS errors must fail acceptance");
    assert.deepEqual(fixtureClientErrors, [], "Unexpected reset-probe client errors must fail acceptance");
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API Profile launch", endpointEvidence: "fixture-only HTTPS proxy and TLS origin",
      nativeAuthenticatedConnect: true, targetDnsHandledByProxy: true, sharedAndServiceWorkerTraffic: true, targetCredentialLeak: false,
      nativeDefaultPort: proxy.address().port === 443, controlledConnectResetObserved: true, unexpectedTlsErrors: false,
      certificateErrorPolicy: "ignore for public test certificate", provesPublicInternet: false }));
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-proxy-tls-product-",api,failure:fixtureFailure,before:[
      ()=>page?.close(),
      ...(running?[async()=>assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop",{method:"POST",body:{}}),"profile-1")]:[])
    ],after:[...[...sockets].map(socket=>()=>socket.destroy()),
      ()=>new Promise(done=>proxy.close(done)),
      ()=>new Promise(done=>origin.close(done)),
      ()=>assert.deepEqual(socketObservers.flatMap(observer=>observer.failures),[],"Unexpected TLS cleanup errors must remain visible"),
      ()=>assert.deepEqual(fixtureClientErrors,[],"Unexpected probe cleanup errors must remain visible")]});
  }
});

test("native proxy credentials isolate Profiles and release rejected and exited launch resources", { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-proxy-lifecycle-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-proxy-lifecycle-product-"));
  const pairs = { one: "one-user:one-password", two: "two-user:two-password", username: "single-user:", password: ":single-password", unicode: "é-user:påssword" };
  const requests = [], sockets = new Set();
  const proxy = createServer((request, response) => {
    const path = new URL(request.url).pathname.slice(1), expected = `Basic ${Buffer.from(pairs[path] ?? pairs.one).toString("base64")}`;
    const actual = request.headers["proxy-authorization"];
    requests.push({ path, actual, expected });
    if (actual !== expected) { response.writeHead(407, { "Proxy-Authenticate": 'Basic realm="isolated-proxy"', "Connection": "close" }); response.end(); return; }
    response.writeHead(200, { "Content-Type": "text/html", "Cache-Control": "no-store" });
    response.end("<!doctype html><title>Isolated proxy</title><body>isolated-success</body>");
  });
  proxy.on("connection", socket => { sockets.add(socket); socket.on("error", () => {}); socket.on("close", () => sockets.delete(socket)); });
  proxy.on("clientError", (_error, socket) => socket.destroy());
  await new Promise(done => proxy.listen(0, "127.0.0.1", done));
  let api; const pages = new Map(), running = new Set();
  const ports = { one: await availablePort(), two: await availablePort() };
  const ids = key => key === "one" ? { profile: "profile-1", proxy: "proxy-1", settings: "runtime-settings-1" } : { profile: "isolated-profile", proxy: "isolated-proxy", settings: "isolated-settings" };
  const post = async path => api.request(path, { method: "POST", body: {} });
  async function settings(key, extraArgs = []) {
    assert.equal((await api.request(`/v1/runtime-settings/${ids(key).settings}`, { method: "PATCH", body: {
      runtimeSettings: { mode: "headless", launchArgs: {
        allowlist: ["--remote-debugging-port=*", "--maskpilot-proxy-auth-config=*"],
        extraArgs: [`--remote-debugging-port=${ports[key]}`, ...extraArgs]
      } }
    } })).status, 200);
  }
  async function credentials(key, pair, type = "http") {
    const [username, password] = pair.split(":");
    assert.equal((await api.request(`/v1/proxies/${ids(key).proxy}`, { method: "PATCH", body: { proxy: {
      type, host: "127.0.0.1", port: proxy.address().port,
      credentials: { ...(username ? { username } : {}), ...(password ? { password } : {}) }
    } } })).status, 200);
  }
  async function launch(key) {
    const result = await post(`/v1/profiles/${ids(key).profile}/launch`);
    if (result.body.profile?.status === "running") running.add(key);
    assert.equal(result.status, 202, JSON.stringify(result.body)); pages.set(key, await connectChromiumPage(ports[key]));
  }
  async function stop(key) {
    pages.get(key)?.close(); pages.delete(key);
    assertProfileStopAcknowledged(await post(`/v1/profiles/${ids(key).profile}/stop`), ids(key).profile); running.delete(key);
  }
  async function navigate(key, path) {
    const page = pages.get(key);
    const result = await page.send("Page.navigate", { url: `http://isolated-proxy.invalid/${path}` }).catch(error => {
      throw new Error(`Native proxy navigation failed during ${path}.`, { cause: error });
    }); assert.equal(result.errorText, undefined, JSON.stringify(result));
    let title;
    for (let i = 0; i < 40; i++) { title = await page.evaluate("document.title"); if (title === "Isolated proxy") break; await new Promise(done => setTimeout(done, 50)); }
    assert.equal(title, "Isolated proxy"); assert.equal(requests.filter(row => row.path === path).at(-1)?.actual, `Basic ${Buffer.from(pairs[path] ?? pairs.one).toString("base64")}`);
  }
  async function assertNoLaunchArtifacts() {
    assert.deepEqual(await filesUnder(join(root, "runtime-configs")), []);
    assert.deepEqual((await filesUnder(join(root, "profiles"))).filter(path => path.includes("maskpilot-auth")), []);
  }
  let fixtureFailure;
  try {
    api = await startLocalApi(root, { ipc: true });
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: "isolated-profile", name: "Isolated native authentication", fingerprintId: "isolated-fingerprint", browserStorageId: "isolated-storage",
      proxyId: "isolated-proxy", runtimeSettingsId: "isolated-settings"
    } } })).status, 201);
    await settings("one"); await settings("two"); await credentials("one", pairs.one); await credentials("two", pairs.two);
    await settings("one", ["--maskpilot-proxy-auth-config=untrusted-secret-location"]);
    const rejected = await post("/v1/profiles/profile-1/launch");
    if (rejected.body.profile?.status === "running") running.add("one");
    assert.equal(rejected.status, 503);
    assert.equal(JSON.stringify(rejected.body).includes("untrusted-secret-location"), false); await assertNoLaunchArtifacts();
    await settings("one"); await credentials("one", pairs.one, "socks5");
    const unsupported = await post("/v1/profiles/profile-1/launch");
    if (unsupported.body.profile?.status === "running") running.add("one");
    assert.equal(unsupported.status, 503); await assertNoLaunchArtifacts();
    const failureLogs = (await api.request("/v1/profiles/profile-1/launch-logs")).body.launchLogs;
    assert.ok(failureLogs.some(row => row.detail.startsWith("Configured proxy authentication cannot be applied to this launch.")));
    assert.equal(JSON.stringify(failureLogs).includes("one-password"), false);
    await credentials("one", pairs.one); await launch("one"); await launch("two");
    await Promise.all([navigate("one", "one"), navigate("two", "two")]);
    assert.equal((await filesUnder(join(root, "runtime-configs"))).length, 2);
    await pages.get("one").send("Browser.close").catch(error => { assert.match(error.message, /closed/); });
    pages.get("one").close(); pages.delete("one"); running.delete("one");
    let configs;
    for (let i = 0; i < 50; i++) { configs = await filesUnder(join(root, "runtime-configs")); if (configs.length === 1) break; await new Promise(done => setTimeout(done, 100)); }
    assert.equal(configs.length, 1, "Native exit event must clean its configuration before status polling");
    await navigate("two", "two"); await stop("two"); await assertNoLaunchArtifacts();
    assert.equal((await api.request("/v1/profiles")).body.profiles.find(row => row.id === "profile-1").status, "stopped");
    assert.equal((await api.request("/v1/profiles/isolated-profile", { method: "PATCH", body: { profile: { proxyId: "proxy-1" } } })).status, 200);
    await launch("one"); await navigate("one", "one");
    await credentials("one", pairs.two); await launch("two");
    await Promise.all([navigate("one", "one"), navigate("two", "two")]);
    await stop("one"); await stop("two");
    assert.equal((await api.request("/v1/profiles/isolated-profile", { method: "PATCH", body: { profile: { proxyId: "isolated-proxy" } } })).status, 200);
    for (const path of ["username", "password", "unicode"]) {
      await credentials("one", pairs[path]); await launch("one"); await navigate("one", path); await stop("one"); await assertNoLaunchArtifacts();
    }
    await credentials("one", pairs.one); await launch("one"); await navigate("one", "one");
    assert.equal((await api.request("/v1/proxies/isolated-proxy", { method: "PATCH", body: { proxy: { type: "direct", credentials: {} } } })).status, 200);
    await launch("two"); assert.equal(await pages.get("two").evaluate("1+1"), 2);
    const nativePids = { one: await browserProcessId(ports.one, ["one-password", "two-password"]), two: await browserProcessId(ports.two, ["one-password", "two-password"]) };
    await api.stop(); api = undefined;
    for (let i = 0; i < 20 && processAlive(nativePids.one) !== processAlive(nativePids.two); i++) await new Promise(done => setTimeout(done, 100));
    const authenticatedAlive = processAlive(nativePids.one), controlAlive = processAlive(nativePids.two);
    assert.equal(authenticatedAlive, controlAlive, "Authentication must preserve the manager/native process lifetime of an unauthenticated control");
    if (authenticatedAlive) {
      await navigate("one", "manager-independent"); assert.equal(await pages.get("two").evaluate("1+1"), 2);
      for (const key of ["one", "two"]) await pages.get(key).send("Browser.close").catch(error => { assert.match(error.message, /closed/); });
    }
    for (const key of ["one", "two"]) { pages.get(key).close(); pages.delete(key); running.delete(key); }
    assert.deepEqual((await filesUnder(join(root, "profiles"))).filter(path => path.includes("maskpilot-auth")), []);
    for (let i = 0; i < 50 && sockets.size; i++) await new Promise(done => setTimeout(done, 100));
    assert.equal(sockets.size, 0, "Native terminal actions must release proxy sockets before fixture cleanup");
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API Profile launch and Stop", endpointEvidence: "fixture-only authenticated proxy",
      profileIsolation: true, sharedProxyLaunchSnapshotsIsolated: true, launchRejectionCleanup: true, unsupportedSocksAuthenticationRejected: true, nativeExitCleanupBeforeStatusPoll: true,
      singleFieldAndUnicodeCredentials: true, managerLifetimeMatchesUnauthenticatedControl: true, authenticatedAliveAfterManagerExit: authenticatedAlive,
      nativeArgumentSecretScan: process.platform === "win32" ? "passed" : "not exercised on this platform",
      nativeExitAction: "CDP Browser.close, not formal Desktop window close", provesPublicInternet: false }));
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-proxy-lifecycle-product-",api,failure:fixtureFailure,before:[
      ...(api?[...[...running].map(key=>async()=>assertProfileStopAcknowledged(await api.request(`/v1/profiles/${ids(key).profile}/stop`,{method:"POST",body:{}}),ids(key).profile))]:[...[...running].map(key=>()=>pages.get(key)?.send("Browser.close"))]),
      ...[...pages.values()].map(page=>()=>page.close())
    ],after:[...[...sockets].map(socket=>()=>socket.destroy()),
      ()=>new Promise(done=>proxy.close(done))]});
  }
});


test("explicit direct Proxy intent bypasses inherited routes and survives immutable live edits and reopen", { timeout: 180000 }, async () => {
  const prefix = "maskpilot-direct-route-", root = await mkdtemp(join(tmpdir(), prefix));
  const directId = "direct-" + basename(root), httpId = "http-" + basename(root);
  const originVisits = [], proxyVisits = [], facts = [], active = new Set(), pages = new Map(), launches = new Map();
  let api, failure, generation = 0;
  const originServer = createServer((request, response) => {
    originVisits.push({ path: new URL(request.url, "http://fixture.invalid").pathname,
      initialCookie: /(?:^|; )route_intent=owned-direct(?:;|$)/u.test(request.headers.cookie ?? "") });
    response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
    response.end('<!doctype html><title>Owned direct route</title><link rel="icon" href="data:,"><main>DIRECT_ROUTE</main>');
  });
  const proxyServer = createServer((request, response) => {
    proxyVisits.push({ path: new URL(request.url, "http://fixture.invalid").pathname });
    response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
    response.end('<!doctype html><title>Owned proxy route</title><link rel="icon" href="data:,"><main>PROXY_ROUTE</main>');
  });
  async function closeServer(server) {
    server.closeAllConnections();
    await new Promise((done, reject) => server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()));
  }
  async function call(path, method = "GET", body, expected = 200) {
    const result = await api.request(path, { method, body });
    assert.equal(result.status, expected, JSON.stringify(result.body)); return result.body;
  }
  async function archive() {
    const evidence = { validationType: "real product-path", entry: "Local API/Profile/Proxy Core/Bridge/owned native first startup and normal Stop/reopen",
      endpointEvidence: "controlled origin/proxy fixtures and target-correlated native NetLog", originVisits, proxyVisits, facts,
      formalDesktopProven: false, systemSettingsModified: false };
    await writeFile(join(root, "evidence.json"), JSON.stringify(evidence, null, 2));
    await mkdir(artifactDirectory("tests"), { recursive: true });
    await writeFile(join(artifactDirectory("tests"), `mp-078-direct-route-${basename(root)}-${process.pid}.json`), JSON.stringify(evidence, null, 2), { flag: "wx" });
  }
  async function stop(id) {
    if (!active.has(id)) return;
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id);
    await assertNativeProfileAbsent({ profileId: id, executablePath: api.connection.productExecutablePath, userDataRoot: join(root, "profiles") });
    active.delete(id); pages.get(id)?.close(); pages.delete(id);
    const launch = launches.get(id);
    if (!launch?.ready) return;
    const log = JSON.parse(await readFile(launch.logPath, "utf8"));
    const types = Object.fromEntries(Object.entries(log.constants.logEventTypes).map(([name, value]) => [value, name]));
    for (const target of launch.targets) {
      const sources = new Set(log.events.filter(event => event.params?.url === target).map(event => event.source.id));
      const routes = log.events.filter(event => sources.has(event.source.id) && types[event.type] === "PROXY_RESOLUTION_SERVICE_RESOLVED_PROXY_LIST")
        .map(event => event.params?.proxy_info).filter(value => typeof value === "string");
      facts.push({ phase: "native-route", id, expectedDirect: launch.direct, target, routes });
      assert.ok(routes.length > 0, "Expected target-correlated native proxy resolution");
      if (launch.direct) assert.ok(routes.every(value => value === "DIRECT"), JSON.stringify(routes));
      else assert.ok(routes.every(value => value !== "DIRECT" && value.includes(String(proxyServer.address().port))), JSON.stringify(routes));
    }
  }
  let origin, proxyUrl;
  const ports = new Map();
  const resourceIds = id => ({ fingerprintId: id + "-fp", browserStorageId: id + "-storage", proxyId: id + "-proxy", runtimeSettingsId: id + "-settings" });
  async function launch(id, direct, startupPath) {
    const ids = resourceIds(id), port = ports.get(id), logPath = join(root, `native-${++generation}.json`);
    const extraArgs = [`--remote-debugging-port=${port}`, "--enable-automation", `--proxy-server=${proxyUrl}`,
      "--proxy-bypass-list=<-loopback>", `--log-net-log=${logPath}`];
    await call(`/v1/runtime-settings/${ids.runtimeSettingsId}`, "PATCH", { runtimeSettings: { mode: "headless",
      launchArgs: { allowlist: extraArgs, extraArgs } } });
    const savedSettings = (await call("/v1/runtime-settings")).runtimeSettings.find(row => row.id === ids.runtimeSettingsId);
    assert.ok(savedSettings.launchArgs.denylist.includes("--proxy-server=*"));
    facts.push({ phase: "denied-extra-proxy-policy", id, preservedDefaultDenylist: true });
    await call(`/v1/profiles/${id}`, "PATCH", { profile: { startupUrl: origin + startupPath } });
    const record = { logPath, targets: [origin + startupPath], direct, ready: false }; launches.set(id, record);
    active.add(id);
    const result = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
    facts.push({ phase: "launch", id, expectedDirect: direct, status: result.status, profileStatus: result.body.profile?.status });
    assert.equal(result.status, 202, JSON.stringify(result.body)); assert.equal(result.body.profile?.id, id); assert.equal(result.body.profile.status, "running");
    const page = await connectChromiumPage(port); pages.set(id, page);
    const native = await page.send("Browser.getVersion");
    assert.match(native.product, new RegExp("^(Chrome|Chromium)/" + Number(process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR) + "[.]"));
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(5000) })).json();
    const browser = await connectChromiumWebSocket(version.webSocketDebuggerUrl);
    try {
      const actual = await browser.send("Browser.getBrowserCommandLine"), bypass = actual.arguments.includes("--no-proxy-server");
      const coreProxyArgumentPresent = actual.arguments.includes(`--proxy-server=${proxyUrl}`);
      facts.push({ phase: "actual-native-flags", id, product: native.product, explicitBypass: bypass, coreProxyArgumentPresent });
      record.ready = true; assert.equal(bypass, direct); assert.equal(coreProxyArgumentPresent, !direct);
    } finally { browser.close(); }
    await body(id, direct ? "DIRECT_ROUTE" : "PROXY_ROUTE");
  }
  async function body(id, marker) {
    const deadline = Date.now() + 5000; let text;
    do {
      text = await pages.get(id).evaluate("document.body?.innerText??''");
      if (text.includes(marker)) return;
      await new Promise(done => setTimeout(done, 25));
    } while (Date.now() < deadline);
    assert.fail(`Expected native ${marker}; observed ${text}`);
  }
  async function navigate(id, path, marker) {
    launches.get(id).targets.push(origin + path);
    await call(`/v1/profiles/${id}/browser-control`, "POST", { action: "navigate", url: origin + path });
    await body(id, marker);
  }
  async function proxyMode(id, direct) {
    await call(`/v1/proxies/${resourceIds(id).proxyId}`, "PATCH", { proxy: direct
      ? { type: "direct", host: "", port: 0, credentials: {} }
      : { type: "http", host: "127.0.0.1", port: proxyServer.address().port, credentials: {} } });
  }
  try {
    await new Promise(done => originServer.listen(0, "127.0.0.1", done));
    await new Promise(done => proxyServer.listen(0, "127.0.0.1", done));
    origin = `http://127.0.0.1:${originServer.address().port}`; proxyUrl = `http://127.0.0.1:${proxyServer.address().port}`;
    api = await startLocalApi(root, { ipc: true });
    for (const id of [directId, httpId]) {
      ports.set(id, await availablePort());
      await call("/v1/profiles", "POST", { profile: { id, name: "Owned route control", ...resourceIds(id),
        startupUrl: origin + (id === directId ? "/first-direct" : "/independent-proxy"),
        ...(id === directId ? { initialCookies: [{ name: "route_intent", value: "owned-direct", url: origin, httpOnly: true, expires: Math.floor(Date.now() / 1000) + 3600 }] } : {}) } }, 201);
    }
    await proxyMode(directId, true); await proxyMode(httpId, false);
    await launch(directId, true, "/first-direct");
    assert.ok(originVisits.some(visit => visit.path === "/first-direct" && visit.initialCookie)); assert.equal(proxyVisits.length, 0);
    await launch(httpId, false, "/independent-proxy");
    assert.ok(proxyVisits.some(visit => visit.path === "/independent-proxy"));
    assert.equal(originVisits.some(visit => visit.path === "/independent-proxy"), false);
    await proxyMode(directId, false);
    await navigate(directId, "/live-direct-snapshot", "DIRECT_ROUTE");
    assert.equal(proxyVisits.some(visit => visit.path === "/live-direct-snapshot"), false);
    await stop(directId);
    await navigate(httpId, "/independent-still-proxy", "PROXY_ROUTE"); await stop(httpId);
    await launch(directId, false, "/restarted-proxy");
    assert.ok(proxyVisits.some(visit => visit.path === "/restarted-proxy")); await stop(directId);
    await proxyMode(directId, true); await api.stop(); api = await startLocalApi(root, { ipc: true });
    await launch(directId, true, "/persisted-direct");
    assert.ok(originVisits.some(visit => visit.path === "/persisted-direct" && visit.initialCookie));
    assert.equal(proxyVisits.some(visit => visit.path === "/persisted-direct"), false); await stop(directId);
    const profiles = (await call("/v1/profiles")).profiles;
    assert.ok([directId, httpId].every(id => profiles.find(row => row.id === id)?.status === "stopped"));
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/Profile/Proxy Core/Bridge/owned native first startup and Stop/reopen",
      explicitDirectBypass: true, actualNativeProxyChain: true, deniedExtraProxyArgumentFiltered: true, configuredHttpProxyPositive: true,
      firstRequestCookie: true, immutableLiveEdit: true, separateProfiles: true, modeTransitionsAndPersistence: true,
      normalStopAndNativeAbsence: true, systemSettingsModified: false, publicNetworkOrFormalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeApiFixture({ root, prefix, api, failure, before: [
      ...[...pages.values()].map(page => () => page.close()),
      () => stop(directId), () => stop(httpId)
    ], after: [() => closeServer(originServer), () => closeServer(proxyServer), archive] });
  }
});
