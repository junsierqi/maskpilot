import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-proxy-checks-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-proxy-checks-"));
  const state = { connections: 0, requests: [], status: 200, body: '{"ip":"8.8.8.8"}', headers: {}, reply: undefined };
  const sockets = new Set();
  const server = createServer((request, response) => {
    state.requests.push({ url: request.url, host: request.headers.host, proxyAuthorization: request.headers["proxy-authorization"], authorization: request.headers.authorization });
    response.on("error", () => {});
    if (state.reply) { state.reply(request, response); return; }
    response.writeHead(state.status, state.headers); response.end(state.body);
  });
  server.on("connection", socket => {
    state.connections++; sockets.add(socket); socket.on("error", () => {}); socket.on("close", () => sockets.delete(socket));
  });
  server.on("clientError", (_error, socket) => socket.destroy());
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  let api;
  const environment = {
    state, root, server, sockets,
    get api() { return api; },
    async restart() { await api.stop(); api = await startLocalApi(root); },
    async update(proxy) {
      const response = await api.request("/v1/proxies/proxy-1", { method: "PATCH", body: { proxy } });
      assert.equal(response.status, 200); return response.body.proxy;
    },
    async check(body = {}, options = {}) {
      const request = body && typeof body === "object" && !Array.isArray(body)
        ? { targetUrl: "http://requested.example.test/ip", ...body } : body;
      return api.request("/v1/proxies/proxy-1/check", { method: "POST", body: request, ...options });
    }
  };
  try {
    api = await startLocalApi(root);
    await environment.update({ type: "http", host: "127.0.0.1", port: server.address().port });
    await run(environment);
  } finally {
    await api?.stop(); for (const socket of sockets) socket.destroy(); await new Promise(done => server.close(done));
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}

async function assertNoOpenSockets(sockets) {
  const deadline = Date.now() + 2000;
  while (sockets.size && Date.now() < deadline) await new Promise(done => setTimeout(done, 20));
  assert.equal(sockets.size, 0, "The checker must close its connections before fixture cleanup");
}

test("real API keeps route configuration TCP and unavailable external facts distinct", { timeout: 30000 }, async () => {
  await fixture(async environment => {
    const { state, check } = environment;
    for (const [id, port] of [["port-minimum", 1], ["port-maximum", "65535"]]) {
      const created = await environment.api.request("/v1/proxies", { method: "POST", body: { proxy: { id, type: "http", host: "127.0.0.1", port } } });
      assert.equal(created.status, 201); assert.equal(created.body.proxy.port, Number(port));
    }
    const defaults = await environment.api.request("/v1/proxies", { method: "POST", body: { proxy: { id: "omitted-defaults" } } });
    assert.equal(defaults.status, 201); assert.equal(defaults.body.proxy.type, "http"); assert.equal(defaults.body.proxy.port, 18080);
    const route = await check({ kind: "route-evidence", targetUrl: "https://destination.example.test:444/ip" });
    assert.equal(route.status, 200); assert.equal(route.body.result.status, "passed");
    assert.equal(route.body.result.route.transport, "http-proxy-connect");
    assert.equal(route.body.result.route.targetHost, "destination.example.test"); assert.equal(route.body.result.route.targetPort, 444);
    assert.match(route.body.result.message, /derived.*configuration/u); assert.equal(state.connections, 0);
    const facts = await check({ kind: "external-facts" });
    assert.equal(facts.status, 200); assert.equal(facts.body.result.status, "unverified");
    assert.deepEqual(facts.body.result.unavailableFacts, ["exitIp", "geoFact"]); assert.equal(state.connections, 0);
    const tcp = await check({ kind: "tcp-connectivity" });
    assert.equal(tcp.status, 200); assert.equal(tcp.body.result.status, "passed"); assert.equal(tcp.body.result.exitIp, undefined);
    assert.equal(state.connections, 1); assert.equal(state.requests.length, 0);
    const after = await check({ kind: "external-facts" }); assert.equal(after.body.result.status, "unverified");
    assert.equal(state.connections, 1);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API", endpointEvidence: "fixture-only TCP proxy", distinctEvidenceKinds: true, metadataChecksDoNotConnect: true }));
  });
});

