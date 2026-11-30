import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";

function controller(name) {
  const file = ts.createSourceFile("app.js", readFileSync("src/desktop-ui/artifact/app.js", "utf8"), ts.ScriptTarget.Latest, true);
  let source;
  function visit(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === name) source = node.getText(file); ts.forEachChild(node, visit); }
  visit(file); assert.ok(source); return source;
}
function deferred() {
  let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject };
}
function fixture() {
  const state = { activeView: "profiles", drawer: { status: "closed" }, viewStates: { logs: { status: "ready", rows: [{ id: "known-log" }] }, audit: { status: "ready", rows: [{ id: "known-audit" }] } } };
  const calls = [], refreshes = [], renders = [], sequences = new Map(); let editing = false;
  const scope = { state, viewReadSequences: sequences, model: { views: [{ id: "logs" }, { id: "audit" }] },
    getViewState: id => state.viewStates[id], getActiveView: () => ({ id: state.activeView }),
    sendJson: (endpoint, options) => { const pending = deferred(); calls.push({ endpoint, options, ...pending }); return pending.promise; },
    enrichProjectionRows: async (_view, rows) => rows, projectionState: { received: rows => ({ status: "ready", rows }), failed: previous => ({ status: "error", rows: previous.rows, errorKey: "unavailable" }) },
    isUserEditingControl: () => editing, viewRefresh: { isPointerActive: () => false },
    captureActiveViewScroll: () => undefined, restoreActiveViewScroll: () => {}, render: () => renders.push(state.activeView) };
  const api = vm.runInNewContext(`${controller("invalidateOperationalEvidence")} ${controller("requestJson")} ${controller("readActiveView")} ({request:requestJson,read:readActiveView})`, scope);
  scope.readProjectionRows = view => api.request(`/views/${view.id}`, { method: "GET" });
  scope.loadActiveView = options => { const pending = api.read(options); refreshes.push(pending); return pending; };
  return { state, calls, refreshes, renders, sequences, api, edit: value => { editing = value; } };
}

test("evidence invalidation excludes old and during-write reads while preserving actual request failures", async () => {
  const f = fixture(), before = f.state.viewStates.logs.rows;
  const old = f.api.read({ viewId: "logs", force: true });
  const mutation = f.api.request("/profiles/profile/start", { method: "POST" });
  const during = f.api.read({ viewId: "logs", force: true });
  const error = new Error("known failed command"); f.calls[1].reject(error);
  await assert.rejects(mutation, value => value === error);
  f.calls[0].resolve([{ id: "obsolete" }]); f.calls[2].reject(new Error("obsolete read failure"));
  await Promise.all([old, during]);
  assert.equal(f.state.viewStates.logs.status, "idle"); assert.equal(f.state.viewStates.audit.status, "idle");
  assert.equal(f.state.viewStates.logs.rows, before);
  f.state.activeView = "logs";
  const fresh = f.api.read(); f.calls[3].resolve([{ id: "actual-failure-log" }]); await fresh;
  assert.equal(f.state.viewStates.logs.status, "ready"); assert.equal(f.state.viewStates.logs.rows[0].id, "actual-failure-log");
});

test("all local mutation outcomes refresh active evidence without changing responses or protected editing", async () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
    const f = fixture(); f.state.activeView = "audit";
    const value = { acknowledged: true }, command = f.api.request("/resource", { method });
    f.calls[0].resolve(value); assert.equal(await command, value);
    assert.equal(f.calls[1].options.method, "GET");
    f.calls[1].resolve([{ id: "latest" }]); await f.refreshes[0];
    assert.equal(f.state.viewStates.audit.rows[0].id, "latest");
    const sequence = f.sequences.get("audit"), get = f.api.request("/resource", { method: "GET" });
    f.calls[2].resolve(value); await get; assert.equal(f.sequences.get("audit"), sequence);
    f.edit(true); const renders = f.renders.length, retry = f.api.request("/resource", { method });
    const lost = new Error("unknown receipt"); f.calls[3].reject(lost); await assert.rejects(retry, error => error === lost);
    f.calls[4].resolve([{ id: "committed-despite-lost-receipt" }]); await f.refreshes[1];
    assert.equal(f.state.viewStates.audit.rows[0].id, "committed-despite-lost-receipt"); assert.equal(f.renders.length, renders);
  }
  const f = fixture(); f.state.activeView = "logs";
  const command = f.api.request("/resource", { method: "POST" }); f.calls[0].resolve({}); await command;
  f.calls[1].reject(new Error("current evidence unavailable")); await f.refreshes[0];
  assert.equal(f.state.viewStates.logs.status, "error"); assert.equal(f.state.viewStates.logs.errorKey, "unavailable");
  assert.equal(f.state.viewStates.logs.rows[0].id, "known-log");
});
