import "../scripts/artifacts/environment.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";

async function freePort() {
  const server = createNetServer(); await new Promise(complete => server.listen(0, "127.0.0.1", complete));
  const port = server.address().port; await new Promise(complete => server.close(complete)); return port;
}

test("Profile hardware fractions and DPR use native numeric precision with strict diagnostics", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-hardware-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-hardware-product-"));
  const http = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html" }); response.end("<!doctype html><title>Controlled native numbers</title>");
  });
  await new Promise(complete => http.listen(0, "127.0.0.1", complete));
  const profiles = [
    { id: "profile-1", fingerprint: "fingerprint-1", settings: "runtime-settings-1", cpu: 6, memory: 0.5, scale: 1.1 },
    { id: "numeric-independent", fingerprint: "numeric-fp", settings: "numeric-settings", cpu: 4, memory: 2, scale: 1.25 }
  ];
  let api;
  const running = new Set(), connections = new Map();
  async function configure(profile, overrides = {}) {
    return api.request(`/v1/fingerprints/${profile.fingerprint}`, { method: "PATCH", body: { fingerprint: { schema: {
      hardware: { concurrency: profile.cpu, deviceMemory: profile.memory, ...overrides.hardware },
      display: { width: 1280, height: 720, deviceScaleFactor: profile.scale, ...overrides.display }
    } } } });
  }
  async function launch(profile) {
    const response = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    if (response.body.profile?.status === "running") running.add(profile.id);
    assert.equal(response.status, 202, JSON.stringify(response.body));
    const connection = await connectChromiumPage(profile.port); connections.set(profile.id, connection);
    await connection.send("Page.navigate", { url: `http://127.0.0.1:${http.address().port}/` });
    for (let attempt = 0; attempt < 30; attempt++) {
      if (await connection.evaluate("document.title === 'Controlled native numbers'")) return;
      await new Promise(complete => setTimeout(complete, 50));
    }
    assert.fail("Controlled numeric page did not load.");
  }
  async function stop(profile) {
    connections.get(profile.id)?.close(); connections.delete(profile.id);
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} }), profile.id); running.delete(profile.id);
  }
  async function diagnose(profile) {
    const response = await api.request(`/v1/profiles/${profile.id}/diagnostics`, { method: "POST", body: {} });
    assert.equal(response.status, 202);
    return response.body.report.rows.filter(row => row.kind === "observed" && ["hardware.concurrency", "hardware.deviceMemory", "display.screen"].includes(row.requirementId));
  }
  async function observe(profile, withDiagnostics = true) {
    const response = await connections.get(profile.id).send("Runtime.evaluate", {
      expression: `(${numericContexts.toString()})()`, awaitPromise: true, returnByValue: true, userGesture: true
    });
    assert.equal(response.exceptionDetails, undefined, JSON.stringify(response.exceptionDetails));
    for (const [name, value] of Object.entries(response.result.value)) {
      assert.equal(value.cpu, profile.cpu, name); assert.equal(value.memory, Math.fround(profile.memory), name);
      assert.equal(value.dpr, name === "worker" ? null : Math.fround(profile.scale), name);
    }
    if (withDiagnostics) {
      const rows = await diagnose(profile); assert.equal(rows.length, 3);
      for (const row of rows) assert.equal(row.status, "passed", JSON.stringify(row));
      const fingerprints = await api.request("/v1/fingerprints");
      const stored = fingerprints.body.fingerprints.find(row => row.id === profile.fingerprint);
      assert.equal(stored.schema.hardware.deviceMemory, profile.memory, "Core resource retains original precision");
      assert.equal(stored.schema.display.deviceScaleFactor, profile.scale, "Projection must not rewrite Core data");
    }
  }
  let fixtureFailure;
  try {
    api = await startLocalApi(root, { ipc: true });
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: profiles[1].id, name: "Independent numeric Profile", fingerprintId: profiles[1].fingerprint,
      browserStorageId: "numeric-storage", proxyId: "numeric-proxy", runtimeSettingsId: profiles[1].settings
    } } })).status, 201);
    for (const profile of profiles) {
      profile.port = await freePort(); assert.equal((await configure(profile)).status, 200);
      assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: {
        mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${profile.port}`] }
      } } })).status, 200); await launch(profile);
    }
    await observe(profiles[0]); await observe(profiles[1]);
    const next = { ...profiles[0], cpu: 7, memory: 0.1, scale: 1.3 };
    assert.equal((await configure(next)).status, 200); await observe(profiles[0], false);
    const mismatched = await diagnose(profiles[0]);
    for (const row of mismatched) assert.equal(row.status, "failed", "Real configuration changes must still mismatch before relaunch");
    await stop(profiles[0]); Object.assign(profiles[0], next); await launch(profiles[0]); await observe(profiles[0]);
    for (const [cpu, memory, scale] of [[8, 0.25, 1.1], [0xffffffff, 8, 2]]) {
      await stop(profiles[0]); Object.assign(profiles[0], { cpu, memory, scale });
      assert.equal((await configure(profiles[0])).status, 200); await launch(profiles[0]); await observe(profiles[0]); await observe(profiles[1]);
    }
    await stop(profiles[0]);
    const existing = await readdir(join(root, "runtime-configs"));
    let invalidIndex = 0;
    for (const bad of [
      { hardware: { concurrency: 0x100000000 } }, { hardware: { deviceMemory: 1e100 } }, { hardware: { deviceMemory: 1e-100 } },
      { display: { deviceScaleFactor: 1e100 } }, { display: { deviceScaleFactor: 1e-100 } }
    ]) {
      const id = `invalid-number-${invalidIndex++}`, invalid = { ...profiles[0], id, fingerprint: `${id}-fp`, settings: `${id}-settings` };
      assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
        id, name: id, fingerprintId: invalid.fingerprint, browserStorageId: `${id}-storage`, proxyId: `${id}-proxy`, runtimeSettingsId: invalid.settings
      } } })).status, 201);
      assert.equal((await api.request(`/v1/runtime-settings/${invalid.settings}`, { method: "PATCH", body: { runtimeSettings: { mode: "headless" } } })).status, 200);
      assert.equal((await configure(invalid, bad)).status, 200);
      const response = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
      if (response.body.profile?.status === "running") running.add(id);
      assert.equal(response.status, 503); assert.equal(response.body.profile.status, "failed");
      assert.equal(JSON.stringify(response.body).includes(root), false); assert.deepEqual(await readdir(join(root, "runtime-configs")), existing);
      await observe(profiles[1]);
    }
    for (const hardware of [{ concurrency: 0 }, { concurrency: 1.5 }, { deviceMemory: -1 }, { deviceMemory: 0 }]) {
      assert.equal((await configure(profiles[0], { hardware })).status, 400);
    }
    Object.assign(profiles[0], { cpu: 6, memory: 0.1, scale: 1.1 }); assert.equal((await configure(profiles[0])).status, 200);
    await stop(profiles[1]); await api.stop(); api = await startLocalApi(root, { ipc: true });
    await launch(profiles[0]); await observe(profiles[0]); await stop(profiles[0]);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API owned Chromium", fractionalMemory: [0.25, 0.5, 0.1],
      decimalDpr: [1.1, 1.3], maxUnsignedConcurrency: 0xffffffff, contexts: ["page", "iframe", "popup", "worker"],
      corePrecisionPreserved: true, strictDiagnosticsMatchProjectedValues: true, realRunningMismatchesRetained: true,
      numericOverflowAndUnderflowRejected: true, failedLaunchConfigurationsUnchanged: true, profileIsolation: true, persistedRelaunch: true }));
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-hardware-product-",api,failure:fixtureFailure,before:[
      ...[...connections.values()].map(connection=>()=>connection.close()),
      ...[...running].map(id=>async()=>assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}}),id))
    ],after:[()=>new Promise(done=>http.close(done))]});
  }
});

async function numericContexts() {
  const read = () => ({ cpu: navigator.hardwareConcurrency, memory: navigator.deviceMemory, dpr: typeof devicePixelRatio === "number" ? devicePixelRatio : null });
  const result = { page: read() }, source = `(${read.toString()})`;
  const frame = document.createElement("iframe");
  try {
    const loaded = new Promise(complete => { frame.onload = complete; }); frame.srcdoc = "<!doctype html><title>Native numeric frame</title>";
    document.body.append(frame); await loaded; result.iframe = frame.contentWindow.eval(source)();
  } finally { frame.remove(); }
  const popup = window.open("about:blank", "_blank"); if (!popup) throw new Error("Controlled numeric popup unavailable.");
  try { result.popup = popup.eval(source)(); } finally { popup.close(); }
  const url = URL.createObjectURL(new Blob([`postMessage(${source}());`], { type: "text/javascript" })); let worker;
  try {
    worker = new Worker(url); result.worker = await new Promise((complete, reject) => {
      const timeout = setTimeout(() => reject(new Error("Controlled numeric worker timed out.")), 8000);
      worker.onmessage = event => { clearTimeout(timeout); complete(event.data); };
      worker.onerror = () => { clearTimeout(timeout); reject(new Error("Controlled numeric worker failed.")); };
    });
  } finally { worker?.terminate(); URL.revokeObjectURL(url); }
  return result;
}

test("native hardware parser preserves missing invalid and fractional numeric inputs", { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-hardware-parser-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-hardware-parser-"));
  let api;
  let fixtureFailure;
  try {
    api = await startLocalApi(root, { ipc: true });
    const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import assert from "node:assert/strict";import {writeFile} from "node:fs/promises";import {join} from "node:path";
      import {createServer} from "node:http";import {createServer as netServer} from "node:net";
      import {createFingerprint} from "./src/fingerprint-core/index.ts";import {createExecutionPlan} from "./src/browser-bridge/index.ts";
      import {createChromiumProcessRuntimeAdapter} from "./tests/helpers/native-runtime-adapter.mjs";
      import {releaseNativeResources} from "./tests/helpers/native-fixture-cleanup.mjs";

      import {connectChromiumPage,navigateChromiumFixture} from "./tests/helpers/chromium-cdp.mjs";
      const root=process.env.MASKPILOT_PARSER_ROOT;
      const http=createServer((q,r)=>{r.writeHead(200,{"content-type":"text/html"});r.end("<!doctype html><title>Secure numeric parser</title>");});await new Promise(done=>http.listen(0,"127.0.0.1",done));
      const adapter=createChromiumProcessRuntimeAdapter({defaultExecutablePath:process.env.MASKPILOT_PARSER_EXECUTABLE,defaultUserDataRoot:root});
      const base=createExecutionPlan({profileId:"parser",fingerprint:createFingerprint({id:"fp",name:"Parser"}),runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const cases=[undefined,null,{}, {cpuCores:-1},{cpuCores:1.5},{cpuCores:0x100000000},{memoryGb:0},{memoryGb:-1},{memoryGb:1e100},{memoryGb:1e-100},{cpuCores:0xffffffff,memoryGb:0.25},{cpuCores:6,memoryGb:0.1},{cpuCores:6,memoryGb:3.4028234663852886e38},{cpuCores:6,memoryGb:2**-149}];
      let baseline;
      try {for(let index=0;index<cases.length;index++) {
        const server=netServer();await new Promise(done=>server.listen(0,"127.0.0.1",done));const port=server.address().port;await new Promise(done=>server.close(done));
        const id="parser-"+index,path=join(root,id+".json");await writeFile(path,JSON.stringify({schemaVersion:1,profileId:id,fingerprint:{hardware:cases[index]}}));let session,connection,parserFailure;
        try {
          session=await adapter.launch({sessionId:id,adapterKind:"chromium",plan:{...base,id,profileId:id},runtimeConfigPath:path,startupUrl:"about:blank",launchArgs:["--remote-debugging-port="+port],requestedAt:new Date()});assert.equal(session.status,"running");
          connection=await connectChromiumPage(port);await navigateChromiumFixture(connection,"http://127.0.0.1:"+http.address().port+"/");let ready=false;
          for(let attempt=0;attempt<30;attempt++){ready=await connection.evaluate("document.title === 'Secure numeric parser'");if(ready)break;await new Promise(done=>setTimeout(done,50));}assert.ok(ready,ready?undefined:JSON.stringify({stage:"controlled-parser-fixture",caseIndex:index,page:await connection.evaluate("({url:location.href,title:document.title,state:document.readyState})")}));
          const values=(await adapter.observe(session)).values,observed={cpu:values.concurrency,memory:values.deviceMemory};
          assert.equal(typeof observed.memory,"number");
          if(index===0)baseline=observed;
          else if(index<10)assert.deepEqual(observed,baseline,"Invalid optional hardware must not invent clamped values");
          else {assert.equal(observed.cpu,cases[index].cpuCores);assert.equal(observed.memory,Math.fround(cases[index].memoryGb));}
        } catch(error){parserFailure=error;throw error;} finally {await releaseNativeResources({failure:parserFailure,operations:[()=>connection?.close(),()=>session?adapter.shutdown(session.id):undefined]});}
      }} finally {await new Promise(done=>http.close(done));}
      console.log(JSON.stringify({validationType:"real product-path",entry:"Runtime Adapter native parser",provesLocalApiWorkflow:false,nativeNumericInputs:cases.length,invalidHardwarePreservesNative:true,fractionalAndUnsignedHardwareApplied:true}));
    `], { env: { ...process.env, MASKPILOT_PARSER_ROOT: root, MASKPILOT_PARSER_EXECUTABLE: api.connection.productExecutablePath }, encoding: "utf8", windowsHide: true, timeout: 110000 });
    assert.match(output, /"fractionalAndUnsignedHardwareApplied":true/u); console.log(output.trim());
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-hardware-parser-",api,failure:fixtureFailure,before:[

    ],after:[]});
  }
});
