import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { runNativeObservationCommand } from "./helpers/native-command.mjs";
import { createServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { createServer as createNetServer } from "node:net";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { WebSocketServer } from "ws";
import { cleanupNativeFixture, assertProfileStopAcknowledged, assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, connectChromiumWebSocket } from "./helpers/chromium-cdp.mjs";
import { observeLocalPorts, observePortContext } from "./helpers/local-port-observation.mjs";
import { trackTlsServerSockets } from "./helpers/tls-server-sockets.mjs";
import { createLocalPortProxy } from "./helpers/local-port-proxy.mjs";

async function availablePort() {
  const server = createNetServer();
  await new Promise(complete => server.listen(0, "127.0.0.1", complete));
  const port = server.address().port;
  await new Promise(complete => server.close(complete));
  return port;
}

async function networkPolicyBinding(port, expectedBitmap) {
  const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
  const browser = await connectChromiumWebSocket(version.webSocketDebuggerUrl);
  try {
    const { processInfo } = await browser.send("SystemInfo.getProcessInfo");
    const browserId = processInfo.find(info => info.type === "browser")?.id;
    assert.ok(Number.isInteger(browserId) && browserId > 0);
    let commands;
    if (process.platform === "win32") {
      const output = await runNativeObservationCommand("powershell", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter 'ParentProcessId=${browserId}' | Select-Object ProcessId,ParentProcessId,CommandLine | ConvertTo-Json -Compress`], { encoding: "utf8", windowsHide: true, timeout: 10000 });
      const rows = JSON.parse(output.trim() || "[]");
      commands = (Array.isArray(rows) ? rows : [rows]).map(row => { assert.equal(row.ParentProcessId, browserId); return row.CommandLine ?? ""; });
    } else {
      commands = await Promise.all(processInfo.filter(info => info.id !== browserId).map(async info => {
        assert.ok(Number.isInteger(info.id) && info.id > 0);
        if (process.platform === "linux") return readFile(`/proc/${info.id}/cmdline`, "utf8").catch(error => { if (error.code === "ENOENT") return ""; throw error; });
        return runNativeObservationCommand("ps", ["-p", String(info.id), "-o", "command="], { encoding: "utf8", timeout: 10000 });
      }));
    }
    const network = commands.filter(command => command.includes("--utility-sub-type=network.mojom.NetworkService"));
    assert.ok(network.length > 0, "The launched browser must expose its Network Service binding.");
    for (const command of network) {
      assert.ok(command.includes("--maskpilot-network-config="));
      assert.ok(command.includes(expectedBitmap));
      assert.ok(!command.includes("userAgent") && !command.includes("proxy-auth-config") && !command.includes("canvasNoise"));
      if (process.platform === "win32") assert.ok(command.length < 32767);
    }
    return { inProcess: false, utilityProcesses: network.length, maximumCommandCharacters: Math.max(...network.map(command => command.length)), onlyNetworkSubset: true };
  } finally { browser.close(); }
}

test("Profile local port policy blocks native HTTP and WebSocket traffic with explicit allowlists", { timeout: 240000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-port-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir()));
  assert.ok(basename(root).startsWith("maskpilot-port-product-"));
  const paths = JSON.parse(await readFile("config/chromium/chromium-paths.local.json", "utf8"));
  const pem = await readFile(join(paths.sourceDir, "net/data/ssl/certificates/ok_cert.pem"));
  const counters = { http: 0, upgrade: 0, connections: 0 };
  let endpointUnavailable = false;
  const serve = (_request, response) => {
    counters.http++;
    response.writeHead(endpointUnavailable ? 503 : 200, { "content-type": "application/json", "access-control-allow-origin": "*", "cache-control": "no-store" });
    response.end(JSON.stringify({ marker: "controlled-local-port" }));
  };
  const target = createServer(serve), secure = createHttpsServer({ key: pem, cert: pem }, serve);
  const liveSecureSockets = new Set(), secureDiagnostics = [], providerFailures = [];
  const targetServers = [], sockets = [], unavailableFixtures = [];
  function attachTarget(server, tls = false) {
    targetServers.push(server);
    if (tls) secureDiagnostics.push(trackTlsServerSockets(server, liveSecureSockets));
    server.on("connection", () => { counters.connections++; });
    server.on("upgrade", () => { counters.upgrade++; });
    const provider = new WebSocketServer({ server, verifyClient: () => !endpointUnavailable });
    provider.on("error", error => providerFailures.push(error));
    provider.on("connection", socket => socket.on("message", data => socket.send(`ack:${data}`)));
    sockets.push(provider);
  }
  attachTarget(target);
  attachTarget(secure, true);
  const origin = createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname === "/port-service.js") {
      response.writeHead(200, { "content-type": "text/javascript", "service-worker-allowed": "/", "cache-control": "no-store" });
      response.end(`const probe=${observeLocalPorts.toString()};addEventListener('install',event=>event.waitUntil(skipWaiting()));addEventListener('activate',event=>event.waitUntil(clients.claim()));addEventListener('message',event=>event.waitUntil(probe(event.data.targets).then(value=>event.ports[0].postMessage({value}),error=>event.ports[0].postMessage({probeError:{name:error.name,message:error.message,stack:error.stack}}))));`);
      return;
    }
    if (url.pathname === "/redirect") {
      response.writeHead(302, { location: `http://127.0.0.1:${target.address().port}/probe`, "access-control-allow-origin": "*" });
      response.end();
      return;
    }
    response.writeHead(200, { "content-type": "text/html" });
    response.end(url.pathname === "/early"
      ? `<!doctype html><title>Native early local port policy</title><script>globalThis.earlyPortTag=${JSON.stringify(url.searchParams.get("tag"))};globalThis.earlyPortObservation=(${observeLocalPorts.toString()})(${JSON.stringify(targets)});</script>`
      : "<!doctype html><title>Native local port policy</title>");
  });
  let api, proxy, failure;
  const running = new Map();
  const primary = { id: "profile-1", fingerprint: "fingerprint-1", settings: "runtime-settings-1" };
  const independent = { id: "port-independent", fingerprint: "port-independent-fp", settings: "port-independent-settings" };
  let targets = [];
  const samples = [];
  const mappedNetworkEvents = [];
  async function launch(profile, navigate = true) {
    // Own a pending launch before its response can be lost.
    running.set(profile.id,undefined);
    const result = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    if (result.body.profile?.status === "running") running.set(profile.id, undefined);
    assert.equal(result.status, 202, JSON.stringify(result.body));
    const page = await connectChromiumPage(profile.port);
    running.set(profile.id, page);
    const mappedRequests = new Set();
    page.on("Network.requestWillBeSent", event => {
      if (event.request.url.includes("[::ffff:")) {
        mappedRequests.add(event.requestId);
        mappedNetworkEvents.push({ profile: profile.id, event: "request", requestId: event.requestId, url: event.request.url });
      }
    });
    page.on("Network.loadingFailed", event => {
      if (mappedRequests.has(event.requestId)) mappedNetworkEvents.push({ profile: profile.id, event: "failed", requestId: event.requestId, errorText: event.errorText, canceled: event.canceled, blockedReason: event.blockedReason });
    });
    page.on("Network.responseReceived", event => {
      if (mappedRequests.has(event.requestId)) mappedNetworkEvents.push({ profile: profile.id, event: "response", requestId: event.requestId, status: event.response.status });
    });
    await page.send("Network.enable");
    if (!navigate) return;
    await page.send("Page.navigate", { url: `http://127.0.0.1:${origin.address().port}/` });
    for (let attempt = 0; attempt < 50; attempt++) {
      if (await page.evaluate("document.title==='Native local port policy'")) return;
      await new Promise(complete => setTimeout(complete, 50));
    }
    assert.fail("The explicitly allowed controlled origin did not load.");
  }
  async function stop(profile) {
    running.get(profile.id)?.close();
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} }),profile.id);
    running.delete(profile.id);
  }
  async function policy(profile, value, portAllowlist) {
    assert.equal((await api.request(`/v1/fingerprints/${profile.fingerprint}`, { method: "PATCH", body: { fingerprint: { schema: { network: { portGuard: value, portAllowlist } } } } })).status, 200);
  }
  async function observe(profile, tag, context, blocked) {
    const before = { ...counters };
    const page = running.get(profile.id);
    let observed;
    if (context === "early-page") {
      const probeTag = `${tag}-${context}`;
      await page.send("Page.navigate", { url: `http://127.0.0.1:${origin.address().port}/early?tag=${encodeURIComponent(probeTag)}` });
      let started = false;
      for (let attempt = 0; attempt < 50; attempt++) {
        started = await page.evaluate(`globalThis.earlyPortTag===${JSON.stringify(probeTag)}`);
        if (started) break;
        await new Promise(complete => setTimeout(complete, 50));
      }
      assert.equal(started, true, "The controlled parser-time probe must actually execute.");
      observed = await page.evaluate("globalThis.earlyPortObservation");
    } else {
      let result;
      try {result = await page.send("Runtime.evaluate", { expression: `(${observePortContext.toString()})(${JSON.stringify(context)},${JSON.stringify(observeLocalPorts.toString())},${JSON.stringify(targets)},${JSON.stringify(`${tag}-${context}`)})`, awaitPromise: true, returnByValue: true, userGesture: true });}
      catch(error){const evidence={tag,context,error:{name:error.name,message:error.message}};try{evidence.progress=await page.evaluate("globalThis.__maskpilotPortProbe");}catch(secondary){evidence.progressError=secondary.message;}try{await writeFile(join(root,"worker-failure.json"),JSON.stringify(evidence,null,2));}catch(writeError){throw new AggregateError([error,writeError],"Native port failure evidence could not be retained");}throw error;}
      assert.equal(result.exceptionDetails, undefined, JSON.stringify(result.exceptionDetails));
      observed = result.result.value;
    }
    samples.push({tag,profile:profile.id,context,...observed});
    await writeFile(join(root,"port-observations.json"),JSON.stringify({samples,counters,mappedNetworkEvents,providerFailures:providerFailures.map(error=>error.message)},null,2));
    if (observed.applicable === false) return;
    assert.equal(observed.nativeFetch, true);
    assert.equal(observed.invalidFetch, "TypeError");
    if (observed.webSocketAvailable) { assert.equal(observed.nativeWebSocket, true); assert.equal(observed.invalidWebSocket, "SyntaxError"); }
    assert.deepEqual(observed.requests.map(request => request.id), targets.map(target => target.id));
    for (const request of observed.requests.filter(request => request.applicable)) {
      assert.equal(request.acknowledged, !blocked && !endpointUnavailable, JSON.stringify({ tag, context, observed }));
      if (blocked) {
        const websocket = targets.find(target => target.id === request.id).url.startsWith("ws");
        if (websocket) assert.ok(["native-error", "closed"].includes(request.error), JSON.stringify({ tag, context, request, before, counters }));
        else assert.equal(request.error, "TypeError", JSON.stringify({ tag, context, request, reason: "Native blocking must reject fetch, rather than rely on the fixture timeout." }));
      }
      if (endpointUnavailable && request.status !== undefined) assert.equal(request.status, 503);
      if (endpointUnavailable && request.status === undefined) assert.ok(["native-error", "closed"].includes(request.error));
    }
    if (blocked) assert.deepEqual(counters, before, "Blocked ports must not receive HTTP, WebSocket or TCP connections.");
    else { assert.ok(counters.http > before.http); if (observed.webSocketAvailable) assert.ok(counters.upgrade > before.upgrade); }
  }
  async function optionalTarget(name, port, host, tls = false) {
    const server = tls ? createHttpsServer({ key: pem, cert: pem }, serve) : createServer(serve);
    try {
      await new Promise((complete, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => { server.off("error", reject); complete(); });
      });
      attachTarget(server, tls);
      const authority = host === "::1" ? `[::1]:${server.address().port}` : host;
      return [{ id: `${name}-http`, url: `${tls ? "https" : "http"}://${authority}/probe` },
        { id: `${name}-ws`, url: `${tls ? "wss" : "ws"}://${authority}/socket` }];
    } catch (error) {
      if (!["EADDRINUSE", "EACCES", "EAFNOSUPPORT", "EADDRNOTAVAIL"].includes(error.code)) throw error;
      unavailableFixtures.push({ name, reason: error.code });
      return [];
    }
  }
  try {
    for (const server of [target, secure, origin]) await new Promise(complete => server.listen(0, "127.0.0.1", complete));
    const extraTargets = [
      ...await optionalTarget("ipv6", 0, "::1"),
      ...await optionalTarget("default-http", 80, "127.0.0.1"),
      ...await optionalTarget("default-https", 443, "127.0.0.1", true)
    ];
    api = await startLocalApi(root);
    const beforeInvalid = (await api.request("/v1/fingerprints")).body;
    const invalidNetworks = [
      { portGuard: "invalid" }, { portGuard: null }, { portGuard: true },
      { portAllowlist: [0] }, { portAllowlist: [65536] }, { portAllowlist: [1.5] },
      { portAllowlist: ["80"] }, { portAllowlist: null }, { portAllowlist: {} }
    ];
    for (const network of invalidNetworks) {
      assert.equal((await api.request(`/v1/fingerprints/${primary.fingerprint}`, {
        method: "PATCH", body: { fingerprint: { schema: { network } } }
      })).status, 400, JSON.stringify(network));
      assert.deepEqual((await api.request("/v1/fingerprints")).body, beforeInvalid);
    }
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: independent.id, name: "Independent native port policy", fingerprintId: independent.fingerprint, browserStorageId: "port-independent-storage",
      proxyId: "port-independent-proxy", runtimeSettingsId: independent.settings
    } } })).status, 201);
    // Controlled public test certificate only; product/default certificate policy is unchanged.
    const forbidden = ["--maskpilot-network-config=untrusted", "-maskpilot-network-config"];
    if (process.platform === "win32") forbidden.push(" /MASKPILOT-NETWORK-CONFIG=untrusted ");
    for (const argument of forbidden) {
      assert.equal((await api.request(`/v1/runtime-settings/${primary.settings}`, { method: "PATCH", body: { runtimeSettings: {
        mode: "headless", launchArgs: { allowlist: ["*"], extraArgs: [argument] }
      } } })).status, 200);
      const rejected = await api.request(`/v1/profiles/${primary.id}/launch`, { method: "POST", body: {} });
      assert.equal(rejected.status, 503, JSON.stringify(rejected.body));
      assert.equal(rejected.body.profile.status, "failed");
      await assert.rejects(readdir(join(root, "runtime-configs")), { code: "ENOENT" });
      await assert.rejects(readdir(join(root, "profiles")), { code: "ENOENT" });
      const logs = await api.request(`/v1/profiles/${primary.id}/launch-logs`);
      assert.ok(logs.body.launchLogs.some(log => log.operation === "failure" && log.detail.includes("--maskpilot-network-config")));
      assert.ok(logs.body.launchLogs.every(log => !log.detail.includes("untrusted")));
    }
    for (const profile of [primary, independent]) {
      profile.port = await availablePort();
      assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: {
        mode: "headless", certificateErrorPolicy: "ignore", launchArgs: { extraArgs: [`--remote-debugging-port=${profile.port}`] }
      } } })).status, 200);
    }
    targets = [
      { id: "http", url: `http://127.0.0.1:${target.address().port}/probe` },
      { id: "https", url: `https://127.0.0.1:${secure.address().port}/probe` },
      { id: "ws", url: `ws://127.0.0.1:${target.address().port}/socket` },
      { id: "wss", url: `wss://127.0.0.1:${secure.address().port}/socket` },
      { id: "localhost", url: `http://localhost:${target.address().port}/probe` },
      { id: "short-ip", url: `http://127.1:${target.address().port}/probe` },
      { id: "integer-ip", url: `http://2130706433:${target.address().port}/probe` },
      { id: "mapped-loopback", url: `http://[::ffff:127.0.0.1]:${target.address().port}/probe` },
      { id: "mapped-loopback-ws", url: `ws://[::ffff:127.0.0.1]:${target.address().port}/socket` },
      { id: "redirect", url: `http://127.0.0.1:${origin.address().port}/redirect` },
      ...extraTargets
    ];
    await launch(independent, false);
    await observe(independent, "independent-default", "page", false);
    await stop(independent);
    for (const [tag, policy, allowed] of [
      ["off", "off", false], ["excluded", "block-localhost", false], ["allowed", "block-localhost", true], ["restored", "off", false]
    ]) {
      const portAllowlist = [origin.address().port, ...(allowed ? targetServers.map(server => server.address().port) : [])];
      await policyUpdate(policy, portAllowlist);
      await launch(primary);
      if (tag === "off") await running.get(primary.id).evaluate("localStorage.setItem('port-state','retained');document.cookie='port-state=retained; SameSite=Lax; Max-Age=3600'");
      assert.equal(await running.get(primary.id).evaluate("localStorage.getItem('port-state')"), "retained");
      for (const context of ["early-page", "page", "iframe", "popup", "worker", "shared-worker", "service-worker"]) {
        await observe(primary, tag, context, tag === "excluded");
      }
      if (tag === "excluded") {
        await launch(independent, false);
        await observe(independent, "independent-while-blocked", "page", false);
        // Shared negative traffic counters require exclusive ownership of the endpoints.
        await stop(independent);
        await policyUpdate("off", []);
        await observe(primary, "running-snapshot", "page", true);
      }
      await stop(primary);
    }
    const allPorts = Array.from({ length: 65535 }, (_, index) => index + 1);
    await policyUpdate("block-localhost", allPorts);
    await launch(primary);
    await observe(primary, "large-allowlist", "page", false);
    const fullBitmap = Buffer.alloc(8192, 255); fullBitmap[0] = 254;
    const largeBinding = await networkPolicyBinding(primary.port, fullBitmap.toString("base64"));
    const persisted = (await api.request("/v1/fingerprints")).body.fingerprints.find(fingerprint => fingerprint.id === primary.fingerprint);
    assert.deepEqual(persisted.schema.network.portAllowlist, allPorts);
    await stop(primary);
    await policyUpdate("block-localhost", []);
    await launch(primary, false);
    await observe(primary, "empty-allowlist", "page", true);
    const emptyBinding = await networkPolicyBinding(primary.port, Buffer.alloc(8192).toString("base64"));
    await stop(primary);
    await policyUpdate("block-localhost", [origin.address().port]);
    const settingsFile = join(root, "persistence", "runtimeSettings.json");
    const settingsBefore = await readFile(settingsFile), countersBefore = { ...counters };
    await assertNativeFixtureRootAbsent(root);
    const inProcessRejection = await api.request(`/v1/runtime-settings/${primary.settings}`, { method: "PATCH", body: { runtimeSettings: { launchArgs: {
      extraArgs: [`--remote-debugging-port=${primary.port}`, "--enable-features=NetworkServiceInProcess2"]
    } } } });
    assert.equal(inProcessRejection.status, 400, JSON.stringify(inProcessRejection.body));
    assert.equal(inProcessRejection.body.error.details?.field, "launchArgs.extraArgs[1]");
    assert.deepEqual(await readFile(settingsFile), settingsBefore);
    assert.deepEqual(counters, countersBefore);
    await assertNativeFixtureRootAbsent(root);
    const rejectedUnsafeNetworkPolicy = { status: 400, field: "launchArgs.extraArgs[1]", persistedBytesUnchanged: true, endpointCountersUnchanged: true, nativeProcessesAbsent: true };
    assert.equal((await api.request(`/v1/runtime-settings/${primary.settings}`, { method: "PATCH", body: { runtimeSettings: { launchArgs: {
      extraArgs: [`--remote-debugging-port=${primary.port}`]
    } } } })).status, 200);
    await policyUpdate("block-localhost", [origin.address().port]);
    await api.stop(); api = await startLocalApi(root);
    await launch(primary);
    await observe(primary, "persisted-relaunch", "page", true);
    assert.equal(await running.get(primary.id).evaluate("localStorage.getItem('port-state')"), "retained");
    assert.ok((await running.get(primary.id).evaluate("document.cookie")).includes("port-state=retained"));
    await stop(primary);
    await policyUpdate("off", []);
    await launch(primary);
    endpointUnavailable = true;
    await observe(primary, "unavailable-endpoint", "page", false);
    endpointUnavailable = false;
    await observe(primary, "endpoint-restored", "page", false);
    await stop(primary);
    const localTargets = targets;
    const remoteHostname = "port-route.maskpilot.test";
    proxy = await createLocalPortProxy(remoteHostname, [target.address().port, secure.address().port]);
    assert.equal((await api.request("/v1/proxies/proxy-1", { method: "PATCH", body: { proxy: {
      type: "http", host: "127.0.0.1", port: proxy.port
    } } })).status, 200);
    await policyUpdate("block-localhost", [origin.address().port]);
    targets = [
      { id: "remote-http", url: `http://${remoteHostname}:${target.address().port}/probe` },
      { id: "remote-https", url: `https://${remoteHostname}:${secure.address().port}/probe` },
      { id: "remote-ws", url: `ws://${remoteHostname}:${target.address().port}/socket` },
      { id: "remote-wss", url: `wss://${remoteHostname}:${secure.address().port}/socket` }
    ];
    await launch(primary);
    await observe(primary, "loopback-proxy-remote-target", "page", false);
    assert.ok(proxy.requests.some(request => request.method === "GET"));
    assert.ok(proxy.requests.some(request => request.method === "CONNECT"));
    targets = localTargets;
    await observe(primary, "loopback-proxy-local-target", "page", true);
    await stop(primary);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/owned native HTTP and WebSocket/Stop", controlledTlsCertificateOnly: true,
      actualHttpAndWebSocketPayloads: true, publicAllProtocolOrDnsRebindingProtectionProven: false,
      nativeBinding: { largeBinding, emptyBinding }, rejectedUnsafeNetworkPolicy, invalidNetworksRejectedWithoutMutation: invalidNetworks.length,
      unavailableFixtures, samples }));
    for (const diagnostics of secureDiagnostics) assert.deepEqual(diagnostics.failures, []);
    assert.deepEqual(providerFailures, []);
  } catch(error){failure=error;throw error;}finally {
    await cleanupNativeFixture({root,prefix:"maskpilot-port-product-",failure,operations:[
      ...[...running.values()].map(page=>()=>page?.close()),
      ...[...running.keys()].map(id=>async()=>assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}}),id)),
      ()=>api?.stop(),()=>proxy?.close(),
      ...sockets.map(server=>async()=>{for(const socket of server.clients)socket.terminate();await new Promise(done=>server.close(done));}),
      ...[...liveSecureSockets].map(socket=>()=>socket.destroy()),
      ...[...targetServers,origin].map(server=>async()=>{if(server.listening)await new Promise(done=>server.close(done));})
    ]});
  }

  async function policyUpdate(value, ports) { await policy(primary, value, ports); }
});

