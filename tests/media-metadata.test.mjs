import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { register } from "tsx/esm/api";

register();
const core = await import("../src/fingerprint-core/index.ts");
const { createExecutionPlan } = await import("../src/browser-bridge/index.ts");
const carriers = await import("../src/browser-carriers/index.ts");
const { buildChromiumRuntimeConfiguration } = await import("../src/browser-carriers/chromium-runtime-config.ts");
const { assertChromiumMediaMetadataReady } = await import("../src/runtime-adapter/chromium-media-metadata.ts");
const { observationsFromBrowserSnapshot } = await import("../src/diagnostics-center/browser-evidence.ts");
const aliases = { deviceLabels: { audioinput: "Café 麦克风 🎙", videoinput: "Camera" }, voiceNames: [{ voiceURI: "Native source voice", name: "Display voice 🎵" }] };
const create = (schema = {}) => core.createFingerprint({ id: "metadata", name: "Metadata", schema });

test("media metadata validates bounded display-only rules and restores wholly absent groups without input mutation", () => {
  const base = create(); assert.deepEqual(base.schema.mediaMetadata, { deviceLabels: {}, voiceNames: [] });
  const stored = structuredClone(core.serializeFingerprint(base)); delete stored.schema.mediaMetadata; delete stored.schema.location; delete stored.schema.privacy;
  const bytes = JSON.stringify(stored), restored = core.deserializeFingerprint(stored);
  assert.deepEqual(restored.schema.mediaMetadata, base.schema.mediaMetadata); assert.equal(restored.schema.privacy.doNotTrack, "native"); assert.equal(restored.schema.location.mode, "native");
  assert.equal(JSON.stringify(stored), bytes);
  const explicitInvalid = core.deserializeFingerprint({ ...stored, schema: { ...stored.schema, mediaMetadata: null } });
  assert.equal(explicitInvalid.schema.mediaMetadata, null); assert.ok(core.validateFingerprint(explicitInvalid).some(row => row.path === "schema.mediaMetadata"));
  const invalid = [null, [], true, { deviceLabels: null, voiceNames: [] }, { deviceLabels: [], voiceNames: [] },
    { deviceLabels: { deviceId: "replacement" }, voiceNames: [] }, { deviceLabels: {}, voiceNames: {} },
    { deviceLabels: {}, voiceNames: [{ voiceURI: "source", name: "Alias", lang: "fake" }] },
    { deviceLabels: {}, voiceNames: [{ voiceURI: "source", name: "One" }, { voiceURI: "source", name: "Two" }] },
    { deviceLabels: {}, voiceNames: Array.from({ length: 33 }, (_, i) => ({ voiceURI: "voice" + i, name: "Alias" })) }];
  for (const mediaMetadata of invalid) assert.throws(() => create({ mediaMetadata }), error => error.name === "FingerprintValidationError");
  for (const value of [null, 0, false, "", " ", "\u0085", "\u0085 \u00a0", "line\nname", "bad\u0000name", "\ud800", "\udc00", "\ufdd0", "\ufdef",
    ...Array.from({ length: 17 }, (_, plane) => String.fromCodePoint(plane * 65536 + 65535)), "x".repeat(513)]) {
    assert.throws(() => create({ mediaMetadata: { deviceLabels: { audioinput: value } } }), /invalid/i);
    for (const field of ["voiceURI", "name"]) assert.throws(() => create({ mediaMetadata: { voiceNames: [{ voiceURI: "source", name: "Alias", [field]: value }] } }), /invalid/i);
  }
  assert.equal(create({ mediaMetadata: { deviceLabels: { audioinput: "x".repeat(512) } } }).schema.mediaMetadata.deviceLabels.audioinput.length, 512);
  const maximum = { deviceLabels: Object.fromEntries(["audioinput", "videoinput", "audiooutput"].map(kind => [kind, "😀".repeat(256)])), voiceNames: [{ voiceURI: "😀".repeat(128), name: "😀".repeat(128) }] };
  assert.deepEqual(create({ mediaMetadata: maximum }).schema.mediaMetadata, maximum);
  assert.throws(() => create({ mediaMetadata: { ...maximum, voiceNames: [{ voiceURI: "😀".repeat(128), name: "😀".repeat(128) + "x" }] } }), error => error.issues.some(issue => issue.path === "schema.mediaMetadata"));
  assert.throws(() => create({ media: { mediaDevices: "metadata" } }), /invalid/i);
  assert.throws(() => create({ media: { speechVoices: "custom" } }), /invalid/i);
  assert.deepEqual(create({ mediaMetadata: aliases }).schema.mediaMetadata, aliases, "Inactive aliases may be retained as explicit configuration");
});

