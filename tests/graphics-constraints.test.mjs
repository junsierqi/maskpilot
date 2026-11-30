import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { register } from "tsx/esm/api";
register();
const core = await import("../src/fingerprint-core/index.ts");
const { createExecutionPlan } = await import("../src/browser-bridge/index.ts");
const carriers = await import("../src/browser-carriers/index.ts");
const { buildChromiumRuntimeConfiguration } = await import("../src/browser-carriers/chromium-runtime-config.ts");
const { assertChromiumGraphicsConstraintsReady } = await import("../src/runtime-adapter/chromium-graphics-constraints.ts");
const { observationsFromBrowserSnapshot } = await import("../src/diagnostics-center/browser-evidence.ts");
const create = (schema = {}) => core.createFingerprint({ id: "gpu-rules", name: "GPU rules", schema });
const rules = { webglLimits: { MAX_TEXTURE_SIZE: 2048 }, webglDisabledExtensions: ["OES_texture_float"],
  webgpuLimits: { maxBufferSize: 268435456 }, webgpuDisabledFeatures: ["timestamp-query"] };

test("GPU ceiling data rejects unsupported or unsafe inputs and restores only missing historical groups", () => {
  const original = core.serializeFingerprint(create()); delete original.schema.graphicsConstraints;
  const bytes = JSON.stringify(original), restored = core.deserializeFingerprint(original);
  assert.deepEqual(restored.schema.graphicsConstraints, { webglLimits: {}, webglDisabledExtensions: [], webgpuLimits: {}, webgpuDisabledFeatures: [] });
  assert.equal(JSON.stringify(original), bytes);
  const explicit = core.deserializeFingerprint({ ...original, schema: { ...original.schema, graphicsConstraints: null } });
  assert.equal(explicit.schema.graphicsConstraints, null); assert.ok(core.validateFingerprint(explicit).some(issue => issue.path === "schema.graphicsConstraints"));
  for (const graphicsConstraints of [null, [], true, { shaderPrecision: 23 }, { webglLimits: null }, { webgpuLimits: [] },
    { webglLimits: { MAX_VERTEX_ATTRIBS: 4 } }, { webgpuLimits: { minUniformBufferOffsetAlignment: 64 } },
    ...[0, -1, 1024, 2049, 32769, 2048.5, "2048", null, Number.MAX_SAFE_INTEGER].map(value => ({ webglLimits: { MAX_TEXTURE_SIZE: value } })),
    ...[8191, 32769, 8192.5, "8192"].map(value => ({ webgpuLimits: { maxTextureDimension2D: value } })),
    { webgpuLimits: { maxBufferSize: 268435456, maxStorageBufferBindingSize: 268435457 } },
    { webglDisabledExtensions: ["OES_texture_float", "OES_TEXTURE_FLOAT"] }, { webglDisabledExtensions: ["bad\nname"] },
    { webgpuDisabledFeatures: ["core-features-and-limits"] }, { webgpuDisabledFeatures: ["chromium-experimental-subgroups"] },
    { webgpuDisabledFeatures: ["timestamp-query", "timestamp-query"] }, { webglDisabledExtensions: Array(65).fill("OES_texture_float") }]) {
    assert.throws(() => create({ graphicsConstraints }), error => error.name === "FingerprintValidationError");
  }
  for (const [name, [minimum, maximum]] of Object.entries(core.WEBGL_LIMIT_BOUNDS)) {
    for (const value of [minimum, maximum]) assert.equal(create({ graphicsConstraints: { webglLimits: { [name]: value } } }).schema.graphicsConstraints.webglLimits[name], value);
  }
  for (const [name, [minimum, maximum]] of Object.entries(core.WEBGPU_LIMIT_BOUNDS)) {
    for (const value of [minimum, maximum]) assert.equal(create({ graphicsConstraints: { webgpuLimits: { [name]: value } } }).schema.graphicsConstraints.webgpuLimits[name], value);
  }
});

test("GPU rule map replacement preserves other fields and old opaque graphics data stays non-executable", () => {
  const first = create({ graphicsConstraints: rules }), copy = core.createFingerprint({ id: "copy", name: "Copy", schema: first.schema,
    schemaPatch: { graphicsConstraints: { webglLimits: { MAX_CUBE_MAP_TEXTURE_SIZE: 4096 } } } });
  assert.deepEqual(copy.schema.graphicsConstraints.webglLimits, { MAX_CUBE_MAP_TEXTURE_SIZE: 4096 });
  assert.deepEqual(copy.schema.graphicsConstraints.webgpuLimits, rules.webgpuLimits); assert.deepEqual(first.schema.graphicsConstraints, rules);
  const old = create({ graphics: { expectedParameters: { MAX_TEXTURE_SIZE: 2048 }, shaderPrecision: 10 } });
  const plan = createExecutionPlan({ profileId: "profile", fingerprint: old, runtimeSettings: { id: "settings", target: "chromium" } });
  assert.equal(carriers.chromiumGraphicsConstraintsConfiguration(plan), undefined);
  assert.ok(core.fingerprintSchemaMetadataFields(old.schema).includes("schema.graphics.expectedParameters"));
});

test("GPU Bridge rules require a distinct native contract and precision remains diagnostic-only", () => {
  const fingerprint = create({ graphicsConstraints: rules }), before = JSON.stringify(fingerprint);
  const plan = createExecutionPlan({ profileId: "profile", fingerprint, runtimeSettings: { id: "settings", target: "chromium" } });
  assert.equal(plan.requirements.find(row => row.id === "graphics.constraints").kind, "patch");
  assert.equal(plan.requirements.find(row => row.id === "graphics.shaderPrecision").kind, "diagnostic-only");
  assert.deepEqual(carriers.requiredChromiumRuntimeContracts(plan), ["gpu-constraints/v2"]);
  assert.deepEqual(buildChromiumRuntimeConfiguration(plan).fingerprint.graphicsConstraints, rules);
  assert.equal(JSON.stringify(fingerprint), before);
  assert.throws(() => carriers.chromiumGraphicsConstraintsConfiguration({ ...plan, requirements: [{ id: "graphics.constraints", expectedValue: { webglLimits: { MAX_TEXTURE_SIZE: 1 } } }] }), /invalid/u);
});

