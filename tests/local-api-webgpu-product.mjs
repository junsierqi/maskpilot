import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";

import { nativeWebGpuBackendArgs, assertNativeGraphicsBackend } from "./helpers/native-graphics-backend.mjs";
import { cleanupNativeFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";



async function freePort() {
  const server = createNetServer(); await new Promise(complete => server.listen(0, "127.0.0.1", complete));
  const port = server.address().port; await new Promise(complete => server.close(complete)); return port;
}

test("Profile WebGPU disabled denies adapters against a usable native software backend", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-webgpu-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-webgpu-product-"));
  const http = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html" }); response.end("<!doctype html><title>Controlled native GPU policy</title>");
  });
  await new Promise(complete => http.listen(0, "127.0.0.1", complete));
  const profiles = [
    { id: "profile-1", fingerprint: "fingerprint-1", settings: "runtime-settings-1", policy: "report-only" },
    { id: "gpu-disabled", fingerprint: "gpu-disabled-fp", settings: "gpu-disabled-settings", policy: "disabled" }
  ];
  let api, failure, backendArgs;
  const observations = [];
  const running = new Set(), connections = new Map();
  async function launch(profile) {
    // Own a pending launch before its response can be lost.
    running.add(profile.id);
    const response = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    if (response.body.profile?.status === "running") running.add(profile.id);
    assert.equal(response.status, 202, JSON.stringify(response.body));
    const connection = await connectChromiumPage(profile.port); connections.set(profile.id, connection);
    observations.push({ profile: profile.id, backend: await assertNativeGraphicsBackend(profile.port, backendArgs) });
    await connection.send("Page.navigate", { url: `http://127.0.0.1:${http.address().port}/` });
    for (let attempt = 0; attempt < 30; attempt++) {
      if (await connection.evaluate("document.title === 'Controlled native GPU policy'")) return;
      await new Promise(complete => setTimeout(complete, 50));
    }
    assert.fail("Controlled GPU page did not load.");
  }
  async function stop(profile) {
    connections.get(profile.id)?.close(); connections.delete(profile.id);
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} }), profile.id); running.delete(profile.id);
  }
  async function observe(profile, disabled) {
    const response = await connections.get(profile.id).send("Runtime.evaluate", {
      expression: `(${gpuContexts.toString()})(${JSON.stringify(gpuSnapshot.toString())})`, awaitPromise: true, returnByValue: true, userGesture: true
    });
    assert.equal(response.exceptionDetails, undefined, JSON.stringify(response.exceptionDetails));
    const contexts = response.result.value;
    observations.push({ profile: profile.id, disabled, contexts });
    await writeFile(join(root, "observations.json"), JSON.stringify(observations, null, 2));
    for (const [name, value] of Object.entries(contexts)) {
      assert.equal(value.exposed, true, `${name} must establish native WebGPU exposure`);
      assert.equal(value.nativeRequest, true, name);
      assert.equal(value.invalidOptions, "TypeError", name);
      assert.equal(value.webgl, true, `${name} WebGL must remain available`);
      assert.ok(["bgra8unorm", "rgba8unorm"].includes(value.preferredCanvasFormat), name);
      assert.equal(value.requests.length, 5, name);
      for (const request of value.requests) {
        assert.equal(request.nativePromise, true, name); assert.equal(request.settledInline, false, name);
        assert.equal(request.adapter, !disabled, `${name}/${request.option}`);
        if (!disabled) assert.equal(request.bufferValue, 42, `${name}/${request.option} must use a real device`);
      }
    }
    assert.deepEqual(Object.keys(contexts).sort(), ["iframe", "page", "popup", "worker"]);
  }
  try {
    api = await startLocalApi(root);
    backendArgs = await nativeWebGpuBackendArgs(api.connection.productExecutablePath);
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: profiles[1].id, name: "Disabled native GPU", fingerprintId: profiles[1].fingerprint,
      browserStorageId: "gpu-disabled-storage", proxyId: "gpu-disabled-proxy", runtimeSettingsId: profiles[1].settings
    } } })).status, 201);
    for (const profile of profiles) {
      profile.port = await freePort();
      const args = [`--remote-debugging-port=${profile.port}`, ...backendArgs];
      assert.equal((await api.request(`/v1/fingerprints/${profile.fingerprint}`, { method: "PATCH", body: { fingerprint: { schema: { graphics: { webgpu: profile.policy } } } } })).status, 200);
      assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: {
        mode: "headless", launchArgs: { allowlist: args, extraArgs: args }
      } } })).status, 200);
      await launch(profile);
    }
    assert.equal((await api.request(`/v1/fingerprints/${profiles[1].fingerprint}`, { method: "PATCH", body: { fingerprint: { schema: { graphics: { webgpu: "invalid-policy" } } } } })).status, 400);
    await observe(profiles[0], false); await observe(profiles[1], true);
    assert.equal((await api.request(`/v1/fingerprints/${profiles[1].fingerprint}`, { method: "PATCH", body: { fingerprint: { schema: { graphics: { webgpu: "report-only" } } } } })).status, 200);
    await observe(profiles[1], true); await observe(profiles[0], false);
    await stop(profiles[1]); await launch(profiles[1]); await observe(profiles[1], false); await stop(profiles[1]);
    assert.equal((await api.request(`/v1/fingerprints/${profiles[1].fingerprint}`, { method: "PATCH", body: { fingerprint: { schema: { graphics: { webgpu: "disabled" } } } } })).status, 200);
    await stop(profiles[0]); await api.stop(); api = await startLocalApi(root);
    await launch(profiles[1]); await observe(profiles[1], true); await stop(profiles[1]);
    await launch(profiles[0]); await observe(profiles[0], false); await stop(profiles[0]);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API owned Chromium", controlledSoftwareVulkan: true,
      positiveDeviceBufferValue: 42, blockedAdapters: true, contexts: ["page", "iframe", "popup", "worker"], requestOptions: 5,
      nativeApiAndPromisePreserved: true, invalidOptionsRejected: true, webglPreserved: true, profileIsolation: true,
      runningConfigurationImmutable: true, returnToReportOnly: true, persistedRelaunch: true, physicalGpuIdentityProven: false }));
  } catch(error){failure=error;throw error;}finally {
    await cleanupNativeFixture({root,prefix:"maskpilot-webgpu-product-",failure,operations:[
      ...[...connections.values()].map(connection=>()=>connection.close()),
      ...[...running].map(id=>async()=>assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}}),id)),
      ()=>api?.stop(),()=>new Promise(complete=>http.close(complete))
    ]});
  }
});

