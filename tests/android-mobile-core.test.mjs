import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { register } from "tsx/esm/api";

register();
const core = await import("../src/fingerprint-core/index.ts");
const bridge = await import("../src/browser-bridge/index.ts");
const carriers = await import("../src/browser-carriers/chromium-runtime-config.ts");

const androidSchema = () => ({
  mobile: { mode: "android", model: "Android acceptance device", orientation: "portrait", maxTouchPoints: 5 },
  browser: {
    majorVersion: 149,
    userAgent: "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36",
    clientHintsPlatform: "Android", clientHintsMobile: true
  },
  hardware: { platform: "Linux armv8l" },
  display: { width: 390, height: 844, deviceScaleFactor: 2.625 }
});
const create = (schema = androidSchema()) => core.createFingerprint({ id: "android-contract", name: "Android contract", schema });
const invalid = error => error instanceof core.FingerprintValidationError && error.issues.some(issue => issue.path.startsWith("schema."));
const plan = fingerprint => bridge.createExecutionPlan({ profileId: "mobile-profile", fingerprint,
  runtimeSettings: { id: "settings", target: "chromium", headless: true } });

test("mobile native defaults restore only an absent historical group without mutating stored data", () => {
  const initial = core.createFingerprint({ id: "old-desktop", name: "Old desktop" });
  assert.deepEqual(initial.schema.mobile, { mode: "native" });
  assert.equal(Object.hasOwn(core.resolveClientHints(initial.schema), "model"), false);
  const stored = structuredClone(core.serializeFingerprint(initial)); delete stored.schema.mobile;
  const before = JSON.stringify(stored), restored = core.deserializeFingerprint(stored);
  assert.deepEqual(restored.schema.mobile, { mode: "native" }); assert.equal(JSON.stringify(stored), before);
  assert.equal(core.restoreFingerprint(restored), restored);
  for (const mobile of [null, [], false, 42, "android", {}, { mode: "unknown" }, { mode: "android", model: "Incomplete" }]) {
    const record = structuredClone(stored); record.schema.mobile = mobile;
    const bytes = JSON.stringify(record), read = core.deserializeFingerprint(record);
    assert.deepEqual(read.schema.mobile, mobile); assert.equal(JSON.stringify(record), bytes);
    assert.ok(core.validateFingerprint(read).some(issue => issue.path.startsWith("schema.mobile")));
    const repaired = core.updateFingerprint(read, { schema: { mobile: { mode: "native" } } });
    assert.deepEqual(repaired.schema.mobile, { mode: "native" });
  }
});

test("active Android model, orientation and touch intent supports explicit phone and tablet declarations", () => {
  const phone = create(); assert.equal(core.resolveClientHints(phone.schema).model, phone.schema.mobile.model);
  assert.equal(core.resolveClientHints(phone.schema).mobile, true);
  const tabletSchema = androidSchema(); tabletSchema.browser.clientHintsMobile = false;
  tabletSchema.browser.userAgent = tabletSchema.browser.userAgent.replace(" Mobile Safari", " Safari");
  const tablet = create(tabletSchema); assert.equal(core.resolveClientHints(tablet.schema).mobile, false);
  for (const maxTouchPoints of [1, 16]) assert.equal(create({ ...androidSchema(), mobile: { ...androidSchema().mobile, maxTouchPoints } }).schema.mobile.maxTouchPoints, maxTouchPoints);
  for (const model of ["A", "A".repeat(128), 'Device "Q" \\ model']) assert.equal(create({ ...androidSchema(), mobile: { ...androidSchema().mobile, model } }).schema.mobile.model, model);
  for (const orientation of ["portrait", "landscape"]) {
    const square = androidSchema(); square.display.width = square.display.height = 512; square.mobile.orientation = orientation;
    assert.equal(create(square).schema.mobile.orientation, orientation);
  }
  const landscape = androidSchema(); landscape.mobile.orientation = "landscape";
  landscape.display.width = 844; landscape.display.height = 390;
  assert.equal(create(landscape).schema.mobile.orientation, "landscape");
});

