import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { withGpuConstraintsFixture } from "./helpers/gpu-constraints-fixture.mjs";
import { webGlConstraintProbe, webGpuConstraintProbe, gpuConstraintContexts } from "./helpers/gpu-constraints-observations.mjs";
import { webGpuFeaturePolicyProbe } from "./helpers/webgpu-feature-policy.mjs";
import { webGpuLimitPolicyProbe } from "./helpers/webgpu-limit-policy.mjs";

const webglLimits = { MAX_TEXTURE_SIZE: 2048, MAX_CUBE_MAP_TEXTURE_SIZE: 2048, MAX_RENDERBUFFER_SIZE: 2048 };
const webgpuLimits = { maxTextureDimension1D: 8192, maxTextureDimension2D: 8192, maxTextureDimension3D: 2048,
  maxTextureArrayLayers: 256, maxUniformBufferBindingSize: 65536, maxStorageBufferBindingSize: 134217728, maxBufferSize: 268435456 };
const reportRow = (report, id) => report.report.rows.find(row => row.kind === "observed" && row.requirementId === id);
async function contexts(page, input, origins) {
  const reply = await page.send("Runtime.evaluate", { expression: `(${gpuConstraintContexts.toString()})(${JSON.stringify({ input, origins })})`, awaitPromise: true, returnByValue: true, userGesture: true });
  assert.equal(reply.exceptionDetails, undefined, JSON.stringify(reply.exceptionDetails)); return reply.result.value;
}
async function probe(page, input) { return page.evaluate(`gpuConstraintProbe(${JSON.stringify(input)})`); }

function assertGl(before, after, limits) {
  assert.deepEqual(Object.keys(after), ["page", "same-frame", "cross-frame", "popup", "worker", "shared", "service"]);
  for (const [context, values] of Object.entries(after)) for (const kind of ["webgl", "webgl2"]) {
    const current = values[kind], native = before[context][kind];
    assert.equal(current.available, native.available, context + "/" + kind);
    if (["page", "worker"].includes(context)) assert.equal(current.available, true, context + "/" + kind + " native positive control");
    if (!current.available) continue;
    assert.equal(current.nativeMethods, true); assert.equal(current.invalidReceiver, "TypeError");
    assert.equal(current.invalidPrecisionNull, true); assert.equal(current.invalidPrecisionError, 1280);
    assert.deepEqual(current.precision, native.precision, "Shader precision must preserve the same actual backend: " + context);
    for (const [name, ceiling] of Object.entries(limits)) assert.equal(current.limits[name], Math.min(native.limits[name], ceiling), context + "/" + name);
    assert.equal(current.extensions.some(name => name.toLowerCase() === "oes_texture_float"), false); assert.equal(current.floatExtension, false);
    if (!["page", "worker"].includes(context)) continue;
    for (const key of ["textureAboveCeilingError", "canvasTextureAboveCeilingError", "cubeAboveCeilingError", "renderbufferAboveCeilingError"]) { assert.equal(native[key], 0, "Native allocation positive control " + key); assert.equal(current[key], 1281, context + "/" + kind + "/" + key); }
    assert.equal(native.renderbufferWidthAfterAbove, limits.MAX_RENDERBUFFER_SIZE + 1); assert.equal(current.renderbufferWidthAfterAbove, 0);
    assert.equal(current.smallTextureError, 0); assert.equal(current.smallRenderbufferError, 0); assert.equal(current.framebufferComplete, true);
    assert.equal(current.shaderError, 0); assert.deepEqual(current.shaderPixel, [255, 0, 0, 255]);
    if (kind === "webgl") { assert.equal(native.floatTextureError, 0); assert.equal(current.floatTextureError, 1280); }
    else {
      assert.ok(current.multisampleSamples > 0); assert.equal(native.multisampleAboveCeilingError, 0); assert.equal(current.multisampleAboveCeilingError, 1281);
      assert.equal(native.multisampleWidthAfterAbove, limits.MAX_RENDERBUFFER_SIZE + 1); assert.equal(current.multisampleWidthAfterAbove, 2);
      for (const key of ["storage2dAboveCeilingError", "storageArrayAboveCeilingError"]) { assert.equal(native[key], 0); assert.equal(current[key], 1281, key); }
    }
  }
}

