import { artifactPath } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { prepareCapacityPort } from "./helpers/profile-capacity-observation.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged, assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";
import { observePeers } from "./helpers/webrtc-observation.mjs";
import { loadRemoteNetworkObserver, remoteAuthority, remoteSnapshot, remoteEvents, remoteObserverRequest, remoteObserverPublicDescription } from "./helpers/remote-network-observer.mjs";

assert.equal(process.env.MASKPILOT_REMOTE_NETWORK_RUN, "1", "Remote acceptance requires explicit opt-in");
const config = await loadRemoteNetworkObserver();
const paths = { 122: process.env.MASKPILOT_CAPACITY_CHROMIUM_122, 149: process.env.MASKPILOT_CAPACITY_CHROMIUM_149 };
for (const path of Object.values(paths)) assert.ok(path, "Both owned kernel paths are required");
const nonce = () => randomBytes(12).toString("hex");
const origin = family => `http://${remoteAuthority(config, config.ports.http, family)}`;
const credentials = { username: config.proxyUsername, password: config.proxyPassword };
const controlledDns = process.env.MASKPILOT_TEST_REMOTE_DNS_CONTROL === "1";
assert.ok(process.env.MASKPILOT_TEST_REMOTE_DNS_CONTROL === undefined || controlledDns);

