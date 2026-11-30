import { artifactPath } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { connect, createServer as createNetServer, isIP } from "node:net";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";

test("approved public echo observations distinguish actual proxy ingress from exit-address variability", { timeout: 180000 }, async () => {
  assert.ok(process.env.MASKPILOT_NETWORK_PROXY_URL, "Explicit approved upstream proxy is required");
  const endpoint = new URL(process.env.MASKPILOT_NETWORK_PROXY_URL);
  assert.equal(endpoint.protocol, "http:"); assert.ok(!endpoint.username && !endpoint.password);
  const root = await mkdtemp(join(tmpdir(), "maskpilot-public-route-")), id = basename(root) + "-profile";
  const artifact = artifactPath("tests", `product-public-route-${Date.now()}-${process.pid}.json`);
  const evidence = { validationType: "real product-path", observer: "local byte-forwarding HTTP CONNECT ingress plus normal-trust public HTTPS echo",
    destination: "https://api.ipify.org/?format=json", authority: "api.ipify.org:443", tunnels: [], samples: [], status: "running",
    limits: "No authoritative public DNS or STUN/TURN observer; no broader no-leak claim" };
  let phase = "startup", api, page, failure, attempted = false;
  const sockets = new Set();
  const watch = socket => { sockets.add(socket); socket.on("error", () => {}); socket.once("close", () => sockets.delete(socket)); return socket; };
  const proxy = createServer((_request, response) => { response.writeHead(502); response.end(); });
  proxy.on("connection", watch);
  proxy.on("clientError", (_error, socket) => socket.destroy());
  proxy.on("connect", (request, client, head) => {
    if (request.url !== evidence.authority) { client.end("HTTP/1.1 502 Bad Gateway\r\n\r\n"); return; }
    const row = { phase, authority: request.url, connected: false, sentBytes: head.length, receivedBytes: 0 };
    evidence.tunnels.push(row);
    const upstream = watch(connect(Number(endpoint.port || 80), endpoint.hostname));
    upstream.setTimeout(20000, () => upstream.destroy());
    client.setTimeout(20000, () => client.destroy());
    upstream.once("connect", () => {
      row.connected = true;
      upstream.write(`CONNECT ${evidence.authority} HTTP/1.1\r\nHost: ${evidence.authority}\r\n\r\n`);
      if (head.length) upstream.write(head);
      client.on("data", bytes => { row.sentBytes += bytes.length; });
      upstream.on("data", bytes => { row.receivedBytes += bytes.length; });
      client.pipe(upstream); upstream.pipe(client);
    });
    client.once("close", () => upstream.destroy()); upstream.once("close", () => client.destroy());
  });
  const archive = () => writeFile(artifact, JSON.stringify(evidence, null, 2));
  const call = async (path, method = "GET", body, expected = 200) => {
    const response = await api.request(path, { method, body }); assert.equal(response.status, expected, JSON.stringify(response.body)); return response.body;
  };
  try {
    await new Promise(done => proxy.listen(0, "127.0.0.1", done));
    const listener = createNetServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
    const port = listener.address().port; await new Promise(done => listener.close(done));
    api = await startLocalApi(root, { ipc: true });
    await call("/v1/profiles", "POST", { profile: { id, name: "Public route observation", fingerprintId: id + "-fp", browserStorageId: id + "-bs", proxyId: id + "-proxy", runtimeSettingsId: id + "-rs" } }, 201);
    await call(`/v1/proxies/${id}-proxy`, "PATCH", { proxy: { type: "http", host: "127.0.0.1", port: proxy.address().port } });
    await call(`/v1/runtime-settings/${id}-rs`, "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] } } });
    attempted = true;
    assert.equal((await call(`/v1/profiles/${id}/launch`, "POST", {}, 202)).profile.status, "running");
    page = await connectChromiumPage(port);
    evidence.engine = (await page.send("Browser.getVersion")).product;
    if (process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR) assert.match(evidence.engine, new RegExp(`^Chrome/${process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR}\\.`));
    for (let index = 0; index < 3; index++) {
      phase = "checker-" + index;
      const checked = await call(`/v1/proxies/${id}-proxy/check`, "POST", { kind: "exit-ip", timeoutMs: 5000 });
      evidence.samples.push({ phase, result: checked.result }); await archive();
      assert.equal(checked.result.status, "passed"); assert.ok(isIP(checked.result.exitIp));
      assert.ok(evidence.tunnels.some(row => row.phase === phase && row.connected && row.sentBytes > 0 && row.receivedBytes > 0), "Actual checker ingress must reach the configured upstream tunnel");
      phase = "browser-" + index;
      const beforeTraffic = evidence.tunnels.map(row => ({ sentBytes: row.sentBytes, receivedBytes: row.receivedBytes }));
      await page.send("Page.enable");
      const navigation = await page.send("Page.navigate", { url: evidence.destination + "&acceptance=" + process.pid + "-" + index });
      assert.equal(navigation.errorText, undefined);
      const deadline = Date.now() + 15000;
      let observed;
      do {
        observed = await page.evaluate("({ready:document.readyState,body:document.body?.innerText??'',status:performance.getEntriesByType('navigation')[0]?.responseStatus,url:location.href})");
        if (observed.ready === "complete" && observed.status) break;
        await new Promise(done => setTimeout(done, 100));
      } while (Date.now() < deadline);
      evidence.samples.push({ phase, navigation, observed }); await archive();
      assert.equal(observed.status, 200); assert.equal(observed.ready, "complete");
      const ip = JSON.parse(observed.body).ip; assert.ok(isIP(ip));
      const browserTraffic = evidence.tunnels.map((row, tunnel) => ({ tunnel, connected: row.connected,
        sentBytes: row.sentBytes - (beforeTraffic[tunnel]?.sentBytes ?? 0),
        receivedBytes: row.receivedBytes - (beforeTraffic[tunnel]?.receivedBytes ?? 0) }));
      evidence.samples.at(-1).observedTunnelDeltas = browserTraffic;
      assert.ok(browserTraffic.some(row => row.connected && row.sentBytes > 0 && row.receivedBytes > 0), "Actual browser traffic must traverse a configured upstream tunnel,including reused/preconnected tunnels");
      evidence.samples.at(-1).exitIp = ip;
      // Close completed fixture tunnels so the next observation has a distinct ingress receipt.
      for (const socket of [...sockets]) socket.destroy();
    }
    evidence.exitPairs = Array.from({ length: 3 }, (_, index) => ({
      checker: evidence.samples.find(row => row.phase === "checker-" + index).result.exitIp,
      browser: evidence.samples.find(row => row.phase === "browser-" + index).exitIp
    }));
    evidence.sameProxyIngressProven = true;
    evidence.allExitPairsAgree = evidence.exitPairs.every(pair => pair.checker === pair.browser);
    evidence.status = "observed-not-public-network-identity-closure";
    await archive();
    console.log(JSON.stringify({ validationType: evidence.validationType, engine: evidence.engine, publicHttpsObservations: 6,
      actualCheckerAndBrowserProxyIngress: true, allExitPairsAgree: evidence.allExitPairsAgree, publicDnsOrRtcProven: false, artifact }));
  } catch (error) { failure = error; evidence.status = "failed"; evidence.error = { name: error.name, message: error.message }; await archive(); throw error; }
  finally {
    await cleanupNativeApiFixture({ root, prefix: "maskpilot-public-route-", api, failure, before: [
      () => page?.close(),
      ...(attempted ? [async () => assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id)] : []), archive
    ], after: [async () => { for (const socket of [...sockets]) socket.destroy(); await new Promise(done => proxy.close(done)); }] });
  }
});