test("native WebGL ceilings restrict real allocations and extensions while preserving precision and Profile state", { timeout: 300000 }, async () => {
  await withGpuConstraintsFixture("webgl", `const gpuConstraintProbe=${webGlConstraintProbe.toString()};`, async f => {
    const candidate = await f.create("webgl-candidate"), control = await f.create("webgl-control");
    let page = await f.launch(candidate);
    const before = await contexts(page, { limits: webglLimits, exercise: true }, f.origins); f.observations.push({ phase: "native", before }); await f.stop(candidate);
    const controlPage = await f.launch(control), independent = await probe(controlPage, {});
    await f.patch(candidate, { graphicsConstraints: { webglLimits, webglDisabledExtensions: ["OES_texture_float"] } }); page = await f.launch(candidate);
    const after = await contexts(page, { limits: webglLimits, exercise: true }, f.origins); f.observations.push({ phase: "restricted", after }); assertGl(before, after, webglLimits);
    assert.equal(reportRow(await f.diagnose(candidate), "graphics.constraints").status, "passed");
    const precision = reportRow(await f.diagnose(candidate), "graphics.shaderPrecision"); assert.equal(precision.status, "partial"); assert.deepEqual(precision.actual, before.page.webgl.precision);
    const file = join(f.root, "persistence", "fingerprints.json"), bytes = await readFile(file);
    for (const graphicsConstraints of [{ webglLimits: { MAX_TEXTURE_SIZE: 1024 } }, { webglLimits: { MAX_TEXTURE_SIZE: 2048.5 } }, { webglLimits: { MAX_VERTEX_ATTRIBS: 4 } },
      { webglDisabledExtensions: ["OES_texture_float", "OES_TEXTURE_FLOAT"] }, { webgpuLimits: { maxBufferSize: 1 } }, { shaderPrecision: 23 }]) {
      await f.request(`/v1/fingerprints/${candidate.fp}`, "PATCH", { fingerprint: { schema: { graphicsConstraints } } }, 400); assert.deepEqual(await readFile(file), bytes);
    }
    await page.evaluate("document.cookie='gpu_state=retained;Max-Age=3600;SameSite=Lax';localStorage.setItem('gpu_state','retained');true");
    assert.ok(before.page.webgl.extensions.includes("EXT_blend_minmax"), "A newly restricted native extension must have a real positive control");
    const next = Object.fromEntries(Object.keys(webglLimits).map(key => [key, 4096])); await f.patch(candidate, { graphicsConstraints: { webglLimits: next, webglDisabledExtensions: ["EXT_blend_minmax"] } });
    assert.equal((await probe(page, {})).webgl.limits.MAX_TEXTURE_SIZE, 2048); assert.equal(reportRow(await f.diagnose(candidate), "graphics.constraints").status, "failed");
    assert.deepEqual(await probe(controlPage, {}), independent, "Independent Profile remains native during another Profile edit");
    await f.stop(candidate); assert.equal((await probe(controlPage, {})).webgl.available, true); await f.stop(control); await f.restart(); page = await f.launch(candidate);
    const restarted = await probe(page, {}); for (const [key, ceiling] of Object.entries(next)) assert.equal(restarted.webgl.limits[key], Math.min(before.page.webgl.limits[key], ceiling));
    assert.equal(restarted.webgl.extensions.includes("EXT_blend_minmax"), false); assert.equal(restarted.webgl.floatExtension, true);
    assert.match(await page.evaluate("document.cookie"), /gpu_state=retained/u); assert.equal(await page.evaluate("localStorage.getItem('gpu_state')"), "retained"); await f.stop(candidate);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/Profile/owned native WebGL1/2", actualAllocationAndExtensionPositiveControls: true,
      shaderCompilationAndPixelReadback: true, precisionBackendUnchanged: true, contexts: Object.keys(after), persistenceIsolationInvalidWriteAndImmutableLive: true,
      controlledSoftwareBackend: true, physicalGpuOrFormalDesktopProven: false }));
  });
});

