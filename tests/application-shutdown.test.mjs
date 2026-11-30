import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { EventEmitter } from "node:events";
import test from "node:test";
import { createSidecarShutdown } from "../apps/desktop/src/sidecar-lifecycle.js";
import { request as httpRequest } from "node:http";
import { once } from "node:events";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startLocalApi } from "./helpers/local-api-process.mjs";

test("request shutdown rejects new admissions, drains failed and unfinished handlers, and retries safely", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createRequestLifecycle,AutomationRouteUnavailableError} from './src/automation-api/index.ts';
    let finish,stops=0,fail=true;
    const lifecycle=createRequestLifecycle({shutdown:async()=>{stops++;if(fail)throw Error('controlled failure');}});
    const admitted=lifecycle.run(()=>new Promise(resolve=>{finish=resolve;}));
    const rejected=lifecycle.run(async()=>{throw Error('failed handler');});await assert.rejects(rejected);
    await Promise.resolve();const shutdown=lifecycle.shutdown();assert.equal(lifecycle.shutdown(),shutdown);
    assert.equal(lifecycle.state,'draining');await assert.rejects(lifecycle.run(async()=>assert.fail('new request ran')),AutomationRouteUnavailableError);
    assert.equal(stops,0);finish();await admitted;await assert.rejects(shutdown,/controlled failure/);assert.equal(lifecycle.state,'open');
    assert.equal(await lifecycle.run(async()=>42),42);fail=false;await lifecycle.shutdown();assert.equal(lifecycle.state,'closed');assert.equal(stops,2);
    await lifecycle.shutdown();assert.equal(stops,2);await assert.rejects(lifecycle.run(async()=>1),AutomationRouteUnavailableError);
    let completeSlow,terminalCalls=0;
    const bounded=createRequestLifecycle({drainTimeoutMs:20,shutdown:async()=>{terminalCalls++;}});
    const slow=bounded.run(()=>new Promise(resolve=>{completeSlow=resolve;}));
    await assert.rejects(bounded.shutdown(),/drain deadline/);assert.equal(bounded.state,'open');assert.equal(await bounded.run(async()=>7),7);
    completeSlow();await slow;await new Promise(resolve=>setTimeout(resolve,25));assert.equal(terminalCalls,0,'an expired drain must not stop the application later');
    await bounded.shutdown();assert.equal(terminalCalls,1);assert.throws(()=>createRequestLifecycle({shutdown:async()=>{},drainTimeoutMs:0}),/positive/);
  `], { stdio: "pipe", windowsHide: true, timeout: 20000 });
});

test("application shutdown uses only owned Profile commands and reports independent partial failure", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {shutdownOwnedProfiles} from './src/automation-api/composition/shutdown.ts';
    import {AutomationRouteUnavailableError} from './src/automation-api/index.ts';
    let failed=true;const stopped=[];
    const profiles={list:async()=>['one','external','closed','bad'].map(id=>({id})),reconcileStatus:async id=>({id,status:id==='closed'?'stopped':'running'}),runtimeActions:profile=>profile.status==='running'?['stop']:[],stop:async id=>{stopped.push(id);return {id,status:id==='bad'&&failed?'failed':'stopped'};}};
    const runtime={listByProfile:async id=>id==='external'?[]:[{status:'running'}]};
    await assert.rejects(shutdownOwnedProfiles(profiles,runtime),AutomationRouteUnavailableError);assert.deepEqual(stopped.sort(),['bad','one']);
    failed=false;stopped.length=0;const result=await shutdownOwnedProfiles(profiles,runtime);assert.deepEqual(result.terminalProfileIds,['bad','closed','one']);assert.equal(stopped.includes('external'),false);
  `], { stdio: "pipe", windowsHide: true, timeout: 20000 });
});

function channel() {
  const child = new EventEmitter();
  Object.assign(child, { connected: true, exitCode: null, signalCode: null, messages: [] });
  child.send = (message, callback) => { child.messages.push(message); callback?.(); };
  return child;
}

test("Desktop shutdown needs matching acknowledgement and normal exit, with one command for duplicate Quit", async () => {
  const child = channel(), states = [], close = createSidecarShutdown({ timeoutMs: 1000, onState: state => states.push(state) });
  const first = close(child); assert.equal(close(child), first); assert.equal(child.messages.length, 1);
  let done = false; first.then(() => { done = true; });
  child.emit("message", { type: "maskpilot.shutdown.result", id: "unrelated", status: "closed" });
  child.emit("exit", 0, null); await Promise.resolve(); assert.equal(done, false);
  child.emit("message", { type: "maskpilot.shutdown.result", id: child.messages[0].id, status: "closed" });
  await first; await close(child); assert.equal(child.messages.length, 1); assert.deepEqual(states, ["pending"]);
  assert.equal(child.listenerCount("message"), 0); assert.equal(child.listenerCount("exit"), 0);
});

test("Desktop retains retry access on failed receipt, unavailable IPC, abnormal exit and deadline", async () => {
  const child = channel(), states = [], close = createSidecarShutdown({ timeoutMs: 25, onState: state => states.push(state) });
  let pending = close(child);
  child.emit("message", { type: "maskpilot.shutdown.result", id: child.messages[0].id, status: "failed" });
  await assert.rejects(pending, { code: "service-failed", message: /complete application shutdown/ });
  pending = close(child); child.emit("exit", 1, null); await assert.rejects(pending, { code: "abnormal-service-exit", message: /without a confirmed/ });
  pending = close(child); await assert.rejects(pending, { code: "confirmation-deadline", message: /deadline/ });
  child.connected = false; await assert.rejects(close(child), { code: "control-unavailable", message: /unavailable/ });
  child.connected = true; child.send = () => { throw Error("private-transport-marker"); };
  await assert.rejects(close(child), { code: "control-error", message: "Local service shutdown control is unavailable." });
  assert.equal(child.listenerCount("message"), 0); assert.equal(child.listenerCount("exit"), 0);
  assert.equal(states.filter(state => state === "failed").length, 5);
  assert.throws(() => createSidecarShutdown({ timeoutMs: 0 }), /positive/);
});

