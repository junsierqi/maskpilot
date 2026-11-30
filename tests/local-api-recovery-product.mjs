import "../scripts/artifacts/environment.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";

test("Local API retries a failed Profile with current resources and retained browser data", { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-recovery-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir()));
  assert.ok(basename(root).startsWith("maskpilot-recovery-product-"));
  const http = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html" });
    response.end("<!doctype html><title>Controlled recovery</title>");
  });
  await new Promise(complete => http.listen(0, "127.0.0.1", complete));
  const portServer = createPortServer();
  await new Promise(complete => portServer.listen(0, "127.0.0.1", complete));
  const port = portServer.address().port;
  await new Promise(complete => portServer.close(complete));
  let api, connection, running = false;
  const post = async (path, body = {}) => api.request(path, { method: "POST", body });
  const patch = async (path, body) => api.request(path, { method: "PATCH", body });
  const profile = async () => (await api.request("/v1/profiles")).body.profiles.find(row => row.id === "profile-1");
  async function stop() {
    connection?.close(); connection = undefined;
    assertProfileStopAcknowledged(await post("/v1/profiles/profile-1/stop"), "profile-1"); running = false;
  }
  async function launch() {
    const response = await post("/v1/profiles/profile-1/launch");
    running = response.body.profile?.status === "running";
    assert.equal(response.status, 202, JSON.stringify(response.body));
    assert.deepEqual(response.body.profile.availableActions, ["stop"]);
    connection = await connectChromiumPage(port);
    await connection.send("Page.navigate", { url: `http://127.0.0.1:${http.address().port}/` });
    let loaded = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      loaded = await connection.evaluate("document.title === 'Controlled recovery'");
      if (loaded) break;
      await new Promise(complete => setTimeout(complete, 50));
    }
    assert.ok(loaded, "Controlled native page must load");
    assert.equal(await connection.evaluate("navigator.hardwareConcurrency"), 6);
    const diagnostics = await post("/v1/profiles/profile-1/diagnostics");
    assert.equal(diagnostics.status, 202);
    const cpu = diagnostics.body.report.rows.find(row => row.kind === "observed" && row.requirementId === "hardware.concurrency");
    assert.equal(cpu?.status, "passed", JSON.stringify(cpu));
  }
  let fixtureFailure;
  try {
    api = await startLocalApi(root, { ipc: true });
    assert.equal((await post("/v1/profiles", { profile: { id: "unrelated", name: "Unrelated recovery control",
      fingerprintId: "other-fp", browserStorageId: "other-bs", proxyId: "other-proxy", runtimeSettingsId: "other-settings" } })).status, 201);
    const unrelated = (await api.request("/v1/profiles")).body.profiles.find(row => row.id === "unrelated");
    const original = await profile(); assert.deepEqual(original.availableActions, ["launch"]);
    assert.equal((await post("/v1/browser-storage/browser-storage-1/snapshots", { snapshot: {
      id: "recovery-archive", name: "Preserved recovery archive", cookies: []
    } })).status, 200);
    const storage = (await api.request("/v1/browser-storage/browser-storage-1")).body;
    assert.equal((await patch("/v1/runtime-settings/runtime-settings-1", { runtimeSettings: {
      mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] }
    } })).status, 200);
    assert.equal((await patch("/v1/fingerprints/fingerprint-1", { fingerprint: { schema: { hardware: { concurrency: 0x100000000 } } } })).status, 200);
    const launchPath = "/v1/profiles/profile-1/launch";
    assert.equal((await api.request(launchPath, { token: null, method: "POST", body: {} })).status, 401);
    const configs = await readdir(join(root, "runtime-configs")).catch(error => error.code === "ENOENT" ? [] : Promise.reject(error));
    for (let attempt = 0; attempt < 2; attempt++) {
      const failed = await post(launchPath); assert.equal(failed.status, 503);
      assert.equal(failed.body.profile.status, "failed"); assert.deepEqual(failed.body.profile.availableActions, ["launch"]);
      assert.ok(failed.headers.get("x-maskpilot-request-id"));
      assert.equal(JSON.stringify(failed.body).includes(root), false);
      assert.deepEqual(await readdir(join(root, "runtime-configs")).catch(error => error.code === "ENOENT" ? [] : Promise.reject(error)), configs);
    }
    const failureLogs = (await api.request("/v1/profiles/profile-1/launch-logs")).body.launchLogs;
    assert.equal(failureLogs.filter(row => row.status === "failed").length, 2);
    await api.stop(); api = await startLocalApi(root, { ipc: true });
    assert.equal((await profile()).status, "failed"); assert.deepEqual((await profile()).availableActions, ["launch"]);
    assert.deepEqual((await api.request("/v1/browser-storage/browser-storage-1")).body, storage);
    assert.equal((await post(launchPath)).status, 503);
    const retainedLogs = (await api.request("/v1/profiles/profile-1/launch-logs")).body.launchLogs;
    const retainedFailures = retainedLogs.filter(row => row.status === "failed");
    assert.equal(retainedFailures.length, failureLogs.filter(row => row.status === "failed").length + 1, "Restart retains earlier acknowledged failures plus the new failure");
    for (const prior of failureLogs) assert.deepEqual(retainedLogs.find(row => row.id === prior.id), prior);
    assert.equal((await patch("/v1/fingerprints/fingerprint-1", { fingerprint: { schema: { hardware: { concurrency: 6 } } } })).status, 200);
    const responses = await Promise.all([post(launchPath), post(launchPath)]);
    const accepted = responses.filter(response => response.status === 202);
    running = accepted.some(response => response.body.profile?.status === "running");
    assert.equal(accepted.length, 1, JSON.stringify(responses.map(response => response.body)));
    assert.equal(responses.filter(response => response.status === 400).length, 1);
    connection = await connectChromiumPage(port);
    assert.equal((await post(launchPath)).status, 400, "Running Profile cannot be launched again");
    await stop();
    const recoveryLogs = (await api.request("/v1/profiles/profile-1/launch-logs")).body.launchLogs;
    for (const failure of retainedFailures) assert.deepEqual(recoveryLogs.find(row => row.id === failure.id), failure);
    await launch();
    assert.equal((await post("/v1/browser-storage/browser-storage-1/import-cookies", { cookies: [{
      name: "recovery-cookie", value: "preserved", domain: "127.0.0.1", path: "/", secure: false, httpOnly: true,
      expires: Math.floor(Date.now() / 1000) + 3600
    }] })).status, 202);
    await stop(); await api.stop(); api = await startLocalApi(root, { ipc: true });
    await launch();
    const cookies = await post("/v1/browser-storage/browser-storage-1/export-cookies");
    assert.equal(cookies.status, 200);
    assert.equal(cookies.body.result.cookies.find(cookie => cookie.name === "recovery-cookie")?.value, "preserved");
    const stored = (await api.request("/v1/browser-storage/browser-storage-1")).body.browserStorage;
    assert.deepEqual(stored.reference, storage.browserStorage.reference);
    for (const snapshot of storage.browserStorage.snapshots) {
      assert.deepEqual(stored.snapshots.find(row => row.id === snapshot.id), snapshot);
    }
    const recovered = await profile();
    assert.equal(recovered.createdAt, original.createdAt); assert.deepEqual(recovered.references, original.references);
    assert.deepEqual((await api.request("/v1/profiles")).body.profiles.find(row => row.id === "unrelated"), unrelated);
    const audit = await api.request("/v1/audit-events"); assert.equal(audit.status, 200);
    assert.ok(audit.body.items.some(row => row.profileId === "profile-1" && row.action === "launch"));
    await stop(); assert.deepEqual((await profile()).availableActions, ["launch"]);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API owned Chromium", failedRetry: true,
      invalidRetryStillFails: true, latestResourcesObserved: true, sameServiceConcurrentLaunchRejected: true,
      persistedFailedRecovery: true, cookieAndArchivePreserved: true, unrelatedProfileUnchanged: true,
      formalDesktopWorkflowProven: false, crashedRecoveryEvidence: "functional-only", crossServiceProcessOwnershipProven: false }));
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-recovery-product-",api,failure:fixtureFailure,before:[
      ()=>connection?.close(),
      ...(running?[async()=>assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop",{method:"POST",body:{}}),"profile-1")]:[])
    ],after:[()=>new Promise(done=>http.close(done))]});
  }
});