test("native local port parser preserves defaults and keeps malformed active allowlists closed", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-port-parser-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir()));
  assert.ok(basename(root).startsWith("maskpilot-port-parser-"));
  let api;
  const target = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "application/json", "access-control-allow-origin": "*" });
    response.end(JSON.stringify({ marker: "controlled-local-port" }));
  });
  const sockets = new WebSocketServer({ server: target });
  sockets.on("connection", socket => socket.on("message", data => socket.send(`ack:${data}`)));
  try {
    await new Promise(complete => target.listen(0, "127.0.0.1", complete));
    api = await startLocalApi(root);
    const { stdout } = await promisify(execFile)(process.execPath, ["--import", "tsx", "tests/helpers/native-port-guard-parser.mjs"], {
      env: { ...process.env, MASKPILOT_PORT_PARSER_ROOT: root, MASKPILOT_PORT_PARSER_EXECUTABLE: api.connection.productExecutablePath,
        MASKPILOT_PORT_PARSER_TARGET_PORT: String(target.address().port) }, encoding: "utf8", windowsHide: true, timeout: 160000,
      maxBuffer: 1024 * 1024
    }).catch(error => { if (error.stdout) console.log(error.stdout.trim()); throw error; });
    const result = JSON.parse(stdout.trim());
    assert.ok(result.inputs >= 19); assert.equal(result.provesLocalApiOrFormalDesktopWorkflow, false);
    console.log(stdout.trim());
  } finally {
    await api?.stop();
    for (const socket of sockets.clients) socket.terminate();
    await new Promise(complete => sockets.close(complete));
    if (target.listening) await new Promise(complete => target.close(complete));
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});
