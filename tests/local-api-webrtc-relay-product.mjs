import assert from "node:assert/strict";
import { createSocket } from "node:dgram";
import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { startTurnProvider } from "./helpers/turn-provider.mjs";
import { observePeers } from "./helpers/webrtc-observation.mjs";

async function availablePort() {
  const server = createNetServer();
  await new Promise(complete => server.listen(0, "127.0.0.1", complete));
  const port = server.address().port;
  await new Promise(complete => server.close(complete));
  return port;
}

test("Profile relay-only uses native TCP relay and prevents host fallback across lifecycle and contexts", {
  timeout: 240000,
  skip: !process.env.MASKPILOT_TEST_TURN_EXECUTABLE && "Set MASKPILOT_TEST_TURN_EXECUTABLE to the built tests/helpers/turn-provider fixture."
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-webrtc-relay-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir()));
  assert.ok(basename(root).startsWith("maskpilot-webrtc-relay-"));
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html" });
    response.end("<!doctype html><title>Native relay acceptance</title>");
  });
  const stun = createSocket("udp4");
  let stunRequests = 0, stunBound = false;
  stun.on("message", message => {
    if (message.length >= 20 && message.readUInt16BE(0) === 1 && message.readUInt32BE(4) === 0x2112a442) stunRequests++;
  });
  let api, provider;
  const running = new Map(), samples = [];
  const profiles = [
    { id: "profile-1", fingerprint: "fingerprint-1", settings: "runtime-settings-1", proxy: "proxy-1", policy: "relay-only" },
    { id: "independent", fingerprint: "independent-fp", settings: "independent-settings", proxy: "independent-proxy", policy: "default" }
  ];
  async function launch(profile) {
    const result = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    if (result.body.profile?.status === "running") running.set(profile.id, undefined);
    assert.equal(result.status, 202, JSON.stringify(result.body));
    const page = await connectChromiumPage(profile.port);
    running.set(profile.id, page);
    await page.send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/` });
    for (let attempt = 0; attempt < 50; attempt++) {
      if (await page.evaluate("document.title === 'Native relay acceptance'")) return;
      await new Promise(complete => setTimeout(complete, 50));
    }
    assert.fail("Controlled native relay page did not load.");
  }
  async function stop(profile) {
    running.get(profile.id)?.close();
    assert.equal((await api.request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} })).status, 202);
    running.delete(profile.id);
  }
  async function policy(profile, value) {
    assert.equal((await api.request(`/v1/fingerprints/${profile.fingerprint}`, {
      method: "PATCH", body: { fingerprint: { schema: { network: { webRtc: value } } } }
    })).status, 200);
  }
  async function observe(profile, context, iceServers, expected) {
    const source = observePeers.toString();
    const observation = `(${source})("all",${JSON.stringify(iceServers)})`;
    const expression = context === "page" ? observation : `(${observeChild.toString()})(${JSON.stringify(context)},${JSON.stringify(observation)})`;
    const result = await running.get(profile.id).send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    assert.equal(result.exceptionDetails, undefined, JSON.stringify(result.exceptionDetails));
    const value = result.result.value;
    assert.equal(value.nativeConstructor, true);
    assert.equal(value.invalidPolicy, "TypeError");
    assert.equal(value.invalidSetPolicy, "TypeError");
    assert.deepEqual(value.effectivePolicy, ["all", "all"]);
    if (expected === "none") {
      assert.deepEqual(value.candidates, [[], []]);
      assert.equal(value.roundTrip, false);
      assert.equal(value.selectedPair, null);
    } else {
      assert.equal(value.roundTrip, true, JSON.stringify(value));
      assert.deepEqual(value.selectedPair, { localType: expected, remoteType: expected });
      assert.ok(value.candidates.every(list => list.length && list.every(type => type === expected)));
    }
    samples.push({ profile: profile.id, context, expected, ...value });
  }
  try {
    await new Promise(complete => server.listen(0, "127.0.0.1", complete));
    await new Promise(complete => stun.bind(0, "127.0.0.1", complete));
    stunBound = true;
    provider = await startTurnProvider(process.env.MASKPILOT_TEST_TURN_EXECUTABLE);
    api = await startLocalApi(root);
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: "independent", name: "Independent native routing", fingerprintId: "independent-fp", browserStorageId: "independent-storage",
      proxyId: "independent-proxy", runtimeSettingsId: "independent-settings"
    } } })).status, 201);
    for (const profile of profiles) {
      profile.port = await availablePort();
      // Binding is required by Bridge. Loopback content/TURN do not establish proxy exit identity.
      assert.equal((await api.request(`/v1/proxies/${profile.proxy}`, { method: "PATCH", body: { proxy: {
        type: "http", host: "127.0.0.1", port: server.address().port
      } } })).status, 200);
      await policy(profile, profile.policy);
      if (profile.policy === "relay-only") {
        const overrides = ["--webrtc-ip-handling-policy=default", "-force-webrtc-ip-handling-policy=default"];
        if (process.platform === "win32") overrides.push(" /WEBRTC-IP-HANDLING-POLICY=default ");
        for (const override of overrides) {
          assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: {
            mode: "headless", launchArgs: { allowlist: ["*"], extraArgs: [override] }
          } } })).status, 200);
          const rejected = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
          assert.equal(rejected.status, 503, JSON.stringify(rejected.body));
          assert.equal(rejected.body.profile.status, "failed");
          assert.deepEqual(await readdir(join(root, "runtime-configs")), []);
          const logs = await api.request(`/v1/profiles/${profile.id}/launch-logs`);
          assert.ok(logs.body.launchLogs.some(log => log.operation === "failure" && log.status === "failed" && /binding --(?:force-)?webrtc-ip-handling-policy cannot be replaced/iu.test(log.detail)), JSON.stringify(logs.body));
          assert.ok(logs.body.launchLogs.every(log => !log.detail.includes("=default")), "Failure logs must not echo a supplied switch value.");
          assert.ok(rejected.headers.get("x-maskpilot-request-id"));
        }
      }
      assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: {
        mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${profile.port}`] }
      } } })).status, 200);
      await launch(profile);
    }
    const [relay, independent] = profiles;
    for (const context of ["page", "iframe", "popup"]) {
      await observe(relay, context, provider.iceServers, "relay");
      await observe(relay, context, [], "none");
    }
    await observe(relay, "page", [{ ...provider.iceServers[0], credential: "incorrect-test-password" }], "none");
    await observe(relay, "page", provider.iceServers, "relay");
    const stunServers = [{ urls: `stun:127.0.0.1:${stun.address().port}` }];
    const beforeRelay = stunRequests;
    await observe(relay, "page", stunServers, "none");
    assert.equal(stunRequests, beforeRelay, "Relay policy must not send non-proxied UDP STUN requests.");
    await observe(independent, "page", stunServers, "host");
    assert.ok(stunRequests > beforeRelay, "The same controlled STUN endpoint must receive native default requests.");
    await running.get(relay.id).evaluate("localStorage.setItem('relay-state','retained'); document.cookie='relay-state=retained; SameSite=Lax; Max-Age=3600'");
    await policy(relay, "default");
    await observe(relay, "page", [], "none");
    await stop(relay);
    await launch(relay);
    await observe(relay, "page", [], "host");
    assert.equal(await running.get(relay.id).evaluate("localStorage.getItem('relay-state')"), "retained");
    assert.ok((await running.get(relay.id).evaluate("document.cookie")).includes("relay-state=retained"));
    await stop(relay);
    await policy(relay, "relay-only");
    await stop(independent);
    await api.stop();
    api = await startLocalApi(root);
    await launch(relay);
    await observe(relay, "page", provider.iceServers, "relay");
    await observe(relay, "page", [], "none");
    assert.equal(await running.get(relay.id).evaluate("localStorage.getItem('relay-state')"), "retained");
    await stop(relay);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/owned Chromium/native peers/Stop",
      controlledTurn: "tcp", defaultStunRequests: stunRequests, relayStunRequests: 0, publicEgressProven: false, samples }));
  } finally {
    for (const [id, page] of running) {
      page?.close();
      await api?.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }).catch(() => {});
    }
    await api?.stop();
    await provider?.stop();
    if (stunBound) stun.close();
    if (server.listening) await new Promise(complete => server.close(complete));
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});

async function observeChild(context, observation) {
  if (context === "popup") {
    const popup = window.open("about:blank", "_blank");
    if (!popup) throw new Error("Controlled popup unavailable.");
    try { return await popup.eval(observation); } finally { popup.close(); }
  }
  const frame = document.createElement("iframe");
  try {
    const loaded = new Promise(complete => { frame.onload = complete; });
    frame.srcdoc = "<!doctype html><title>Native relay frame</title>";
    document.body.append(frame);
    await loaded;
    return await frame.contentWindow.eval(observation);
  } finally { frame.remove(); }
}
