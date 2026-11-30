import { artifactPath } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeFixture, assertProfileStopAcknowledged, assertNativeProfileAbsent } from "./helpers/native-fixture-cleanup.mjs";

async function deviceProbe() {
  const media = navigator.mediaDevices;
  const permissions = async () => Promise.all(["camera", "microphone"].map(async name => (await navigator.permissions.query({ name })).state));
  const beforePermissions = await permissions();
  const promise = media.enumerateDevices(), first = await promise;
  const repeated = await Promise.all(Array.from({ length: 4 }, () => media.enumerateDevices()));
  const describe = devices => devices.map(device => ({ kind: device.kind, deviceId: device.deviceId, groupId: device.groupId, label: device.label }));
  const description = describe(first);
  const nativeObjects = first.every(device => {
    const expected = device.kind === "audiooutput" ? MediaDeviceInfo.prototype : InputDeviceInfo.prototype;
    const json = device.toJSON();
    return Object.getPrototypeOf(device) === expected && ["deviceId", "groupId", "label", "kind"].every(key => typeof json[key] === "string" && json[key] === device[key]);
  });
  let receiverError, invalidCaptureError;
  try { await media.enumerateDevices.call({}); } catch (error) { receiverError = error.name; }
  try { await media.getUserMedia({ audio: false, video: false }); } catch (error) { invalidCaptureError = error.name; }
  const count = first.length; first.push("caller-array-marker");
  const afterMutation = await media.enumerateDevices();
  return { secure: isSecureContext, count, kinds: description.map(device => device.kind),
    nativeBrand: Object.prototype.toString.call(media), sameObject: media === navigator.mediaDevices,
    nativeMethod: media.enumerateDevices.toString().includes("[native code]"), nativePromise: Object.getPrototypeOf(promise) === Promise.prototype,
    nativeObjects, freshSequences: repeated.every(devices => Array.isArray(devices) && devices !== first) && new Set(repeated).size === repeated.length,
    consistentConcurrent: repeated.every(devices => JSON.stringify(describe(devices)) === JSON.stringify(description)),
    callerMutationIsolated: !afterMutation.includes("caller-array-marker") && afterMutation.length === count,
    receiverError, invalidCaptureError, beforePermissions, afterPermissions: await permissions(), supportedConstraints: media.getSupportedConstraints() };
}