async function gpuContexts(source) {
  const result = { page: await eval(`(${source})`)() };
  const frame = document.createElement("iframe");
  try {
    const loaded = new Promise(complete => { frame.onload = complete; }); frame.srcdoc = "<!doctype html><title>Native GPU frame</title>";
    document.body.append(frame); await loaded; result.iframe = await frame.contentWindow.eval(`(${source})`)();
  } finally { frame.remove(); }
  const popup = window.open("about:blank", "_blank"); if (!popup) throw new Error("Controlled GPU popup was unavailable.");
  try { result.popup = await popup.eval(`(${source})`)(); } finally { popup.close(); }
  const url = URL.createObjectURL(new Blob([`(${source})().then(value=>postMessage({value})).catch(error=>postMessage({error:error.name}));`], { type: "text/javascript" }));
  const worker = new Worker(url);
  try {
    result.worker = await new Promise((complete, reject) => {
      const timeout = setTimeout(() => reject(new Error("Controlled GPU worker timed out.")), 8000);
      worker.onmessage = event => { clearTimeout(timeout); event.data.error ? reject(new Error(event.data.error)) : complete(event.data.value); };
      worker.onerror = () => { clearTimeout(timeout); reject(new Error("Controlled GPU worker failed.")); };
    });
  } finally { worker.terminate(); URL.revokeObjectURL(url); }
  return result;
}