test("media alias updates replace their explicit map/list, preserve other fields and keep opaque historical members non-executable", () => {
  const original = create({ media: { mediaDevices: "metadata", speechVoices: "custom" }, mediaMetadata: aliases });
  const next = core.updateFingerprint(original, { schema: { mediaMetadata: { deviceLabels: { audiooutput: "Speaker" } } } });
  assert.deepEqual(next.schema.mediaMetadata, { deviceLabels: { audiooutput: "Speaker" }, voiceNames: aliases.voiceNames });
  assert.deepEqual(original.schema.mediaMetadata, aliases);
  const inactive = core.updateFingerprint(next, { schema: { media: { mediaDevices: "real", speechVoices: "real" } } });
  assert.deepEqual(inactive.schema.mediaMetadata, next.schema.mediaMetadata);
  const cleared = core.updateFingerprint(inactive, { schema: { mediaMetadata: { deviceLabels: {}, voiceNames: [] } } });
  assert.deepEqual(cleared.schema.mediaMetadata, { deviceLabels: {}, voiceNames: [] });
  const old = create({ media: { deviceLabels: { audioinput: "Old opaque" }, voiceNames: [{ voiceURI: "source", name: "Old opaque" }] } });
  assert.ok(core.fingerprintSchemaMetadataFields(old.schema).includes("schema.media.deviceLabels"));
  const oldPlan = createExecutionPlan({ profileId: "profile", fingerprint: old, runtimeSettings: { id: "settings", target: "chromium" } });
  assert.equal(carriers.chromiumMediaMetadataConfiguration(oldPlan), undefined);
  const copy = core.createFingerprint({ id: "copy", name: "Copy", schema: original.schema, schemaPatch: { mediaMetadata: { voiceNames: [{ voiceURI: "Native source voice", name: "Copy voice" }] } } });
  assert.equal(copy.schema.mediaMetadata.voiceNames[0].name, "Copy voice"); assert.equal(original.schema.mediaMetadata.voiceNames[0].name, "Display voice 🎵");
});

test("Bridge maps aliases to native patch requirements and a required package contract without modifying their source", () => {
  const fingerprint = create({ media: { mediaDevices: "metadata", speechVoices: "custom" }, mediaMetadata: aliases });
  const plan = createExecutionPlan({ profileId: "profile", fingerprint, runtimeSettings: { id: "settings", target: "chromium" } });
  const before = JSON.stringify(fingerprint);
  for (const id of ["media.mediaDevices", "media.speechVoices", "media.deviceLabels", "media.voiceNames"]) assert.equal(plan.requirements.find(row => row.id === id).kind, "patch");
  assert.deepEqual(carriers.requiredChromiumRuntimeContracts(plan), ["media-metadata/v1"]);
  const wire = buildChromiumRuntimeConfiguration(plan).fingerprint.media;
  assert.equal(wire.mediaDevices, "metadata"); assert.equal(wire.speechVoices, "custom");
  assert.deepEqual(wire.deviceLabels, aliases.deviceLabels); assert.deepEqual(wire.voiceNames, aliases.voiceNames);
  assert.equal(JSON.stringify(fingerprint), before);
  assert.throws(() => carriers.chromiumMediaMetadataConfiguration({ ...plan, requirements: plan.requirements.filter(row => row.id !== "media.deviceLabels") }), /configuration is invalid/);
  assert.throws(() => carriers.chromiumMediaMetadataConfiguration({ ...plan, requirements: plan.requirements.map(row => row.id === "media.mediaDevices" ? { ...row, expectedValue: "real" } : row) }), /Inactive/);
});

