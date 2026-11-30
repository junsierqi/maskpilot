import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";

function createState() {
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(readFileSync("src/desktop-ui/artifact/profile-action-state.js", "utf8"), context);
  return context.window.MaskPilotProfileActionState.createProfileActionState();
}

test("Profile action state captures targets, excludes overlaps and preserves independent outcomes", () => {
  const state = createState();
  const targets = [{ id: "first", name: "First", eligible: true }, { id: "blocked", eligible: false }, { id: "last", eligible: true }];
  const token = state.begin("profile.batchStart", targets);
  targets[0].id = "new-selection";
  assert.equal(state.begin("profile.stop", [{ id: "other", eligible: true }]), undefined);
  assert.equal(state.isPending("first"), true);
  assert.equal(state.isPending("new-selection"), false);
  assert.equal(state.start(token, "blocked"), false);
  assert.equal(state.start(token, "first"), true);
  assert.equal(state.settle(token, "first", "failed"), true);
  assert.throws(() => state.finish(token), /unsettled/);
  assert.equal(state.start(token, "last"), true);
  assert.equal(state.settle(token, "last", "succeeded"), true);
  assert.equal(state.finish(token), true);
  assert.equal(state.isPending(), false);
  assert.deepEqual(Array.from(state.view().items, item => item.status), ["failed", "skipped", "succeeded"]);
  const view = state.view();
  view.items[0].status = "succeeded";
  assert.equal(state.view().items[0].status, "failed");
});

test("Profile action state rejects stale settlement and distinguishes uncertain requests", () => {
  const state = createState();
  assert.equal(state.begin("profile.start", []), undefined);
  assert.throws(() => state.begin("profile.start", [{ id: "one" }, { id: "one" }]), /distinct/);
  const first = state.begin("profile.start", [{ id: "one", eligible: true }]);
  assert.equal(state.start({ sequence: first.sequence }, "one"), false);
  assert.equal(state.start(first, "one"), true);
  assert.throws(() => state.settle(first, "one", "arbitrary"), /invalid/);
  assert.equal(state.settle(first, "one", "uncertain"), true);
  assert.equal(state.settle(first, "one", "succeeded"), false);
  assert.equal(state.finish(first), true);
  const second = state.begin("profile.stop", [{ id: "two", eligible: true }]);
  assert.equal(state.settle(first, "two", "failed"), false);
  assert.equal(state.finish(first), false);
  assert.equal(state.view().sequence, second.sequence);
  assert.equal(state.start(second, "two"), true);
  assert.equal(state.settle(second, "two", "succeeded"), true);
  assert.equal(state.finish(second), true);
});
