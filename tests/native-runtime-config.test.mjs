import "../scripts/artifacts/environment.mjs";
import { readModuleSource } from "./helpers/module-sources.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";

test("empty speech voices selects a native carrier without inventing custom voice data", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {createDefaultCarrierExecutorRegistry} from "./src/browser-carriers/index.ts";
    import {buildChromiumRuntimeConfiguration} from "./src/browser-carriers/chromium-runtime-config.ts";
    for(const [speechVoices,kind] of [["real","diagnostic-only"],["empty","patch"],["custom","patch"]]) {
      const fingerprint=createFingerprint({id:"speech",name:"Speech",schema:{media:{speechVoices},mediaMetadata:{voiceNames:[{voiceURI:"Native source",name:"Display name"}]}}});
      const plan=createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const requirement=plan.requirements.find(item=>item.id==="media.speechVoices");
      assert.equal(requirement.kind,kind);assert.equal(fingerprint.schema.media.speechVoices,speechVoices);
      assert.deepEqual(buildChromiumRuntimeConfiguration(plan).fingerprint.media,speechVoices==="empty"?{speechVoices:"empty"}:speechVoices==="custom"?{speechVoices:"custom",voiceNames:fingerprint.schema.mediaMetadata.voiceNames}:undefined);
      assert.equal(buildChromiumRuntimeConfiguration({...plan,requirements:plan.requirements.filter(item=>!["media.speechVoices","media.voiceNames"].includes(item.id))}).fingerprint.media,undefined);
      if(speechVoices==="empty") {
        assert.equal((await createDefaultCarrierExecutorRegistry().get("patch").execute(requirement,{profileId:"profile",planId:plan.id,target:"chromium"})).status,"prepared");
        assert.throws(()=>createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium",headless:true,allowedCarriers:["args","config-only","diagnostic-only","hook","inject","cdp","proxy"]}}),error=>error.issues.some(issue=>issue.path==="requirements.media.speechVoices.kind"));
      }
    }
    assert.throws(()=>createFingerprint({id:"invalid",name:"Invalid",schema:{media:{speechVoices:"invalid"}}}));
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});

test("WebGPU disabled uses a native policy without changing report-only or missing requirements", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {createDefaultCarrierExecutorRegistry} from "./src/browser-carriers/index.ts";
    import {buildChromiumRuntimeConfiguration} from "./src/browser-carriers/chromium-runtime-config.ts";
    for(const [webgpu,kind] of [["disabled","patch"],["report-only","diagnostic-only"]]) {
      const fingerprint=createFingerprint({id:"gpu",name:"GPU",schema:{graphics:{webgpu}}});
      const plan=createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const requirement=plan.requirements.find(item=>item.id==="graphics.webgpu");
      assert.equal(requirement.kind,kind);
      assert.deepEqual(buildChromiumRuntimeConfiguration(plan).fingerprint.webgpu,webgpu==="disabled"?{policy:"disabled"}:undefined);
      assert.equal(buildChromiumRuntimeConfiguration({...plan,requirements:plan.requirements.filter(item=>item.id!=="graphics.webgpu")}).fingerprint.webgpu,undefined);
      if(webgpu==="disabled") {
        assert.equal((await createDefaultCarrierExecutorRegistry().get("patch").execute(requirement,{profileId:"profile",planId:plan.id,target:"chromium"})).status,"prepared");
        assert.throws(()=>createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium",headless:true,allowedCarriers:["args","config-only","diagnostic-only","hook","inject","cdp","proxy"]}}),error=>error.issues.some(issue=>issue.path==="requirements.graphics.webgpu.kind"));
      }
    }
    assert.throws(()=>createFingerprint({id:"invalid",name:"Invalid",schema:{graphics:{webgpu:"invalid-policy"}}}));
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});