test("GPU parser receipt failures are bounded and separate from actual rendering evidence", async () => {
  const valid = { contracts: ["gpu-constraints/v2"], gpuConstraintsValid: true, gpuConstraintRules: 4 };
  const connection = state => ({ send: async method => { assert.equal(method, "Browser.getMaskPilotCapabilities"); return state; } });
  await assertChromiumGraphicsConstraintsReady(connection(valid), rules);
  for (const update of [{ contracts: [] }, { contracts: ["gpu-constraints/v1"] }, { gpuConstraintsValid: false }, { gpuConstraintRules: 3 }, { gpuConstraintRules: "4" }, { gpuConstraintRules: 139 }, { contracts: [null] }]) {
    await assert.rejects(assertChromiumGraphicsConstraintsReady(connection({ ...valid, ...update }), rules), error => error.requirementId === "graphics.constraints" && error.code.startsWith("MP_RUNTIME_GPU_CONSTRAINTS_"));
  }
});

test("native optional feature dependencies are closed without promoting private names into Core data", () => {
  const configured = ["timestamp-query", "rg11b10ufloat-renderable", "texture-compression-bc", "texture-compression-astc"];
  const closed = carriers.chromiumDisabledWebGpuFeatures(configured);
  for (const name of ["chromium-experimental-timestamp-query-inside-passes", "texture-formats-tier1", "texture-formats-tier2", "texture-compression-bc-sliced-3d", "texture-compression-astc-sliced-3d"]) {
    assert.ok(closed.includes(name)); assert.throws(() => create({ graphicsConstraints: { webgpuDisabledFeatures: [name] } }), /invalid/iu);
  }
  assert.deepEqual(configured, ["timestamp-query", "rg11b10ufloat-renderable", "texture-compression-bc", "texture-compression-astc"]);
  assert.equal(new Set(closed).size, closed.length);
  assert.deepEqual(carriers.chromiumDisabledWebGpuFeatures(["__proto__", "constructor"]), ["__proto__", "constructor"]);
  const expected = Object.entries(carriers.CHROMIUM_WEBGPU_FEATURE_DEPENDENCIES).flatMap(([parent, names]) => names.map(name => [name, parent])).sort();
  for (const [version, file] of [[122, "0033"], [149, "0040"]]) {
    const patch = readFileSync(`browser/chromium/patchsets/chromium-${version}/${file}-maskpilot-native-gpu-constraints.patch`, "utf8");
    const added = patch.split(/\r?\n/u).filter(line => line.startsWith("+") && !line.startsWith("+++")).map(line => line.slice(1)).join("\n");
    const pairs = [...added.matchAll(/\{\s*"([^"]+)"\s*,\s*"([^"]+)"\s*\}/gu)].map(match => [match[1], match[2]])
      .filter(([, parent]) => core.RESTRICTABLE_WEBGPU_FEATURES.includes(parent)).sort();
    assert.deepEqual(pairs, expected, `Native${version} dependency closure must match the diagnostic evidence contract`);
    assert.match(added, /emplace_back\("gpu-constraints\/v2"\)/u);
  }
});

test("GPU passive diagnostics preserve ceiling mismatch, backend absence and true precision facts", () => {
  const plan = createExecutionPlan({ profileId: "profile", fingerprint: create({ graphicsConstraints: rules }), runtimeSettings: { id: "settings", target: "chromium" } });
  const actual = { webgl: { limits: { MAX_TEXTURE_SIZE: 2048 }, extensions: [] }, webgpu: { adapterAvailable: true, limits: { maxBufferSize: 268435456 }, features: [] } };
  const observe = (id, values, world = "isolated-reader") => observationsFromBrowserSnapshot(plan, { profileId: "profile", sessionId: "session", planId: plan.id,
    collectedAt: new Date().toISOString(), world, values, unavailable: {} }).find(row => row.requirementId === id);
  assert.equal(observe("graphics.constraints", { graphicsConstraints: actual }).status, "passed");
  assert.equal(observe("graphics.constraints", { graphicsConstraints: { ...actual, webgpu: { ...actual.webgpu, features: ["chromium-experimental-timestamp-query-inside-passes"] } } }).status, "failed");
  assert.equal(observe("graphics.constraints", { graphicsConstraints: { ...actual, webgl: { ...actual.webgl, limits: { MAX_TEXTURE_SIZE: 4096 } } } }).status, "failed");
  assert.equal(observe("graphics.constraints", { graphicsConstraints: { ...actual, webgpu: { adapterAvailable: false } } }).status, "partial");
  assert.equal(observe("graphics.constraints", { graphicsConstraints: actual }, "main").status, "unverified");
  const precision = ["VERTEX_SHADER", "FRAGMENT_SHADER"].flatMap(shader => ["LOW_FLOAT", "MEDIUM_FLOAT", "HIGH_FLOAT", "LOW_INT", "MEDIUM_INT", "HIGH_INT"].map(format => ({ shader, format, rangeMin: 127, rangeMax: 127, precision: 23 })));
  assert.equal(observe("graphics.shaderPrecision", { shaderPrecision: precision }).status, "partial");
  assert.equal(observe("graphics.shaderPrecision", { shaderPrecision: precision.slice(1) }).status, "unverified");
});