test("Profile media empty filters actual native enumeration and retains permissions and native contracts", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-media-devices-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-media-devices-product-"));
  const server = createServer((_request, response) => { response.writeHead(200, { "Content-Type": "text/html" }); response.end("<!doctype html><title>Native media devices</title>"); });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const profiles = ["primary", "independent"].map(kind => {
    const id = `media-${kind}-${basename(root)}`;
    return { id, fp: id + "-fp", settings: id + "-settings" };
  });
  let api, failure; const running = new Set(), connections = new Map(), observations = []; let baselineConstraints, baselinePermissions;
  async function configure(profile, policy, combined = false) {
    const media = { mediaDevices: policy, plugins: combined ? "hidden" : "real", pdfViewer: "real", speechVoices: combined ? "empty" : "real" };
    const result = await api.request(`/v1/fingerprints/${profile.fp}`, { method: "PATCH", body: { fingerprint: { schema: { media } } } });
    assert.equal(result.status, 200); for (const [key, value] of Object.entries(media)) assert.equal(result.body.fingerprint.schema.media[key], value);
    profile.policy = policy; profile.combined = combined;
  }
  async function launch(profile) {
    observations.push({ phase: "launch-pending", profileId: profile.id });
    await writeFile(join(root, "observations.json"), JSON.stringify(observations, null, 2));
    running.add(profile.id);
    const result = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    observations.push({ phase: "launch-reply", status: result.status, profile: result.body.profile });
    await writeFile(join(root, "observations.json"), JSON.stringify(observations, null, 2));
    assert.equal(result.status, 202, JSON.stringify(result.body));
    const cdp = await connectChromiumPage(profile.port); connections.set(profile.id, cdp); profile.speechObserved = false;
    await cdp.send("Page.navigate", { url: origin });
    for (let i = 0; i < 50 && !(await cdp.evaluate('document.title === "Native media devices"')); i++) await new Promise(done => setTimeout(done, 50));
    assert.equal(await cdp.evaluate("document.title"), "Native media devices");
    await combined(profile, profile.combined);
    const report = await api.request(`/v1/profiles/${profile.id}/diagnostics`, { method: "POST", body: {} }); assert.equal(report.status, 202);
    assert.equal(report.body.report.rows.find(row => row.kind === "planned" && row.requirementId === "media.mediaDevices")?.expected, profile.policy);
  }
  async function stop(profile) {
    connections.get(profile.id)?.close(); connections.delete(profile.id);
    const stopped = await api.request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} });
    assertProfileStopAcknowledged(stopped, profile.id);
    observations.push({ phase: "stop", profile: stopped.body.profile, absence: await assertNativeProfileAbsent({
      profileId: profile.id, executablePath: api.connection.productExecutablePath, userDataRoot: join(root, "profiles")
    }) });
    running.delete(profile.id);
  }
  async function observe(profile, empty) {
    const cdp = connections.get(profile.id);
    const result = await cdp.send("Runtime.evaluate", { expression: `(async()=>{
      const probe=${deviceProbe.toString()}, frame=document.createElement('iframe');const loaded=new Promise(done=>frame.onload=done);frame.src='/frame';document.body.append(frame);
      const popup=window.open('about:blank','_blank');if(!popup)throw Error('Native popup unavailable');
      try {await loaded;const contexts=[await probe(),await frame.contentWindow.eval('('+probe.toString()+')()'),await popup.eval('('+probe.toString()+')()')];
        const worker=await new Promise((done,reject)=>{const url=URL.createObjectURL(new Blob(['postMessage({devices:typeof navigator.mediaDevices,constructor:typeof MediaDevices})']));const worker=new Worker(url);
          worker.onmessage=event=>{worker.terminate();URL.revokeObjectURL(url);done(event.data)};worker.onerror=()=>{worker.terminate();URL.revokeObjectURL(url);reject(Error('Native worker failed'))}});return {contexts,worker};
      }finally{popup.close();frame.remove();}
    })()`, awaitPromise: true, returnByValue: true, userGesture: true });
    observations.push({ phase: "enumeration", profileId: profile.id, empty, result });
    await writeFile(join(root, "observations.json"), JSON.stringify(observations, null, 2));
    assert.equal(result.exceptionDetails, undefined, JSON.stringify(result.exceptionDetails));
    assert.deepEqual(result.result.value.worker, { devices: "undefined", constructor: "undefined" });
    for (const value of result.result.value.contexts) {
      if (empty) assert.equal(value.count, 0); else {
        assert.ok(value.count > 0, "A positive native backend is required before accepting empty output");
        assert.ok(value.kinds.includes("videoinput")); assert.ok(value.kinds.includes("audioinput"));
      }
      assert.equal(value.nativeBrand, "[object MediaDevices]");
      for (const key of ["secure", "sameObject", "nativeMethod", "nativePromise", "nativeObjects", "freshSequences", "consistentConcurrent", "callerMutationIsolated"]) assert.equal(value[key], true, key);
      assert.equal(value.receiverError, "TypeError"); assert.equal(value.invalidCaptureError, "TypeError");
      assert.deepEqual(value.beforePermissions, value.afterPermissions, "Enumeration must not grant or change capture permissions");
      baselinePermissions ??= value.beforePermissions; baselineConstraints ??= value.supportedConstraints;
      assert.deepEqual(value.beforePermissions, baselinePermissions); assert.deepEqual(value.supportedConstraints, baselineConstraints);
    }
  }
  async function combined(profile, empty) {
    const value = await connections.get(profile.id).evaluate(`(async()=>{
      let events=0;const synthesis=speechSynthesis,listener=()=>events++;synthesis.addEventListener('voiceschanged',listener);
      try {synthesis.getVoices();const deadline=Date.now()+4000;while(((${!profile.speechObserved}&&!events)||(${!empty}&&!synthesis.getVoices().length))&&Date.now()<deadline)await new Promise(done=>setTimeout(done,50));
        return {events,voices:synthesis.getVoices().length,plugins:navigator.plugins.length,pdf:navigator.pdfViewerEnabled};
      }finally{synthesis.removeEventListener('voiceschanged',listener);}
    })()`);
    observations.push({ phase: "combined", profileId: profile.id, empty, value });
    await writeFile(join(root, "observations.json"), JSON.stringify(observations, null, 2));
    if (!profile.speechObserved) assert.ok(value.events > 0, "Initial native voice callback must be observed before Diagnose can load the catalog");
    profile.speechObserved = true;
    if (empty) { assert.equal(value.voices, 0); assert.equal(value.plugins, 0); assert.equal(value.pdf, false); }
    else { assert.ok(value.voices > 0); assert.equal(value.plugins, 5); assert.equal(value.pdf, true); }
  }
  try {
    api = await startLocalApi(root);
    for (const profile of profiles) assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: profile.id, name: "Controlled media devices", fingerprintId: profile.fp,
      browserStorageId: profile.id + "-storage", proxyId: profile.id + "-proxy", runtimeSettingsId: profile.settings
    } } })).status, 201);
    for (const profile of profiles) {
      const listener = createServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done)); profile.port = listener.address().port; await new Promise(done => listener.close(done));
      assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: { mode: "headless", launchArgs: {
        allowlist: ["--remote-debugging-port=*", "--use-fake-device-for-media-stream"], extraArgs: [`--remote-debugging-port=${profile.port}`, "--use-fake-device-for-media-stream"]
      } } } })).status, 200); await configure(profile, "real");
    }
    await launch(profiles[0]); await observe(profiles[0], false); await combined(profiles[0], false); await stop(profiles[0]);
    await launch(profiles[1]); await observe(profiles[1], false);
    await configure(profiles[0], "empty", true); await launch(profiles[0]); await observe(profiles[0], true); await combined(profiles[0], true); await observe(profiles[1], false);
    const before = (await api.request("/v1/fingerprints")).body.fingerprints.find(value => value.id === profiles[0].fp);
    for (const mediaDevices of ["invalid", "EMPTY", false, []]) {
      assert.equal((await api.request(`/v1/fingerprints/${profiles[0].fp}`, { method: "PATCH", body: { fingerprint: { schema: { media: { mediaDevices } } } } })).status, 400);
      assert.deepEqual((await api.request("/v1/fingerprints")).body.fingerprints.find(value => value.id === profiles[0].fp), before);
    }
    await configure(profiles[0], "real"); await observe(profiles[0], true); await stop(profiles[0]);
    await launch(profiles[0]); await observe(profiles[0], false); await stop(profiles[0]);
    await configure(profiles[0], "empty"); await stop(profiles[1]); await api.stop(); api = await startLocalApi(root);
    await launch(profiles[0]); await observe(profiles[0], true); await stop(profiles[0]);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API -> Profile -> owned Chromium", nativeSyntheticDeviceBackend: true,
      physicalHardwareOrCaptureProven: false, nativeContractsAndPermissionQueries: true, concurrentEnumeration: true, contexts: ["page", "iframe", "popup"],
      workerNotApplicable: true, combinedMediaPolicies: true, resourceRollback: true, isolatedRunningSnapshotsAndPersistentRelaunch: true, formalDesktopWorkflowProven: false }));
  } catch(error){failure=error;throw error;}finally {
    await cleanupNativeFixture({root,prefix:"maskpilot-media-devices-product-",failure,operations:[
      ()=>writeFile(artifactPath("tests", `mp-078-i24-media-observations-${process.pid}.json`),JSON.stringify(observations,null,2)),
      ...[...connections.values()].map(connection=>()=>connection.close()),
      ...[...running].map(id=>async()=>{
        assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}}),id);
        await assertNativeProfileAbsent({profileId:id,executablePath:api.connection.productExecutablePath,userDataRoot:join(root,"profiles")});
      }),
      ()=>api?.stop(),()=>new Promise(done=>server.close(done))
    ]});
  }
});