test("real API HTTP exit checks honor targets credentials status and framed IP payloads", { timeout: 30000 }, async () => {
  await fixture(async ({ state, check, update }) => {
    const secret = "fixture-pass:@密";
    const proxy = await update({ credentials: { username: "fixture-user", password: secret } });
    assert.equal(proxy.hasPassword, true); assert.equal(JSON.stringify(proxy).includes(secret), false);
    const targetUrl = "http://requested.example.test:8081/exit?format=json";
    state.reply = (request, response) => {
      const authenticated = request.headers["proxy-authorization"] === `Basic ${Buffer.from(`fixture-user:${secret}`).toString("base64")}`;
      response.writeHead(authenticated ? 200 : 407); response.write('{"ip":'); response.end('"8.8.8.8"}');
    };
    const positive = await check({ kind: "exit-ip", targetUrl, timeoutMs: 500 });
    assert.equal(positive.status, 200); assert.equal(positive.body.result.status, "passed"); assert.equal(positive.body.result.exitIp, "8.8.8.8");
    assert.equal(positive.body.result.route.targetUrl, targetUrl);
    assert.equal(state.requests.at(-1).url, targetUrl); assert.equal(state.requests.at(-1).host, "requested.example.test:8081");
    assert.equal(state.requests.at(-1).proxyAuthorization, `Basic ${Buffer.from(`fixture-user:${secret}`).toString("base64")}`);
    assert.equal(state.requests.at(-1).authorization, undefined); assert.equal(JSON.stringify(positive.body).includes(secret), false);
    state.reply = undefined;
    for (const status of [301, 400, 401, 403, 407, 500, 502]) {
      state.status = status; state.body = '{"ip":"8.8.8.8"}';
      const failed = await check({ kind: "exit-ip" });
      assert.equal(failed.status, 200); assert.equal(failed.body.result.status, "failed", String(status));
      assert.equal(failed.body.result.exitIp, undefined); assert.match(failed.body.result.message, new RegExp(`HTTP ${status}`));
    }
    state.status = 200;
    state.body = Buffer.concat([Buffer.from('{"ip":"8.8.8.8","padding":"'), Buffer.from([0xff]), Buffer.from('"}')]);
    assert.equal((await check()).body.result.status, "failed", "Malformed UTF-8 cannot become an IP success");
    for (const body of ["unavailable 8.8.8.8", "<html>8.8.8.8</html>", '["8.8.8.8"]', '{"other":"8.8.8.8"}',
      '{"ip":"8..8.8"}', '{"ip":"008.8.8.8"}', ...["0.0.0.0", "10.1.2.3", "100.64.0.1", "127.0.0.1", "169.254.1.2", "172.16.1.2",
        "192.0.0.8", "192.0.2.1", "192.88.99.2", "192.168.1.1", "198.18.0.1", "198.51.100.1", "203.0.113.1", "224.0.0.1", "255.255.255.255"].map(ip => JSON.stringify({ ip }))]) {
      state.body = body; const response = await check({ kind: "exit-ip" });
      assert.equal(response.body.result.status, "failed", body); assert.equal(response.body.result.exitIp, undefined);
    }
    for (const body of ["1.1.1.1\n", '{"ip":"8.8.8.8"}', '{"ip":"192.0.0.9"}', '{"ip":"192.0.0.10"}']) {
      state.body = body; const response = await check({ timeoutMs: 30000 }); assert.equal(response.body.result.status, "passed", body);
    }
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API", endpointEvidence: "fixture-only HTTP proxy", successfulFramingAndProxyAuth: true,
      requestedTargetHonored: true, errorStatusAndInvalidPublicIpRejected: true, provesInternetAccess: false }));
  });
});