test("native WebGPU constraints restrict real device requests and preserve usable compute and native contexts", { timeout: 300000 }, async () => {
  await withGpuConstraintsFixture("webgpu", `const gpuConstraintProbe=${webGpuConstraintProbe.toString()};`, async f => {
    const candidate = await f.create("webgpu-candidate"); let page = await f.launch(candidate);
    const before = await contexts(page, { exercise: true, storageCeiling: webgpuLimits.maxStorageBufferBindingSize }, f.origins); f.observations.push({ phase: "native", before }); await f.stop(candidate);
    await f.patch(candidate, { graphicsConstraints: { webgpuLimits, webgpuDisabledFeatures: ["timestamp-query"] } }); page = await f.launch(candidate);
    const after = await contexts(page, { exercise: true, storageCeiling: webgpuLimits.maxStorageBufferBindingSize }, f.origins); f.observations.push({ phase: "restricted", after });
    for (const [context, current] of Object.entries(after)) {
      const native = before[context]; assert.equal(current.exposed, native.exposed);
      if (!native.exposed) { assert.equal(current.exposed, false, "Native unsupported contexts must stay absent"); continue; }
      assert.equal(current.exposed, true); assert.equal(native.adapterAvailable, true); assert.equal(current.adapterAvailable, true); assert.equal(current.nativeMethods, true);
      assert.equal(native.backend.isFallbackAdapter, true); assert.equal(current.backend.isFallbackAdapter, true); assert.deepEqual(current.backend, native.backend);
      assert.equal(native.features.includes("timestamp-query"), true); assert.equal(native.timestampFeatureRequest, "accepted"); assert.equal(native.timestampQueryCount, 2);
      assert.equal(current.features.includes("timestamp-query"), false); assert.equal(current.timestampFeatureRequest, "TypeError");
      assert.equal(current.privateTimestampAvailable, false); assert.equal(current.privateTimestampFeatureRequest, "TypeError");
      if (native.privateTimestampAvailable) { assert.equal(native.privateTimestampFeatureRequest, "accepted"); assert.equal(native.privateTimestampQueryCount, 2); assert.equal(native.privateTimestampValidationError, false); }
      assert.deepEqual([...current.features].sort(), native.features.filter(name => !["timestamp-query", "chromium-experimental-timestamp-query-inside-passes"].includes(name)).sort());
      for (const [key, ceiling] of Object.entries(webgpuLimits)) { assert.equal(current.limits[key], Math.min(native.limits[key], ceiling), context + "/" + key); assert.ok(current.deviceLimits[key] <= current.limits[key]); }
      for (const value of [native, current]) { assert.equal(value.computeValue, 42); assert.equal(value.computeValidationError, false); }
      if (["page", "worker"].includes(context)) { assert.equal(native.aboveLimitRequest, "accepted"); assert.equal(current.aboveLimitRequest, "OperationError"); assert.equal(current.oversizedBufferValidationError, true); }
    }
    assert.equal(reportRow(await f.diagnose(candidate), "graphics.constraints").status, "passed");
    await f.stop(candidate); await f.restart(); page = await f.launch(candidate); const restarted = await probe(page, { exercise: true, storageCeiling: webgpuLimits.maxStorageBufferBindingSize });
    assert.equal(restarted.computeValue, 42); assert.equal(restarted.aboveLimitRequest, "OperationError"); assert.equal(restarted.timestampFeatureRequest, "TypeError"); await f.stop(candidate);
    const exact = webgpuLimits.maxStorageBufferBindingSize + 1;
    await f.patch(candidate, { graphicsConstraints: { webgpuLimits: { ...webgpuLimits, maxStorageBufferBindingSize: exact } } }); page = await f.launch(candidate);
    const nonTiered = await probe(page, { exercise: true, storageCeiling: exact, deviceStorageLimit: exact }); f.observations.push({ phase: "non-tiered-integer", nonTiered });
    assert.equal(nonTiered.limits.maxStorageBufferBindingSize, exact); assert.equal(nonTiered.deviceLimits.maxStorageBufferBindingSize, exact);
    assert.equal(nonTiered.aboveLimitRequest, "OperationError"); assert.equal(nonTiered.computeValue, 42); await f.stop(candidate);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/Profile/owned native WebGPU", actualNativeDeviceAndTimestampPositiveControls: true,
      rejectedFeatureAndAboveLimitRequests: true, actualComputeCopyMapValue: 42, actualOversizedBufferErrorScope: true, contexts: Object.keys(after), normalRestart: true,
      controlledSoftwareBackend: true, physicalGpuOrFormalDesktopProven: false }));
  });
});