test("native media parser preserves baseline except exact empty and forwards media-only configuration", { timeout: 150000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-media-devices-parser-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-media-devices-parser-"));
  let api, failure;
  try {
    api = await startLocalApi(root);
    const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import assert from "node:assert/strict";import {execFileSync} from "node:child_process";import {readFile,writeFile} from "node:fs/promises";import {join,basename} from "node:path";
      import {createServer} from "node:http";import {createFingerprint} from "./src/fingerprint-core/index.ts";
      import {createExecutionPlan} from "./src/browser-bridge/index.ts";import {createChromiumProcessRuntimeAdapter} from "./tests/helpers/native-runtime-adapter.mjs";
      import {connectChromiumPage,connectChromiumWebSocket,navigateChromiumFixture} from "./tests/helpers/chromium-cdp.mjs";
      import {releaseNativeResources,assertNativeProfileAbsent} from "./tests/helpers/native-fixture-cleanup.mjs";
      import {artifactPath} from "./scripts/artifacts/paths.mjs";
      const root=process.env.MASKPILOT_MEDIA_PARSER_ROOT,probe=${JSON.stringify(deviceProbe.toString())};
      const server=createServer((_request,response)=>{response.writeHead(200,{"Content-Type":"text/html"});response.end("<!doctype html><title>Native device parser</title>");});
      await new Promise(done=>server.listen(0,"127.0.0.1",done));
      const adapter=createChromiumProcessRuntimeAdapter({defaultExecutablePath:process.env.MASKPILOT_MEDIA_PARSER_EXECUTABLE,defaultUserDataRoot:root});
      const base=createExecutionPlan({profileId:"parser",fingerprint:createFingerprint({id:"parser-fp",name:"Parser"}),runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const cases=[undefined,null,[],{},{mediaDevices:"real"},{mediaDevices:"metadata"},{mediaDevices:"EMPTY"},{mediaDevices:true},{mediaDevices:[]},{mediaDevices:"empty"}];
      const observations=[];let failure;
      try {for(let index=0;index<cases.length;index++) {
        const listener=createServer();await new Promise(done=>listener.listen(0,"127.0.0.1",done));const port=listener.address().port;await new Promise(done=>listener.close(done));
        const id="media-parser-"+basename(root)+"-"+index,path=join(root,id+".json");await writeFile(path,JSON.stringify({schemaVersion:1,profileId:id,fingerprint:{media:cases[index]}}));let session,connection,caseFailure;
        const row={index,id,phase:"launch-pending"};observations.push(row);await writeFile(join(root,"observations.json"),JSON.stringify(observations,null,2));
        try {
          session=await adapter.launch({sessionId:id,adapterKind:"chromium",plan:{...base,id,profileId:id},runtimeConfigPath:path,
            startupUrl:"about:blank",launchArgs:["--remote-debugging-port="+port,"--use-fake-device-for-media-stream"],requestedAt:new Date()});
          row.phase="running";row.session=session;await writeFile(join(root,"observations.json"),JSON.stringify(observations,null,2));assert.equal(session.status,"running");
          connection=await connectChromiumPage(port);await navigateChromiumFixture(connection,"http://127.0.0.1:"+server.address().port+"/");let ready;
          for(let i=0;i<40;i++){ready=await connection.evaluate("document.title === 'Native device parser'");if(ready)break;await new Promise(done=>setTimeout(done,50));}assert.ok(ready,ready?undefined:JSON.stringify({stage:"controlled-parser-fixture",caseIndex:index,page:await connection.evaluate("({url:location.href,title:document.title,state:document.readyState})")}));
          const actual=await connection.evaluate("("+probe+")()");
          row.phase="observed";row.actual=actual;await writeFile(join(root,"observations.json"),JSON.stringify(observations,null,2));
          for(const key of ["nativeObjects","nativePromise","freshSequences","consistentConcurrent","callerMutationIsolated","nativeMethod"])assert.equal(actual[key],true,key);
          assert.equal(actual.receiverError,"TypeError");assert.equal(actual.invalidCaptureError,"TypeError");assert.deepEqual(actual.beforePermissions,actual.afterPermissions);
          if(index===cases.length-1) {
            assert.equal(actual.count,0,"Only exact empty enumeration policy applies");
            const version=await(await fetch("http://127.0.0.1:"+port+"/json/version")).json();const browser=await connectChromiumWebSocket(version.webSocketDebuggerUrl);
            try {
              const processes=await browser.send("SystemInfo.getProcessInfo");const renderers=processes.processInfo.filter(info=>info.type==="renderer");assert.ok(renderers.length>0);
              const lines=[];
              for(const info of renderers) {
                assert.ok(Number.isInteger(info.id)&&info.id>0);
                if(process.platform==="win32")lines.push(execFileSync("powershell",["-NoProfile","-Command","(Get-CimInstance Win32_Process -Filter 'ProcessId="+info.id+"').CommandLine"],{encoding:"utf8",windowsHide:true,timeout:10000}));
                else if(process.platform==="linux")lines.push(await readFile("/proc/"+info.id+"/cmdline","utf8"));
                else lines.push(execFileSync("ps",["-p",String(info.id),"-o","command="],{encoding:"utf8",timeout:10000}));
              }
              assert.ok(lines.some(line=>line.includes("--maskpilot-renderer-config=")&&line.includes("mediaDevices")&&line.includes("empty")),"Media-only native policy must actually reach renderer arguments");
            } finally {browser.close();}
          } else assert.ok(actual.count>0,"Absent malformed real and metadata policies retain positive native backend");
        }catch(error){caseFailure=error;row.error={name:error.name,message:error.message};throw error;}finally {
          await releaseNativeResources({failure:caseFailure,operations:[()=>connection?.close(),async()=>{
            const owned=session??await adapter.status(id);
            if(owned){assert.equal(owned.id,id);assert.equal(owned.profileId,id);const stopped=await adapter.shutdown(id);
              assert.equal(stopped.id,id);assert.equal(stopped.profileId,id);assert.equal(stopped.status,"stopped");row.stopped=stopped;}
          },async()=>{row.absence=await assertNativeProfileAbsent({profileId:id,executablePath:process.env.MASKPILOT_MEDIA_PARSER_EXECUTABLE,userDataRoot:root});},
            ()=>writeFile(join(root,"observations.json"),JSON.stringify(observations,null,2))
          ]});
        }
      }}catch(error){failure=error;throw error;}finally{await releaseNativeResources({failure,operations:[
        ()=>writeFile(artifactPath('tests','mp-078-i24-media-parser-'+process.pid+'.json'),JSON.stringify(observations,null,2)),
        ()=>new Promise(done=>server.close(done))
      ]});}
      console.log(JSON.stringify({validationType:"real product-path",entry:"Runtime Adapter native parser",provesLocalApiWorkflow:false,nativeInputs:cases.length,
        syntheticNativeDeviceBackend:true,physicalHardwareProven:false,onlyExactEmptyApplies:true,actualMediaOnlyRendererArguments:true,nativeContractsAndPermissionQueries:true}));
    `], {env:{...process.env,MASKPILOT_MEDIA_PARSER_ROOT:root,MASKPILOT_MEDIA_PARSER_EXECUTABLE:api.connection.productExecutablePath},encoding:"utf8",windowsHide:true,timeout:140000});
    assert.match(output, /"onlyExactEmptyApplies":true/); console.log(output.trim());
  }catch(error){failure=error;if(error.stdout)console.log(String(error.stdout));throw error;}finally {
    await cleanupNativeFixture({root,prefix:"maskpilot-media-devices-parser-",failure,
      retainReason:failure?"parser-outcome-unconfirmed":undefined,operations:[()=>api?.stop()]});
  }
});
