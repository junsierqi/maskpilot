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

async function freePort() {
  const server = createPortServer(); await new Promise(done => server.listen(0, "127.0.0.1", done));
  const port = server.address().port; await new Promise(done => server.close(done)); return port;
}

test("native audio stable policy preserves mutable buffers and coherent analyser reads", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-audio-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-audio-product-"));
  const http = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html" }); response.end("<!doctype html><title>Controlled native audio</title>");
  });
  await new Promise(done => http.listen(0, "127.0.0.1", done));
  let api; const running = new Set(), connections = new Map();
  const profiles = [{ id: "profile-1", fingerprint: "fingerprint-1", settings: "runtime-settings-1" },
    { id: "audio-b", fingerprint: "audio-b-fp", settings: "audio-b-settings" }];
  async function policy(profile, value) {
    assert.equal((await api.request(`/v1/fingerprints/${profile.fingerprint}`, {
      method: "PATCH", body: { fingerprint: { schema: { graphics: { audioNoise: value } } } }
    })).status, 200);
  }
  async function launch(profile) {
    const response = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    if (response.body.profile?.status === "running") running.add(profile.id);
    assert.equal(response.status, 202, JSON.stringify(response.body));
    const connection = await connectChromiumPage(profile.port); connections.set(profile.id, connection);
    await connection.send("Page.navigate", { url: `http://127.0.0.1:${http.address().port}/` });
    let ready = false;
    for (let attempt = 0; attempt < 40; attempt++) {
      ready = await connection.evaluate("document.title === 'Controlled native audio'"); if (ready) break;
      await new Promise(done => setTimeout(done, 50));
    }
    assert.ok(ready);
  }
  async function stop(profile) {
    connections.get(profile.id)?.close(); connections.delete(profile.id);
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} }), profile.id); running.delete(profile.id);
  }
  async function observe(profile, contexts = false) {
    const response = await connections.get(profile.id).send("Runtime.evaluate", {
      expression: `(${audioContexts.toString()})(${audioProbe.toString()},${contexts})`, awaitPromise: true, returnByValue: true, userGesture: true
    });
    assert.equal(response.exceptionDetails, undefined, JSON.stringify(response.exceptionDetails));
    const result = response.result.value;
    for (const value of Object.values(result)) assert.deepEqual(value, result.page, "Applicable contexts must share one audio identity and native behavior");
    return result.page;
  }
  let fixtureFailure;
  try {
    api = await startLocalApi(root, { ipc: true });
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: profiles[1].id, name: "Independent native audio", fingerprintId: profiles[1].fingerprint,
      browserStorageId: "audio-b-bs", proxyId: "audio-b-proxy", runtimeSettingsId: profiles[1].settings
    } } })).status, 201);
    for (const profile of profiles) {
      profile.port = await freePort();
      assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: {
        mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${profile.port}`] }
      } } })).status, 200);
    }
    await policy(profiles[0], "off"); await policy(profiles[1], "stable");
    await launch(profiles[0]); await launch(profiles[1]);
    const off = await observe(profiles[0], true), stableB = await observe(profiles[1], true);
    assert.equal(off.nonzero, true); assert.equal(stableB.nonzero, true);
    assert.deepEqual(stableB.specialGenerated, off.specialGenerated, "Generated nonfinite and signed-zero handling must remain native");
    assert.notEqual(stableB.pcm, off.pcm, "Stable policy must affect a genuine generated signal");
    assert.notEqual(stableB.time, off.time, "Analyser time readback must honor the policy");
    assert.notEqual(stableB.frequency, off.frequency, "Analyser FFT input must honor the same policy");
    assert.deepEqual(await observe(profiles[1]), stableB, "Repeated reads must not accumulate perturbation");
    await policy(profiles[0], "stable");
    assert.deepEqual(await observe(profiles[0]), off, "Running configuration is immutable");
    await stop(profiles[0]); await launch(profiles[0]); const stableA = await observe(profiles[0], true);
    assert.notEqual(stableA.pcm, off.pcm); assert.notEqual(stableA.pcm, stableB.pcm, "Independent Fingerprint resources have independent stable patterns");
    assert.deepEqual(await observe(profiles[1]), stableB);
    await policy(profiles[0], "off"); await stop(profiles[0]); await launch(profiles[0]);
    assert.deepEqual(await observe(profiles[0]), off, "Disabling the policy restores baseline behavior");
    await policy(profiles[0], "stable"); await stop(profiles[0]); await stop(profiles[1]);
    await api.stop(); api = await startLocalApi(root, { ipc: true }); await launch(profiles[0]);
    assert.deepEqual(await observe(profiles[0], true), stableA, "Persisted identity must survive independent API/browser restart");
    assert.equal((await api.request(`/v1/fingerprints/${profiles[0].fingerprint}`, { method: "PATCH", body: {
      fingerprint: { schema: { graphics: { audioNoise: "random" } } }
    } })).status, 400);
    const persisted = (await api.request("/v1/fingerprints")).body.fingerprints.find(row => row.id === profiles[0].fingerprint);
    assert.equal(persisted.schema.graphics.audioNoise, "stable");
    assert.deepEqual(await observe(profiles[0]), stableA, "Rejected policy must preserve stored and running identity");
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API owned Chromium", nativeGeneratedSignalControl: true,
      stablePcmAndAnalyser: true, contexts: ["page", "iframe", "popup"], mutableBuffersAndCopyBounds: true,
      nativeSilenceAndErrors: true, floatByteQuantization: true, repeatedReadsAndPersistedRelaunch: true,
      profileIsolationAndDefaultRestoration: true, hardwareIdentityOrDetectionResistanceProven: false, formalDesktopWorkflowProven: false }));
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-audio-product-",api,failure:fixtureFailure,before:[
      ...[...connections.values()].map(connection=>()=>connection.close()),
      ...[...running].map(id=>async()=>assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}}),id))
    ],after:[()=>new Promise(done=>http.close(done))]});
  }
});

async function audioContexts(probe, includeContexts) {
  const result = { page: await probe() }; if (!includeContexts) return result;
  const frame = document.createElement("iframe");
  try {
    const loaded = new Promise(done => { frame.onload = done; }); frame.srcdoc = "<!doctype html><title>Native audio frame</title>";
    document.body.append(frame); await loaded; result.iframe = await frame.contentWindow.eval(`(${probe.toString()})()`);
  } finally { frame.remove(); }
  const popup = window.open("about:blank", "_blank"); if (!popup) throw new Error("Controlled native audio popup unavailable.");
  try { result.popup = await popup.eval(`(${probe.toString()})()`); } finally { popup.close(); }
  return result;
}

async function audioProbe() {
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const equal = (a, b) => a.length === b.length && a.every((v, i) => Object.is(v, b[i]));
  const hash = async values => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", values.buffer)), v => v.toString(16).padStart(2, "0")).join("");
  const context = new OfflineAudioContext(2, 5000, 44100), oscillator = context.createOscillator(), compressor = context.createDynamicsCompressor();
  oscillator.type = "triangle"; oscillator.frequency.value = 10000;
  oscillator.connect(compressor); compressor.connect(context.destination); oscillator.start();
  let eventBuffer; context.oncomplete = event => { eventBuffer = event.renderedBuffer; };
  const buffer = await context.startRendering();
  check(buffer === eventBuffer && buffer.length === 5000 && buffer.sampleRate === 44100 && buffer.numberOfChannels === 2, "Native completion buffer contract changed");
  const copy = new Float32Array(buffer.length); buffer.copyFromChannel(copy, 0);
  const data = buffer.getChannelData(0), snapshot = data.slice();
  check(equal(copy, snapshot) && equal(buffer.getChannelData(0), snapshot), "Native AudioBuffer read paths differ or accumulate noise");
  check(snapshot.every(Number.isFinite), "Generated audio must remain finite");
  const pcm = await hash(snapshot), nonzero = snapshot.some(value => value !== 0);
  const tail = new Float32Array(8).fill(123); buffer.copyFromChannel(tail, 0, buffer.length - 3);
  check(equal(tail.slice(0, 3), snapshot.slice(-3)) && tail.slice(3).every(value => value === 123), "Native partial copy bounds changed");
  buffer.copyFromChannel(tail, 0, buffer.length); check(tail.slice(3).every(value => value === 123), "Out-of-range copy changed data");
  data[5] = 0.125; const edited = new Float32Array(1); buffer.copyFromChannel(edited, 0, 5); check(edited[0] === 0.125, "Mutable getChannelData writes lost");
  buffer.copyToChannel(new Float32Array([0.375]), 0, 7); check(buffer.getChannelData(0)[7] === 0.375, "copyToChannel writes lost");
  let error; try { buffer.getChannelData(2); } catch (value) { error = value.name; } check(error === "IndexSizeError", "Native invalid channel error changed");
  error = undefined; try { buffer.copyFromChannel(new Float32Array(1), 2); } catch (value) { error = value.name; } check(error === "IndexSizeError", "Native copy channel error changed");
  const manual = new AudioBuffer({ length: 4, sampleRate: 44100 }); manual.copyToChannel(new Float32Array([NaN, Infinity, -Infinity, -0]), 0);
  const special = new Float32Array(4); manual.copyFromChannel(special, 0);
  check(Number.isNaN(special[0]) && special[1] === Infinity && special[2] === -Infinity && Object.is(special[3], -0), "Explicit user buffer samples changed");
  const exceptionalContext = new OfflineAudioContext(1, 4, 44100), exceptionalSource = exceptionalContext.createBufferSource();
  exceptionalSource.buffer = manual; exceptionalSource.connect(exceptionalContext.destination); exceptionalSource.start();
  const exceptionalBuffer = await exceptionalContext.startRendering();
  const specialGenerated = Array.from(exceptionalBuffer.getChannelData(0), value => Number.isNaN(value) ? "NaN"
    : value === Infinity ? "Infinity" : value === -Infinity ? "-Infinity" : Object.is(value, -0) ? "-0" : String(value));
  const silent = await new OfflineAudioContext(1, 256, 44100).startRendering(); check(silent.getChannelData(0).every(value => value === 0), "Native silence changed");
  const analysis = new OfflineAudioContext(1, 4096, 44100), source = analysis.createConstantSource(), analyser = analysis.createAnalyser();
  analyser.fftSize = 512; analyser.smoothingTimeConstant = 0; analyser.minDecibels = -160; analyser.maxDecibels = 0;
  source.offset.value = 0.25; source.connect(analyser); analyser.connect(analysis.destination); source.start(); await analysis.startRendering();
  const time = new Float32Array(512), bytes = new Uint8Array(512), frequency = new Float32Array(256), frequencyBytes = new Uint8Array(256);
  analyser.getFloatTimeDomainData(time); analyser.getByteTimeDomainData(bytes);
  analyser.getFloatFrequencyData(frequency); analyser.getByteFrequencyData(frequencyBytes);
  check(time.some(value => value !== 0), "Analyser requires a genuine positive input signal");
  check(bytes.every((value, i) => value === Math.max(0, Math.min(255, Math.floor(Math.fround(128 * Math.fround(time[i] + 1)))))), "Analyser time float/byte conversion differs");
  // Float dB readback rounds the native double conversion; byte quantization may straddle one boundary.
  check(frequencyBytes.every((value, i) => Math.abs(value - Math.max(0, Math.min(255, Math.floor(255 * (frequency[i] + 160) / 160)))) <= 1), "Analyser frequency conversion exceeds float32 rounding bounds");
  const short = new Float32Array(17); analyser.getFloatTimeDomainData(short); check(equal(short, time.slice(0, 17)), "Short analyser copy must match the full prefix");
  const shortFrequency = new Float32Array(17); analyser.getFloatFrequencyData(shortFrequency); check(equal(shortFrequency, frequency.slice(0, 17)), "Short frequency copy must match the full prefix");
  const again = new Float32Array(512); analyser.getFloatTimeDomainData(again); check(equal(time, again), "Repeated analyser time read changed");
  const againFrequency = new Float32Array(256); analyser.getFloatFrequencyData(againFrequency); check(equal(frequency, againFrequency), "Repeated analyser frequency read changed");
  const oversized = new Float32Array(520).fill(123); analyser.getFloatTimeDomainData(oversized); check(oversized.slice(512).every(value => value === 123), "Analyser copy tail changed");
  analyser.getFloatTimeDomainData(new Float32Array(0)); analyser.getByteTimeDomainData(new Uint8Array(0));
  error = undefined; try { analyser.fftSize = 3; } catch (value) { error = value.name; } check(error === "IndexSizeError", "Native FFT error changed");
  return { pcm, time: await hash(time), frequency: await hash(frequency), nonzero, specialGenerated, nativeCompatibility: true };
}

test("native audio parser preserves absent invalid and disabled policies", { timeout: 150000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-audio-parser-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-audio-parser-"));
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
      const root=process.env.MASKPILOT_AUDIO_PARSER_ROOT,probe=${JSON.stringify(audioProbe.toString())};
      const http=createServer((q,r)=>{r.writeHead(200,{"content-type":"text/html"});r.end("<!doctype html><title>Controlled audio parser</title>");});
      await new Promise(done=>http.listen(0,"127.0.0.1",done));
      const adapter=createChromiumProcessRuntimeAdapter({defaultExecutablePath:process.env.MASKPILOT_AUDIO_PARSER_EXECUTABLE,defaultUserDataRoot:root});
      const base=createExecutionPlan({profileId:"parser",fingerprint:createFingerprint({id:"fp",name:"Parser"}),runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const cases=[undefined,null,{}, {policy:"off",noiseSeed:1},{policy:"stable"},{policy:"stable",noiseSeed:-1},{policy:"stable",noiseSeed:1.5},
        {policy:"stable",noiseSeed:0x80000000},{policy:"random",noiseSeed:1},{policy:true,noiseSeed:1},
        {policy:"stable",noiseSeed:0},{policy:"stable",noiseSeed:1},{policy:"stable",noiseSeed:0x7fffffff}];
      let baseline;const hashes=[];
      try {for(let index=0;index<cases.length;index++) {
        const listener=netServer();await new Promise(done=>listener.listen(0,"127.0.0.1",done));const port=listener.address().port;await new Promise(done=>listener.close(done));
        const id="audio-parser-"+index,path=join(root,id+".json");await writeFile(path,JSON.stringify({schemaVersion:1,profileId:id,fingerprint:{audio:cases[index]}}));let session,connection,parserFailure;
        try {
          session=await adapter.launch({sessionId:id,adapterKind:"chromium",plan:{...base,id,profileId:id},runtimeConfigPath:path,
            startupUrl:"about:blank",launchArgs:["--remote-debugging-port="+port],requestedAt:new Date()});assert.equal(session.status,"running");
          connection=await connectChromiumPage(port);await navigateChromiumFixture(connection,"http://127.0.0.1:"+http.address().port+"/");let ready=false;
          for(let attempt=0;attempt<40;attempt++){ready=await connection.evaluate("document.title === 'Controlled audio parser'");if(ready)break;await new Promise(done=>setTimeout(done,50));}assert.ok(ready,ready?undefined:JSON.stringify({stage:"controlled-parser-fixture",caseIndex:index,page:await connection.evaluate("({url:location.href,title:document.title,state:document.readyState})")}));
          const observed=await connection.evaluate("("+probe+")()");assert.equal(observed.nonzero,true);
          if(index===0)baseline=observed;else if(index<10)assert.deepEqual(observed,baseline,"Absent, disabled or invalid native audio policy must preserve baseline");
          else {assert.notEqual(observed.pcm,baseline.pcm);assert.notEqual(observed.time,baseline.time);assert.notEqual(observed.frequency,baseline.frequency);hashes.push(observed.pcm);}
        } catch(error){parserFailure=error;throw error;} finally {await releaseNativeResources({failure:parserFailure,operations:[()=>connection?.close(),()=>session?adapter.shutdown(session.id):undefined]});}
      }} finally {await new Promise(done=>http.close(done));}
      assert.equal(new Set(hashes).size,3);
      console.log(JSON.stringify({validationType:"real product-path",entry:"Runtime Adapter native parser",provesLocalApiWorkflow:false,nativeInputs:cases.length,
        disabledAndMalformedPreserveBaseline:true,zeroAndMaximumSeedsApplied:true,nativeAudioCompatibility:true}));
    `], { env: { ...process.env, MASKPILOT_AUDIO_PARSER_ROOT: root, MASKPILOT_AUDIO_PARSER_EXECUTABLE: api.connection.productExecutablePath },
      encoding: "utf8", windowsHide: true, timeout: 140000 });
    assert.match(output, /"zeroAndMaximumSeedsApplied":true/u); console.log(output.trim());
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-audio-parser-",api,failure:fixtureFailure,before:[

    ],after:[]});
  }
});
