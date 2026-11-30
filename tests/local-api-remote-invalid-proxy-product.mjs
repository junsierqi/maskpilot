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
import { loadRemoteNetworkObserver, remoteAuthority, remoteSnapshot, remoteEvents } from "./helpers/remote-network-observer.mjs";

assert.equal(process.env.MASKPILOT_REMOTE_NETWORK_RUN, "1");
const config = await loadRemoteNetworkObserver();
for (const major of [122, 149]) test(`owned${major} malformed unauthenticated proxy input cannot become direct traffic`, { timeout: 120000 }, async () => {
  const prefix = "maskpilot-remote-invalid-", root = await mkdtemp(join(tmpdir(), prefix));
  const report = { validationType: "real product-path API admission and conditional owned Native rejection control", major, results: [] };
  const artifact = artifactPath("tests", `product-remote-invalid-${major}-${Date.now()}.json`);
  let api, page, failure; const running = new Set(), errors = [];
  try {
    api = await startLocalApi(root, { ipc: true });
    for (const [index, host] of ["invalid:proxy", `${config.bind4}/route`].entries()) {
      const id = "invalid-" + index, row = { host }; report.results.push(row);
      const created = await api.request("/v1/profiles", { method: "POST", body: { profile: { id, name: id, fingerprintId: id + "-fp", browserStorageId: id + "-bs", proxyId: id + "-proxy", runtimeSettingsId: id + "-rs" } } }); assert.equal(created.status, 201);
      const beforeProxy = await api.request("/v1/proxies"), beforeEvents = await remoteSnapshot(config);
      assert.equal(beforeProxy.status, 200);
      const patched = await api.request(`/v1/proxies/${id}-proxy`, { method: "PATCH", body: { proxy: { type: "http", host, port: config.ports.proxy, credentials: {} } } });
      row.admissionStatus = patched.status;
      if (patched.status === 400) {
        assert.deepEqual((await api.request("/v1/proxies")).body, beforeProxy.body);
        row.events = await remoteEvents(config, beforeEvents); assert.ok(!row.events.some(event => event.kind === "origin"));
        row.resourceUnchanged = true; row.status = "rejected-before-launch"; continue;
      }
      assert.equal(patched.status, 200);
      const port = await prepareCapacityPort(async port => {
        const value = await api.request(`/v1/runtime-settings/${id}-rs`, { method: "PATCH", body: { runtimeSettings: {
          mode: "headless", paths: { productExecutablePath: process.env[`MASKPILOT_CAPACITY_CHROMIUM_${major}`] }, launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] }
        } } }); assert.equal(value.status, 200);
      });
      const snapshot = await remoteSnapshot(config), nonce = randomBytes(12).toString("hex");
      running.add(id);
      const launched = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} }); row.launchStatus = launched.status;
      if (launched.body.profile?.status === "running") {
        page = await connectChromiumPage(port);
        row.engine = (await page.send("Browser.getVersion")).product; assert.match(row.engine, new RegExp(`^Chrome/${major}\\.`));
        await navigateChromiumFixture(page, `http://${remoteAuthority(config, config.ports.http)}/echo?nonce=${nonce}`);
        row.echo = await page.evaluate("JSON.parse(document.body.innerText)"); row.events = await remoteEvents(config, snapshot);
        page.close(); page = undefined;
        assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id);
        row.status = "unexpected-direct-navigation";
      } else row.status = "rejected-at-launch";
      running.delete(id);
      if (row.status === "unexpected-direct-navigation") errors.push(new Error("Malformed proxy admitted direct navigation"));
    }
    await assertNativeFixtureRootAbsent(root);
    if (errors.length) throw new AggregateError(errors, "Malformed proxy must not become DIRECT");
  } catch (error) { failure = error; throw error; }
  finally {
    try { await cleanupNativeApiFixture({ root, prefix, api, failure, before: [() => page?.close(), ...[...running].map(id => async () => assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id))] }); report.cleanupAcknowledged = true; }
    finally { await writeFile(artifact, JSON.stringify(report, null, 2)); console.log(JSON.stringify({ artifact, statuses: report.results.map(row => row.status), cleanupAcknowledged: report.cleanupAcknowledged })); }
  }
});