test("mobile schema rejects malformed fields and precise numeric and model boundaries without coercion", () => {
  const original = create(), before = JSON.stringify(original);
  const values = [null, [], false, 42, "android", { mode: "unknown" }, { mode: "native", model: "Device" },
    { mode: "native", orientation: "portrait" }, { mode: "native", maxTouchPoints: 1 }, { unexpected: true },
    ...[0, -1, 17, 1.5, "5", true, null, NaN, Infinity, Number.MAX_SAFE_INTEGER].map(maxTouchPoints => ({ maxTouchPoints })),
    ...["", "   ", "A".repeat(129), "Device\nName", "Device\0Name", "Device\u007f", "\u4e2d", "\ud800", null, 7, [], {}].map(model => ({ model })),
    ...["north", "PORTRAIT", null, 1, [], {}].map(orientation => ({ orientation }))];
  for (const mobile of values) {
    const snapshot = JSON.stringify(mobile);
    assert.throws(() => core.updateFingerprint(original, { schema: { mobile } }), invalid);
    assert.equal(JSON.stringify(mobile), snapshot); assert.equal(JSON.stringify(original), before);
  }
  assert.throws(() => create({ ...androidSchema(), mobile: { mode: "android" } }), invalid);
  const unsafe = { toString() { throw new Error("Must not coerce a model"); } };
  assert.throws(() => core.updateFingerprint(original, { schema: { mobile: { model: unsafe } } }), invalid);
});

test("active Android coherence rejects contradictory identity and orientation while preserving other modes", () => {
  const original = create(), before = JSON.stringify(original);
  for (const schema of [
    { browser: { clientHintsPlatform: "Windows" } }, { hardware: { platform: "Win32" } },
    { browser: { majorVersion: 148 } }, { browser: { clientHintsMobile: false } },
    { browser: { userAgent: "Mozilla/5.0 Chrome/149.0.0.0 Mobile" } },
    { browser: { userAgent: "Androidish Chrome/149.0.0.0 Mobile" } },
    { browser: { userAgent: "Android Chrome/149 Mobile" } },
    { browser: { userAgent: "Android Chrome/149.0.0.0 Chromium/149.0.0.0 Mobile" } },
    { mobile: { orientation: "landscape" } }, { display: { width: 844, height: 390 } }
  ]) assert.throws(() => core.updateFingerprint(original, { schema }), invalid);
  assert.equal(JSON.stringify(original), before);
  const identityOnly = androidSchema(); delete identityOnly.mobile;
  const earlier = create(identityOnly);
  assert.deepEqual(earlier.schema.mobile, { mode: "native" });
  assert.equal(Object.hasOwn(core.resolveClientHints(earlier.schema), "model"), false);
});

test("sparse mobile edits, native reset and copied schema preserve unrelated data and validation rollback", () => {
  const schema = androidSchema(); schema.browser.auditMarker = "retained"; schema.hardware.maxTouchPoints = "opaque";
  const original = create(schema), snapshot = structuredClone(original);
  const landscape = core.updateFingerprint(original, { schema: { mobile: { orientation: "landscape" }, display: { width: 844, height: 390 } } });
  assert.equal(landscape.schema.mobile.model, original.schema.mobile.model);
  assert.equal(landscape.schema.mobile.maxTouchPoints, 5); assert.deepEqual(original, snapshot);
  const reset = core.updateFingerprint(landscape, { schema: { mobile: { mode: "native" } } });
  assert.deepEqual(reset.schema.mobile, { mode: "native" });
  for (const group of Object.keys(landscape.schema).filter(key => key !== "mobile")) assert.deepEqual(reset.schema[group], landscape.schema[group]);
  const copied = core.createFingerprint({ id: "copy", name: "Copy", templateId: "source-template", schema: landscape.schema,
    schemaPatch: { mobile: { mode: "native" } } });
  assert.deepEqual(copied.schema.mobile, { mode: "native" }); assert.equal(copied.templateId, "source-template");
  assert.equal(copied.schema.browser.auditMarker, "retained"); assert.equal(copied.schema.hardware.maxTouchPoints, "opaque");
  assert.equal(Object.hasOwn(core.resolveClientHints(copied.schema), "model"), false);
  const corrupt = structuredClone(core.serializeFingerprint(original)); corrupt.schema.mobile.unrecognized = "preserved until repair";
  const inspected = core.deserializeFingerprint(corrupt); assert.ok(core.validateFingerprint(inspected).some(issue => issue.path.startsWith("schema.mobile")));
  assert.deepEqual(core.updateFingerprint(inspected, { schema: { mobile: { mode: "native" } } }).schema.mobile, { mode: "native" });
});