test("native optional GPU bans close experimental, dependent and implicitly enabled feature paths", { timeout: 300000 }, async () => {
  const features = ["depth-clip-control", "depth32float-stencil8", "texture-compression-bc", "texture-compression-etc2", "texture-compression-astc", "timestamp-query",
    "indirect-first-instance", "shader-f16", "rg11b10ufloat-renderable", "bgra8unorm-storage", "float32-filterable"];
  const dependencies = {
    "timestamp-query": ["chromium-experimental-timestamp-query-inside-passes"],
    "texture-compression-bc": ["texture-compression-bc-sliced-3d"], "texture-compression-astc": ["texture-compression-astc-sliced-3d"],
    "rg11b10ufloat-renderable": ["texture-formats-tier1", "texture-formats-tier2"]
  };
  const formats = { "depth32float-stencil8": "depth32float-stencil8", "texture-compression-bc": "bc1-rgba-unorm", "texture-compression-etc2": "etc2-rgb8unorm",
    "texture-compression-astc": "astc-4x4-unorm", "rg11b10ufloat-renderable": "rg11b10ufloat" };
  const cases = features.map(name => ({ name, required: [name], ...(name === "timestamp-query" ? { operation: "timestamp" } : {}), ...(formats[name] ? { format: formats[name] } : {}) }));
  for (const [parent, names] of Object.entries(dependencies)) for (const name of names) cases.push({ name,
    required: name.includes("sliced-3d") ? [parent, name] : [name], ...(parent === "timestamp-query" ? { operation: "timestamp" } : {}),
    ...(parent === "rg11b10ufloat-renderable" ? { format: "rg11b10ufloat" } : {}), ...(name.includes("sliced-3d") ? { format: formats[parent], dimension: "3d" } : {}) });
  await withGpuConstraintsFixture("webgpu", `const gpuConstraintProbe=${webGpuFeaturePolicyProbe.toString()};`, async f => {
    const candidate = await f.create("feature-path-candidate"); let page = await f.launch(candidate);
    const before = await probe(page, { cases }); f.observations.push({ phase: "native-feature-paths", before }); await f.stop(candidate);
    await f.patch(candidate, { graphicsConstraints: { webgpuDisabledFeatures: features } }); page = await f.launch(candidate);
    const after = await probe(page, { cases }); f.observations.push({ phase: "restricted-feature-paths", after });
    const disabled = new Set([...features, ...Object.values(dependencies).flat()]);
    assert.deepEqual(after.features.sort(), before.features.filter(name => !disabled.has(name)).sort());
    for (const name of disabled) assert.equal(after.features.includes(name), false, "No surviving native alias: " + name);
    for (const [index, current] of after.results.entries()) {
      const native = before.results[index];
      if (native.advertised && native.required.every(name => before.features.includes(name))) {
        assert.equal(native.accepted, true, "Native feature positive control: " + native.name); assert.equal(native.error, undefined, native.name);
        for (const name of native.required) assert.ok(native.deviceFeatures.includes(name)); assert.equal(native.validationError, false, native.name);
      }
      assert.equal(current.advertised, false); assert.equal(current.accepted, undefined); assert.equal(current.error, "TypeError", current.name);
    }
    assert.ok(before.results.some(item => item.name === "chromium-experimental-timestamp-query-inside-passes" && item.queryCount === 2 && item.validationError === false));
    assert.equal(after.defaultMappedValue, 42); assert.ok(after.defaultDeviceFeatures.every(name => !disabled.has(name)));
    assert.equal(reportRow(await f.diagnose(candidate), "graphics.constraints").status, "passed"); await f.stop(candidate);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/Profile/owned native optional feature dependency closure", requiredFeatureCases: cases.length,
      availableNativePositiveCases: before.results.filter(item => item.accepted).map(item => item.name), unavailableNativeFeatures: before.results.filter(item => !item.advertised).map(item => item.name),
      experimentalTimestampActuallyUsedBeforeBan: true, noDependentEntrySurvives: true, defaultBufferRemainsUsable: true, formalOrUnavailableFeatureExecutionProven: false }));
  });
});


