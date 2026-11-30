import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

function controller(name) {
  const file = ts.createSourceFile("app.js", readFileSync("src/desktop-ui/artifact/app.js", "utf8"), ts.ScriptTarget.Latest, true);
  let result; function visit(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === name) result = node.getText(file); ts.forEachChild(node, visit); }
  visit(file); assert.ok(result); return result;
}

test("bound-resource controller requires its own successful live row and current navigation intent", async () => {
  const state = { activeView: "profiles", drawer: { status: "closed" } }, calls = [], gates = [], opened = [];
  const views = { proxies: { status: "ready", rows: [{ id: "old" }] } };
  let allowClose = true;
  const scope = { state, closeDrawer: () => allowClose, selectCookieProfile: () => {}, render: () => {}, renderActionStatus: () => {},
    getViewState: id => views[id], openDrawer: (...args) => opened.push(args),
    loadActiveView: options => { calls.push(options); return new Promise(resolve => gates.push(resolve)); } };
  const current = vm.runInNewContext(`let resourceNavigationSequence = 0; ${controller("openBoundResource")} ({open:openBoundResource,invalidate:()=>resourceNavigationSequence++})`, scope);
  const target = { kind: "proxy", viewId: "proxies", resourceId: "wanted", profileId: "owner" };
  const first = current.open(target);
  assert.equal(calls[0].viewId, "proxies"); assert.equal(calls[0].automatic, undefined);
  views.proxies = { status: "ready", rows: [{ id: "wanted", host: "exact" }] }; gates.shift()(); await first;
  assert.equal(opened.length, 1); assert.equal(opened[0][1].host, "exact");
  opened.length = 0;
  for (const result of [{ status: "error", rows: [{ id: "wanted", host: "stale" }] }, { status: "ready", rows: [] }]) {
    const pending = current.open(target); views.proxies = result; gates.shift()(); await pending;
    assert.equal(opened.length, 0); assert.equal(state.actionState.status, "failed");
  }
  for (const change of [() => { state.activeView = "settings"; }, () => { state.drawer = { status: "open" }; }, () => current.invalidate()]) {
    state.drawer = { status: "closed" }; const pending = current.open(target); views.proxies = { status: "ready", rows: [{ id: "wanted" }] };
    change(); gates.shift()(); await pending; assert.equal(opened.length, 0);
  }
  state.drawer = { status: "closed" }; state.activeView = "profiles";
  allowClose = false; const before = calls.length; await current.open(target);
  assert.equal(calls.length, before); assert.equal(state.activeView, "profiles");
});

test("declined drawer close does not discard a draft or invalidate the active task", () => {
  const state = { drawer: { status: "open", sessionId: "current", fields: { name: "Unsaved" } }, dirtyEditor: true };
  let accept = false, renders = 0;
  const scope = { state, window: { confirm: () => accept }, t: value => value, isEditorSaving: () => false, render: () => renders++ };
  const api = vm.runInNewContext(`let resourceNavigationSequence=0; ${controller("closeDrawer")} ({close:closeDrawer,sequence:()=>resourceNavigationSequence})`, scope);
  assert.equal(api.close(), false); assert.equal(state.drawer.fields.name, "Unsaved"); assert.equal(api.sequence(), 0); assert.equal(renders, 0);
  accept = true; assert.equal(api.close({ renderNow: false }), true); assert.equal(state.drawer.status, "closed"); assert.equal(api.sequence(), 1);
});
