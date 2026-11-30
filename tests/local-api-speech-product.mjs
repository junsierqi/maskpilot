import "../scripts/artifacts/environment.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";

async function availablePort() {
  const server = createPortServer(); await new Promise(done => server.listen(0, "127.0.0.1", done));
  const port = server.address().port; await new Promise(done => server.close(done)); return port;
}

async function speechProbe(expectCatalogUpdate = true, expectNonempty = false) {
  const synthesis = window.speechSynthesis;
  let events = 0;
  const eventCounts = [];
  const listener = () => { events++; eventCounts.push(synthesis.getVoices().length); };
  synthesis.addEventListener("voiceschanged", listener);
  try {
    synthesis.getVoices();
    const deadline = Date.now() + 4000;
    // A native update may contain an interim empty list; positive controls need voices.
    while (((expectCatalogUpdate && events === 0) || (expectNonempty && synthesis.getVoices().length === 0)) && Date.now() < deadline) {
      await new Promise(done => setTimeout(done, 50));
    }
    const voices = synthesis.getVoices(), again = synthesis.getVoices();
    const details = voices.map(voice => ({
      nativePrototype: Object.getPrototypeOf(voice) === SpeechSynthesisVoice.prototype,
      stringAttributes: [voice.name, voice.lang, voice.voiceURI].every(value => typeof value === "string"),
      booleanAttributes: typeof voice.localService === "boolean" && typeof voice.default === "boolean",
      readonlyAttributes: ["name", "lang", "voiceURI", "localService", "default"].every(key => Object.getOwnPropertyDescriptor(SpeechSynthesisVoice.prototype, key).set === undefined)
    }));
    let receiverError;
    try { synthesis.getVoices.call({}); } catch (error) { receiverError = error.name; }
    const beforeMutation = voices.length;
    voices.push("caller-array-marker");
    const afterMutation = synthesis.getVoices();
    const utterance = new SpeechSynthesisUtterance("Native object compatibility only");
    return { count: beforeMutation, events, eventCounts, nativeBrand: Object.prototype.toString.call(synthesis),
      sameObject: synthesis === window.speechSynthesis, arrayResult: Array.isArray(voices), freshSequence: voices !== again,
      nativeGetter: synthesis.getVoices.toString().includes("[native code]"), receiverError,
      mutationIsolated: afterMutation.length === beforeMutation && !afterMutation.includes("caller-array-marker"),
      nativeVoiceObjects: details.every(value => Object.values(value).every(Boolean)),
      nativeUtterance: Object.getPrototypeOf(utterance) === SpeechSynthesisUtterance.prototype && utterance.voice === null,
      state: { pending: synthesis.pending, speaking: synthesis.speaking, paused: synthesis.paused } };
  } finally { synthesis.removeEventListener("voiceschanged", listener); }
}

async function speechContexts(probeSource, mainIsFresh, expectNonempty) {
  const popup = window.open("about:blank", "_blank");
  if (!popup) throw new Error("Controlled native speech popup is unavailable.");
  const frame = document.createElement("iframe");
  const loaded = new Promise(done => { frame.onload = done; }); frame.src = "/speech-frame"; document.body.append(frame);
  try {
    await loaded;
    const main = await (0, eval)(`(${probeSource})(${mainIsFresh},${expectNonempty})`);
    const iframe = await frame.contentWindow.eval(`(${probeSource})(true,${expectNonempty})`);
    const opened = await popup.eval(`(${probeSource})(true,${expectNonempty})`);
    const worker = await new Promise((done, reject) => {
      const url = URL.createObjectURL(new Blob(['postMessage({synthesis:typeof speechSynthesis,constructor:typeof SpeechSynthesis,voice:typeof SpeechSynthesisVoice})'], { type: "application/javascript" }));
      const worker = new Worker(url);
      worker.onmessage = event => { worker.terminate(); URL.revokeObjectURL(url); done(event.data); };
      worker.onerror = () => { worker.terminate(); URL.revokeObjectURL(url); reject(new Error("Speech exposure worker failed.")); };
    });
    return { page: main, iframe, popup: opened, worker };
  } finally { popup.close(); frame.remove(); }
}