test("real API preserves clears and validates existing Proxy credentials across restart", { timeout: 30000 }, async () => {
  await fixture(async environment => {
    const { state } = environment, secret = "fixture-resource-password";
    const expected = `Basic ${Buffer.from(`resource-user:${secret}`).toString("base64")}`;
    state.reply = (request, response) => {
      response.writeHead(request.headers["proxy-authorization"] === expected ? 200 : 407);
      response.end('{"ip":"8.8.8.8"}');
    };
    const created = await environment.api.request("/v1/proxies", { method: "POST", body: { proxy: {
      id: "credential-resource", type: "http", host: "127.0.0.1", port: environment.server.address().port,
      credentials: { username: "resource-user", password: secret }
    } } });
    assert.equal(created.status, 201); assert.equal(created.body.proxy.hasPassword, true);
    assert.equal(created.body.proxy.username, "resource-user"); assert.equal(JSON.stringify(created.body).includes(secret), false);
    const path = "/v1/proxies/credential-resource";
    const checkResource = () => environment.api.request(`${path}/check`, { method: "POST", body: { targetUrl: "http://requested.example.test/ip" } });
    assert.equal((await checkResource()).body.result.status, "passed");
    const renamed = await environment.api.request(path, { method: "PATCH", body: { proxy: { name: "Renamed resource" } } });
    assert.equal(renamed.body.proxy.hasPassword, true); await environment.restart();
    assert.equal((await checkResource()).body.result.status, "passed", "Omitted update must preserve the stored credential after restart");
    const before = (await environment.api.request("/v1/proxies")).body;
    for (const credentials of [null, [], true, { username: 5 }, { password: [] }, { user: "misspelled-field" }]) {
      assert.equal((await environment.api.request(path, { method: "PATCH", body: { proxy: { credentials } } })).status, 400);
    }
    for (const proxy of [{ type: "unsupported-protocol" }, { type: null }, { port: -1 }, { port: 0 }, { port: 70000 }, { port: "not-a-port" }, { port: [] }]) {
      assert.equal((await environment.api.request(path, { method: "PATCH", body: { proxy } })).status, 400);
    }
    assert.deepEqual((await environment.api.request("/v1/proxies")).body, before);
    assert.equal((await checkResource()).body.result.status, "passed", "Rejected credential input must preserve the actual stored pair, not only public flags");
    const cleared = await environment.api.request(path, { method: "PATCH", body: { proxy: { credentials: {} } } });
    assert.equal(cleared.status, 200); assert.equal(cleared.body.proxy.hasPassword, false); assert.equal(cleared.body.proxy.username, undefined);
    await environment.restart(); assert.equal((await checkResource()).body.result.status, "failed");
    assert.equal(state.requests.at(-1).proxyAuthorization, undefined);
    assert.equal((await environment.api.request(path, { method: "PATCH", body: { proxy: {
      credentials: { username: "resource-user", password: secret }
    } } })).body.proxy.hasPassword, true);
    const replaced = await environment.api.request(path, { method: "PATCH", body: { proxy: { credentials: { username: "replacement-user" } } } });
    assert.equal(replaced.body.proxy.username, "replacement-user"); assert.equal(replaced.body.proxy.hasPassword, false);
    assert.equal((await checkResource()).body.result.status, "failed");
    assert.equal(state.requests.at(-1).proxyAuthorization, `Basic ${Buffer.from("replacement-user:").toString("base64")}`);
    const direct = await environment.api.request(path, { method: "PATCH", body: { proxy: { type: "direct" } } });
    assert.equal(direct.status, 200); assert.equal(direct.body.proxy.hasPassword, false); assert.equal(direct.body.proxy.host, ""); assert.equal(direct.body.proxy.port, 0);
    const connections = state.connections;
    assert.equal((await checkResource()).body.result.status, "unverified"); assert.equal(state.connections, connections);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API", endpointEvidence: "fixture-only authenticated HTTP proxy", canonicalCredentialInput: true,
      omittedCredentialsPreserved: true, explicitClearingAndDirectTransition: true, persistedCheckerAuthentication: true,
      nativeBrowserAuthenticationProven: false }));
  });
});

