import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { nativeGraphicsBackendArgs, nativeWebGpuBackendArgs } from "../../tests/helpers/native-graphics-backend.mjs";
import { readRuntimeSettings } from "../../tests/helpers/local-api-process.mjs";
import { closeWindowsWithUserAction } from "./native-desktop-controls.mjs";

/** Formal native field/control path; active allocation and compute have separate native tests. */
export async function acceptGpuConstraintsEditor(context, workflow) {
  const { appData, debugPort, controls, request, waitFor, capture, getDesktop, normalExit, startDesktop, setStep } = context;
  const { edit, section, runtime, nativeReport, source, fingerprints, settled, closeDraft, value } = workflow;
  const { clickControl, replaceInputText, selectOptionWithKeys, evaluateBoolean } = controls;
  const drawer = "#asset-drawer.open", save = `${drawer} [data-editor-save]`, file = join(appData, "persistence", "fingerprints.json");
  const before = await source(), settings = await readRuntimeSettings(request, "runtime-settings-1");
  const fields = ["webglLimits", "webglDisabledExtensions", "webgpuLimits", "webgpuDisabledFeatures"];
  const glLimits = { MAX_TEXTURE_SIZE: 2048, MAX_CUBE_MAP_TEXTURE_SIZE: 2048, MAX_RENDERBUFFER_SIZE: 2048 };
  const gpuLimits = { maxStorageBufferBindingSize: 134217728, maxBufferSize: 268435456 };
  const text = (name, text) => replaceInputText(debugPort, `${drawer} [name="${name}"]`, text);
  const choose = (name, selected) => selectOptionWithKeys(debugPort, `${drawer} [name="${name}"]`, selected);
  const show = async () => { await edit(); await section("graphics"); };
  const saved = async () => { await clickControl(debugPort, save); await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "native GPU rule save", 10000); };
  const backend = async flags => { assert.equal((await request("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { allowlist: flags, extraArgs: flags } } })).status, 200); };
  async function facts() {
    const reply = await request("/v1/profiles/profile-1/browser-control", "POST", { action: "evaluateJson", expression: `(async()=>{
      const gl=document.createElement('canvas').getContext('webgl');if(!gl)throw Error('Native WebGL positive control unavailable');
      let webgl;try{const precision=[];for(const shader of ['VERTEX_SHADER','FRAGMENT_SHADER'])for(const format of ['LOW_FLOAT','MEDIUM_FLOAT','HIGH_FLOAT','LOW_INT','MEDIUM_INT','HIGH_INT']){const value=gl.getShaderPrecisionFormat(gl[shader],gl[format]);precision.push({shader,format,rangeMin:value.rangeMin,rangeMax:value.rangeMax,precision:value.precision})}
      webgl={limits:Object.fromEntries(['MAX_TEXTURE_SIZE','MAX_CUBE_MAP_TEXTURE_SIZE','MAX_RENDERBUFFER_SIZE'].map(key=>[key,gl.getParameter(gl[key])])),extensions:gl.getSupportedExtensions(),precision}}finally{gl.getExtension('WEBGL_lose_context')?.loseContext()}
      const adapter=navigator.gpu?await navigator.gpu.requestAdapter():null;return {webgl,webgpu:{available:!!adapter,...(adapter?{features:[...adapter.features],maxBufferSize:adapter.limits.maxBufferSize,maxStorageBufferBindingSize:adapter.limits.maxStorageBufferBindingSize}:{})}};})()` });
    assert.equal(reply.status, 200, JSON.stringify(reply.body)); return reply.body.evaluation.value;
  }
  const row = async id => { await clickControl(debugPort, '[data-view-target="profiles"]'); await settled(); return (await nativeReport()).rows.find(row => row.kind === "observed" && row.requirementId === id); };
  setStep("native GPU owner validation, bounded rules and real precision");
  await backend([...nativeGraphicsBackendArgs]); await show();
  assert.equal(await evaluateBoolean(debugPort, "!document.querySelector('[name=shaderPrecision]')"), true);
  for (const field of fields) await text(field, field.endsWith("Limits") ? "{}" : "[]"); await saved();
  await runtime("start"); const native = await facts(); await runtime("stop");
  assert.ok(native.webgl.extensions.includes("OES_texture_float") && native.webgl.extensions.includes("EXT_blend_minmax"));
  const unchanged = await readFile(file); await show(); await text("webglLimits", "{invalid"); await clickControl(debugPort, save);
  await waitFor(() => evaluateBoolean(debugPort, "document.activeElement?.name==='webglLimits' && document.activeElement.getAttribute('aria-invalid')==='true'"), "native GPU JSON feedback", 10000); assert.deepEqual(await readFile(file), unchanged);
  await text("webglLimits", '{"MAX_TEXTURE_SIZE":1024}'); await clickControl(debugPort, save);
  await waitFor(() => evaluateBoolean(debugPort, "document.activeElement?.name==='webglLimits' && document.activeElement.getAttribute('aria-invalid')==='true'"), "native GPU owner limit feedback", 10000); assert.deepEqual(await readFile(file), unchanged);
  await text("webglLimits", JSON.stringify(glLimits)); await text("webgpuDisabledFeatures", '["core-features-and-limits"]'); await clickControl(debugPort, save);
  await waitFor(() => evaluateBoolean(debugPort, "document.activeElement?.name==='webgpuDisabledFeatures' && document.activeElement.getAttribute('aria-invalid')==='true'"), "native GPU owner feature feedback", 10000); assert.deepEqual(await readFile(file), unchanged);
  await closeDraft(drawer); assert.deepEqual(await readFile(file), unchanged);
  await show(); await text("webglLimits", JSON.stringify(glLimits)); await text("webglDisabledExtensions", '["OES_texture_float"]'); await saved();
  await fingerprints(); await clickControl(debugPort, '[data-template-duplicate="fingerprint-1"]'); await text("name", "Native bounded GPU copy"); await saved();
  const active = await source(), copied = (await request("/v1/fingerprints")).body.fingerprints.find(row => row.name === "Native bounded GPU copy"); assert.ok(copied); assert.deepEqual(copied.schema, active.schema);
  await runtime("start"); const observed = await facts(); for (const [key, ceiling] of Object.entries(glLimits)) assert.equal(observed.webgl.limits[key], Math.min(native.webgl.limits[key], ceiling));
  assert.equal(observed.webgl.extensions.includes("OES_texture_float"), false); assert.deepEqual(observed.webgl.precision, native.webgl.precision);
  assert.equal((await row("graphics.constraints")).status, "passed"); assert.equal((await row("graphics.shaderPrecision")).status, "partial");
  await show(); await text("webglDisabledExtensions", '["OES_texture_float","EXT_blend_minmax"]'); await saved(); assert.equal((await row("graphics.constraints")).status, "failed"); await capture("fingerprint-native-gpu-live-mismatch.png"); await runtime("stop");
  await runtime("start"); assert.equal((await facts()).webgl.extensions.includes("EXT_blend_minmax"), false); await runtime("stop");
  await backend(await nativeWebGpuBackendArgs(settings.paths.productExecutablePath));
  await show(); await choose("webgpuMode", "report-only"); await text("webglLimits", "{}"); await text("webglDisabledExtensions", "[]"); await saved();
  await runtime("start"); const gpuNative = await facts(); assert.equal(gpuNative.webgpu.available, true); assert.ok(gpuNative.webgpu.features.includes("timestamp-query")); await runtime("stop");
  await show(); await text("webgpuLimits", JSON.stringify(gpuLimits)); await text("webgpuDisabledFeatures", '["timestamp-query"]'); await saved();
  await runtime("start"); const gpuObserved = await facts(); assert.equal(gpuObserved.webgpu.features.includes("timestamp-query"), false); assert.equal(gpuObserved.webgpu.features.includes("chromium-experimental-timestamp-query-inside-passes"), false);
  for (const [key, ceiling] of Object.entries(gpuLimits)) assert.equal(gpuObserved.webgpu[key], Math.min(gpuNative.webgpu[key], ceiling));
  assert.equal((await row("graphics.constraints")).status, "passed"); await runtime("stop");
  assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit(); await startDesktop(); await show();
  await value("webgpuLimits", JSON.stringify(gpuLimits)); await value("webgpuDisabledFeatures", '["timestamp-query"]');
  for (const field of fields) await text(field, JSON.stringify(before.schema.graphicsConstraints[field])); await choose("webgpuMode", before.schema.graphics.webgpu); await saved();
  assert.deepEqual((await source()).schema, before.schema);
  assert.equal((await request("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { mode: settings.mode, launchArgs: settings.launchArgs } })).status, 200);
  return { nativeGpuLimitsExtensionsFeaturesInvalidCancelSaveCopyImmutableMismatchRestartAndReopen: true, nativePrecisionReadOnlyObserved: true,
    gpuEditorAllocationComputeOrPhysicalIdentityProven: false };
}