test("Profile speech empty filters the native catalog and preserves native objects events and isolation", { timeout: 150000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-speech-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-speech-product-"));
  const server = createServer((_request, response) => { response.writeHead(200, { "Content-Type": "text/html" }); response.end("<!doctype html><title>Controlled native speech</title>"); });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const profiles = [
    { id: "profile-1", fingerprint: "fingerprint-1", settings: "runtime-settings-1", policy: "real", port: await availablePort() },
    { id: "speech-independent", fingerprint: "speech-independent-fp", settings: "speech-independent-settings", policy: "real", port: await availablePort() }
  ];
  let api; const running = new Set(), connections = new Map();
  async function configure(profile, policy) {
    const result = await api.request(`/v1/fingerprints/${profile.fingerprint}`, { method: "PATCH", body: { fingerprint: { schema: { media: { speechVoices: policy } } } } });
    assert.equal(result.status, 200); assert.equal(result.body.fingerprint.schema.media.speechVoices, policy); profile.policy = policy;
  }
  async function launch(profile) {
    const result = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    if (result.body.profile?.status === "running") running.add(profile.id);
    assert.equal(result.status, 202, JSON.stringify(result.body)); const connection = await connectChromiumPage(profile.port); connections.set(profile.id, connection);
    assert.equal((await connection.send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/` })).errorText, undefined);
    let ready;
    for (let i = 0; i < 40; i++) { ready = await connection.evaluate('document.title === "Controlled native speech"'); if (ready) break; await new Promise(done => setTimeout(done, 50)); }
    assert.ok(ready);
  }
  async function stop(profile) {
    connections.get(profile.id)?.close(); connections.delete(profile.id);
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} }), profile.id); running.delete(profile.id);
  }
  async function observe(profile, expectedPolicy, fresh = true) {
    const result = await connections.get(profile.id).send("Runtime.evaluate", {
      expression: `(${speechContexts.toString()})(${JSON.stringify(speechProbe.toString())},${fresh},${expectedPolicy === "real"})`, awaitPromise: true, returnByValue: true, userGesture: true
    });
    assert.equal(result.exceptionDetails, undefined, JSON.stringify(result.exceptionDetails));
    const observed = result.result.value;
    for (const [name, value] of Object.entries(observed)) {
      if (name === "worker") { assert.deepEqual(value, { synthesis: "undefined", constructor: "undefined", voice: "undefined" }); continue; }
      if (name !== "page" || fresh) assert.ok(value.events > 0, `${name}: require an actual native catalog callback before accepting its list`);
      if (expectedPolicy === "empty") { assert.equal(value.count, 0, `${name}: empty policy must suppress a populated native catalog`); assert.ok(value.eventCounts.every(count => count === 0)); }
      else assert.ok(value.count > 0, `${name}: native installed voices are required as the real-mode positive control`);
      assert.equal(value.nativeBrand, "[object SpeechSynthesis]", name);
      for (const key of ["sameObject", "arrayResult", "freshSequence", "nativeGetter", "mutationIsolated", "nativeVoiceObjects", "nativeUtterance"]) assert.equal(value[key], true, `${name}/${key}`);
      assert.equal(value.receiverError, "TypeError", name); assert.deepEqual(value.state, { pending: false, speaking: false, paused: false });
    }
    return observed;
  }
  let fixtureFailure;
  try {
    api = await startLocalApi(root, { ipc: true });
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: profiles[1].id, name: "Independent native speech", fingerprintId: profiles[1].fingerprint,
      browserStorageId: "speech-independent-storage", proxyId: "speech-independent-proxy", runtimeSettingsId: profiles[1].settings
    } } })).status, 201);
    for (const profile of profiles) {
      await configure(profile, "real");
      assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: {
        mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${profile.port}`] }
      } } })).status, 200);
    }
    await launch(profiles[0]); await observe(profiles[0], "real"); await stop(profiles[0]);
    await launch(profiles[1]); await observe(profiles[1], "real");
    await configure(profiles[0], "empty"); await launch(profiles[0]); await observe(profiles[0], "empty");
    const beforeRejected = (await api.request("/v1/fingerprints")).body.fingerprints.find(value => value.id === profiles[0].fingerprint);
    assert.equal((await api.request(`/v1/fingerprints/${profiles[0].fingerprint}`, { method: "PATCH", body: { fingerprint: { schema: { media: { speechVoices: "invalid" } } } } })).status, 400);
    const stored = (await api.request("/v1/fingerprints")).body.fingerprints.find(value => value.id === profiles[0].fingerprint);
    assert.deepEqual(stored, beforeRejected, "Rejected policy must preserve the complete stored resource");
    await observe(profiles[0], "empty", false); await observe(profiles[1], "real", false);
    await configure(profiles[0], "real"); await observe(profiles[0], "empty", false);
    await stop(profiles[0]); await launch(profiles[0]); await observe(profiles[0], "real");
    await stop(profiles[0]); await configure(profiles[0], "empty"); await stop(profiles[1]); await api.stop(); api = await startLocalApi(root, { ipc: true });
    await launch(profiles[0]); await observe(profiles[0], "empty"); await stop(profiles[0]);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API Profile launch -> owned Chromium", contexts: ["page", "iframe", "popup"],
      nativePositiveCatalog: true, emptyAfterNativeCatalogCallback: true, nativeBindingsAndEvents: true, freshSequencesAndMutationIsolation: true,
      invalidPolicyRollback: true, profileAndRunningSnapshotIsolation: true, realRestorationAndPersistentRelaunch: true,
      workerSpeechNotApplicable: true, speechPlaybackOrPhysicalVoiceIdentityProven: false, formalDesktopWorkflowProven: false }));
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-speech-product-",api,failure:fixtureFailure,before:[
      ...[...connections.values()].map(connection=>()=>connection.close()),
      ...profiles.filter(profile=>running.has(profile.id)).map(profile=>async()=>assertProfileStopAcknowledged(await api.request(`/v1/profiles/${profile.id}/stop`,{method:"POST",body:{}}),profile.id))
    ],after:[()=>new Promise(done=>server.close(done))]});
  }
});

