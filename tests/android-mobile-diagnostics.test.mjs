import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { register } from "tsx/esm/api";
register();
const { createFingerprint } = await import("../src/fingerprint-core/index.ts");
const { createExecutionPlan } = await import("../src/browser-bridge/index.ts");
const { observationsFromBrowserSnapshot } = await import("../src/diagnostics-center/browser-evidence.ts");
const schema = { mobile: { mode: "android", model: "Diagnostic device", orientation: "portrait", maxTouchPoints: 5 },
  display: { width: 390, height: 844, deviceScaleFactor: 2.625 }, hardware: { platform: "Linux armv8l" },
  browser: { majorVersion: 149, userAgent: "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36", clientHintsPlatform: "Android", clientHintsMobile: true } };
const planFor = schema => createExecutionPlan({ profileId: "mobile-diagnostics", fingerprint: createFingerprint({ id: "mobile-fp", name: "Mobile", schema }), runtimeSettings: { id: "settings", target: "chromium", headless: true } });
const plan = planFor(schema);
const actual = { maxTouchPoints: 5, coarse: true, fine: false, anyCoarse: true, anyFine: false, hover: false, anyHover: false,
  deviceWidth: true, deviceHeight: true, deviceScaleFactor: 2.625, screen: { width: 390, height: 844 }, orientation: { type: "portrait-primary", angle: 0 },
  layout: { width: 980, height: 2120 }, visual: { width: 979.8095092773438, height: 2120.369140625, scale: 0.3981337547302246 } };
function snapshot() { return { profileId: plan.profileId, sessionId: "actual-runtime", planId: "immutable-earlier-plan", collectedAt: new Date().toISOString(), world: "isolated-reader",
  values: { mobileState: { valid: true, configured: true }, mobile: structuredClone(actual), clientHints: structuredClone(plan.requirements.find(row => row.id === "identity.clientHintsMetadata").expectedValue), clientHintsModelPolicy: true }, unavailable: {} }; }
const row = (input, id = "mobile.android", current = plan) => observationsFromBrowserSnapshot(current, input).find(value => value.requirementId === id);

test("mobile diagnostics compares protected actual fields and retains raw fractional geometry", () => {
  const input = snapshot(), result = row(input);
  assert.equal(result.status, "passed"); assert.equal(row(input, "identity.clientHintsMetadata").status, "passed");
  assert.equal(result.actualValue.browser.visual.width, 979.8095092773438);
  assert.deepEqual(result.actualValue.browser, actual);
  assert.equal(row(input, "display.viewport").status, "unverified", "No viewport observation was fabricated from intent");
  input.values.viewport = { innerWidth: 980, innerHeight: 2120, outerWidth: 390, outerHeight: 844, deviceScaleFactor: 2.625 };
  assert.equal(row(input, "display.viewport").status, "partial", "The established desktop/window observation stays partial");
});

test("mobile diagnostics exposes current intent changes against an immutable running launch", () => {
  const input = snapshot(), reset = planFor({ ...schema, mobile: { mode: "native" } });
  assert.equal(row(input, "mobile.mode", reset).status, "failed"); assert.equal(row(input, "mobile.mode", reset).actualValue, "android");
  const changed = planFor({ ...schema, mobile: { ...schema.mobile, model: "New saved device" } });
  assert.equal(row(input, "mobile.android", changed).status, "failed"); assert.equal(row(input, "identity.clientHintsMetadata", changed).status, "failed");
  assert.equal(row(input, "mobile.mode", changed).status, "passed");
  input.values.mobileState.configured = false;
  assert.equal(row(input, "mobile.mode", reset).status, "partial");
  assert.equal(row(input).status, "failed");
});

test("mobile diagnostics never turns policy, missing, foreign or main-world values into native proof", () => {
  for (const mutate of [value => delete value.values.mobileState, value => value.values.mobileState = { valid: false, configured: false },
    value => value.values.mobileState = { valid: true, configured: "true" }, value => delete value.values.mobile,
    value => value.values.mobile.visual = null, value => value.values.clientHintsModelPolicy = false, value => delete value.values.clientHints,
    value => value.world = "main-world", value => delete value.world, value => value.profileId = "foreign"]) {
    const input = snapshot(); mutate(input); assert.equal(row(input).status, "unverified");
  }
  const denied = snapshot(); denied.values.clientHintsModelPolicy = false;
  assert.equal(row(denied, "identity.clientHintsMetadata").status, "unverified");
  const missing = snapshot(); delete missing.values.clientHints.model;
  assert.equal(row(missing).status, "unverified"); assert.equal(row(missing, "identity.clientHintsMetadata").status, "unverified");
  const empty = snapshot(); empty.values.clientHints.model = "";
  assert.equal(row(empty).status, "failed", "An actual empty model cannot be replaced by the configured model");
});

test("mobile diagnostics rejects independent pointer, screen, orientation and per-axis raster mismatches", () => {
  for (const mutate of [value => value.maxTouchPoints = 0, value => value.coarse = false, value => value.fine = true,
    value => value.anyCoarse = false, value => value.anyFine = true, value => value.hover = true, value => value.anyHover = true,
    value => value.deviceWidth = false, value => value.deviceHeight = false, value => value.screen.width++, value => value.screen.height++,
    value => value.orientation.angle = 90, value => value.orientation.type = "landscape-primary", value => value.deviceScaleFactor = 1,
    value => value.visual.width += 1 / (value.visual.scale * value.deviceScaleFactor), value => value.visual.height += 1 / (value.visual.scale * value.deviceScaleFactor)]) {
    const input = snapshot(); mutate(input.values.mobile); assert.equal(row(input).status, "failed");
  }
  const narrowPlan = planFor({ ...schema, display: { width: 1, height: 10000000, deviceScaleFactor: 1 } }), input = snapshot();
  input.values.mobile.deviceScaleFactor = 1; input.values.mobile.screen = { width: 1, height: 10000000 };
  input.values.mobile.visual = { width: 2, height: 10000000, scale: 1 };
  assert.equal(row(input, "mobile.android", narrowPlan).status, "failed");
});