async function gpuSnapshot() {
  const gpu = navigator.gpu, result = { exposed: !!gpu };
  if (!gpu) return result;
  result.nativeRequest = Function.prototype.toString.call(gpu.requestAdapter).includes("[native code]");
  result.preferredCanvasFormat = gpu.getPreferredCanvasFormat();
  try { await gpu.requestAdapter({ powerPreference: "invalid-option" }); result.invalidOptions = "accepted"; } catch (error) { result.invalidOptions = error.name; }
  const canvas = typeof document === "undefined" ? new OffscreenCanvas(2, 2) : document.createElement("canvas");
  const gl = canvas.getContext("webgl"); result.webgl = !!gl; gl?.getExtension("WEBGL_lose_context")?.loseContext();
  result.requests = [];
  for (const [name, options] of [["default", undefined], ["normal", { forceFallbackAdapter: false }], ["fallback", { forceFallbackAdapter: true }], ["low-power", { powerPreference: "low-power" }], ["high-performance", { powerPreference: "high-performance" }]]) {
    let settled = false;
    const pending = gpu.requestAdapter(options); pending.then(() => { settled = true; }, () => { settled = true; });
    const value = { option: name, nativePromise: pending instanceof Promise, settledInline: settled };
    const adapter = await pending; value.adapter = !!adapter;
    if (adapter) {
      const device = await adapter.requestDevice(); let buffer;
      try {
        buffer = device.createBuffer({ size: 4, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
        device.queue.writeBuffer(buffer, 0, new Uint32Array([42])); await buffer.mapAsync(GPUMapMode.READ);
        value.bufferValue = new Uint32Array(buffer.getMappedRange())[0]; buffer.unmap();
      } finally { buffer?.destroy(); device.destroy(); }
    }
    result.requests.push(value);
  }
  return result;
}

test("native WebGPU parser enforces only the exact optional disabled policy", { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-webgpu-parser-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-webgpu-parser-"));
  let api, failure;
  try {
    api = await startLocalApi(root);
    const backendArgs = await nativeWebGpuBackendArgs(api.connection.productExecutablePath);
    const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import assert from "node:assert/strict";import {writeFile} from "node:fs/promises";import {join} from "node:path";
      import {createServer} from "node:http";import {createServer as netServer} from "node:net";
      import {createFingerprint} from "./src/fingerprint-core/index.ts";import {createExecutionPlan} from "./src/browser-bridge/index.ts";
      import {createChromiumProcessRuntimeAdapter} from "./tests/helpers/native-runtime-adapter.mjs";import {connectChromiumPage,navigateChromiumFixture} from "./tests/helpers/chromium-cdp.mjs";
      import {releaseNativeResources} from "./tests/helpers/native-fixture-cleanup.mjs";
      import {nativeGpuFailure} from "./tests/helpers/native-gpu-failure.mjs";
      const root=process.env.MASKPILOT_PARSER_ROOT;
      const http=createServer((q,r)=>{r.writeHead(200,{"content-type":"text/html"});r.end("<!doctype html><title>Native GPU parser</title>");});await new Promise(done=>http.listen(0,"127.0.0.1",done));
      const adapter=createChromiumProcessRuntimeAdapter({defaultExecutablePath:process.env.MASKPILOT_PARSER_EXECUTABLE,defaultUserDataRoot:root});
      const base=createExecutionPlan({profileId:"parser",fingerprint:createFingerprint({id:"fp",name:"Parser",schema:{graphics:{webgpu:"report-only"}}}),runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const cases=[undefined,null,{}, {policy:true},{policy:"DISABLED"},{policy:"unknown"},{policy:"report-only"},{policy:"disabled"}];
      try {for(let index=0;index<cases.length;index++) {
        const server=netServer();await new Promise(done=>server.listen(0,"127.0.0.1",done));const port=server.address().port;await new Promise(done=>server.close(done));
        const id="parser-"+index,path=join(root,id+".json");await writeFile(path,JSON.stringify({schemaVersion:1,profileId:id,fingerprint:{webgpu:cases[index]}}));
        let session,connection,caseFailure;
        try {
          session=await adapter.launch({sessionId:id,adapterKind:"chromium",plan:{...base,id,profileId:id},runtimeConfigPath:path,launchArgs:["--remote-debugging-port="+port,...JSON.parse(process.env.MASKPILOT_GPU_BACKEND_ARGS)],requestedAt:new Date()});
          assert.equal(session.status,"running");connection=await connectChromiumPage(port);await navigateChromiumFixture(connection,"http://127.0.0.1:"+http.address().port+"/");
          assert.equal(await connection.evaluate("document.title"),"Native GPU parser");
          const observed=await connection.evaluate('(async()=>!!(await navigator.gpu.requestAdapter({forceFallbackAdapter:true})))()');
          if(observed!==(index!==cases.length-1))console.log(JSON.stringify({nativeGpuParserFailure:{index,configuration:cases[index],observed,expected:index!==cases.length-1,diagnostic:await nativeGpuFailure(port,connection)}}));
          assert.equal(observed,index!==cases.length-1,String(index));
        } catch(error){caseFailure=error;throw error;}finally {
          await releaseNativeResources({failure:caseFailure,operations:[
            ()=>connection?.close(),async()=>{
              const owned=session??await adapter.status(id);
              assert.ok(owned,"Native parser launch/release outcome is unconfirmed");
              const stopped=await adapter.shutdown(owned.id);
              assert.equal(stopped?.id,id);assert.equal(stopped?.profileId,id);assert.equal(stopped?.status,"stopped");
            }
          ]});
        }
      }} finally {await new Promise(done=>http.close(done));}
      console.log(JSON.stringify({validationType:"real product-path",entry:"Runtime Adapter native parser",provesLocalApiWorkflow:false,nativePolicyInputs:cases.length,positiveBackendEstablished:true,onlyExactDisabledApplied:true}));
    `], { env: { ...process.env, MASKPILOT_PARSER_ROOT: root, MASKPILOT_PARSER_EXECUTABLE: api.connection.productExecutablePath, MASKPILOT_GPU_BACKEND_ARGS: JSON.stringify(backendArgs) }, encoding: "utf8", windowsHide: true, timeout: 110000 });
    assert.match(output, /"onlyExactDisabledApplied":true/u); console.log(output.trim());
  } catch(error){failure=error;if(error.stdout)console.log(String(error.stdout));throw error;}finally {
    await cleanupNativeFixture({root,prefix:"maskpilot-webgpu-parser-",failure,
      retainReason:failure?"parser-outcome-unconfirmed":undefined,operations:[()=>api?.stop()]});
  }
});
