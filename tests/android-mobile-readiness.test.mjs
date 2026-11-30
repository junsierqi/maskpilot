import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { register } from "tsx/esm/api";
register();
const { assertChromiumMobileReady } = await import("../src/runtime-adapter/chromium-mobile.ts");
const expected = { mobile: { mode: "android", model: "Fixture device", orientation: "portrait", maxTouchPoints: 5 }, display: { width: 390, height: 844, deviceScaleFactor: 2.625 } };
// Independently captured native graph8 no-meta geometry, used as fixture data only.
const observed = { maxTouchPoints: 5, coarse: true, fine: false, anyCoarse: true, anyFine: false, hover: false, anyHover: false,
  deviceWidth: true, deviceHeight: true, deviceScaleFactor: 2.625, screen: { width: 390, height: 844 },
  orientation: { type: "portrait-primary", angle: 0 }, layout: { width: 980, height: 2120 },
  visual: { width: 979.8095092773438, height: 2120.369140625, scale: 0.3981337547302246 } };
function fixture({ value = structuredClone(observed), contracts = ["android-mobile/v3"], state = { valid: true, configured: true }, exception = false, failMethod, world = 7, modelReply = { model: expected.mobile.model } } = {}) {
  const calls = [];
  return { calls, async send(method, params) {
    calls.push({ method, params });
    if (method === failMethod) throw new Error("controlled protocol unavailable");
    switch (method) {
      case "Browser.getMaskPilotCapabilities": return { contracts };
      case "Browser.getMaskPilotMobileState": return state;
      case "Inspector.enable": return {};
      case "Page.getFrameTree": return { frameTree: { frame: { id: "fixture-root" } } };
      case "Page.createIsolatedWorld": assert.deepEqual(params, { frameId: "fixture-root", worldName: "maskpilot-read-only-query" }); return { executionContextId: world };
      case "Page.getMaskPilotMobileModel": return modelReply;
      case "Runtime.evaluate":
        assert.equal(params.contextId, 7); assert.equal(params.returnByValue, true); assert.equal(params.silent, true);
        assert.equal(params.timeout, 1500); assert.equal(params.allowUnsafeEvalBlockedByCSP, false);
        assert.doesNotMatch(params.expression, /defineProperty|Emulation\.|dispatchEvent/u);
        return exception ? { exceptionDetails: {} } : { result: { value } };
      default: assert.fail(`Unexpected native mutation or command: ${method}`);
    }
  } };
}
const failure = reason => error => error.code === `MP_RUNTIME_MOBILE_${reason.toUpperCase()}` && error.requirementId === "mobile.android";

test("mobile readiness requires actual isolated native observations beyond a compiled/parser receipt", async () => {
  const connection = fixture(); await assertChromiumMobileReady(connection, expected);
  assert.deepEqual(connection.calls.map(row => row.method), ["Browser.getMaskPilotCapabilities", "Browser.getMaskPilotMobileState", "Inspector.enable", "Page.getFrameTree", "Page.createIsolatedWorld", "Page.getMaskPilotMobileModel", "Runtime.evaluate"]);
  await assert.rejects(assertChromiumMobileReady(fixture({ state: { valid: false, configured: false } }), expected), failure("mismatch"));
  await assert.rejects(assertChromiumMobileReady(fixture({ state: { valid: true, configured: false } }), expected), failure("mismatch"));
  await assert.rejects(assertChromiumMobileReady(fixture({ contracts: ["android-mobile/v1"] }), expected), failure("unsupported"));
  await assert.rejects(assertChromiumMobileReady(fixture({ contracts: ["android-mobile/v2"] }), expected), failure("unsupported"));
  await assert.rejects(assertChromiumMobileReady(fixture({ modelReply: { model: "Different native model" } }), expected), failure("mismatch"));
  for (const contracts of [null, "android-mobile/v3", ["arbitrary contract"], Array(33).fill("android-mobile/v3")]) {
    await assert.rejects(assertChromiumMobileReady(fixture({ contracts }), expected), failure("unavailable"));
  }
});