test("opaque old model and touch data never activate mobile execution while explicit Android maps its owned native requirement", () => {
  const identityOnly = androidSchema(); delete identityOnly.mobile;
  identityOnly.browser.model = "opaque model"; identityOnly.browser.clientHintsModel = "opaque hint";
  identityOnly.hardware.maxTouchPoints = 9; identityOnly.display.mobile = true;
  const previous = create(identityOnly), hints = core.resolveClientHints(previous.schema);
  assert.deepEqual(previous.schema.mobile, { mode: "native" }); assert.equal(Object.hasOwn(hints, "model"), false);
  const metadata = core.fingerprintSchemaMetadataFields(previous.schema);
  for (const key of ["schema.browser.model", "schema.browser.clientHintsModel", "schema.hardware.maxTouchPoints", "schema.display.mobile"]) assert.ok(metadata.includes(key));
  const wire = carriers.buildChromiumRuntimeConfiguration(plan(previous));
  assert.equal(Object.hasOwn(wire.fingerprint, "mobile"), false); assert.equal(Object.hasOwn(wire.fingerprint.clientHints, "model"), false);
  const active = plan(create());
  assert.deepEqual(active.requirements.find(row => row.id === "mobile.android").expectedValue, androidSchema().mobile);
  assert.equal(active.requirements.find(row => row.id === "mobile.android").owner, "Fingerprint Core");
  assert.equal(active.requirements.find(row => row.id === "mobile.android").bridgeGroup, "Capability Bridge");
  assert.equal(active.requirements.find(row => row.id === "mobile.mode").expectedValue, "android");
  assert.equal(plan(previous).requirements.some(row => row.id === "mobile.android"), false);
});

test("qualified Android catalog generates stable scoped simulation defaults and preserves explicit owner controls", () => {
  assert.equal(core.MAX_MOBILE_TOUCH_POINTS, 16);
  assert.ok(core.fingerprintFieldDefinitions.some(field => field.key === "mobile" && field.migrationStrategy && field.coherenceRules.length));
  assert.deepEqual(core.fingerprintSchemaMetadataFields(create().schema), []);
  const entry = core.findDeviceProfileCatalogEntry("future_android_chrome");
  assert.equal(entry.availability, "available");
  assert.match(entry.label, /desktop simulation/u);
  assert.equal(entry.deviceFamily, "android"); assert.deepEqual(entry.gates, []);
  const input = { id: "generated-mobile", name: "Generated mobile", profileId: "profile", catalogEntryId: entry.id };
  const generated = core.generateFingerprintFromDeviceProfile(input);
  assert.deepEqual(generated.schema.mobile, { mode: "android", model: "MaskPilot Android", orientation: "portrait", maxTouchPoints: 5 });
  assert.deepEqual(generated.schema.display, { width: 390, height: 844, deviceScaleFactor: 2.625 });
  assert.equal(generated.schema.browser.majorVersion, core.createFingerprint({ id: "desktop-default-control", name: "Desktop default control" }).schema.browser.majorVersion);
  assert.equal(generated.schema.browser.clientHintsPlatform, "Android");
  assert.equal(generated.schema.hardware.platform, "Linux armv8l");
  assert.equal(core.resolveClientHints(generated.schema).architecture, "arm");
  assert.equal(core.resolveClientHints(generated.schema).bitness, "64");
  assert.equal(core.resolveClientHints(generated.schema).mobile, true);
  assert.equal(generated.templateId, entry.id);
  assert.deepEqual(core.generateFingerprintFromDeviceProfile(input).schema, generated.schema);
  const tablet = core.generateFingerprintFromDeviceProfile({ ...input, schema: {
    mobile: { model: "Configured tablet", orientation: "landscape", maxTouchPoints: 16 },
    display: { width: 844, height: 390, deviceScaleFactor: 1.25 },
    browser: { clientHintsMobile: false, userAgent: generated.schema.browser.userAgent.replace(" Mobile", "") }
  } });
  assert.equal(tablet.schema.mobile.model, "Configured tablet");
  assert.equal(tablet.schema.mobile.maxTouchPoints, 16); assert.equal(tablet.schema.browser.clientHintsMobile, false);
  assert.deepEqual(core.generateFingerprintFromDeviceProfile({ ...input, schema: { mobile: { mode: "native" } } }).schema.mobile, { mode: "native" });
  for (const schema of [{ mobile: { model: "" } }, { mobile: { orientation: "landscape" } }, { mobile: { maxTouchPoints: 17 } }]) {
    assert.throws(() => core.generateFingerprintFromDeviceProfile({ ...input, schema }), invalid);
  }
  assert.equal(core.availableDeviceProfileCatalogEntries().filter(row => row.deviceFamily === "desktop").length, 3);
  for (const row of core.availableDeviceProfileCatalogEntries().filter(row => row.deviceFamily === "desktop")) assert.deepEqual(row.schema.mobile, { mode: "native" });
  assert.equal(core.findDeviceProfileCatalogEntry("future_ios_webkit").availability, "future");
  for (const catalogEntryId of ["future_ios_webkit", "missing-catalog-entry"]) {
    assert.throws(() => core.generateFingerprintFromDeviceProfile({ ...input, catalogEntryId }),
      error => error instanceof core.FingerprintValidationError && error.issues.some(issue => issue.path === "catalogEntryId"));
  }
});
