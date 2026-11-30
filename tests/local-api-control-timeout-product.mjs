import "../scripts/artifacts/environment.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";

test("actual native navigation timeout is unavailable and unconfirmed while its Profile and independent environment remain usable", { timeout: 120000 }, async () => {
  assert.equal(process.env.MASKPILOT_CONTROL_TIMEOUT_ACCEPTANCE, "1"); assert.ok(process.env.MASKPILOT_CHROMIUM_PATH);
  const prefix = "maskpilot-control-timeout-", root = await mkdtemp(join(tmpdir(), prefix)), suffix = randomUUID();
  const owner = "timeout-owner-" + suffix, independent = "timeout-independent-" + suffix, sockets = new Set(), evidenceErrors = [];
  const report = { validationType: "real authenticated Local API -> Profile Core/Bridge -> actual owned Chromium; controlled pending-resource endpoint", formalDesktopProven: false, phases: [] };
  let api, failure, pendingRequests = 0;
  const record = async (phase, data) => { report.phases.push({ phase, ...data }); await writeFile(join(root, "control-timeout-acceptance.json"), JSON.stringify(report, null, 2)); };
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://fixture.invalid");
    if (url.pathname === "/pending.png") { pendingRequests++; return; }
    response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
    response.end(url.pathname === "/slow" ? '<!doctype html><title>Pending resource</title><img src="/pending.png">' : '<!doctype html><title>Fast controlled page</title><p>Ready</p>');
  });
  server.on("connection", socket => { sockets.add(socket); socket.on("error", () => {}); socket.on("close", () => sockets.delete(socket)); });
  const call = async (path, method = "GET", body, expected = 200) => { const result = await api.request(path, { method, body, timeoutMs: 60000 }); await record("api", { path, status: result.status, expected, code: result.body.error?.code, message: result.body.error?.message, details: result.body.error?.details }); assert.equal(result.status, expected, path); return result.body; };
  const action = (id, body, expected = 200) => call("/v1/profiles/" + id + "/browser-control", "POST", body, expected);
  try {
    await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); });
    const origin = "http://127.0.0.1:" + server.address().port;
    api = await startLocalApi(root, { ipc: true });
    for (const id of [owner, independent]) {
      await call("/v1/profiles", "POST", { profile: { id, name: id, fingerprintId: id + "-fp", browserStorageId: id + "-bs", proxyId: id + "-proxy", runtimeSettingsId: id + "-rs" } }, 201);
      await call("/v1/runtime-settings/" + id + "-rs", "PATCH", { runtimeSettings: { mode: "headless" } });
      await call("/v1/profiles/" + id + "/launch", "POST", {}, 202);
      await action(id, { action: "navigate", url: origin + "/fast" });
    }
    await action(owner, { action: "navigate", url: "file:///invalid-browser-control" }, 400);
    assert.equal((await action(owner, { action: "pageState" })).pageState.url, origin + "/fast");
    const started = performance.now(), timeout = await action(owner, { action: "navigate", url: origin + "/slow" }, 503);
    assert.equal(timeout.error.message, "Browser navigation timed out.");
    assert.equal(timeout.error.details.reason, "browser-control-timeout"); assert.equal(timeout.error.details.outcome, "unconfirmed");
    assert.ok(pendingRequests > 0, "The actual pending Native image request must be observed");
    const profiles = (await call("/v1/profiles")).profiles;
    assert.ok([owner, independent].every(id => profiles.find(profile => profile.id === id)?.status === "running"));
    const pending = (await action(owner, { action: "pageState" })).pageState;
    assert.equal(pending.url, origin + "/slow"); assert.notEqual(pending.readyState, "complete");
    assert.equal((await action(independent, { action: "pageState" })).pageState.url, origin + "/fast");
    await record("timeout", { actualNativeTimeout: true, elapsedMs: performance.now() - started, pendingRequests, actionMayHaveTakenEffect: true, bothProfilesStillRunning: true, independentPagePreserved: true });
    await action(owner, { action: "navigate", url: origin + "/fast" });
    assert.equal((await action(owner, { action: "pageState" })).pageState.readyState, "complete");
    const rows = (await call("/v1/profiles/" + owner + "/audit-events")).auditEvents;
    assert.ok(Array.isArray(rows), "Use the declared audit collection projection");
    assert.ok(rows.some(row => row.profileId === owner && row.category === "browser-control" && row.status === "failed" && row.execution?.carrierStatus === "failed"));
    for (const id of [owner, independent]) assertProfileStopAcknowledged(await api.request("/v1/profiles/" + id + "/stop", { method: "POST", body: {} }), id);
    await record("accepted", { invalidInputRemains400: true, runtimeTimeout503Unconfirmed: true, fastPageRecovery: true, normalStop: true });
  } catch (error) { failure = error; try { await record("failed", { name: error.name, message: error.message, stack: error.stack?.split("\n").slice(0, 8) }); } catch (error) { evidenceErrors.push(error); } }
  finally {
    const errors = [...evidenceErrors];
    if (api) try { await cleanupNativeApiFixture({ api, root, prefix, failure, retainReason: "native-control-timeout-evidence" }); } catch (error) { errors.push(error); }
    try { for (const socket of sockets) socket.destroy(); await new Promise((done, reject) => server.close(error => error ? reject(error) : done())); } catch (error) { errors.push(error); }
    try { await record("cleanup", { confirmed: errors.length === 0, errors: errors.map(error => ({ name: error.name, message: error.message })) }); } catch (error) { errors.push(error); }
    if (failure) errors.unshift(failure); if (errors.length === 1) throw errors[0]; if (errors.length) throw new AggregateError(errors, "Native timeout validation/release failed");
  }
});
