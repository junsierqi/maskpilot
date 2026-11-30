import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";

function createState() {
  const context = { window: {} }; vm.createContext(context);
  vm.runInContext(readFileSync("src/desktop-ui/artifact/view-refresh-state.js", "utf8"), context);
  return context.window.MaskPilotViewRefreshState.createViewRefreshState();
}

test("silent view refresh preserves all active pointers and applies only the latest eligible view once", () => {
  const state = createState(); state.beginPointer(1); state.beginPointer(2); state.defer("profiles");
  assert.equal(state.take("profiles"), false);
  state.endPointer(99); state.endPointer(1); assert.equal(state.isPointerActive(), true); assert.equal(state.take("profiles"), false);
  state.defer("diagnostics"); state.endPointer(2); assert.equal(state.isPointerActive(), false);
  assert.equal(state.take("diagnostics"), true); assert.equal(state.take("diagnostics"), false);
});

test("cancel, navigation, editor/shutdown blocking and explicit render cannot replay a stale deferred view", () => {
  const state = createState(); state.beginPointer(4); state.defer("profiles"); state.cancelPointers();
  assert.equal(state.take("profiles"), true);
  state.defer("profiles"); assert.equal(state.take("proxies"), false); assert.equal(state.take("profiles"), false);
  state.defer("profiles"); assert.equal(state.take("profiles", true), false); assert.equal(state.take("profiles"), false);
  state.beginPointer(5); state.defer("profiles"); state.clearDeferred(); state.endPointer(5);
  assert.equal(state.take("profiles"), false);
  for (const id of [undefined, null, -1, 1.5, "1", NaN]) state.beginPointer(id);
  assert.equal(state.isPointerActive(), false); state.defer(undefined); state.defer(""); assert.equal(state.take("profiles"), false);
});
