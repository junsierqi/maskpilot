import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { configureDesktopRendering } from "../apps/desktop/src/window-policy.js";

test("desktop Windows rendering default preserves explicit native feature choices", () => {
  for (const [platform, initial, expected] of [
    ["win32", {}, { "disable-features": "CalculateNativeWinOcclusion" }],
    ["win32", { "disable-features": "OtherFeature" }, { "disable-features": "OtherFeature,CalculateNativeWinOcclusion" }],
    ["win32", { "enable-features": "OtherFeature" }, { "enable-features": "OtherFeature", "disable-features": "CalculateNativeWinOcclusion" }],
    ["win32", { "enable-features": "CalculateNativeWinOcclusion<Trial:param/value" }, { "enable-features": "CalculateNativeWinOcclusion<Trial:param/value" }],
    ["win32", { "disable-features": "OtherFeature,CalculateNativeWinOcclusion<Trial" }, { "disable-features": "OtherFeature,CalculateNativeWinOcclusion<Trial" }],
    ["win32", { "enable-features": " *CalculateNativeWinOcclusion " }, { "enable-features": " *CalculateNativeWinOcclusion " }],
    ["win32", { "disable-features": "CalculateNativeWinOcclusion:invalid" }, { "disable-features": "CalculateNativeWinOcclusion:invalid,CalculateNativeWinOcclusion" }],
    ["win32", { "enable-features": "CalculateNativeWinOcclusionOther" }, { "enable-features": "CalculateNativeWinOcclusionOther", "disable-features": "CalculateNativeWinOcclusion" }],
    ["linux", {}, {}],
    ["darwin", { "disable-features": "OtherFeature" }, { "disable-features": "OtherFeature" }]
  ]) {
    const values = { ...initial };
    configureDesktopRendering({
      getSwitchValue: name => values[name] ?? "",
      appendSwitch: (name, value) => { values[name] = value; }
    }, platform);
    assert.deepEqual(values, expected, `${platform}: ${JSON.stringify(initial)}`);
  }
});
