import assert from "node:assert/strict";
import test from "node:test";
import { assertClientRectsHitTest } from "./helpers/client-rects-observation.mjs";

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
