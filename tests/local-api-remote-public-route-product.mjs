import { artifactPath } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { isIP } from "node:net";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { prepareCapacityPort } from "./helpers/profile-capacity-observation.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import { loadRemoteNetworkObserver, remoteSnapshot, remoteEvents } from "./helpers/remote-network-observer.mjs";

assert.equal(process.env.MASKPILOT_REMOTE_NETWORK_RUN, "1", "Public route probes require explicit opt-in");
const config = await loadRemoteNetworkObserver();
const ingress = new URL(process.env.MASKPILOT_REMOTE_PUBLIC_HTTP_URL);
const externalProxy = new URL(process.env.MASKPILOT_NETWORK_PROXY_URL);
assert.equal(ingress.protocol, "http:"); assert.equal(ingress.pathname, "/");
assert.ok(!ingress.username && !ingress.password && !ingress.search && !ingress.hash);
assert.equal(externalProxy.protocol, "http:"); assert.ok(!externalProxy.username && !externalProxy.password);
const paths = { 122: process.env.MASKPILOT_CAPACITY_CHROMIUM_122, 149: process.env.MASKPILOT_CAPACITY_CHROMIUM_149 };
for (const path of Object.values(paths)) assert.ok(path, "Both owned executable paths must be explicit");

for (const major of [122, 149]) test(`owned${major} remote public HTTPS egress and independently sourced mapped HTTP ingress`, { timeout: 240000 }, async () => {
  const prefix = "maskpilot-remote-public-", root = await mkdtemp(join(tmpdir(), prefix)), id = "public-route";
  const artifact = artifactPath("tests", `product-remote-public-${major}-${Date.now()}.json`);
  const report = { validationType: "real product-path", entry: "Local API/Profile Core/Bridge/owned Chromium",
    major, status: "running", observations: [], limits: "No authoritative public DNS,external UDP observer or formal Desktop acceptance" };
  let api, page, running = false, failure;
  const call = async (path, method = "GET", body, status = 200) => {
    const response = await api.request(path, { method, body }); assert.equal(response.status, status, `API ${path}`); return response.body;
  };
  const proxy = async external => call(`/v1/proxies/${id}-proxy`, "PATCH", { proxy: external
    ? { type: "http", host: externalProxy.hostname, port: Number(externalProxy.port || 80), credentials: {} }
    : { type: "http", host: config.bind4, port: config.ports.proxy, credentials: { username: config.proxyUsername, password: config.proxyPassword } } });
  async function launch() {
    const port = await prepareCapacityPort(port => call(`/v1/runtime-settings/${id}-rs`, "PATCH", { runtimeSettings: {
      mode: "headless", paths: { productExecutablePath: paths[major] }, launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] }
    } }));
    running = true; assert.equal((await call(`/v1/profiles/${id}/launch`, "POST", {}, 202)).profile.status, "running");
    page = await connectChromiumPage(port); report.engine = (await page.send("Browser.getVersion")).product;
    assert.match(report.engine, new RegExp(`^Chrome/${major}\\.`));
  }
  async function stop() {
    page?.close(); page = undefined;
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id); running = false;
  }
  async function publicEcho(index) {
    const url = `https://api6.ipify.org/?format=json&acceptance=${randomBytes(12).toString("hex")}`;
    await navigateChromiumFixture(page, url);
    const value = await page.evaluate("({url:location.href,ip:JSON.parse(document.body.innerText).ip,status:performance.getEntriesByType('navigation')[0]?.responseStatus})");
    assert.equal(value.url, url); assert.equal(isIP(value.ip), 6); assert.equal(value.status, 200);
    report.observations.push({ phase: "public-https", index, ...value }); return value;
  }
  try {
    api = await startLocalApi(root, { ipc: true });
    await call("/v1/profiles", "POST", { profile: { id, name: `Public network ${major}`, fingerprintId: id + "-fp", browserStorageId: id + "-bs", proxyId: id + "-proxy", runtimeSettingsId: id + "-rs" } }, 201);
    await call(`/v1/fingerprints/${id}-fp`, "PATCH", { fingerprint: { schema: { browser: { majorVersion: major,
      userAgent: `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`,
      clientHintsBrands: [{ brand: "Chromium", version: String(major) }, { brand: "Not A(Brand", version: "99" }] } } } });
    await proxy(false);
    const baseline = await remoteSnapshot(config), echoes = [];
    await launch();
    for (let index = 0; index < 3; index++) echoes.push(await publicEcho(index));
    await navigateChromiumFixture(page, "https://ipv4.icanhazip.com/");
    const ipv4 = await page.evaluate("({url:location.href,ip:document.body.innerText.trim(),status:performance.getEntriesByType('navigation')[0]?.responseStatus})");
    assert.equal(ipv4.url, "https://ipv4.icanhazip.com/"); assert.equal(ipv4.status, 200);
    assert.equal(isIP(ipv4.ip), 4); assert.equal(ipv4.ip, ingress.hostname);
    report.observations.push({ phase: "public-ipv4-https", ...ipv4 });
    await publicEcho(4);
    await page.evaluate(`localStorage.setItem('mp096-n3-owner',${JSON.stringify(id)})`);
    await stop(); await launch(); echoes.push(await publicEcho(3));
    assert.equal(await page.evaluate("localStorage.getItem('mp096-n3-owner')"), id); await stop();
    const events = await remoteEvents(config, baseline);
    const connections = events.filter(row => row.kind === "proxy-connect" && row.host === "api6.ipify.org" && row.port === 443 && row.accepted);
    const ipv4Connections = events.filter(row => row.kind === "proxy-connect" && row.host === "ipv4.icanhazip.com" && row.port === 443 && row.accepted && isIP(row.upstreamPeer) === 4 && row.upstreamLocal === config.bind4);
    assert.ok(ipv4Connections.length > 0);
    assert.ok(connections.length >= 2);
    for (const echo of echoes) assert.ok(connections.some(row => row.upstreamLocal === echo.ip && isIP(row.upstreamPeer) === 6), "Native exit must match an actual remote upstream socket");
    for (const connection of [...connections, ...ipv4Connections]) assert.ok(events.some(row => row.kind === "proxy-tunnel-closed" && row.connectionId === connection.connectionId && row.sentBytes > 0 && row.receivedBytes > 0));
    report.remoteEgress = { connections, ipv4Connections, events, normalNativeCertificateTrust: true, publicIpv4Observed: true, publicIpv6Observed: true };
    await proxy(true); const ingressBaseline = await remoteSnapshot(config); await launch();
    const nonce = "native" + major + randomBytes(10).toString("hex"), url = new URL("/echo?nonce=" + nonce, ingress).href;
    await navigateChromiumFixture(page, url); const value = await page.evaluate("JSON.parse(document.body.innerText)");
    assert.equal(value.nonce, nonce); assert.equal(value.family, 4); assert.equal(isIP(value.source), 4);
    assert.equal(value.sourceGlobal, true); assert.notEqual(value.source, ingress.hostname); assert.notEqual(value.source, config.bind4);
    const receipts = await remoteEvents(config, ingressBaseline);
    assert.ok(receipts.some(row => row.kind === "origin" && row.nonce === nonce && row.source === value.source));
    report.publicIngress = { url, observed: value, receipts, externalProviderSourceProven: true };
    await stop(); report.status = "passed";
  } catch (error) { failure = error; report.status = "failed"; report.error = { name: error.name, message: error.message }; throw error; }
  finally {
    try {
      await cleanupNativeApiFixture({ root, prefix, api, failure, before: [() => page?.close(), ...(running ? [async () => {
        const row = (await call("/v1/profiles")).profiles.find(row => row.id === id);
        if (row?.status === "failed" && !row.availableActions.includes("stop")) return;
        await stop();
      }] : [])] }); report.cleanupAcknowledged = true;
    } finally { await writeFile(artifact, JSON.stringify(report, null, 2)); console.log(JSON.stringify({ artifact, status: report.status, cleanupAcknowledged: report.cleanupAcknowledged })); }
  }
});
