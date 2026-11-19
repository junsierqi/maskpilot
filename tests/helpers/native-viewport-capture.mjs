import assert from "node:assert/strict";
import { decodeControlledScreenshot } from "./controlled-png.mjs";

/** A load-time page report is not the native viewport at a later capture. */
export function assertNativeViewportCapture(bytes, before, after, deviceScaleFactor) {
  const bounds = value => {
    const viewport = value?.cssVisualViewport;
    assert.ok(viewport && [viewport.clientWidth, viewport.clientHeight].every(size => Number.isFinite(size) && size > 0), "Native viewport metrics are unavailable");
    return { width: viewport.clientWidth, height: viewport.clientHeight, scale: viewport.scale, zoom: viewport.zoom };
  };
  assert.ok(Number.isFinite(deviceScaleFactor) && deviceScaleFactor > 0);
  const first = bounds(before), last = bounds(after);
  assert.deepEqual(last, first, "Native viewport changed during capture; this frame is unverified");
  const png = decodeControlledScreenshot(bytes);
  assert.equal(png.width, Math.round(first.width * deviceScaleFactor), "Stable native viewport and PNG width differ");
  assert.equal(png.height, Math.round(first.height * deviceScaleFactor), "Stable native viewport and PNG height differ");
  return png;
}
