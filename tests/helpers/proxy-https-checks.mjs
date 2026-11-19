import assert from "node:assert/strict";
import { createServer as httpServer } from "node:http";
import { createServer as httpsServer } from "node:https";
import { connect } from "node:net";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./local-api-process.mjs";

async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-https-checks-"));
  assert.equal(dirname(root), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-https-checks-"));
  const sockets = new Set(), origins = [], tunnels = [];
  const secret = "test-only:@密", token = `Basic ${Buffer.from(`user:${secret}`).toString("base64")}`;
  const state = { mode: "ok", authenticated: true, body: '{"ip":"8.8.8.8"}', status: 200, headers: {} };
  function track(server) {
    server.on("connection", socket => {
      sockets.add(socket); socket.on("error", () => {}); socket.on("close", () => sockets.delete(socket));
    });
  }
  function respond(request, response) {
    origins.push({ url: request.url, headers: request.headers });
    response.on("error", () => {});
    if (state.mode === "incomplete") {
      response.writeHead(200, { "content-length": "100" }); response.write("8.8");
      const timer = setTimeout(() => response.destroy(), 20); response.once("close", () => clearTimeout(timer)); return;
    }
    response.writeHead(state.status, state.headers);
    if (state.mode === "dribble") {
      response.write(" "); const timer = setInterval(() => response.write(" "), 30);
      response.once("close", () => clearInterval(timer)); return;
    }
    response.end(state.body);
  }
  async function tlsServer(name) {
    // These keys are public test material and must never be used outside this fixture.
    const server = httpsServer({ key: await readFile(`tests/fixtures/proxy-tls/${name}-key.pem`),
      cert: await readFile(`tests/fixtures/proxy-tls/${name}-cert.pem`) }, respond);
    track(server); server.on("tlsClientError", () => {});
    await new Promise(done => server.listen(0, "127.0.0.1", done)); return server;
  }
  const trusted = await tlsServer("trusted"), untrusted = await tlsServer("untrusted");
  const proxy = httpServer((_request, response) => { response.writeHead(503); response.end(); }); track(proxy);
  proxy.on("connect", (request, downstream, head) => {
    downstream.on("end", () => downstream.end());
    downstream.resume();
    tunnels.push({ target: request.url, auth: request.headers["proxy-authorization"] });
    if (state.mode === "connect-stall") return;
    if (state.mode === "tls-stall") { downstream.write("HTTP/1.1 200 Connection Established\r\n\r\n"); return; }
    if (state.mode === "connect-reject" || (state.authenticated && request.headers["proxy-authorization"] !== token)) {
      downstream.end("HTTP/1.1 407 Proxy Authentication Required\r\nContent-Length: 0\r\n\r\n"); return;
    }
    const port = Number(request.url.slice(request.url.lastIndexOf(":") + 1));
    assert.ok([trusted.address().port, untrusted.address().port].includes(port), "Fixture proxy forwards only its owned origins");
    const upstream = connect(port, "127.0.0.1"); sockets.add(upstream);
    upstream.on("error", () => downstream.destroy()); upstream.on("close", () => { sockets.delete(upstream); downstream.destroy(); });
    downstream.on("close", () => upstream.destroy());
    upstream.once("connect", () => {
      downstream.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head.length) upstream.write(head); downstream.pipe(upstream); upstream.pipe(downstream);
    });
  });
  await new Promise(done => proxy.listen(0, "127.0.0.1", done));
  let api;
  const targetUrl = `https://localhost:${trusted.address().port}/exit?format=json`;
  async function check(body = {}, options = {}) {
    return api.request("/v1/proxies/proxy-1/check", { method: "POST", body: { targetUrl, timeoutMs: 1000, ...body }, ...options });
  }
  async function drained() {
    const deadline = Date.now() + 2000;
    while (sockets.size && Date.now() < deadline) await new Promise(done => setTimeout(done, 10));
    assert.equal(sockets.size, 0, `Every success/failure must release tunnels before cleanup (${state.mode})`);
  }
  try {
    api = await startLocalApi(root);
    assert.equal((await api.request("/v1/proxies/proxy-1", { method: "PATCH", body: { proxy: {
      type: "http", host: "127.0.0.1", port: proxy.address().port, credentials: { username: "user", password: secret }
    } } })).status, 200);
    await run({ state, check, targetUrl, origins, tunnels, drained, secret, token, trusted, untrusted,
      get api() { return api; }, async restart() { await api.stop(); api = await startLocalApi(root); } });
  } finally {
    await api?.stop(); for (const socket of sockets) socket.destroy();
    await Promise.all([proxy, trusted, untrusted].map(server => new Promise(done => server.close(done))));
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}

