import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { cleanupNativeFixture } from "./helpers/native-fixture-cleanup.mjs";

// This HTTP fixture validates the test client's transport, never browser behavior.
test("Local API helper lifecycle budgets preserve long acknowledgements, generic deadlines and explicit cancellation", { timeout: 45000 }, async () => {
  const prefix = "maskpilot-client-budget-fixture-", root = await mkdtemp(join(tmpdir(), prefix));
  const calls = [], timers = new Set(); let api, failure;
  const server = createServer((request, response) => {
    calls.push(request.url); request.resume();
    const timer = setTimeout(() => {
      timers.delete(timer);
      response.writeHead(request.url.includes("/v1/profiles/") ? 202 : 200, { "content-type": "application/json" });
      response.end(JSON.stringify({ fixture: "delayed-transport", path: request.url }));
    }, 11000);
    timers.add(timer); response.once("close", () => { clearTimeout(timer); timers.delete(timer); });
  });
  async function timed(path, options) {
    const started = performance.now();
    try { return { response: await api.request(path, options), elapsedMs: performance.now() - started }; }
    catch (error) { return { error, elapsedMs: performance.now() - started }; }
  }
  try {
    await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); });
    api = await startLocalApi(root, { ipc: true });
    assert.equal((await api.request("/v1/profiles")).status, 200);
    api.connection.url = `http://127.0.0.1:${server.address().port}`;
    const launchPath = "/v1/profiles/encoded%2Fowner/launch", stopPath = "/v1/profiles/encoded%2Fowner/stop";
    const requests = [
      timed(launchPath, { method: "POST", body: {} }),
      timed(stopPath, { method: "POST", body: {} }),
      timed("/v1/fingerprints/generic", {}),
      timed("/v1/profiles/short/launch", { method: "POST", body: {}, timeoutMs: 250 })
    ];
    assert.ok(api.attemptedNativeProfileIds.includes("encoded/owner"), "Track the candidate before awaiting its response");
    const detached = api.attemptedNativeProfileIds; detached.length = 0;
    assert.ok(api.attemptedNativeProfileIds.includes("encoded/owner"));
    const [launch, stop, generic, short] = await Promise.all(requests);
    for (const [value, path] of [[launch, launchPath], [stop, stopPath]]) {
      assert.equal(value.error, undefined, "A lifecycle transport must allow valid work beyond the old10s helper cutoff");
      assert.equal(value.response.status, 202); assert.equal(value.response.body.path, path);
      assert.ok(value.elapsedMs >= 10500 && value.elapsedMs < 20000);
    }
    assert.equal(generic.error?.name, "TimeoutError"); assert.ok(generic.elapsedMs >= 9500 && generic.elapsedMs < 16000);
    assert.equal(short.error?.name, "TimeoutError"); assert.ok(short.elapsedMs >= 100 && short.elapsedMs < 8000);
    const before = calls.length;
    for (const timeoutMs of [null, "250", 0, -1, NaN, Infinity, 1.5, 2147483648, {}, []]) {
      await assert.rejects(api.request(launchPath, { method: "POST", body: {}, timeoutMs }), TypeError);
    }
    assert.equal(calls.length, before, "Invalid caller budgets must not send a request");
    console.log(JSON.stringify({ validationType: "fixture-only HTTP transport", lifecycleBeyondOldDeadline: true,
      generic10sPreserved: true, explicitShortDeadline: true, invalidBudgetsBeforeIo: true, nativeBrowserProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix, failure, operations: [
      async () => { if (api && api.child.exitCode === null && api.child.signalCode === null) await api.shutdown(); },
      async () => { for (const timer of timers) clearTimeout(timer); server.closeAllConnections(); await new Promise((done, reject) => server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done())); }
    ] });
  }
});
