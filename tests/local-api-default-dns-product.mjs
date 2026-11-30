import { artifactPath } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { lookup } from "node:dns/promises";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { prepareCapacityPort } from "./helpers/profile-capacity-observation.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import { publishAcceptanceJson } from "../scripts/testing/archive-remote-network.mjs";

assert.equal(process.env.MASKPILOT_DEFAULT_DNS_RUN, "1", "DNS investigation requires explicit opt-in");
for (const major of [122, 149]) test(`owned${major} records default DNS timing separately from controlled exclusion`, { timeout: 180000 }, async () => {
  const executable = process.env[`MASKPILOT_CAPACITY_CHROMIUM_${major}`]; assert.ok(executable);
  const prefix = "maskpilot-default-dns-", root = await mkdtemp(join(tmpdir(), prefix));
  const artifact = artifactPath("tests", `product-default-dns-${major}-${randomUUID()}.json`);
  const report = { major, validationType: "real product-path investigation", observations: [], status: "running",
    limits: "Default DNS timeout remains a failure observation; fixture exclusion cannot prove default/public DNS or no leaks." };
  const server = createServer((_request, response) => response.end("<!doctype html><title>DNS recovery</title>"));
  let api, page, running = false, failure;
  const call = async (path, method = "GET", body, status = 200) => {
    const result = await api.request(path, { method, body }); assert.equal(result.status, status); return result.body;
  };
  async function launch(control) {
    const log = join(root, control ? "controlled-netlog.json" : "default-netlog.json");
    const port = await prepareCapacityPort(port => call("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: {
      mode: "headless", paths: { productExecutablePath: executable }, launchArgs: {
        allowlist: ["--remote-debugging-port=*", "--log-net-log=*", "--enable-automation", "--host-resolver-rules=*"],
        extraArgs: [`--remote-debugging-port=${port}`, `--log-net-log=${log}`, "--enable-automation",
          ...(control ? ["--host-resolver-rules=MAP *.mp096.test ~NOTFOUND"] : [])]
      }
    } }));
    running = true; await call("/v1/profiles/profile-1/launch", "POST", {}, 202);
    page = await connectChromiumPage(port);
    const version = (await page.send("Browser.getVersion")).product; assert.match(version, new RegExp(`^Chrome/${major}\\.`));
    const actual = (await page.send("Browser.getBrowserCommandLine")).arguments;
    assert.equal(actual.some(arg => arg.startsWith("--host-resolver-rules=")), control);
    assert.ok(actual.includes(`--log-net-log=${log}`));
    return log;
  }
  async function stop() {
    page?.close(); page = undefined;
    assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }), "profile-1"); running = false;
  }
  async function observe(host, fixtureControl) {
    const observation = { host, fixtureControl, events: [], startedAt: new Date().toISOString() }; report.observations.push(observation);
    const started = performance.now();
    const unsubscribe = page.on("Network.loadingFailed", event => observation.events.push({ elapsedMs: performance.now() - started, type: event.type, errorText: event.errorText, canceled: event.canceled }));
    const system = (async () => {
      const start = performance.now();
      try { return { addresses: await lookup(`os-${randomUUID()}.mp096.test`, { all: true }), elapsedMs: performance.now() - start }; }
      catch (error) { return { code: error.code, elapsedMs: performance.now() - start }; }
    })();
    let timer;
    try {
      try { observation.navigation = await page.send("Page.navigate", { url: `http://${host}:18096/page` }); }
      catch (error) {
        observation.commandError = error.message;
        assert.match(error.message, /CDP diagnostic timed out: Page.navigate/u);
      }
      observation.commandElapsedMs = performance.now() - started;
      if (observation.navigation) assert.match(observation.navigation.errorText ?? "", /ERR_NAME_NOT_RESOLVED/u);
      else {
        // Observe late native evidence without extending or relabeling the command's failed deadline.
        await new Promise(done => setTimeout(done, 8000));
        await page.send("Page.stopLoading");
      }
      observation.system = await Promise.race([system, new Promise(done => { timer = setTimeout(() => done({ unavailable: "independent lookup exceeded 15000ms observation bound" }), 15000); })]);
      observation.totalElapsedMs = performance.now() - started;
      if (fixtureControl) { assert.equal(observation.commandError, undefined); assert.ok(observation.commandElapsedMs < 10000); }
    } finally { clearTimeout(timer); unsubscribe(); }
  }
  async function summarizeLog(path) {
    assert.ok((await stat(path)).size < 32 * 1024 * 1024);
    const value = JSON.parse(await readFile(path, "utf8")), names = Object.fromEntries(Object.entries(value.constants.logEventTypes).map(([name, id]) => [id, name]));
    return value.events.filter(row => /HOST_RESOLVER|DNS_TRANSACTION|DNS_CONFIG/u.test(names[row.type] ?? ""))
      .map(row => ({ ...row, type: names[row.type] }));
  }
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    api = await startLocalApi(root, { ipc: true });
    const origin = `http://127.0.0.1:${server.address().port}/`;
    const log = await launch(false); await page.send("Network.enable");
    await navigateChromiumFixture(page, origin); await page.evaluate("localStorage.setItem('dns-owner','retained')");
    for (let index = 0; index < 2; index++) await observe(`native-${randomUUID()}.mp096.test`, false);
    await navigateChromiumFixture(page, origin); assert.equal(await page.evaluate("localStorage.getItem('dns-owner')"), "retained");
    await stop(); report.defaultResolverEvents = await summarizeLog(log);
    const controlledLog = await launch(true); await page.send("Network.enable");
    await observe(`controlled-${randomUUID()}.mp096.test`, true);
    await navigateChromiumFixture(page, origin); assert.equal(await page.evaluate("localStorage.getItem('dns-owner')"), "retained");
    await stop(); report.controlledResolverEvents = await summarizeLog(controlledLog);
    report.status = report.observations.some(row => row.commandError) ? "default-command-timeout-recorded" : "default-negative-resolved";
  } catch (error) { failure = error; report.status = "failed"; report.error = { name: error.name, message: error.message }; throw error; }
  finally {
    try {
      await cleanupNativeApiFixture({ root, prefix, api, failure, retainReason: report.status === "default-command-timeout-recorded" ? "default-dns-timeout-evidence" : undefined,
        before: [() => page?.close(), ...(running ? [stop] : []), () => new Promise((done, reject) => server.close(error => error ? reject(error) : done()))] });
      report.cleanupAcknowledged = true;
    } finally { await publishAcceptanceJson(artifact, report); console.log(JSON.stringify({ artifact, status: report.status, cleanupAcknowledged: report.cleanupAcknowledged })); }
  }
});