test("native WebGPU limits enforce every selected ceiling in device requests and real resources", { timeout: 300000 }, async () => {
  await withGpuConstraintsFixture("webgpu", `const gpuConstraintProbe=${webGpuLimitPolicyProbe.toString()};`, async f => {
    const candidate = await f.create("all-limits-candidate"); let page = await f.launch(candidate);
    const before = await probe(page, { ceilings: webgpuLimits, nativeDevice: true }); f.observations.push({ phase: "native-all-limits", before }); await f.stop(candidate);
    await f.patch(candidate, { graphicsConstraints: { webgpuLimits } }); page = await f.launch(candidate);
    const after = await probe(page, { ceilings: webgpuLimits }); f.observations.push({ phase: "restricted-all-limits", after });
    for (const [key, ceiling] of Object.entries(webgpuLimits)) {
      assert.equal(before.requests[key].exact.status, "accepted", key + " native exact request");
      assert.equal(before.requests[key].above.status, ceiling + 1 <= before.limits[key] ? "accepted" : "OperationError", key + " native boundary");
      assert.equal(after.requests[key].exact.status, "accepted", key + " exact request");
      assert.equal(after.requests[key].exact.actual, ceiling, key + " exact device limit");
      assert.equal(after.requests[key].above.status, "OperationError", key + " above request");
      assert.equal(after.limits[key], Math.min(before.limits[key], ceiling)); assert.equal(after.deviceLimits[key], ceiling);
      const current = after.operations[key];
      if (key !== "maxBufferSize") {
        assert.equal(before.operations[key].exact, false, key + " native exact resource"); assert.equal(current.exact, false, key + " exact resource");
        const step = key.includes("BindingSize") ? 4 : 1;
        assert.equal(before.operations[key].above, ceiling + step > before.deviceLimits[key], key + " native above resource");
      }
      assert.equal(current.above, true, key + " real above-ceiling validation error");
    }
    assert.equal(after.boundedBindingBufferBytes, 134217744); await f.stop(candidate);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/Profile/owned native all WebGPU ceilings", selectedLimits: Object.keys(webgpuLimits),
      exactAndAboveDeviceRequests: true, actualThinTexturesArrayLayersAndBindRanges: true, actualAboveBufferRejection: true,
      nativeNonReductionCasesRetained: true, boundedUnmappedBindingBufferBytes: after.boundedBindingBufferBytes, formalDesktopProven: false }));
  });
});
