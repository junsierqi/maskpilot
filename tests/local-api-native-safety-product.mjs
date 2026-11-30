import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, connectChromiumWebSocket } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged, assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";

async function availablePort() {
  const server = createServer();
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const port = server.address().port; await new Promise(done => server.close(done)); return port;
}

for (const hostile of [false, true]) test(`owned native Windows sandbox diagnostics bind actual policies${hostile ? " despite controlled native feature disable" : ""}`, { timeout: 90000 }, async () => {
  assert.equal(process.platform, "win32");
  assert.ok(process.env.MASKPILOT_CHROMIUM_PATH);
  const prefix = "maskpilot-native-safety-", root = await mkdtemp(join(tmpdir(), prefix));
  let api, page, browser, failure;
  try {
    const priorOptions = process.env.NODE_OPTIONS, priorRoot = process.env.MASKPILOT_SANDBOX_FIXTURE_ROOT;
    try {
      if (hostile) {
        process.env.NODE_OPTIONS = [priorOptions, "--import=" + pathToFileURL(resolve("tests/helpers/native-sandbox-control-preload.mjs")).href].filter(Boolean).join(" ");
        process.env.MASKPILOT_SANDBOX_FIXTURE_ROOT = root;
      }
      api = await startLocalApi(root, { ipc: true });
    } finally {
      if (priorOptions === undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS = priorOptions;
      if (priorRoot === undefined) delete process.env.MASKPILOT_SANDBOX_FIXTURE_ROOT; else process.env.MASKPILOT_SANDBOX_FIXTURE_ROOT = priorRoot;
    }
    const port = await availablePort();
    const settings = await api.request("/v1/runtime-settings/runtime-settings-1", { method: "PATCH", body: {
      runtimeSettings: { mode: "headless", launchArgs: { allowlist: ["--remote-debugging-port=*", "--enable-automation"],
        extraArgs: [`--remote-debugging-port=${port}`, "--enable-automation"] } }
    } });
    assert.equal(settings.status, 200, JSON.stringify(settings.body));
    const storedPath = join(root, "persistence", "runtimeSettings.json"), stored = await readFile(storedPath);
    const rejected = await api.request("/v1/runtime-settings/runtime-settings-1", { method: "PATCH", body: { runtimeSettings: { launchArgs: {
      allowlist: ["*"], extraArgs: ["--disable-features=NetworkServiceSandbox"]
    } } } });
    assert.equal(rejected.status, 400); assert.equal(rejected.body.error.details.field, "launchArgs.extraArgs[0]");
    assert.deepEqual(await readFile(storedPath), stored);
    const launch = await api.request("/v1/profiles/profile-1/launch", { method: "POST", body: {} });
    assert.equal(launch.status, 202, JSON.stringify(launch.body));
    page = await connectChromiumPage(port);
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    browser = await connectChromiumWebSocket(version.webSocketDebuggerUrl);
    const nativeArguments = (await browser.send("Browser.getBrowserCommandLine")).arguments;
    assert.equal(nativeArguments.includes("--disable-features=NetworkServiceSandbox"), hostile);
    if (hostile) assert.equal(JSON.parse(await readFile(join(root, "sandbox-control-activation.json"), "utf8")).productionAdmissionBypassed, true);
    assert.ok(!nativeArguments.some(value => /^--(?:no-sandbox|disable-web-security|single-process|in-process-gpu)(?:=|$)/iu.test(value)));
    await page.send("Page.navigate", { url: "chrome://sandbox/" });
    const deadline = Date.now() + 10000;
    let ready = false;
    do {
      ready = await page.evaluate("location.href==='chrome://sandbox/' && document.readyState==='complete'");
      if (!ready) await new Promise(done => setTimeout(done, 50));
    } while (!ready && Date.now() < deadline);
    assert.equal(ready, true, "Actual native sandbox WebUI must load.");
    const sandbox = await page.evaluate("(async()=>{const {sendWithPromise}=await import('chrome://resources/js/cr.js');return sendWithPromise('requestSandboxDiagnostics');})()");
    const processes = await browser.send("SystemInfo.getProcessInfo");
    const artifact = join(artifactDirectory("tests"), "mp-094", `sandbox-native-${process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR}-${randomUUID()}.json`);
    await writeFile(artifact, JSON.stringify({ validationType: "real product-path native diagnostic inspection", product: version.Browser,
      entry: "authenticated Local API/Profile -> owned native chrome://sandbox -> native sandbox broker diagnostics",
      sandbox, processes, nativeArguments, hostileNativeFixtureControl: hostile, formalDesktopProven: false, sameAccountVMIsolationProven: false }, null, 2), { flag: "wx" });
    assert.ok(Array.isArray(sandbox.renderer) && sandbox.renderer.length > 0);
    assert.ok(Array.isArray(sandbox.policies) && sandbox.policies.length > 0);
    for (const renderer of sandbox.renderer) {
      const policy = sandbox.policies.find(value => value.processId === renderer.processId);
      assert.ok(policy, "Every actual native renderer must have a sandbox policy.");
      assert.equal(policy.lockdownLevel, "Lockdown");
      assert.match(policy.desiredIntegrityLevel, /S-1-16-0(?:\s|$)/u);
      assert.equal(policy.jobLevel, "Lockdown");
      assert.ok(policy.platformMitigations && /[1-9a-f]/iu.test(policy.platformMitigations));
      assert.ok(processes.processInfo.some(value => value.id === renderer.processId && value.type === "renderer"));
    }
    assert.equal(sandbox.features.find(value => value.name === "NetworkServiceSandbox")?.enabled, true);
    const network = sandbox.browser.find(value => value.metricsName === "network.mojom.NetworkService");
    assert.equal(network?.sandboxType, "Network");
    const networkPolicy = sandbox.policies.find(value => value.processId === network.processId);
    assert.ok(networkPolicy, "The actual network process must have a sandbox broker policy.");
    assert.equal(networkPolicy.jobLevel, "Lockdown");
    assert.match(networkPolicy.appContainerSid, /^S-1-15-2-/u);
    for (const child of sandbox.browser) assert.ok(sandbox.policies.some(value => value.processId === child.processId), "Every observed native child must have a sandbox broker policy.");
    page.close(); page = undefined; browser.close(); browser = undefined;
    assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }), "profile-1");
    await assertNativeFixtureRootAbsent(root);
    console.log(JSON.stringify({ validationType: "real product-path native diagnostic inspection", artifact,
      rendererPolicies: sandbox.renderer.length, featureStates: sandbox.features,
      childSandboxTypes: sandbox.browser.map(value => ({ type: value.metricsName, sandbox: value.sandboxType })),
      normalStop: true, hostileNativeFixtureControl: hostile, unsafeSettingsRejected: true, publicNetworkOrPhysicalOSProven: false }));
  } catch (error) { failure = error; throw error; }
  finally { await cleanupNativeApiFixture({ root, prefix, api, failure, before: [() => page?.close(), () => browser?.close()] }); }
});