test("WebRTC block has a native requirement and only that policy enables native blocking", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {createDefaultCarrierExecutorRegistry} from "./src/browser-carriers/index.ts";
    import {buildChromiumRuntimeConfiguration} from "./src/browser-carriers/chromium-runtime-config.ts";
    for(const [webRtc,kind] of [["default","diagnostic-only"],["block","patch"],["relay-only","proxy"]]) {
      const fingerprint=createFingerprint({id:"network",name:"Network",schema:{network:{webRtc}}});
      const plan=createExecutionPlan({profileId:"profile",fingerprint,proxy:{id:"proxy",mode:"http",endpoint:"http://127.0.0.1:9"},runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      assert.equal(plan.requirements.find(item=>item.id==="network.webRtc").kind,kind);
      assert.deepEqual(buildChromiumRuntimeConfiguration(plan).fingerprint.network,webRtc==="block"?{webRtc:"block"}:undefined);
      const without={...plan,requirements:plan.requirements.filter(item=>item.id!=="network.webRtc")};
      assert.equal(buildChromiumRuntimeConfiguration(without).fingerprint.network,undefined);
      if(webRtc==="block") {
        const requirement=plan.requirements.find(item=>item.id==="network.webRtc");
        assert.equal((await createDefaultCarrierExecutorRegistry().get("patch").execute(requirement,{profileId:"profile",planId:plan.id,target:"chromium"})).status,"prepared");
        assert.throws(()=>createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium",headless:true,allowedCarriers:["args","config-only","diagnostic-only","hook","inject","cdp","proxy"]}}),error=>error.issues.some(issue=>issue.path==="requirements.network.webRtc.kind"));
      }
    }
    assert.throws(()=>createFingerprint({id:"invalid",name:"Invalid",schema:{network:{webRtc:"unsupported"}}}));
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});

test("native configuration preserves validated Client Hints and derives all fields from the Bridge plan", () => {
  const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { createFingerprint, resolveClientHints } from "./src/fingerprint-core/index.ts";
    import { createExecutionPlan } from "./src/browser-bridge/index.ts";
    import { buildChromiumRuntimeConfiguration, serializeChromiumRuntimeConfiguration, MAX_CHROMIUM_RUNTIME_CONFIGURATION_BYTES } from "./src/browser-carriers/chromium-runtime-config.ts";
    import { buildChromiumLaunchArgs } from "./src/runtime-adapter/index.ts";
    const original = createFingerprint({ id: "fixture-fingerprint", name: "Fixture" });
    assert.equal(resolveClientHints(original.schema).mobile, false);
    assert.equal(resolveClientHints(original.schema).bitness, "64");
    const browser = { clientHintsPlatformVersion: "10.0.0", clientHintsArchitecture: "x86", clientHintsBitness: "64", clientHintsBrands: [{ brand: "MaskPilotFixture", version: "122" }] };
    const fingerprint = createFingerprint({ id: "fixture-fingerprint", name: "Fixture", schema: { browser, locale: { locale: "fr-FR", languages: ["fr-FR", "fr"], timezone: "Europe/Paris" }, graphics: { canvasNoiseSeed: "canvas-123456" } } });
    const plan = createExecutionPlan({ profileId: "fixture-profile", fingerprint, runtimeSettings: { id: "runtime", target: "chromium", headless: true, browserUiLocale: "fr-FR", certificateErrorPolicy: "ignore" } });
    const native = buildChromiumRuntimeConfiguration(plan);
    assert.equal(native.schemaVersion, 1);
    assert.equal(native.fingerprint.clientHints.platformVersion, "10.0.0");
    assert.equal(native.fingerprint.clientHints.bitness, "64");
    assert.equal(native.fingerprint.clientHints.brands[0].brand, "MaskPilotFixture");
    assert.equal(native.fingerprint.locale.language, "fr-FR");
    assert.equal(native.fingerprint.webgl.expectedParameters.UNMASKED_VENDOR_WEBGL, fingerprint.schema.graphics.webglVendor);
    assert.equal(native.fingerprint.webgl.expectedParameters.UNMASKED_RENDERER_WEBGL, fingerprint.schema.graphics.webglRenderer);
    assert.equal("VENDOR" in native.fingerprint.webgl.expectedParameters, false, "GPU identity must not replace masked browser metadata");
    assert.equal("RENDERER" in native.fingerprint.webgl.expectedParameters, false);
    assert.ok(Number.isSafeInteger(native.fingerprint.canvas.noiseSeed));
    assert.equal(native.fingerprint.canvas.noiseSeed, buildChromiumRuntimeConfiguration(plan).fingerprint.canvas.noiseSeed);
    const args = buildChromiumLaunchArgs({ plan, profileId: plan.profileId, userDataDir: "fixture/profile", cdpPort: 12345, startupUrl: "about:blank" });
    assert.ok(args.includes("--headless=new"));
    assert.ok(args.includes("--lang=fr-FR"));
    assert.ok(args.includes("--ignore-certificate-errors"));
    for (const invalid of [{clientHintsPlatformVersion:"invalid"},{clientHintsArchitecture:"invalid"},{clientHintsBitness:"128"},{clientHintsMobile:"true"},{clientHintsBrands:[{}]}]) {
      assert.throws(() => createFingerprint({ id: "invalid", name: "Invalid", schema: { browser: invalid } }));
    }
    const empty = createFingerprint({ id: "empty", name: "Empty", schema: { browser: { clientHintsBitness: "", clientHintsBrands: [] } } });
    assert.equal(resolveClientHints(empty.schema).bitness, "");
    assert.ok(resolveClientHints(empty.schema).brands.length > 0);
    const withUserAgent = (userAgent) => ({ ...plan, requirements: plan.requirements.map((requirement) => requirement.id === "identity.userAgent" ? { ...requirement, expectedValue: userAgent } : requirement) });
    const envelopeBytes = Buffer.byteLength(serializeChromiumRuntimeConfiguration(withUserAgent("")), "utf8");
    const exact = "x".repeat(MAX_CHROMIUM_RUNTIME_CONFIGURATION_BYTES - envelopeBytes);
    assert.equal(Buffer.byteLength(serializeChromiumRuntimeConfiguration(withUserAgent(exact)), "utf8"), MAX_CHROMIUM_RUNTIME_CONFIGURATION_BYTES);
    assert.throws(() => serializeChromiumRuntimeConfiguration(withUserAgent(exact + "x")), /exceeds/);
    assert.throws(() => serializeChromiumRuntimeConfiguration(withUserAgent("é".repeat(MAX_CHROMIUM_RUNTIME_CONFIGURATION_BYTES / 2))), /exceeds/);
    console.log("schema defaults, validation, native metadata, stable seed, and plan launch arguments passed");
  `], { encoding: "utf8", timeout: 20000 });
  assert.match(output, /plan launch arguments passed/);
});

test("native translation and local file delivery stay in their owning modules", () => {
  const carrier = readFileSync("src/browser-carriers/chromium-runtime-config.ts", "utf8");
  const adapter = readFileSync("src/runtime-adapter/chromium-runtime-config.ts", "utf8");
  const sidecar = readFileSync("scripts/local-api/start-local-api.ts", "utf8");
  const composition = readModuleSource("automation-api", { composition: true });
  for (const source of [carrier, adapter]) {
    assert.equal(source.includes("fingerprint-core"), false);
    assert.equal(source.includes("profile-core"), false);
  }
  assert.equal(carrier.includes("node:fs"), false);
  assert.equal(adapter.includes("serializeChromiumRuntimeConfiguration"), true);
  assert.equal(sidecar.includes("toChromiumRuntimeFingerprint"), false);
  assert.equal(composition.includes("writeRuntimeConfig"), false);
});


test("plugin and PDF selection resolves the native capability in Bridge and merges media carriers", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {buildChromiumRuntimeConfiguration} from "./src/browser-carriers/chromium-runtime-config.ts";
    import {createDefaultCarrierExecutorRegistry} from "./src/browser-carriers/index.ts";
    for(const plugins of ["real","hidden"]) for(const pdfViewer of ["real","hidden"]) {
      const fingerprint=createFingerprint({id:"pdf",name:"PDF",schema:{media:{plugins,pdfViewer,speechVoices:"empty"}}});
      const plan=createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const hidden=plugins==="hidden"||pdfViewer==="hidden";
      for(const id of ["media.plugins","media.pdfViewer"]) {
        const requirement=plan.requirements.find(item=>item.id===id);
        assert.equal(requirement.expectedValue,hidden?"hidden":"real");assert.equal(requirement.kind,hidden?"patch":"diagnostic-only");
        if(hidden)assert.equal((await createDefaultCarrierExecutorRegistry().get("patch").execute(requirement,{profileId:"profile",planId:plan.id,target:"chromium"})).status,"prepared");
      }
      assert.equal(plan.requirements.find(item=>item.id==="media.highSignalApis").kind,"diagnostic-only");
      assert.equal(fingerprint.schema.media.plugins,plugins);assert.equal(fingerprint.schema.media.pdfViewer,pdfViewer);
      assert.deepEqual(buildChromiumRuntimeConfiguration(plan).fingerprint.media,{speechVoices:"empty",...(hidden?{pdfViewer:"hidden"}:{})});
    }
  `], {encoding:"utf8",windowsHide:true,timeout:20000});
});