test("strict trusted TLS CONNECT authentication route and API persistence", { timeout: 25000 }, async () => {
  await fixture(async env => {
    const before = (await env.api.request("/v1/profiles")).body;
    const positive = await env.check(); assert.equal(positive.status, 200);
    const result = positive.body.result; assert.equal(result.status, "passed"); assert.equal(result.exitIp, "8.8.8.8");
    assert.equal(result.route.tunnel, "http-connect"); assert.equal(result.route.targetUrl, env.targetUrl);
    assert.equal(env.tunnels.at(-1).auth, env.token); assert.equal(env.origins.at(-1).url, "/exit?format=json");
    assert.equal(env.origins.at(-1).headers["proxy-authorization"], undefined);
    assert.equal(env.origins.at(-1).headers.authorization, undefined);
    assert.equal(JSON.stringify(positive).includes(env.secret), false); await env.drained();
    const stored = (await env.api.request("/v1/proxies")).body;
    const count = env.tunnels.length;
    assert.equal((await env.check({}, { token: "wrong" })).status, 401);
    for (const body of [{ targetUrl: "https://user:password@localhost/" }, { timeoutMs: 499 }, { targetUrl: "ftp://localhost/" }]) {
      assert.equal((await env.check(body)).status, 400);
    }
    assert.equal(env.tunnels.length, count);
    assert.deepEqual((await env.api.request("/v1/proxies")).body, stored);
    await env.restart();
    assert.deepEqual((await env.api.request("/v1/proxies")).body, stored);
    assert.deepEqual((await env.api.request("/v1/profiles")).body, before);
    assert.equal((await env.check()).body.result.status, "passed"); await env.drained();
    for (const targetUrl of [`https://127.0.0.1:${env.trusted.address().port}/`, `https://localhost:${env.untrusted.address().port}/`]) {
      const origins = env.origins.length;
      assert.equal((await env.check({ targetUrl })).body.result.status, "failed");
      assert.equal(env.origins.length, origins, "Invalid certificate must prevent origin HTTP"); await env.drained();
    }
    env.state.authenticated = false;
    await env.api.request("/v1/proxies/proxy-1", { method: "PATCH", body: { proxy: { credentials: {} } } });
    assert.equal((await env.check()).body.result.status, "passed");
    assert.equal(env.tunnels.at(-1).auth, undefined); await env.drained();
    const countAfterSuccess = env.tunnels.length;
    const beforeMalformed = (await env.api.request("/v1/proxies")).body;
    for (const host of ["user:password@127.0.0.1", "127.0.0.1/path", "127.0.0.1?query", "127.0.0.1#fragment"]) {
      assert.equal((await env.api.request("/v1/proxies/proxy-1", { method: "PATCH", body: { proxy: { host } } })).status, 400);
      assert.deepEqual((await env.api.request("/v1/proxies")).body, beforeMalformed);
      assert.equal(env.tunnels.length, countAfterSuccess, "Malformed socket host cannot become a different URL authority");
    }
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API", endpointEvidence: "fixture-only trusted/untrusted TLS origins and HTTP CONNECT", persistedAcrossRestart: true, strictTls: true, authenticationIsolated: true }));
  });
});

test("HTTPS response bounds status encoding framing and public IP classification", { timeout: 30000 }, async () => {
  await fixture(async ({ state, check, drained, origins }) => {
    for (const body of ["8.8.4.4", '{"ip":"1.1.1.1"}', " ".repeat(65536 - 7) + "8.8.8.8"]) {
      state.body = body; assert.equal((await check()).body.result.status, "passed"); await drained();
    }
    for (const body of ["10.0.0.1", "127.0.0.1", "192.0.2.1", "::1", "999.8.8.8", "[]", '{"ip":8}', "8.8.8.8\n1.1.1.1", Buffer.from([0xff])]) {
      state.body = body; assert.equal((await check()).body.result.status, "failed"); await drained();
    }
    state.body = " ".repeat(65537); state.headers = { "transfer-encoding": "chunked" };
    assert.match((await check()).body.result.message, /size limit/u); await drained();
    state.body = "8.8.8.8"; state.headers = { "content-length": "65537" };
    assert.match((await check()).body.result.message, /size limit/u); await drained();
    state.headers = { "content-encoding": "gzip" };
    assert.match((await check()).body.result.message, /encoding/u); await drained();
    state.headers = {};
    for (const status of [204, 302, 407, 503]) {
      state.status = status; state.headers = { location: "/redirected" };
      const count = origins.length;
      assert.equal((await check()).body.result.status, "failed"); await drained();
      assert.equal(origins.length, count + 1, "Redirects must not trigger another request");
    }
    state.status = 200; state.headers = {}; state.mode = "incomplete";
    assert.equal((await check()).body.result.status, "failed"); await drained();
  });
});

test("CONNECT rejection stall and active response deadlines close all owned sockets", { timeout: 20000 }, async () => {
  await fixture(async ({ state, check, drained, origins, secret }) => {
    for (const mode of ["connect-reject", "connect-stall", "tls-stall", "dribble"]) {
      state.mode = mode; const started = Date.now(), count = origins.length;
      const response = await check({ timeoutMs: 500 });
      const observation = { mode, elapsedMs: Date.now() - started, networkLatencyMs: response.body.result.latencyMs,
        status: response.body.result.status, message: response.body.result.message };
      console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API Proxy deadline", ...observation }));
      assert.equal(response.body.result.status, "failed"); assert.ok(observation.elapsedMs < 3000, JSON.stringify(observation));
      if (mode !== "connect-reject") assert.match(response.body.result.message, /timed out/u);
      if (mode !== "dribble") assert.equal(origins.length, count);
      assert.equal(JSON.stringify(response).includes(secret), false); await drained();
    }
    state.mode = "ok";
    assert.equal((await check()).body.result.status, "passed"); await drained();
  });
});
