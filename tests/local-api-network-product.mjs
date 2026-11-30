import { artifactPath } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import assert from "node:assert/strict";
import { createServer, isIP } from "node:net";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";

async function availablePort() {
  const listener = createServer();
  await new Promise((complete) => listener.listen(0, "127.0.0.1", complete));
  const port = listener.address().port;
  await new Promise((complete) => listener.close(complete));
  return port;
}

async function withNetworkProfile(proxyUrl, run) {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-network-product-"));
  let api, page;
  let launched = false;
  let fixtureFailure;
  try {
    api = await startLocalApi(root, { ipc: true });
    const proxy = new URL(proxyUrl);
    assert.equal(proxy.protocol, "http:");
    assert.ok(!proxy.username && !proxy.password, "Network test credentials must not be embedded in the endpoint");
    assert.equal((await api.request("/v1/proxies/proxy-1", { method: "PATCH", body: { proxy: { type: "http", host: proxy.hostname, port: Number(proxy.port || 80) } } })).status, 200);
    const port = await availablePort();
    assert.equal((await api.request("/v1/runtime-settings/runtime-settings-1", { method: "PATCH", body: { runtimeSettings: { mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] } } } })).status, 200);
    const launch = await api.request("/v1/profiles/profile-1/launch", { method: "POST", body: {} });
    launched = launch.body.profile?.status === "running";
    assert.equal(launch.status, 202, JSON.stringify(launch.body));
    page = await connectChromiumPage(port);
    await run(page, api);
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-network-product-",api,failure:fixtureFailure,before:[
      ()=>page?.close(),
      ...(launched?[async()=>assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop",{method:"POST",body:{}}),"profile-1")]:[])
    ],after:[]});
  }
}

test("negative network case: unavailable proxy fails in headless product Chromium without bypass", async () => {
  const unavailablePort = await availablePort();
  await withNetworkProfile(`http://127.0.0.1:${unavailablePort}`, async (page) => {
    const result = await page.send("Page.navigate", { url: "http://maskpilot-network.invalid/" });
    assert.match(result.errorText ?? "", /ERR_PROXY_CONNECTION_FAILED/u);
    console.log(JSON.stringify({ validationType: "real product-path", networkCase: "negative", browserError: result.errorText, normalNetworkAccessProven: false }));
  });
});

test("positive network case: approved HTTP proxy loads a public HTTPS diagnostic document", {
  skip: process.env.MASKPILOT_NETWORK_PROXY_URL ? false : "Approved proxy is not configured in MASKPILOT_NETWORK_PROXY_URL; public-network acceptance is unavailable."
}, async () => {
  await withNetworkProfile(process.env.MASKPILOT_NETWORK_PROXY_URL, async (page, api) => {
    // Keep the requested check deadline inside the caller's existing 10s budget.
    const check = await api.request("/v1/proxies/proxy-1/check", { method: "POST", body: { kind: "exit-ip", timeoutMs: 5000 } });
    assert.equal(check.status, 200); assert.equal(check.body.result.status, "passed", JSON.stringify(check.body));
    assert.ok(isIP(check.body.result.exitIp));
    const navigation = await page.send("Page.navigate", { url: "https://api.ipify.org?format=json" });
    let observed;
    const deadline = Date.now() + 20000;
    do {
      observed = await page.evaluate(`({ url: location.href, readyState: document.readyState,
        body: document.querySelector("pre")?.textContent ?? document.body?.innerText ?? "",
        httpStatus: performance.getEntriesByType("navigation")[0]?.responseStatus })`);
      if (observed.readyState === "complete" && observed.httpStatus) break;
      await new Promise((complete) => setTimeout(complete, 250));
    } while (Date.now() < deadline);
    const evidencePrefix = artifactPath("tests", `product-network-positive-${process.pid}`);
    await writeFile(`${evidencePrefix}.json`, JSON.stringify({ navigation, observed }, null, 2));
    const screenshot = await page.send("Page.captureScreenshot", { format: "png" });
    await writeFile(`${evidencePrefix}.png`, Buffer.from(screenshot.data, "base64"));
    assert.equal(navigation.errorText, undefined);
    assert.equal(observed.httpStatus, 200);
    assert.equal(observed.readyState, "complete");
    assert.ok(isIP(JSON.parse(observed.body).ip));
    const proxyCheckerExitMatchesBrowser = JSON.parse(observed.body).ip === check.body.result.exitIp;
    console.log(JSON.stringify({ validationType: "real product-path", networkCase: "positive", destination: observed.url, httpStatus: 200, browserError: false, validPublicExitIp: true, proxyCheckerExitMatchesBrowser, evidencePrefix }));
  });
});