test("real API bounds stalled oversized truncated and unsupported Proxy checks", { timeout: 30000 }, async () => {
  await fixture(async ({ state, check, update, sockets }) => {
    const exact = JSON.stringify({ ip: "8.8.8.8", padding: "" });
    state.body = JSON.stringify({ ip: "8.8.8.8", padding: "x".repeat(64 * 1024 - Buffer.byteLength(exact)) });
    assert.equal(Buffer.byteLength(state.body), 64 * 1024); assert.equal((await check()).body.result.status, "passed");
    state.body += " "; assert.equal((await check()).body.result.status, "failed");
    state.reply = (_request, response) => { response.writeHead(200); response.write(" ".repeat(64 * 1024 + 1)); response.end('{"ip":"8.8.8.8"}'); };
    assert.match((await check()).body.result.message, /size limit/u, "Chunked bodies must be bounded independently from Content-Length");
    state.reply = (_request, response) => response.socket.end('HTTP/1.1 200 OK\r\nContent-Length: invalid\r\n\r\n{"ip":"8.8.8.8"}');
    assert.equal((await check()).body.result.status, "failed", "Malformed HTTP framing must not pass from its body");
    state.reply = (_request, response) => { response.writeHead(101, { Connection: "Upgrade", Upgrade: "websocket" }); response.flushHeaders(); };
    assert.match((await check()).body.result.message, /upgraded/u);
    await assertNoOpenSockets(sockets);
    state.reply = () => {};
    assert.match((await check({ timeoutMs: 500 })).body.result.message, /timed out/u, "A stalled header must also obey the deadline");
    state.reply = (_request, response) => { response.setHeader("Content-Length", "100"); response.write('{"ip":"8.8.8.8"}'); response.socket.end(); };
    assert.equal((await check()).body.result.status, "failed");
    state.reply = (_request, response) => {
      response.writeHead(200); response.write('{"ip":"');
      const timer = setInterval(() => response.write(" "), 30); response.once("close", () => clearInterval(timer));
    };
    const startedAt = Date.now(), timeout = await check({ timeoutMs: 500 });
    assert.equal(timeout.body.result.status, "failed"); assert.match(timeout.body.result.message, /timed out/u);
    assert.ok(Date.now() - startedAt < 3000, "An active dribble must not extend the whole-operation deadline");
    await assertNoOpenSockets(sockets);
    state.reply = undefined; state.body = '{"ip":"8.8.8.8"}'; state.headers = { "Content-Encoding": "gzip" };
    assert.equal((await check()).body.result.status, "failed"); state.headers = {};
    for (const type of ["https", "socks5"]) {
      await update({ type }); const connections = state.connections;
      const unsupported = await check(); assert.equal(unsupported.body.result.status, "unverified"); assert.equal(state.connections, connections);
    }
    await update({ type: "http" }); const connections = state.connections;
    assert.equal((await check({ targetUrl: "https://requested.example.test/ip", timeoutMs: 500 })).body.result.status, "failed");
    assert.ok(state.connections > connections, "HTTPS attempts CONNECT through the configured proxy");
    await assertNoOpenSockets(sockets);
    const listener = createPortServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
    const closedPort = listener.address().port; await new Promise(done => listener.close(done));
    await update({ port: closedPort });
    assert.equal((await check({ kind: "tcp-connectivity", timeoutMs: 500 })).body.result.status, "failed");
    assert.equal((await check({ kind: "exit-ip", timeoutMs: 500 })).body.result.status, "failed");
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API", endpointEvidence: "fixture-only HTTP proxy", boundedDeadlineAndBody: true,
      truncatedAndUnsupportedRejected: true, unavailableEndpointExplicit: true }));
  });
});

test("real API rejects invalid unauthorized Proxy checks and preserves latest check and bindings", { timeout: 30000 }, async () => {
  await fixture(async environment => {
    const { state, check } = environment;
    const profiles = (await environment.api.request("/v1/profiles")).body;
    assert.equal((await check()).body.result.status, "passed");
    const original = (await environment.api.request("/v1/proxies")).body;
    const connections = state.connections;
    for (const body of [null, [], "exit-ip", { kind: "unknown" }, { kind: {} }, { targetUrl: 42 }, { targetUrl: "not-a-url" }, { targetUrl: "ftp://example.test/ip" },
      { targetUrl: "http://user:secret@example.test/ip" }, { timeoutMs: 0 }, { timeoutMs: 499 }, { timeoutMs: 30001 }, { timeoutMs: 500.5 }, { timeoutMs: null }, { timeoutMs: [] }]) {
      const response = await check(body); assert.equal(response.status, 400, JSON.stringify(body)); assert.ok(response.headers.get("x-maskpilot-request-id"));
    }
    assert.equal((await check({}, { token: null })).status, 401); assert.equal(state.connections, connections);
    assert.deepEqual((await environment.api.request("/v1/proxies")).body, original);
    await environment.restart(); assert.deepEqual((await environment.api.request("/v1/proxies")).body, original);
    assert.deepEqual((await environment.api.request("/v1/profiles")).body, profiles);
    state.status = 407; const failed = await check(); assert.equal(failed.body.result.status, "failed");
    const failedState = (await environment.api.request("/v1/proxies")).body;
    await environment.restart(); assert.deepEqual((await environment.api.request("/v1/proxies")).body, failedState);
    assert.deepEqual((await environment.api.request("/v1/profiles")).body, profiles);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API", endpointEvidence: "fixture-only HTTP proxy", invalidAndUnauthorizedDoNotConnect: true,
      latestChecksPersistAcrossProcesses: true, profileBindingsUnchanged: true }));
  });
});
