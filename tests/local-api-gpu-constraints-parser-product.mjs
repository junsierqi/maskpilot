import { artifactPath } from "../scripts/artifacts/paths.mjs";
import { resolve } from "node:path";
import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import test from "node:test";
import { withGpuConstraintsFixture } from "./helpers/gpu-constraints-fixture.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { assertNativeProfileAbsent, releaseNativeResources } from "./helpers/native-fixture-cleanup.mjs";
import { nativeGraphicsBackendArgs, assertNativeGraphicsBackend } from "./helpers/native-graphics-backend.mjs";

test("native GPU parser rejects invalid constraints atomically and preserves native defaults", { timeout: 300000 }, async () => {
  await withGpuConstraintsFixture("webgl", "const gpuConstraintProbe=()=>true;", async f => {
    const { register } = await import("tsx/esm/api"); register();
    const { createFingerprint } = await import("../src/fingerprint-core/index.ts"), { createExecutionPlan } = await import("../src/browser-bridge/index.ts");
    const { createChromiumProcessRuntimeAdapter } = await import("./helpers/native-runtime-adapter.mjs");
    const executable = f.api.connection.productExecutablePath, profileId = "raw-" + basename(f.root);
    const adapter = createChromiumProcessRuntimeAdapter({ defaultExecutablePath: executable, defaultUserDataRoot: join(f.root, "profiles") });
    const owned = new Set(), pages = new Set(), observations = []; let failure;
    const empty = { webglLimits: {}, webglDisabledExtensions: [], webgpuLimits: {}, webgpuDisabledFeatures: [] };
    const valid = { ...empty, webglLimits: { MAX_TEXTURE_SIZE: 2048 }, webglDisabledExtensions: ["OES_texture_float"],
      webgpuLimits: { maxBufferSize: 268435456 }, webgpuDisabledFeatures: ["timestamp-query"] };
    const cases = [
      { input: undefined, valid: true, count: 0 }, { input: empty, valid: true, count: 0 }, { input: valid, valid: true, count: 4 },
      { input: { ...empty, webglLimits: { MAX_TEXTURE_SIZE: 32768 } }, valid: true, count: 1 },
      { input: { ...empty, webgpuLimits: { maxStorageBufferBindingSize: 134217729 } }, valid: true, count: 1 },
      { input: { ...empty, webgpuLimits: { maxBufferSize: 1099511627776, maxStorageBufferBindingSize: 1099511627776 } }, valid: true, count: 2 },
      ...[null, [], true, {}, { ...valid, shaderPrecision: 23 }, { ...valid, webglLimits: null }, { ...valid, webgpuLimits: [] },
        { ...valid, webglLimits: { MAX_TEXTURE_SIZE: 2049 } }, { ...valid, webglLimits: { MAX_TEXTURE_SIZE: 2048.5 } },
        { ...valid, webglLimits: { MAX_TEXTURE_SIZE: "2048" } }, { ...valid, webglLimits: { MAX_TEXTURE_SIZE: 1024 } },
        { ...valid, webglLimits: { MAX_TEXTURE_SIZE: 65536 } }, { ...valid, webglLimits: { MAX_VERTEX_ATTRIBS: 4 } },
        { ...valid, webgpuLimits: { maxBufferSize: 268435455 } }, { ...valid, webgpuLimits: { maxBufferSize: 1099511627777 } },
        { ...valid, webgpuLimits: { maxStorageBufferBindingSize: 134217728.5 } }, { ...valid, webgpuLimits: { maxBufferSize: null } },
        { ...valid, webgpuLimits: { maxBufferSize: 268435456, maxStorageBufferBindingSize: 268435457 } },
        { ...valid, webgpuLimits: { minUniformBufferOffsetAlignment: 64 } }, { ...valid, webglDisabledExtensions: null },
        { ...valid, webglDisabledExtensions: ["OES_texture_float", "OES_TEXTURE_FLOAT"] },
        { ...valid, webglDisabledExtensions: ["OES_bad\u0000name"] }, { ...valid, webglDisabledExtensions: ["OES_\u6d4b\u8bd5"] },
        { ...valid, webglDisabledExtensions: Array(65).fill("OES_texture_float") }, { ...valid, webgpuDisabledFeatures: {} },
        { ...valid, webgpuDisabledFeatures: ["core-features-and-limits"] }, { ...valid, webgpuDisabledFeatures: ["chromium-experimental-subgroups"] },
        { ...valid, webgpuDisabledFeatures: ["timestamp-query", "timestamp-query"] }].map(input => ({ input, valid: false, count: 0 }))
    ];
    const plan = createExecutionPlan({ profileId, fingerprint: createFingerprint({ id: profileId + "-fp", name: "Native GPU parser" }), runtimeSettings: { id: "raw-gpu-settings", target: "chromium", headless: true } });
    async function release(id) {
      const session = await adapter.status(id);
      if (session) { assert.equal(session.id, id); assert.equal(session.profileId, profileId); const stopped = await adapter.shutdown(id); assert.equal(stopped.id, id); assert.equal(stopped.profileId, profileId); assert.equal(stopped.status, "stopped"); }
      await assertNativeProfileAbsent({ profileId, executablePath: executable, userDataRoot: join(f.root, "profiles") }); owned.delete(id);
    }
    try {
      let native;
      for (const [index, entry] of cases.entries()) {
        const id = `${profileId}-${index}`, config = join(f.root, `gpu-${index}.json`);
        await writeFile(config, JSON.stringify({ schemaVersion: 1, profileId, fingerprint: entry.input === undefined ? {} : { graphicsConstraints: entry.input } }), { flag: "wx" });
        assert.deepEqual(JSON.parse(await readFile(config, "utf8")).fingerprint.graphicsConstraints, entry.input);
        if (entry.input?.webglDisabledExtensions?.[0] === "OES_\u6d4b\u8bd5") assert.deepEqual([...entry.input.webglDisabledExtensions[0]].slice(4).map(character => character.codePointAt(0)), [0x6d4b, 0x8bd5]);
        owned.add(id);
        const session = await adapter.launch({ sessionId: id, adapterKind: "chromium", plan: { ...plan, id: plan.id + ":" + index }, runtimeConfigPath: config,
          launchArgs: [...nativeGraphicsBackendArgs], startupUrl: "about:blank", requestedAt: new Date() });
        assert.equal(session.status, "running"); const page = await connectChromiumPage(new URL(session.cdpEndpoint).port); pages.add(page);
        await assertNativeGraphicsBackend(new URL(session.cdpEndpoint).port, nativeGraphicsBackendArgs);
        const receipt = await page.send("Browser.getMaskPilotCapabilities");
        const value = await page.evaluate("(()=>{const gl=document.createElement('canvas').getContext('webgl');if(!gl)throw Error('Native GL parser control unavailable');try{return {limit:gl.getParameter(gl.MAX_TEXTURE_SIZE),extensions:gl.getSupportedExtensions()}}finally{gl.getExtension('WEBGL_lose_context')?.loseContext()}})()");
        if (index === 0) native = value;
        observations.push({ index, input: entry.input, receipt, value }); await writeFile(join(f.root, "parser-observations.json"), JSON.stringify(observations, null, 2));
        assert.ok(receipt.contracts.includes("gpu-constraints/v2")); assert.equal(receipt.gpuConstraintsValid, entry.valid, "Native parser case " + index); assert.equal(receipt.gpuConstraintRules, entry.count);
        assert.equal(value.limit, entry.valid && entry.input?.webglLimits.MAX_TEXTURE_SIZE ? Math.min(native.limit, entry.input.webglLimits.MAX_TEXTURE_SIZE) : native.limit);
        assert.equal(value.extensions.includes("OES_texture_float"), entry.valid && entry.input?.webglDisabledExtensions.includes("OES_texture_float") ? false : native.extensions.includes("OES_texture_float"));
        page.close(); pages.delete(page); await release(id);
      }
      console.log(JSON.stringify({ validationType: "real product-path", entry: "lower Runtime Adapter/owned native GPU JSON parser", cases: cases.length,
        atomicWholeGroupRejection: true, boundedIntegerAndUnknownFieldInputs: true, actualWebGlQueryAndExtensionEvidence: true,
        gpuRuleCountsOnlyPreparationEvidence: true, localApiOrFormalDesktopProven: false }));
    } catch (error) { failure = error; throw error; }
    finally {
      await releaseNativeResources({ failure, operations: [
        async () => { await mkdir(resolve(artifactDirectory("tests"), "mp-078-gpu-constraints"), { recursive: true }); await writeFile(artifactPath("tests", `mp-078-gpu-constraints/parser-${process.pid}.json`), JSON.stringify(observations, null, 2)); },
        ...[...pages].map(page => () => page.close()), ...[...owned].map(id => () => release(id))
      ] });
    }
  });
});
