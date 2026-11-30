import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { deflateSync } from "node:zlib";
import { assertNativeViewportCapture } from "./helpers/native-viewport-capture.mjs";
import { decodeControlledPng, decodeControlledScreenshot, pngCrc32 } from "./helpers/controlled-png.mjs";

function image(width, height) {
  const chunk = (type, data) => {
    const size = Buffer.alloc(4), name = Buffer.from(type), crc = Buffer.alloc(4);
    size.writeUInt32BE(data.length); crc.writeUInt32BE(pngCrc32(Buffer.concat([name, data])));
    return Buffer.concat([size, name, data, crc]);
  };
  const header = Buffer.alloc(13); header.writeUInt32BE(width); header.writeUInt32BE(height, 4); header[8] = 8; header[9] = 6;
  const rows = Buffer.alloc((1 + width * 4) * height, 255);
  for (let y = 0; y < height; y++) rows[y * (1 + width * 4)] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}
const metrics = (width, height) => ({ cssVisualViewport: { clientWidth: width, clientHeight: height, scale: 1, zoom: 1 } });

test("viewport capture compares exact native current bounds at integer and fractional DPR", () => {
  const png = assertNativeViewportCapture(image(4, 6), metrics(2, 3), metrics(2, 3), 2);
  assert.deepEqual([png.width, png.height, ...png.pixels.slice(0, 4)], [4, 6, 255, 255, 255, 255]);
  assert.equal(assertNativeViewportCapture(image(3, 3), metrics(2, 2), metrics(2, 2), 1.5).width, 3);
});

test("stable stale569px image cannot pass a current624px viewport", () => {
  assert.throws(() => assertNativeViewportCapture(image(1, 569), metrics(1, 624), metrics(1, 624), 1), /PNG height differ/u);
});

test("a viewport transition is unverified rather than accepted as either geometry", () => {
  for (const height of [569, 624]) assert.throws(() => assertNativeViewportCapture(image(1, height), metrics(1, 569), metrics(1, 624), 1), /viewport changed during capture/u);
});

test("unavailable native metrics and invalid DPR reject before passing a frame", () => {
  for (const value of [undefined, {}, metrics(0, 1), metrics(NaN, 1), metrics(1, Infinity)]) {
    assert.throws(() => assertNativeViewportCapture(image(1, 1), value, value, 1), /metrics are unavailable/u);
  }
  for (const scale of [0, NaN, Infinity]) assert.throws(() => assertNativeViewportCapture(image(1, 1), metrics(1, 1), metrics(1, 1), scale));
});

test("screenshot decoding retains independent pixel checks and separate tiny-sample bounds", () => {
  const wide = image(17, 1);
  assert.throws(() => decodeControlledPng(wide));
  const png = decodeControlledScreenshot(wide); assert.equal(png.width, 17); assert.ok(png.pixels.every(value => value === 255));
  assert.throws(() => decodeControlledScreenshot(image(4097, 1)));
  const corrupt = Buffer.from(wide); corrupt[corrupt.length - 1] ^= 1;
  assert.throws(() => decodeControlledScreenshot(corrupt), /checksum/u);
});