test("native speech parser preserves default catalog for absent malformed and nonempty policies", { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-speech-parser-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-speech-parser-"));
  let api;
  let fixtureFailure;
  try {
    api = await startLocalApi(root, { ipc: true });
    const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import assert from "node:assert/strict";import {execFileSync} from "node:child_process";import {readFile,writeFile} from "node:fs/promises";import {join} from "node:path";
      import {createServer} from "node:http";import {createServer as netServer} from "node:net";
      import {createFingerprint} from "./src/fingerprint-core/index.ts";import {createExecutionPlan} from "./src/browser-bridge/index.ts";
      import {createChromiumProcessRuntimeAdapter} from "./tests/helpers/native-runtime-adapter.mjs";
      import {releaseNativeResources} from "./tests/helpers/native-fixture-cleanup.mjs";
import {connectChromiumPage,connectChromiumWebSocket,navigateChromiumFixture} from "./tests/helpers/chromium-cdp.mjs";
      const root=process.env.MASKPILOT_SPEECH_PARSER_ROOT,probe=${JSON.stringify(speechProbe.toString())};
      const server=createServer((_request,response)=>{response.writeHead(200,{"Content-Type":"text/html"});response.end("<!doctype html><title>Native speech parser</title>");});
      await new Promise(done=>server.listen(0,"127.0.0.1",done));
      const adapter=createChromiumProcessRuntimeAdapter({defaultExecutablePath:process.env.MASKPILOT_SPEECH_PARSER_EXECUTABLE,defaultUserDataRoot:root});
      const base=createExecutionPlan({profileId:"parser",fingerprint:createFingerprint({id:"parser-fp",name:"Parser"}),runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const cases=[undefined,null,[],{}, {speechVoices:"real"},{speechVoices:"custom"},{speechVoices:"EMPTY"},{speechVoices:true},{speechVoices:[]},{speechVoices:"empty"}];
      try {for(let index=0;index<cases.length;index++) {
        const listener=netServer();await new Promise(done=>listener.listen(0,"127.0.0.1",done));const port=listener.address().port;await new Promise(done=>listener.close(done));
        const id="speech-parser-"+index,path=join(root,id+".json");await writeFile(path,JSON.stringify({schemaVersion:1,profileId:id,fingerprint:{media:cases[index]}}));let session,connection,parserFailure;
        try {
          session=await adapter.launch({sessionId:id,adapterKind:"chromium",plan:{...base,id,profileId:id},runtimeConfigPath:path,
            startupUrl:"about:blank",launchArgs:["--remote-debugging-port="+port],requestedAt:new Date()});assert.equal(session.status,"running");
          connection=await connectChromiumPage(port);await navigateChromiumFixture(connection,"http://127.0.0.1:"+server.address().port+"/");let ready;
          for(let i=0;i<40;i++){ready=await connection.evaluate("document.title === 'Native speech parser'");if(ready)break;await new Promise(done=>setTimeout(done,50));}assert.ok(ready,ready?undefined:JSON.stringify({stage:"controlled-parser-fixture",caseIndex:index,page:await connection.evaluate("({url:location.href,title:document.title,state:document.readyState})")}));
          const actual=await connection.evaluate("("+probe+")(true,"+(index!==cases.length-1)+")");assert.ok(actual.events>0,JSON.stringify({index,input:cases[index],actual,reason:"Native catalog update required before checking parser outcome"}));
          assert.equal(actual.nativeGetter,true);assert.equal(actual.receiverError,"TypeError");assert.equal(actual.freshSequence,true);assert.equal(actual.mutationIsolated,true);
          if(index===cases.length-1) {
            assert.equal(actual.count,0,"Only exact empty policy applies");
            const version=await(await fetch("http://127.0.0.1:"+port+"/json/version")).json();const browser=await connectChromiumWebSocket(version.webSocketDebuggerUrl);
            try {
              const processes=await browser.send("SystemInfo.getProcessInfo");const renderers=processes.processInfo.filter(info=>info.type==="renderer");assert.ok(renderers.length>0);
              const lines=[];
              for(const info of renderers) {
                assert.ok(Number.isInteger(info.id)&&info.id>0);
                if(process.platform==="win32") lines.push(execFileSync("powershell",["-NoProfile","-Command","(Get-CimInstance Win32_Process -Filter 'ProcessId="+info.id+"').CommandLine"],{encoding:"utf8",windowsHide:true,timeout:10000}));
                else if(process.platform==="linux") lines.push(await readFile("/proc/"+info.id+"/cmdline","utf8"));
                else lines.push(execFileSync("ps",["-p",String(info.id),"-o","command="],{encoding:"utf8",timeout:10000}));
              }
              assert.ok(lines.some(line=>line.includes("--maskpilot-renderer-config=")&&line.includes("speechVoices")&&line.includes("empty")),"Media-only configuration must actually be forwarded in renderer arguments");
            } finally {browser.close();}
          } else assert.ok(actual.count>0,JSON.stringify({index,input:cases[index],actual,reason:"Absent or malformed native policy must preserve installed voices"}));
        } catch(error){parserFailure=error;throw error;} finally {await releaseNativeResources({failure:parserFailure,operations:[()=>connection?.close(),()=>session?adapter.shutdown(session.id):undefined]});}
      }} finally {await new Promise(done=>server.close(done));}
      console.log(JSON.stringify({validationType:"real product-path",entry:"Runtime Adapter native parser",provesLocalApiWorkflow:false,
        nativeInputs:cases.length,defaultCatalogPositive:true,onlyExactEmptyApplies:true,mediaOnlyRendererForwarding:true,nativeEventsAndSequencesPreserved:true}));
    `], { env: { ...process.env, MASKPILOT_SPEECH_PARSER_ROOT: root, MASKPILOT_SPEECH_PARSER_EXECUTABLE: api.connection.productExecutablePath },
      encoding: "utf8", windowsHide: true, timeout: 110000 });
    assert.match(output, /"onlyExactEmptyApplies":true/); console.log(output.trim());
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-speech-parser-",api,failure:fixtureFailure,before:[

    ],after:[]});
  }
});