test("fixture-only native support receipts reject malformed, missing and mismatched state under the actual active requirement", async () => {
  const valid = { contracts: ["media-metadata/v1"], mediaMetadataValid: true, deviceLabelKinds: 2, voiceNameAliases: 1 };
  const connection = state => ({ send: async method => { assert.equal(method, "Browser.getMaskPilotCapabilities"); return state; } });
  await assertChromiumMediaMetadataReady(connection(valid), aliases);
  for (const update of [{ contracts: [] }, { mediaMetadataValid: false }, { deviceLabelKinds: 1 }, { voiceNameAliases: 0 },
    { deviceLabelKinds: "2" }, { voiceNameAliases: 33 }, { contracts: [false] }, { mediaMetadataValid: "true" }]) {
    await assert.rejects(assertChromiumMediaMetadataReady(connection({ ...valid, ...update }), aliases), error => error.name === "RuntimeNativeConfigurationError" && error.code.startsWith("MP_RUNTIME_"));
  }
  await assert.rejects(assertChromiumMediaMetadataReady(connection({ ...valid, deviceLabelKinds: 1 }), { voiceNames: aliases.voiceNames }), error => error.requirementId === "media.voiceNames");
  await assert.rejects(assertChromiumMediaMetadataReady(connection({ ...valid, voiceNameAliases: 1 }), { deviceLabels: aliases.deviceLabels }), error => error.requirementId === "media.deviceLabels");
});

test("passive alias diagnostics compare only available native metadata and preserve missing-source and mismatch outcomes", () => {
  const fingerprint = create({ media: { mediaDevices: "metadata", speechVoices: "custom" }, mediaMetadata: aliases });
  const plan = createExecutionPlan({ profileId: "profile", fingerprint, runtimeSettings: { id: "settings", target: "chromium" } });
  const devices = [
    { kind: "audioinput", deviceId: "native-a", groupId: "native-group", label: aliases.deviceLabels.audioinput },
    { kind: "videoinput", deviceId: "native-v", groupId: "native-group", label: aliases.deviceLabels.videoinput }
  ];
  const voices = [{ voiceURI: aliases.voiceNames[0].voiceURI, name: aliases.voiceNames[0].name, lang: "en-US", default: false, localService: true }];
  const observe = (id, values, world = "isolated-reader") => observationsFromBrowserSnapshot(plan, { profileId: "profile", sessionId: "session", planId: plan.id,
    collectedAt: new Date().toISOString(), world, values, unavailable: {} }).find(row => row.requirementId === id);
  const before = JSON.stringify({ devices, voices });
  assert.equal(observe("media.deviceLabels", { mediaDevices: devices }).status, "passed");
  assert.equal(observe("media.voiceNames", { voices }).status, "passed");
  assert.equal(observe("media.mediaDevices", { mediaDevices: devices }).status, "partial");
  assert.equal(observe("media.speechVoices", { voices }).status, "partial");
  for (const mediaDevices of [[], devices.slice(0, 1), devices.map(device => ({ ...device, label: "" }))]) {
    assert.equal(observe("media.deviceLabels", { mediaDevices }).status, "partial");
  }
  assert.equal(observe("media.voiceNames", { voices: [] }).status, "partial");
  assert.equal(observe("media.deviceLabels", { mediaDevices: [...devices, { ...devices[0], deviceId: "second", label: "Wrong" }] }).status, "failed");
  assert.equal(observe("media.voiceNames", { voices: [{ ...voices[0], name: "Wrong" }] }).status, "failed");
  assert.equal(observe("media.voiceNames", { voices: [...voices, ...voices] }).status, "unverified");
  for (const [id, values] of [["media.deviceLabels", { mediaDevices: [{}] }], ["media.voiceNames", { voices: [{}] }], ["media.voiceNames", {}]]) {
    assert.equal(observe(id, values).status, "unverified");
  }
  assert.equal(observe("media.deviceLabels", { mediaDevices: devices }, "main").status, "unverified");
  assert.equal(JSON.stringify({ devices, voices }), before);
});