test("mobile readiness preserves native scale precision without accepting a raster pixel or capability mismatch", async () => {
  const meta = structuredClone(observed); meta.layout = { width: 390, height: 844 }; meta.visual = { width: 390.0952453613281, height: 844.1904907226562, scale: 1 };
  await assertChromiumMobileReady(fixture({ value: meta }), expected);
  const landscape = structuredClone(meta); landscape.screen = { width: 844, height: 390 }; landscape.orientation = { type: "landscape-primary", angle: 90 };
  landscape.layout = { width: 844, height: 390 }; landscape.visual = { width: meta.visual.height, height: meta.visual.width, scale: 1 };
  await assertChromiumMobileReady(fixture({ value: landscape }), { mobile: { ...expected.mobile, orientation: "landscape" }, display: { width: 844, height: 390, deviceScaleFactor: 2.625 } });
  const changes = [value => value.maxTouchPoints = 0, value => value.maxTouchPoints = 16, value => value.coarse = false,
    value => value.fine = true, value => value.anyCoarse = false, value => value.anyFine = true,
    value => value.hover = true, value => value.anyHover = true, value => value.deviceWidth = false, value => value.deviceHeight = false,
    value => value.deviceScaleFactor = 1, value => value.screen.width++, value => value.screen.height++,
    value => value.orientation.type = "landscape-primary", value => value.orientation.angle = 90,
    value => value.visual.width += 1 / (value.visual.scale * value.deviceScaleFactor),
    value => value.visual.height += 1 / (value.visual.scale * value.deviceScaleFactor)];
  for (const change of changes) { const value = structuredClone(observed); change(value); await assert.rejects(assertChromiumMobileReady(fixture({ value }), expected), failure("mismatch")); }
  const narrow = structuredClone(observed); narrow.deviceScaleFactor = 1; narrow.screen = { width: 1, height: 10000000 };
  narrow.visual = { width: 2, height: 10000000, scale: 1 };
  await assert.rejects(assertChromiumMobileReady(fixture({ value: narrow }), { mobile: expected.mobile, display: { width: 1, height: 10000000, deviceScaleFactor: 1 } }), failure("mismatch"), "A tall viewport must not hide a whole horizontal raster pixel mismatch");
});

test("mobile readiness refuses incomplete and unavailable evidence without a main-world or configured-value fallback", async () => {
  for (const value of [null, [], {}, { ...observed, visual: null }, { ...observed, orientation: {} },
    { ...observed, anyCoarse: undefined }, { ...observed, maxTouchPoints: 1.5 }, { ...observed, deviceScaleFactor: Infinity },
    { ...observed, visual: { width: 0, height: 844, scale: 1 } }]) {
    await assert.rejects(assertChromiumMobileReady(fixture({ value }), expected), failure("unavailable"));
  }
  for (const failMethod of ["Browser.getMaskPilotCapabilities", "Browser.getMaskPilotMobileState", "Inspector.enable", "Page.getFrameTree", "Page.createIsolatedWorld", "Page.getMaskPilotMobileModel", "Runtime.evaluate"]) {
    await assert.rejects(assertChromiumMobileReady(fixture({ failMethod }), expected), failure("unavailable"));
  }
  for (const modelReply of [null, [], {}, { model: null }, { model: 7 }, { model: {} }]) await assert.rejects(assertChromiumMobileReady(fixture({ modelReply }), expected), failure("unavailable"));
  await assert.rejects(assertChromiumMobileReady(fixture({ state: {} }), expected), failure("unavailable"));
  await assert.rejects(assertChromiumMobileReady(fixture({ exception: true }), expected), failure("unavailable"));
  await assert.rejects(assertChromiumMobileReady(fixture({ world: 0 }), expected), failure("unavailable"));
});
