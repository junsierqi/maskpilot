import { artifactPath, artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { prepareCapacityPort } from "./helpers/profile-capacity-observation.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import { publishAcceptanceJson } from "../scripts/testing/archive-remote-network.mjs";

assert.equal(process.env.MASKPILOT_MULTI_MANAGER_RUN, "1", "Two-manager acceptance requires explicit opt-in");
for (const major of [122, 149]) test(`owned${major} shared-root managers preserve command ownership and independent state`, { timeout: 240000 }, async () => {
  const executable = process.env[`MASKPILOT_CAPACITY_CHROMIUM_${major}`]; assert.ok(executable);
  const prefix = "maskpilot-multi-manager-", root = await mkdtemp(join(tmpdir(), prefix)), attempt = randomUUID();
  const report = { major, validationType: "real product-path", entry: "two Local API processes sharing persistence and runtime-config roots", observations: [], status: "running" };
  const pages = [], services = [], receipts = [];
  const server = createServer((request, response) => {
    receipts.push({ url: request.url, cookie: request.headers.cookie ?? "" });
    response.writeHead(200, { "content-type": "text/html" }); response.end("<!doctype html><title>Manager ownership</title>");
  });
  let failure;
  const record = async (phase, value) => {
    report.observations.push({ phase, ...value });
    await publishAcceptanceJson(artifactPath("tests", `product-multi-manager-${major}-${attempt}-${report.observations.length}.json`), report, artifactDirectory("tests"));
    console.log(JSON.stringify({ major, phase }));
  };
  async function call(api, path, method = "GET", body, expected = 200) {
    const response = await api.request(path, { method, body }); assert.equal(response.status, expected, JSON.stringify({ path, status: response.status, body: response.body })); return response.body;
  }
  const profile = (id, settings) => ({ id, settings });
  const first = profile("profile-1", "runtime-settings-1"), second = profile("other", "other-rs");
  async function configure(p) {
    p.port = await prepareCapacityPort(port => call(services[0], `/v1/runtime-settings/${p.settings}`, "PATCH", { runtimeSettings: {
      mode: "headless", paths: { productExecutablePath: executable }, launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] }
    } }));
  }
  async function connect(p) {
    const page = await connectChromiumPage(p.port); pages.push(page);
    assert.match((await page.send("Browser.getVersion")).product, new RegExp(`^Chrome/${major}\\.`));
    await navigateChromiumFixture(page, `http://127.0.0.1:${server.address().port}/?owner=${p.id}`); return page;
  }
  const stop = async (api, p) => assertProfileStopAcknowledged(await api.request(`/v1/profiles/${p.id}/stop`, { method: "POST", body: {} }), p.id);
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    services.push(await startLocalApi(root, { ipc: true }));
    await call(services[0], "/v1/profiles", "POST", { profile: { id: second.id, name: "Independent manager owner", fingerprintId: "other-fp", browserStorageId: "other-bs", proxyId: "other-proxy", runtimeSettingsId: second.settings } }, 201);
    await configure(first); await configure(second);
    services.push(await startLocalApi(root, { ipc: true })); assert.notEqual(services[0].child.pid, services[1].child.pid);
    const requests = await Promise.all(services.map(api => api.request("/v1/profiles/profile-1/launch", { method: "POST", body: {} })));
    await record("same-profile-simultaneous-launch", { outcomes: requests.map(row => ({ status: row.status, profile: row.body.profile })), servicePids: services.map(api => api.child.pid) });
    const owners = requests.flatMap((row, index) => row.status === 202 && row.body.profile?.status === "running" ? [index] : []);
    assert.equal(owners.length, 1); const owner = owners[0], foreign = 1 - owner;
    assert.ok([400, 409, 503].includes(requests[foreign].status));
    const page1 = await connect(first);
    await page1.evaluate("localStorage.setItem('manager-owner','first');document.cookie='manager_owner=first;Path=/;Max-Age=3600'");
    const refused = await services[foreign].request("/v1/profiles/profile-1/stop", { method: "POST", body: {} });
    await record("foreign-stop", { status: refused.status, profile: refused.body.profile }); assert.ok([400, 409, 503].includes(refused.status));
    const replacement = { profile: { fingerprintId: "other-fp" } };
    const rebound = await services[foreign].request("/v1/profiles/profile-1", { method: "PATCH", body: replacement });
    const retained = (await call(services[foreign], "/v1/profiles")).profiles.find(row => row.id === first.id);
    await record("foreign-rebind", { status: rebound.status, retainedFingerprintId: retained.references.fingerprintId });
    assert.ok([400, 409, 503].includes(rebound.status)); assert.equal(retained.references.fingerprintId, "fingerprint-1");
    assert.equal(await page1.evaluate("localStorage.getItem('manager-owner')"), "first");
    await call(services[foreign], "/v1/profiles/other/launch", "POST", {}, 202); const page2 = await connect(second);
    assert.equal(await page2.evaluate("localStorage.getItem('manager-owner')"), null);
    await page2.evaluate("localStorage.setItem('manager-owner','second');document.cookie='manager_owner=second;Path=/;Max-Age=3600'");
    await navigateChromiumFixture(page1, `http://127.0.0.1:${server.address().port}/?owner=first-receipt`);
    await navigateChromiumFixture(page2, `http://127.0.0.1:${server.address().port}/?owner=second-receipt`);
    assert.equal(receipts.find(row => row.url === "/?owner=first-receipt")?.cookie, "manager_owner=first");
    assert.equal(receipts.find(row => row.url === "/?owner=second-receipt")?.cookie, "manager_owner=second");
    await record("independent-live-state", { receipts: receipts.filter(row => row.url.includes("-receipt")) });
    page1.close(); await stop(services[owner], first); page2.close(); await stop(services[foreign], second);
    const inactive = await call(services[foreign], "/v1/profiles/profile-1", "PATCH", replacement);
    await record("inactive-rebind-positive", { fingerprintId: inactive.profile.references.fingerprintId });
    assert.equal(inactive.profile.references.fingerprintId, "other-fp");
    await call(services[foreign], "/v1/profiles/profile-1", "PATCH", { profile: { fingerprintId: "fingerprint-1" } });
    const independent = await Promise.all([services[foreign].request("/v1/profiles/profile-1/launch", { method: "POST", body: {} }), services[owner].request("/v1/profiles/other/launch", { method: "POST", body: {} })]);
    await record("simultaneous-independent-handover", { outcomes: independent.map(row => ({ status: row.status, profile: row.body.profile })) });
    for (const response of independent) { assert.equal(response.status, 202); assert.equal(response.body.profile?.status, "running"); }
    const reopened1 = await connect(first), reopened2 = await connect(second);
    assert.equal(await reopened1.evaluate("localStorage.getItem('manager-owner')"), "first");
    assert.equal(await reopened2.evaluate("localStorage.getItem('manager-owner')"), "second");
    reopened1.close(); await stop(services[foreign], first); reopened2.close(); await stop(services[owner], second);
    report.status = "passed";
  } catch (error) { failure = error; report.status = "failed"; report.error = { name: error.name, message: error.message }; throw error; }
  finally {
    try {
      await cleanupNativeApiFixture({ root, prefix, api: services[0], failure,
        before: [() => pages.forEach(page => page.close()), () => services[1]?.shutdown(), () => new Promise((done, reject) => server.close(error => error ? reject(error) : done()))],
        after: [() => services[1]?.stop()] }); report.cleanupAcknowledged = true;
    } finally { await publishAcceptanceJson(artifactPath("tests", `product-multi-manager-${major}-${attempt}-final.json`), report, artifactDirectory("tests")); console.log(JSON.stringify({ major, status: report.status, cleanupAcknowledged: report.cleanupAcknowledged })); }
  }
});