// These are actual API/owned-browser paths, while remote admin requests are fixture controls.
for (const major of [122, 149]) test(`owned${major} remote routing, isolation, authentication and RTC enforcement`, { timeout: 360000 }, async () => {
  const prefix = "maskpilot-remote-network-", root = await mkdtemp(join(tmpdir(), prefix));
  const artifact = artifactPath("tests", `product-remote-network-${major}-${Date.now()}.json`);
  const report = { validationType: "real product-path", entry: "Local API/Profile Core/Bridge/owned Native", major,
    endpoints: remoteObserverPublicDescription(config), publicEgressProven: false, observations: [], status: "running" };
  report.dnsNegativeSetup = controlledDns ? "supplemental fixture-only native exclusion; default system/public DNS remains unverified" : "default system resolver; no fixture override";
  const profiles = [], running = new Set(); let api, failure;
  const call = async (path, method = "GET", body, expected = 200) => {
    const response = await api.request(path, { method, body }); assert.equal(response.status, expected, `API status at ${path}`); return response.body;
  };
  async function create(id, policy = "default") {
    const profile = { id, policy }; profiles.push(profile);
    await call("/v1/profiles", "POST", { profile: { id, name: `Remote ${major} ${id}`, fingerprintId: id + "-fp", browserStorageId: id + "-bs", proxyId: id + "-proxy", runtimeSettingsId: id + "-rs" } }, 201);
    await call(`/v1/fingerprints/${id}-fp`, "PATCH", { fingerprint: { schema: { network: { webRtc: policy } } } });
    await call(`/v1/runtime-settings/${id}-rs`, "PATCH", { runtimeSettings: { mode: "headless", paths: { productExecutablePath: paths[major] } } });
    return profile;
  }
  async function proxy(profile, host = config.bind4, auth = credentials) {
    await call(`/v1/proxies/${profile.id}-proxy`, "PATCH", { proxy: { type: "http", host, port: config.ports.proxy, credentials: auth } });
  }
  async function launch(profile) {
    const dnsArg = `--host-resolver-rules=MAP *.${config.zone} ~NOTFOUND`;
    const useDnsControl = controlledDns && profile.id === "remote-direct";
    profile.port = await prepareCapacityPort(port => call(`/v1/runtime-settings/${profile.id}-rs`, "PATCH", { runtimeSettings: { launchArgs: {
      extraArgs: [`--remote-debugging-port=${port}`, ...(useDnsControl ? ["--enable-automation", dnsArg] : [])],
      ...(useDnsControl ? { allowlist: ["--remote-debugging-port=*", "--enable-automation", "--host-resolver-rules=*"] } : {})
    } } }));
    running.add(profile.id);
    assert.equal((await call(`/v1/profiles/${profile.id}/launch`, "POST", {}, 202)).profile.status, "running");
    profile.page = await connectChromiumPage(profile.port);
    assert.match((await profile.page.send("Browser.getVersion")).product, new RegExp(`^Chrome/${major}\\.`));
    if (useDnsControl) {
      const actual = await profile.page.send("Browser.getBrowserCommandLine");
      assert.ok(actual.arguments.includes(dnsArg));
      report.observations.push({ kind: "native-dns-exclusion-control", actualConsumerAcknowledged: true, validationType: "fixture-only setup in real Native", defaultSystemDnsProven: false });
    }
  }
  async function stop(profile) {
    profile.page?.close(); profile.page = undefined;
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} }), profile.id);
    running.delete(profile.id);
  }
  async function echo(profile, base = origin(4), expectedOwner) {
    const token = nonce(), before = await remoteSnapshot(config);
    await navigateChromiumFixture(profile.page, `${base}/echo?nonce=${token}`);
    const value = await profile.page.evaluate("JSON.parse(document.body.innerText)");
    assert.equal(value.nonce, token);
    if (expectedOwner !== undefined) assert.equal(value.owner, expectedOwner);
    const events = await remoteEvents(config, before);
    assert.ok(events.some(row => row.kind === "origin" && row.nonce === token && row.source === value.source));
    report.observations.push({ kind: "echo", profile: profile.id, ...value, events }); return value;
  }
  async function peers(profile, servers, expected, context = "page") {
    const before = await remoteSnapshot(config);
    const expression = `(${observePeers.toString()})("all",${JSON.stringify(servers)})`;
    const result = await profile.page.send("Runtime.evaluate", { expression: context === "page" ? expression : `(${childObservation.toString()})(${JSON.stringify(context)},${JSON.stringify(expression)})`, awaitPromise: true, returnByValue: true, userGesture: true });
    assert.equal(result.exceptionDetails, undefined, "Native peer observation raised an exception");
    const value = result.result.value;
    const events = await remoteEvents(config, before);
    report.observations.push({ kind: "rtc", profile: profile.id, context, expected, ...value, events });
    assert.equal(value.nativeConstructor, true); assert.equal(value.invalidPolicy, "TypeError"); assert.equal(value.invalidSetPolicy, "TypeError");
    assert.deepEqual(value.effectivePolicy, ["all", "all"]);
    if (expected === "relay") {
      assert.equal(value.roundTrip, true); assert.deepEqual(value.selectedPair, { localType: "relay", remoteType: "relay" });
      assert.ok(value.candidates.every(list => list.length && list.every(type => type === "relay")));
    } else if (expected === "none") { assert.equal(value.roundTrip, false); assert.deepEqual(value.candidates, [[], []]); }
    else { assert.equal(value.roundTrip, true); assert.ok(value.candidates.every(list => list.includes("host"))); }
    return events;
  }
  async function blocked(profile, context) {
    const before = await remoteSnapshot(config);
    const expression = `(() => { try { const p=new RTCPeerConnection({iceServers:[{urls:${JSON.stringify(`stun:${config.bind4}:${config.ports.stun}`)}}]});p.close();return 'created'; } catch(e) { return e.name; } })()`;
    const result = await profile.page.send("Runtime.evaluate", { expression: context === "page" ? expression : `(${childObservation.toString()})(${JSON.stringify(context)},${JSON.stringify(expression)})`, awaitPromise: true, returnByValue: true, userGesture: true });
    assert.equal(result.exceptionDetails, undefined); assert.equal(result.result.value, "NotSupportedError");
    const events = await remoteEvents(config, before); assert.equal(events.filter(row => row.kind === "stun-binding").length, 0);
    report.observations.push({ kind: "blocked", context, nativeError: result.result.value, events });
  }
  try {
    api = await startLocalApi(root, { ipc: true });
    const direct = await create("remote-direct"), proxied = await create("remote-proxy"), restricted = await create("remote-block", "block"), relay = await create("remote-relay", "relay-only");
    await proxy(proxied); await proxy(relay);
    await launch(direct); await launch(proxied);
    const direct4 = await echo(direct, origin(4), ""), proxy4 = await echo(proxied, origin(4), "");
    assert.notEqual(direct4.source, config.bind4); assert.equal(proxy4.source, config.bind4);
    await direct.page.evaluate("document.cookie='mp096_owner=direct; Max-Age=3600; Path=/';localStorage.setItem('mp096_owner','direct')");
    await proxied.page.evaluate("document.cookie='mp096_owner=proxied; Max-Age=3600; Path=/';localStorage.setItem('mp096_owner','proxied')");
    await echo(direct, origin(4), "direct"); await echo(proxied, origin(4), "proxied");
    if (config.bind6) {
      const direct6 = await echo(direct, origin(6), ""), proxy6 = await echo(proxied, origin(6), "");
      assert.equal(direct6.family, 6); assert.equal(proxy6.family, 6); assert.equal(proxy6.source, config.bind6);
    }
    const hostname = `native-${nonce()}.${config.zone}`, dnsBefore = await remoteSnapshot(config);
    await echo(proxied, `http://${hostname}:${config.ports.http}`, "");
    const dnsEvents = await remoteEvents(config, dnsBefore);
    assert.ok(dnsEvents.some(row => row.kind === "proxy-dns" && row.host === hostname));
    assert.ok((await remoteObserverRequest(config, "/logs/dns")).body.text.includes(hostname));
    const directDnsObservation = { kind: "direct-dns-negative-operation", hostname, startedAt: new Date().toISOString(), failures: [] };
    report.observations.push(directDnsObservation);
    await direct.page.send("Network.enable");
    const unsubscribeDns = direct.page.on("Network.loadingFailed", event => directDnsObservation.failures.push({ type: event.type, errorText: event.errorText, canceled: event.canceled }));
    let directDns; const dnsStarted = performance.now();
    try { directDns = await direct.page.send("Page.navigate", { url: `http://${hostname}:${config.ports.http}/page` }); directDnsObservation.navigation = directDns; }
    catch (error) { directDnsObservation.operationError = { name: error.name, message: error.message }; throw error; }
    finally { directDnsObservation.elapsedMs = performance.now() - dnsStarted; unsubscribeDns(); }
    assert.match(directDns.errorText ?? "", /ERR_NAME_NOT_RESOLVED/u);
    report.observations.push({ kind: "controlled-proxy-dns", hostname, events: dnsEvents, directError: directDns.errorText, publicDnsLeakClosure: false });
    await navigateChromiumFixture(direct.page, `${origin(4)}/page`);
    const stun = [{ urls: `stun:${config.bind4}:${config.ports.stun}` }];
    assert.ok((await peers(direct, stun, "host")).some(row => row.kind === "stun-binding"));
    const stun6 = config.bind6 ? [{ urls: `stun:[${config.bind6}]:${config.ports.stun}` }] : [];
    if (stun6.length) assert.ok((await peers(direct, stun6, "host")).some(row => row.kind === "stun-binding" && row.family === 6));
    await launch(restricted); await navigateChromiumFixture(restricted.page, `${origin(4)}/page`);
    for (const context of ["page", "iframe", "popup"]) await blocked(restricted, context);
    assert.ok((await peers(direct, stun, "host")).some(row => row.kind === "stun-binding"));
    await launch(relay); await navigateChromiumFixture(relay.page, `${origin(4)}/page`);
    const turn = [{ urls: `turn:${config.bind4}:${config.ports.turn}?transport=tcp`, username: config.turnUsername, credential: config.turnPassword }];
    for (const context of ["page", "iframe", "popup"]) await peers(relay, turn, "relay", context);
    await peers(relay, [{ ...turn[0], credential: "incorrect-task-credential" }], "none");
    const missingTurn = await relay.page.evaluate(`(() => { try { const p=new RTCPeerConnection({iceServers:[{urls:${JSON.stringify(turn[0].urls)}}]});p.close();return 'created'; } catch(e) { return e.name; } })()`);
    assert.equal(missingTurn, "InvalidAccessError");
    report.observations.push({ kind: "missing-turn-credentials-native-rejection", error: missingTurn });
    await peers(relay, [], "none");
    assert.equal((await peers(relay, stun, "none")).filter(row => row.kind === "stun-binding").length, 0);
    if (stun6.length) assert.equal((await peers(relay, stun6, "none")).filter(row => row.kind === "stun-binding").length, 0);
    await peers(relay, turn, "relay");
    if (config.bind6) await peers(relay, [{ ...turn[0], urls: `turn:[${config.bind6}]:${config.ports.turn}?transport=tcp` }], "relay");
    const tls = await direct.page.send("Page.navigate", { url: `https://${remoteAuthority(config, config.ports.https)}/page` });
    assert.match(tls.errorText ?? "", /ERR_CERT_AUTHORITY_INVALID/u);
    report.observations.push({ kind: "native-untrusted-task-ca-rejected", error: tls.errorText });
    await stop(proxied); await launch(proxied); await echo(proxied, origin(4), "proxied");
    assert.equal(await proxied.page.evaluate("localStorage.getItem('mp096_owner')"), "proxied");
    for (const [credentialCase, rejectedCredentials] of [["wrong", { username: config.proxyUsername, password: "incorrect-task-credential" }], ["missing", {}]]) {
    await stop(proxied); await proxy(proxied, config.bind4, rejectedCredentials); await launch(proxied);
    const deniedNonce = nonce(), deniedBefore = await remoteSnapshot(config);
    const deniedResponses = [];
    await proxied.page.send("Network.enable");
    const unsubscribe = proxied.page.on("Network.responseReceived", event => {
      if (event.type === "Document") deniedResponses.push({ url: event.response.url, status: event.response.status });
    });
    const denied = await proxied.page.send("Page.navigate", { url: `${origin(4)}/echo?nonce=${deniedNonce}` });
    const deniedEvents = await remoteEvents(config, deniedBefore);
    unsubscribe();
    const deniedDocument = await proxied.page.evaluate("({url:location.href,text:document.body?.innerText})");
    report.observations.push({ kind: "rejected-proxy-credentials", credentialCase, navigation: denied, responses: deniedResponses, document: deniedDocument, events: deniedEvents });
    const terminalError = /ERR_(INVALID_AUTH_CREDENTIALS|HTTP_RESPONSE_CODE_FAILURE)/u.test(denied.errorText ?? "");
    const committedChallenge = deniedResponses.some(row => row.status === 407 && row.url.includes(deniedNonce))
      && deniedDocument.text?.includes("Proxy authentication required");
    assert.ok(terminalError || committedChallenge, "Rejected proxy credentials require an observed auth failure or committed HTTP407 challenge");
    assert.ok(deniedEvents.some(row => row.kind === "proxy-auth" && row.accepted === false)); assert.ok(!deniedEvents.some(row => row.kind === "origin" && row.nonce === deniedNonce));
    }
    await stop(proxied); await proxy(proxied); await launch(proxied); await echo(proxied, origin(4), "proxied");
    for (const profile of profiles) if (running.has(profile.id)) await stop(profile);
    await api.stop(); api = await startLocalApi(root, { ipc: true });
    await launch(restricted); await navigateChromiumFixture(restricted.page, `${origin(4)}/page`); await blocked(restricted, "page"); await stop(restricted);
    await launch(proxied); await echo(proxied, origin(4), "proxied"); await stop(proxied);
    await assertNativeFixtureRootAbsent(root);
    report.status = "passed";
  } catch (error) { failure = error; report.status = "failed"; report.failure = { name: error.name, message: error.message }; throw error; }
  finally {
    try {
      await cleanupNativeApiFixture({ root, prefix, api, failure, before: [
        ...profiles.map(profile => () => profile.page?.close()),
        ...profiles.filter(profile => running.has(profile.id)).map(profile => async () => {
          const row = (await call("/v1/profiles")).profiles.find(row => row.id === profile.id);
          if (row?.status === "failed" && !row.availableActions.includes("stop")) return;
          await stop(profile);
        })
      ] }); report.cleanupAcknowledged = true;
    } catch (error) { report.cleanupAcknowledged = false; throw error; }
    finally { await writeFile(artifact, JSON.stringify(report, null, 2)); console.log(JSON.stringify({ artifact, status: report.status, cleanupAcknowledged: report.cleanupAcknowledged })); }
  }
});

async function childObservation(context, expression) {
  if (context === "popup") {
    const popup = window.open("about:blank", "_blank");
    if (!popup) throw new Error("Controlled popup unavailable");
    try { return await popup.eval(expression); } finally { popup.close(); }
  }
  const frame = document.createElement("iframe");
  try {
    const ready = new Promise(done => { frame.onload = done; }); frame.srcdoc = "<!doctype html><title>Controlled remote child</title>";
    document.body.append(frame); await ready; return await frame.contentWindow.eval(expression);
  } finally { frame.remove(); }
}