test("empty device enumeration selects native filtering and merges independent media policies", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {buildChromiumRuntimeConfiguration} from "./src/browser-carriers/chromium-runtime-config.ts";
    import {createDefaultCarrierExecutorRegistry} from "./src/browser-carriers/index.ts";
    for(const [mediaDevices,kind] of [["real","diagnostic-only"],["empty","patch"],["metadata","patch"]]) {
      const fingerprint=createFingerprint({id:"media",name:"Media",schema:{media:{mediaDevices,plugins:"hidden",speechVoices:"empty"},mediaMetadata:{deviceLabels:{audioinput:"Native microphone alias"}}}});
      const plan=createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const requirement=plan.requirements.find(item=>item.id==="media.mediaDevices");assert.equal(requirement.kind,kind);assert.equal(requirement.expectedValue,mediaDevices);
      assert.deepEqual(buildChromiumRuntimeConfiguration(plan).fingerprint.media,{speechVoices:"empty",pdfViewer:"hidden",...(mediaDevices==="empty"?{mediaDevices:"empty"}:mediaDevices==="metadata"?{mediaDevices:"metadata",deviceLabels:fingerprint.schema.mediaMetadata.deviceLabels}:{})});
      if(mediaDevices==="empty") {
        assert.equal((await createDefaultCarrierExecutorRegistry().get("patch").execute(requirement,{profileId:"profile",planId:plan.id,target:"chromium"})).status,"prepared");
        assert.throws(()=>createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium",headless:true,allowedCarriers:["args","config-only","diagnostic-only","hook","inject","cdp","proxy"]}}),error=>error.issues.some(issue=>issue.path==="requirements.media.mediaDevices.kind"));
      }
      assert.deepEqual(buildChromiumRuntimeConfiguration({...plan,requirements:plan.requirements.filter(item=>!["media.mediaDevices","media.deviceLabels"].includes(item.id))}).fingerprint.media,{speechVoices:"empty",pdfViewer:"hidden"});
      assert.equal(fingerprint.schema.media.mediaDevices,mediaDevices);
    }
  `], {encoding:"utf8",windowsHide:true,timeout:20000});
});
