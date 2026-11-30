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
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import { loadRemoteNetworkObserver, remoteAuthority, remoteSnapshot, remoteEvents } from "./helpers/remote-network-observer.mjs";

assert.equal(process.env.MASKPILOT_REMOTE_NETWORK_RUN, "1");
const config = await loadRemoteNetworkObserver();
assert.ok(config.bind6, "An observed remote IPv6 proxy is required");
for (const major of [122, 149]) test(`owned${major} raw and bracketed IPv6 proxy resources route actual traffic`, { timeout: 120000 }, async () => {
  const prefix = "maskpilot-remote-ipv6-", root = await mkdtemp(join(tmpdir(), prefix));
  const report = { validationType: "real product-path", major, publicEgressProven: false, results: [] };
  const artifact = artifactPath("tests", `product-remote-ipv6-${major}-${Date.now()}.json`);
  let api, page, failure; const running = new Set(), errors = [];
  const call = async (path, method, body, status = 200) => {
    const value = await api.request(path, { method, body }); assert.equal(value.status, status, `API ${path}`); return value.body;
  };
  try {
    api = await startLocalApi(root, { ipc: true });
    for (const variant of ["raw", "bracketed"]) {
      const id = "ipv6-" + variant, row = { variant }; report.results.push(row);
      try {
        await call("/v1/profiles", "POST", { profile: { id, name: id, fingerprintId: id + "-fp", browserStorageId: id + "-bs", proxyId: id + "-proxy", runtimeSettingsId: id + "-rs" } }, 201);
        await call(`/v1/proxies/${id}-proxy`, "PATCH", { proxy: { type: "http", host: variant === "raw" ? config.bind6 : `[${config.bind6}]`, port: config.ports.proxy,
          credentials: { username: config.proxyUsername, password: config.proxyPassword } } });
        const executable = process.env[`MASKPILOT_CAPACITY_CHROMIUM_${major}`]; assert.ok(executable);
        const port = await prepareCapacityPort(port => call(`/v1/runtime-settings/${id}-rs`, "PATCH", { runtimeSettings: {
          mode: "headless", paths: { productExecutablePath: executable }, launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] }
        } }));
        const before = await remoteSnapshot(config), nonce = randomBytes(12).toString("hex");
        running.add(id);
        const launched = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
        row.launch = { status: launched.status, profileStatus: launched.body.profile?.status, code: launched.body.error?.code };
        assert.equal(launched.status, 202, "IPv6 proxy Profile must launch"); assert.equal(launched.body.profile.status, "running");
        page = await connectChromiumPage(port);
        assert.match((await page.send("Browser.getVersion")).product, new RegExp(`^Chrome/${major}\\.`));
        await navigateChromiumFixture(page, `http://${remoteAuthority(config, config.ports.http, 6)}/echo?nonce=${nonce}`);
        row.echo = await page.evaluate("JSON.parse(document.body.innerText)");
        assert.equal(row.echo.nonce, nonce); assert.equal(row.echo.source, config.bind6); assert.equal(row.echo.family, 6);
        row.events = await remoteEvents(config, before);
        assert.ok(row.events.some(event => event.kind === "proxy-http" && event.source.includes(":")));
        assert.ok(row.events.some(event => event.kind === "origin" && event.nonce === nonce));
        row.status = "passed";
      } catch (error) { row.status = "failed"; row.error = { name: error.name, message: error.message }; errors.push(error); }
      finally {
        page?.close(); page = undefined;
        const profile = (await call("/v1/profiles", "GET")).profiles.find(profile => profile.id === id);
        if (profile?.availableActions.includes("stop")) assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id);
        running.delete(id);
      }
    }
    if (errors.length) throw new AggregateError(errors, "IPv6 proxy variants did not all pass");
  } catch (error) { failure = error; throw error; }
  finally {
    try { await cleanupNativeApiFixture({ root, prefix, api, failure, before: [() => page?.close(), ...[...running].map(id => async () => assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id))] }); report.cleanupAcknowledged = true; }
    finally { await writeFile(artifact, JSON.stringify(report, null, 2)); console.log(JSON.stringify({ artifact, results: report.results.map(({ variant, status }) => ({ variant, status })), cleanupAcknowledged: report.cleanupAcknowledged })); }
  }
});