test("actual service IPC drains an admitted HTTP body and persists its command before normal exit", { timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-shutdown-drain-"));
  let api, request;
  try {
    api = await startLocalApi(root, { ipc: true });
    let receive;
    const result = new Promise((resolve, reject) => {
      request = httpRequest(api.connection.url + "/v1/profiles", { method: "POST", headers: { expect: "100-continue", "content-type": "application/json", "x-maskpilot-token": api.connection.token } }, response => {
        let text = ""; response.on("data", chunk => { text += chunk; }); response.on("end", () => resolve({ status: response.statusCode, body: JSON.parse(text) }));
      });
      request.on("error", reject); receive = once(request, "continue"); request.flushHeaders();
    });
    await receive;
    const closing = createSidecarShutdown({ timeoutMs: 10000 })(api.child); void closing.catch(() => {});
    let unavailable;
    const deadline = Date.now() + 5000;
    do { unavailable = await api.request("/v1/profiles"); if (unavailable.status === 503) break; await new Promise(resolve => setTimeout(resolve, 20)); } while (Date.now() < deadline);
    assert.equal(unavailable.status, 503); assert.equal(unavailable.body.error.code, "MP_AUTOMATION_UNAVAILABLE");
    assert.equal(unavailable.headers.get("x-maskpilot-request-id"), unavailable.body.error.requestId);
    assert.equal(api.child.exitCode, null, "the admitted request must finish before shutdown");
    request.end(JSON.stringify({ profile: { id: "drained", name: "Admitted before Quit", fingerprintId: "fingerprint-1", proxyId: "proxy-1", browserStorageId: "drained-storage", runtimeSettingsId: "drained-settings" } }));
    assert.equal((await result).status, 201); await closing; assert.equal(api.child.exitCode, 0);
    api = await startLocalApi(root);
    assert.equal((await api.request("/v1/profiles")).body.profiles.find(row => row.id === "drained")?.name, "Admitted before Quit");
    console.log(JSON.stringify({ validationType: "real product-path", entry: "actual Local API HTTP and private parent IPC", newRequests: 503, admittedCommand: 201, acknowledgedNormalExit: 0, commandSurvivesRestart: true, nativeStopProven: false }));
  } finally { request?.destroy(); await api?.stop(); await rm(root, { recursive: true, force: true }); }
});

test("actual failed service shutdown keeps admission and retry available without a false closed receipt", { timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-shutdown-retry-"));
  let api;
  try {
    api = await startLocalApi(root, { ipc: true });
    const file = join(root, "persistence", "profiles.json"), bytes = await readFile(file);
    const close = createSidecarShutdown({ timeoutMs: 10000 });
    await writeFile(file, "{controlled-shutdown-failure");
    try { await assert.rejects(close(api.child), /complete application shutdown/); assert.equal(api.child.exitCode, null); }
    finally { await writeFile(file, bytes); }
    assert.equal((await api.request("/v1/profiles")).status, 200);
    await close(api.child); assert.equal(api.child.exitCode, 0);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "actual Local API/private IPC storage failure and retry", failedReceiptKeepsService: true, restoredRequestStatus: 200, retryAcknowledgedNormalExit: 0, formalDesktopFailureProven: false }));
  } finally { await api?.stop(); await rm(root, { recursive: true, force: true }); }
});

test("actual service drain timeout restores requests and cannot perform a stale delayed shutdown", { timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-shutdown-timeout-"));
  let api, request;
  try {
    api = await startLocalApi(root, { ipc: true, drainTimeoutMs: 100 });
    let continued;
    const result = new Promise((resolve, reject) => {
      request = httpRequest(api.connection.url + "/v1/profiles", { method: "POST", headers: { expect: "100-continue", "content-type": "application/json", "x-maskpilot-token": api.connection.token } }, response => {
        response.resume(); response.on("end", () => resolve(response.statusCode));
      });
      request.on("error", reject); continued = once(request, "continue"); request.flushHeaders();
    });
    await continued;
    const close = createSidecarShutdown({ timeoutMs: 5000 });
    await assert.rejects(close(api.child), /complete application shutdown/);
    assert.equal((await api.request("/v1/profiles")).status, 200);
    request.end(JSON.stringify({ profile: { id: "after-expired-drain", name: "Still accepted", fingerprintId: "fingerprint-1", proxyId: "proxy-1", browserStorageId: "after-drain-storage", runtimeSettingsId: "after-drain-settings" } }));
    assert.equal(await result, 201);
    assert.equal((await api.request("/v1/profiles")).body.profiles.some(row => row.id === "after-expired-drain"), true);
    assert.equal(api.child.exitCode, null, "late handler completion cannot execute the expired shutdown");
    await close(api.child); assert.equal(api.child.exitCode, 0);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "actual Local API/private IPC with isolated short drain configuration", expiredDrainRestoresAdmission: 200, lateAcceptedCommand: 201, staleShutdownSuppressed: true, explicitRetryNormalExit: 0, productionDeadlineChangedForAcceptance: false }));
  } finally { request?.destroy(); await api?.stop(); await rm(root, { recursive: true, force: true }); }
});
