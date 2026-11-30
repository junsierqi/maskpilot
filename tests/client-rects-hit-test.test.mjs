import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { assertClientRectsHitTest, clientRectsPolicyValues } from "./helpers/client-rects-observation.mjs";

test("geometry oracle keeps native early viewport boundaries and strict settled positive controls", () => {
  const ready = { tag: "layout", context: "cross", phase: "settled", hitTestEvidence: {
    point: [114.5, 49], viewport: [300, 150], matched: true, hit: { tag: "DIV", id: "probe" }
  } };
  assert.doesNotThrow(() => assertClientRectsHitTest(ready));
  assert.doesNotThrow(() => assertClientRectsHitTest({ ...ready, phase: "early" }));
  const empty = { ...ready.hitTestEvidence, viewport: [0, 0], matched: false, hit: null };
  assert.doesNotThrow(() => assertClientRectsHitTest({ ...ready, phase: "early", hitTestEvidence: empty }));
  assert.throws(() => assertClientRectsHitTest({ ...ready, hitTestEvidence: empty }));
  assert.throws(() => assertClientRectsHitTest({ ...ready, hitTestEvidence: { ...ready.hitTestEvidence, matched: false, hit: null } }));
  assert.throws(() => assertClientRectsHitTest({ ...ready, hitTestEvidence: { ...ready.hitTestEvidence, hit: { tag: "BODY", id: "" } } }));
  assert.throws(() => assertClientRectsHitTest({ ...ready, phase: "early", hitTestEvidence: { ...empty, hit: { tag: "DIV", id: "probe" } } }));
  assert.throws(() => assertClientRectsHitTest({ ...ready, phase: "early", hitTestEvidence: { ...empty, matched: true } }));
});


test("parser comparison excludes only independently validated hit-test context", () => {
  const baseline = { first: { x: 37.25 }, repeat: { x: 37.25 }, internal: { deviceScaleFactor: 1 },
    contracts: { native: true }, hitTestEvidence: { viewport: [1920, 928] } };
  const next = structuredClone(baseline); next.hitTestEvidence.viewport[1] = 929;
  assert.deepEqual(clientRectsPolicyValues(next), clientRectsPolicyValues(baseline));
  for (const field of ["first", "repeat", "internal", "contracts"]) {
    const changed = structuredClone(next); changed[field].unexpected = true;
    assert.notDeepEqual(clientRectsPolicyValues(changed), clientRectsPolicyValues(baseline));
  }
  const changed = structuredClone(next); changed.first.x += 1e-10;
  assert.notDeepEqual(clientRectsPolicyValues(changed), clientRectsPolicyValues(baseline));
});
