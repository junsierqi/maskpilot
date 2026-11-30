import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { register } from "tsx/esm/api";

register();
const core = await import("../src/fingerprint-core/index.ts");
const { createExecutionPlan } = await import("../src/browser-bridge/index.ts");
const { buildChromiumRuntimeConfiguration } = await import("../src/browser-carriers/chromium-runtime-config.ts");
const { observationsFromBrowserSnapshot } = await import("../src/diagnostics-center/browser-evidence.ts");

test("Do Not Track Core policy restores missing historical data without promoting opaque metadata or coercing invalid intent", () => {
  const original = core.createFingerprint({ id: "dnt", name: "Privacy", schema: { network: { doNotTrack: "enabled" } } });
  assert.equal(original.schema.privacy.doNotTrack, "native");
  assert.ok(core.fingerprintSchemaMetadataFields(original.schema).includes("schema.network.doNotTrack"));
  const stored = core.serializeFingerprint(original);
  delete stored.schema.privacy;
  const before = JSON.stringify(stored);
  const restored = core.deserializeFingerprint(stored, "dnt");
  assert.deepEqual(restored.schema.privacy, { doNotTrack: "native" });
  assert.equal(JSON.stringify(stored), before, "Historical restoration must not mutate stored input");
  for (const doNotTrack of [null, true, false, 0, 1, "1", "0", "", "Enabled", [], {}, "unknown"]) {
    assert.throws(() => core.createFingerprint({ id: "bad", name: "Invalid", schema: { privacy: { doNotTrack } } }), error =>
      error.name === "FingerprintValidationError" && error.issues.some(issue => issue.path === "schema.privacy.doNotTrack"));
  }
  for (const privacy of [null, [], true]) {
    assert.throws(() => core.createFingerprint({ id: "bad", name: "Invalid", schema: { privacy } }), /invalid/i);
  }
  const malformed = { ...stored, schema: { ...stored.schema, privacy: { doNotTrack: null } } };
  const inspectable = core.deserializeFingerprint(malformed, "dnt");
  assert.equal(inspectable.schema.privacy.doNotTrack, null);
  assert.ok(core.validateFingerprint(inspectable).some(issue => issue.path === "schema.privacy.doNotTrack"));
  const enabled = core.updateFingerprint(restored, { schema: { privacy: { doNotTrack: "enabled" } } });
  assert.equal(restored.schema.privacy.doNotTrack, "native");
  const renamed = core.updateFingerprint(enabled, { name: "Renamed", schema: { locale: { locale: "fr-FR", languages: ["fr-FR", "fr"] } } });
  assert.equal(renamed.schema.privacy.doNotTrack, "enabled");
  const copied = core.createFingerprint({ id: "copy", name: "Copy", schema: renamed.schema, schemaPatch: { privacy: { doNotTrack: "disabled" } } });
  assert.equal(copied.schema.privacy.doNotTrack, "disabled");
  assert.equal(renamed.schema.privacy.doNotTrack, "enabled");
});

test("Do Not Track Bridge and passive native evidence distinguish explicit null, native passthrough, mismatch and missing readers", () => {
  for (const [policy, expected, kind] of [["native", undefined, "diagnostic-only"], ["enabled", "1", "patch"], ["disabled", null, "patch"]]) {
    const fingerprint = core.createFingerprint({ id: "fp", name: "Privacy", schema: { privacy: { doNotTrack: policy } } });
    const plan = createExecutionPlan({ profileId: "profile", fingerprint, runtimeSettings: { id: "settings", target: "chromium", headless: true } });
    const requirement = plan.requirements.find(row => row.id === "privacy.doNotTrack");
    assert.equal(requirement.kind, kind); assert.equal(requirement.expectedValue, expected);
    const wire = buildChromiumRuntimeConfiguration(plan).fingerprint;
    assert.deepEqual(wire.privacy, policy === "native" ? undefined : { doNotTrack: policy === "enabled" });
    const snapshot = { profileId: "profile", sessionId: "session", planId: plan.id, world: "isolated-reader", collectedAt: new Date().toISOString(), values: {}, unavailable: {} };
    const observe = overrides => observationsFromBrowserSnapshot(plan, { ...snapshot, ...overrides }).find(row => row.requirementId === requirement.id);
    const actual = expected === undefined ? null : expected;
    assert.equal(observe({ values: { doNotTrack: actual } }).status, policy === "native" ? "partial" : "passed");
    assert.equal(observe({ values: { doNotTrack: actual } }).actualValue, actual);
    assert.match(observe({ values: { doNotTrack: actual } }).message, /headers require separate active endpoint evidence/);
    if (policy !== "native") assert.equal(observe({ values: { doNotTrack: actual === null ? "1" : null } }).status, "failed");
    for (const bad of [undefined, "0", true, false, {}, []]) assert.equal(observe({ values: { doNotTrack: bad } }).status, "unverified");
    for (const world of [undefined, "main"]) assert.equal(observe({ world, values: { doNotTrack: actual } }).status, "unverified");
    assert.equal(observe({ profileId: "other", values: { doNotTrack: actual } }).status, "unverified");
    assert.equal(observe({}).status, "unverified");
    assert.throws(() => buildChromiumRuntimeConfiguration({ ...plan, requirements: plan.requirements.map(row => row.id === requirement.id ? { ...row, expectedValue: "0" } : row) }), /Do Not Track configuration is invalid/);
  }
});

test("Do Not Track editor submits only explicit policy edits and keeps original schema for copies", () => {
  const scope = { window: {} };
  vm.runInNewContext(readFileSync("src/desktop-ui/artifact/fingerprint-editor-state.js", "utf8"), scope);
  const editor = scope.window.MaskPilotFingerprintEditor;
  const schema = core.createFingerprint({ id: "fp", name: "Privacy", schema: { privacy: { doNotTrack: "enabled" } } }).schema;
  const initial = editor.project(schema);
  assert.equal(initial.doNotTrack, "enabled");
  const form = new Map(Object.entries(initial));
  assert.equal(Object.keys(editor.patch(form, initial)).length, 0);
  form.set("doNotTrack", "disabled");
  assert.equal(JSON.stringify(editor.patch(form, initial)), JSON.stringify({ privacy: { doNotTrack: "disabled" } }));
  const copy = editor.submission({ id: "copy", name: "Copy", sourceSchema: schema, initialInputs: initial, formData: form, existing: false });
  assert.equal(copy.schema.privacy.doNotTrack, "enabled");
  assert.equal(copy.schemaPatch.privacy.doNotTrack, "disabled");
  assert.equal(schema.privacy.doNotTrack, "enabled");
});
