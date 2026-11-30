import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { graphicsContextSnapshot, graphicsSnapshotIssues } from "../scripts/chromium/graphics-observation.mjs";

test("unavailable graphics capabilities stay explicit and cannot pass configured identity", async () => {
  const observed = await runInNewContext(`(${graphicsContextSnapshot.toString()})()`);
  assert.equal(observed.canvas.apiAvailable, false);
  assert.equal(observed.webgl.apiAvailable, false);
  assert.equal(observed.webgl2.apiAvailable, false);
  assert.equal(observed.webgl.vendor, undefined);
  assert.equal(graphicsSnapshotIssues(observed, { vendor: "configured", renderer: "configured" }).length, 3);
  const throwing = await runInNewContext(`(${graphicsContextSnapshot.toString()})()`, { OffscreenCanvas: class { getContext() { throw new Error("Unavailable native context"); } } });
  assert.equal(throwing.canvas.apiAvailable, false);
  assert.equal(throwing.webgl.apiAvailable, false);
});

test("graphics comparisons preserve extension errors native masked strings and context loss", () => {
  const gl = { apiAvailable: true, debugAvailable: true, vendor: "configured", renderer: "renderer", maskedVendor: "WebKit", maskedRenderer: "WebKit WebGL",
    beforeVendor: null, beforeRenderer: null, beforeVendorError: 1280, beforeRendererError: 1280, invalid: null, invalidError: 1280, lost: { isLost: true, value: null } };
  const canvas = { apiAvailable: true, kind: "OffscreenCanvas", first: [1, 0, 0, 255], second: [1, 0, 0, 255], after: [1, 0, 0, 255],
    decoded: { pixels: [1, 0, 0, 255] }, encodedHash: 123, repeatedEncodedHash: 123 };
  const expected = { vendor: "configured", renderer: "renderer", rgba: canvas.first };
  const snapshot = { webgl: gl, webgl2: gl, canvas };
  assert.deepEqual(graphicsSnapshotIssues(snapshot, expected), []);
  for (const difference of [{ vendor: "native" }, { maskedVendor: "configured" }, { beforeVendor: "configured", beforeVendorError: 0 }, { invalidError: 0 }, { lost: { isLost: true, value: "configured" } }]) {
    assert.equal(graphicsSnapshotIssues({ ...snapshot, webgl: { ...gl, ...difference } }, expected).length, 1);
  }
  assert.equal(graphicsSnapshotIssues({ ...snapshot, canvas: { ...canvas, second: [0, 0, 0, 255] } }, expected).length, 1);
  assert.equal(graphicsSnapshotIssues({ ...snapshot, canvas: { ...canvas, decoded: { pixels: [0, 0, 0, 255] } } }, expected).length, 1, "Matching hashes cannot hide wrong PNG pixels");
  assert.equal(graphicsSnapshotIssues({ ...snapshot, canvas: { ...canvas, decoded: { unavailable: "Malformed image" } } }, expected).length, 1);
  assert.equal(graphicsSnapshotIssues({ ...snapshot, canvas: { ...canvas, kind: "HTMLCanvasElement", dataUrlDecoded: { pixels: [0, 0, 1, 255] } } }, expected).length, 1);
  assert.equal(graphicsSnapshotIssues({ ...snapshot, webgl2: { apiAvailable: true, debugAvailable: false, reason: "Unavailable" } }, expected).length, 1);
});
