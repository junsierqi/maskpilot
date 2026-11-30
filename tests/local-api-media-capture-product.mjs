import { artifactPath } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as portServer } from "node:net";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { assertProfileStopAcknowledged, cleanupNativeFixture } from "./helpers/native-fixture-cleanup.mjs";

async function captureProbe(options) {
  window.captureProbeStage = "permissions";
  const state = window.nativeCaptureState ??= {};
  const permissions = await Promise.all(["camera", "microphone"].map(async name =>
    [name, (await navigator.permissions.query({ name })).state]));
  if (options.action === "invalid") {
    try {
      const unexpected = await navigator.mediaDevices.getUserMedia({ video: false, audio: false });
      unexpected.getTracks().forEach(track => track.stop()); return { error: "none" };
    } catch (error) { return { error: error.name }; }
  }
  if (options.action === "stop") state.stream?.getTracks().forEach(track => track.stop());
  if (options.action === "start") {
    if (state.stream?.active) throw new Error("The controlled context already owns active capture.");
    window.captureProbeStage = "getUserMedia";
    try { state.stream = await navigator.mediaDevices.getUserMedia(options.constraints); }
    catch (error) { return { status: "rejected", error: error.name, permissions }; }
  }
  let videoFrame;
  if (options.action === "start" && state.stream?.getVideoTracks().length) {
    window.captureProbeStage = "grab-frame";
    const bitmap = await new ImageCapture(state.stream.getVideoTracks()[0]).grabFrame();
    try {
      const canvas = document.createElement("canvas"); canvas.width = 32; canvas.height = 32;
      const context = canvas.getContext("2d"); context.drawImage(bitmap, 0, 0, 32, 32);
      const pixels = context.getImageData(0, 0, 32, 32).data;
      videoFrame = { width: bitmap.width, height: bitmap.height, capture: "native ImageCapture",
        nonzeroRgb: pixels.some((value, index) => index % 4 !== 3 && value > 0) };
    } finally { bitmap.close(); }
  }
  window.captureProbeStage = "enumeration";
  return { status: state.stream ? "captured" : "idle", permissions,
    active: state.stream?.active ?? false,
    tracks: state.stream?.getTracks().map(track => ({ kind: track.kind, readyState: track.readyState,
      enabled: track.enabled, native: track instanceof MediaStreamTrack })) ?? [],
    devices: (await navigator.mediaDevices.enumerateDevices()).length, videoFrame };
}

test("native camera and microphone permissions govern synthetic capture across contexts and lifecycle", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-capture-permissions-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-capture-permissions-"));
  let origins;
  const server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html" });
    const frames = request.url === "/" ? `<iframe id="same" src="/frame" onload="this.dataset.ready='true'"></iframe>
      <iframe id="cross" src="${origins[1]}/frame" allow="camera *; microphone *" onload="this.dataset.ready='true'"></iframe>` : "";
    response.end(`<!doctype html><title>Native capture permission fixture</title><script>
      const captureProbe=${captureProbe.toString()};
      addEventListener('message',async event=>{
        if(event.source!==parent||!${JSON.stringify(origins)}.includes(event.origin)||event.data?.type!=='capture-probe')return;
        try{event.source.postMessage({id:event.data.id,value:await captureProbe(event.data.options)},event.origin);}
        catch(error){event.source.postMessage({id:event.data.id,error:error.name},event.origin);}
      });</script>${frames}`);
  });
  const profiles = [
    { id: "profile-1", fingerprint: "fingerprint-1", settings: "runtime-settings-1" },
    { id: "capture-independent", fingerprint: "capture-fingerprint", settings: "capture-settings" }
  ];
  const contexts = ["page", "same", "cross"], running = new Set(), uncertain = new Set(), observations = [];
  let api, failure;
  async function configure(profile, state, mediaDevices = "real") {
    const permissions = origins.flatMap(origin => ["camera", "microphone"].map(name => ({ name, state, origin })));
    const response = await api.request(`/v1/fingerprints/${profile.fingerprint}`, { method: "PATCH", body: {
      fingerprint: { schema: { capabilities: { permissions }, media: { mediaDevices } } }
    } });
    assert.equal(response.status, 200, JSON.stringify(response.body));
  }
  async function launch(profile) {
    uncertain.add(profile.id);
    observations.push({ phase: "launch-request", profileId: profile.id, at: new Date().toISOString() });
    await writeFile(join(root, "observations.json"), JSON.stringify(observations, null, 2));
    const response = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    if (response.body.profile?.status === "running") running.add(profile.id);
    observations.push({ phase: "launch-response", profileId: profile.id, response });
    assert.equal(response.status, 202, JSON.stringify(response.body));
    assert.equal(response.body.profile?.id, profile.id); assert.equal(response.body.profile?.status, "running"); uncertain.delete(profile.id);
    profile.page = await connectChromiumPage(profile.port);
    const navigation = await api.request(`/v1/profiles/${profile.id}/browser-control`, { method: "POST", body: { action: "navigate", url: `${origins[0]}/` } });
    assert.equal(navigation.status, 200, JSON.stringify(navigation.body));
    assert.equal(await profile.page.evaluate(`(async()=>{const deadline=Date.now()+5000;
      while(document.querySelectorAll('iframe[data-ready="true"]').length!==2&&Date.now()<deadline)await new Promise(done=>setTimeout(done,20));
      return document.querySelectorAll('iframe[data-ready="true"]').length;})()`), 2);
  }
  async function stop(profile) {
    profile.page?.close(); profile.page = undefined;
    const stopped = await api.request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} });
    assertProfileStopAcknowledged(stopped, profile.id);
    running.delete(profile.id); uncertain.delete(profile.id);
  }
  async function observe(profile, context, options) {
    const actual = context === "page"
      ? await profile.page.evaluate(`(${captureProbe.toString()})(${JSON.stringify(options)})`)
      : await profile.page.evaluate(`(async()=>{
        const target=document.getElementById(${JSON.stringify(context)}),id=crypto.randomUUID(),origin=new URL(target.src).origin;
        return new Promise((resolve,reject)=>{
          const cleanup=()=>{clearTimeout(timer);removeEventListener('message',onMessage);};
          const onMessage=event=>{
            if(event.source!==target.contentWindow||event.origin!==origin||event.data?.id!==id)return;
            cleanup();if(event.data.error)reject(new Error(event.data.error));else resolve(event.data.value);
          };
          const timer=setTimeout(()=>{cleanup();let detail;try{
            const child=target.contentWindow,stream=child.nativeCaptureState?.stream;
            detail={stage:child.captureProbeStage,viewport:[child.innerWidth,child.innerHeight],visibility:child.document.visibilityState,
              active:stream?.active,tracks:stream?.getTracks().map(track=>{const settings=track.getSettings();return{kind:track.kind,muted:track.muted,readyState:track.readyState,
                width:settings.width,height:settings.height,frameRate:settings.frameRate};})};
            }catch{detail={stage:'cross-origin'};}
            reject(new Error('Native capture context timed out: '+JSON.stringify(detail)));},7000);
          addEventListener('message',onMessage);target.contentWindow.postMessage({type:'capture-probe',id,options:${JSON.stringify(options)}},origin);
        });})()`);
    observations.push({ profile: profile.id, context, options, actual }); return actual;
  }
  function captured(actual, kinds, empty = false) {
    assert.equal(actual.status, "captured", JSON.stringify(actual)); assert.equal(actual.active, true);
    assert.deepEqual(actual.permissions, [["camera", "granted"], ["microphone", "granted"]]);
    assert.deepEqual(actual.tracks.map(track => track.kind).sort(), [...kinds].sort());
    assert.ok(actual.tracks.every(track => track.native && track.enabled && track.readyState === "live"));
    if (empty) assert.equal(actual.devices, 0); else assert.ok(actual.devices > 0);
    if (actual.videoFrame) assert.ok(actual.videoFrame.width > 0 && actual.videoFrame.height > 0 && actual.videoFrame.nonzeroRgb);
  }
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    origins = [`http://127.0.0.1:${server.address().port}`, `http://localhost:${server.address().port}`];
    api = await startLocalApi(root);
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: profiles[1].id, name: "Independent native capture", fingerprintId: profiles[1].fingerprint,
      browserStorageId: "capture-storage", proxyId: "capture-proxy", runtimeSettingsId: profiles[1].settings
    } } })).status, 201);
    for (const profile of profiles) {
      const listener = portServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
      profile.port = listener.address().port; await new Promise(done => listener.close(done));
      assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: {
        runtimeSettings: { mode: "headless", launchArgs: {
          allowlist: ["--remote-debugging-port=*", "--use-fake-device-for-media-stream"],
          extraArgs: [`--remote-debugging-port=${profile.port}`, "--use-fake-device-for-media-stream"]
        } }
      } })).status, 200);
      await configure(profile, profile === profiles[0] ? "granted" : "denied");
    }
    const primary = profiles[0], independent = profiles[1];
    await launch(primary);
    await primary.page.evaluate("document.cookie='capture-state=kept;path=/;max-age=3600';localStorage.setItem('capture-state','kept')");
    for (const [constraints, kinds] of [[{ video: true }, ["video"]], [{ audio: true }, ["audio"]]]) {
      captured(await observe(primary, "page", { action: "start", constraints }), kinds);
      const stopped = await observe(primary, "page", { action: "stop" });
      assert.equal(stopped.active, false); assert.ok(stopped.tracks.every(track => track.readyState === "ended"));
    }
    for (const context of contexts) {
      captured(await observe(primary, context, { action: "start", constraints: { video: true, audio: true } }), ["video", "audio"]);
      assert.equal((await observe(primary, context, { action: "invalid" })).error, "TypeError");
      captured(await observe(primary, context, { action: "inspect" }), ["video", "audio"]);
      const stopped = await observe(primary, context, { action: "stop" });
      assert.equal(stopped.active, false); assert.ok(stopped.tracks.every(track => track.readyState === "ended"));
    }
    const saved = (await api.request("/v1/fingerprints")).body;
    assert.equal((await api.request(`/v1/fingerprints/${primary.fingerprint}`, { method: "PATCH", body: {
      fingerprint: { schema: { capabilities: { permissions: [{ name: "camera", state: "invalid", origin: origins[0] }] } } }
    } })).status, 400);
    assert.deepEqual((await api.request("/v1/fingerprints")).body, saved);
    captured(await observe(primary, "page", { action: "start", constraints: { video: true, audio: true } }), ["video", "audio"]);
    await configure(primary, "denied"); await launch(independent);
    for (const context of contexts) {
      const denied = await observe(independent, context, { action: "start", constraints: { video: true, audio: true } });
      assert.equal(denied.status, "rejected"); assert.equal(denied.error, "NotAllowedError");
      captured(await observe(primary, "page", { action: "inspect" }), ["video", "audio"]);
    }
    const stoppedCapture = await observe(primary, "page", { action: "stop" });
    assert.equal(stoppedCapture.active, false); assert.ok(stoppedCapture.tracks.every(track => track.readyState === "ended"));
    await stop(independent); await stop(primary); await api.stop(); api = await startLocalApi(root);
    await launch(primary);
    for (const context of contexts) for (const constraints of [{ video: true }, { audio: true }, { video: true, audio: true }]) {
      const denied = await observe(primary, context, { action: "start", constraints });
      assert.equal(denied.status, "rejected"); assert.equal(denied.error, "NotAllowedError");
      assert.deepEqual(denied.permissions, [["camera", "denied"], ["microphone", "denied"]]);
    }
    const stored = await primary.page.evaluate("({cookie:document.cookie,value:localStorage.getItem('capture-state')})");
    assert.match(stored.cookie, /capture-state=kept/u); assert.equal(stored.value, "kept");
    await stop(primary); await configure(primary, "granted", "empty"); await launch(primary);
    for (const context of contexts) {
      captured(await observe(primary, context, { action: "start", constraints: { video: true, audio: true } }), ["video", "audio"], true);
      if (context === "page") await configure(primary, "granted", "real");
      captured(await observe(primary, context, { action: "inspect" }), ["video", "audio"], true);
      const stopped = await observe(primary, context, { action: "stop" });
      assert.equal(stopped.active, false); assert.ok(stopped.tracks.every(track => track.readyState === "ended"));
    }
    await stop(primary); await launch(primary);
    captured(await observe(primary, "page", { action: "start", constraints: { video: true, audio: true } }), ["video", "audio"]);
    await stop(primary);
    await assert.rejects(fetch(`http://127.0.0.1:${primary.port}/json/version`, { signal: AbortSignal.timeout(1000) }),
      error => error.cause?.code === "ECONNREFUSED", "A timeout cannot establish that the owned listener closed.");
    assert.equal((await api.request(`/v1/profiles/${primary.id}/browser-control`, { method: "POST", body: { action: "listPages" } })).status, 503);
    await launch(primary);
    captured(await observe(primary, "page", { action: "start", constraints: { video: true, audio: true } }), ["video", "audio"]);
    assert.equal((await observe(primary, "page", { action: "stop" })).active, false); await stop(primary);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API Profile/native permission/capture",
      backendEvidence: "fixture-only synthetic devices", contexts, nativeDecodedVideoFrames: true,
      separateAndJointCapture: true, deniedAndInvalidRejected: true, trackStop: true, immutableRunningCapture: true,
      profileIsolation: true, emptyEnumerationKeepsNativeAuthorization: true, persistedPermissionAndBrowserState: true,
      stopWhileCapturingClosesOwnedProcessAndAllowsRecapture: true, simultaneousCameraSharingProven: false,
      physicalCaptureOrAudioSamplesOrPromptOrFormalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-capture-permissions-", failure,
      retainReason: uncertain.size ? "launch-outcome-unconfirmed" : undefined, operations: [
        () => writeFile(artifactPath("tests", `mp-078-i37-capture-observations-${process.pid}.json`), JSON.stringify(observations, null, 2)),
        ...profiles.map(profile => () => profile.page?.close()),
        ...profiles.map(profile => () => (running.has(profile.id) || uncertain.has(profile.id)) ? stop(profile) : undefined),
        () => api?.stop(),
        () => new Promise((done, reject) => { server.closeAllConnections(); server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()); })
      ] });
  }
});

const syntheticInputProcessor = `class NativeInputMeter extends AudioWorkletProcessor {
  constructor(){super();this.epoch=0;this.reset();this.port.onmessage=event=>{
    this.epoch=event.data.epoch;this.reset();this.port.postMessage({reset:this.epoch});};}
  reset(){this.blocks=0;this.frames=0;this.nonzero=0;this.peak=0;this.finite=true;this.native=true;}
  process(inputs){const channel=inputs[0]?.[0];
    if(channel){this.native&&=channel instanceof Float32Array;this.frames+=channel.length;
      for(const value of channel){this.finite&&=Number.isFinite(value);if(value!==0)this.nonzero++;this.peak=Math.max(this.peak,Math.abs(value));}}
    if(++this.blocks===16){this.port.postMessage({epoch:this.epoch,frames:this.frames,nonzero:this.nonzero,peak:this.peak,finite:this.finite,native:this.native});this.reset();}
    return true;
  }
}registerProcessor('native-input-meter',NativeInputMeter);`;

async function probeSyntheticAudioInput(options = {}) {
  const context = new AudioContext();
  const resumed = context.resume();
  let stream, source, meter, output, retained = false;
  const stages = [];
  const release = async () => {
    stream?.getTracks().forEach(track => track.stop());
    source?.disconnect(); meter?.disconnect(); meter?.port.close(); output?.disconnect(); await context.close();
  };
  try {
    window.syntheticAudioStage = "permission";
    const permission = (await navigator.permissions.query({ name: "microphone" })).state;
    await resumed;
    let invalidError;
    try {
      const unexpected = await navigator.mediaDevices.getUserMedia({ audio: false, video: false });
      unexpected.getTracks().forEach(track => track.stop());
    }
    catch (error) { invalidError = error.name; }
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false }, video: false }); }
    catch (error) { return { status: "rejected", error: error.name, permission, invalidError, contextState: context.state }; }
    window.syntheticAudioStage = "worklet";
    await context.audioWorklet.addModule("/meter.js");
    source = context.createMediaStreamSource(stream);
    meter = new AudioWorkletNode(context, "native-input-meter"); output = context.createGain(); output.gain.value = 0;
    source.connect(meter); meter.connect(output); output.connect(context.destination);
    let epoch = 0, stats = { messages: 0, frames: 0, nonzero: 0, peak: 0, finite: true, native: true }, reset;
    meter.port.onmessage = event => {
      if (event.data.reset === epoch) { reset?.(); return; }
      const value = event.data; if (value.epoch !== epoch) return;
      stats.messages++; stats.frames += value.frames; stats.nonzero += value.nonzero;
      stats.peak = Math.max(stats.peak, value.peak); stats.finite &&= value.finite; stats.native &&= value.native;
    };
    async function sample(stage, positive) {
      window.syntheticAudioStage = stage;
      await new Promise(done => setTimeout(done, 200));
      stats = { messages: 0, frames: 0, nonzero: 0, peak: 0, finite: true, native: true };
      epoch++;
      await new Promise((done, reject) => {
        const timer = setTimeout(() => reject(new Error("Native input meter reset timed out.")), 1000);
        reset = () => { clearTimeout(timer); reset = undefined; done(); };
        meter.port.postMessage({ epoch });
      });
      const deadline = Date.now() + (positive ? 2500 : 500);
      while (Date.now() < deadline && (!positive || !stats.nonzero)) await new Promise(done => setTimeout(done, 20));
      const result = { stage, ...stats, enabled: stream.getAudioTracks()[0].enabled,
        readyState: stream.getAudioTracks()[0].readyState, active: stream.active };
      stages.push(result); return result;
    }
    await sample("capturing", true);
    if (!options.holdOpen) {
      stream.getAudioTracks()[0].enabled = false; await sample("disabled", false);
      stream.getAudioTracks()[0].enabled = true; await sample("reenabled", true);
      stream.getTracks().forEach(track => track.stop()); await sample("stopped", false);
    }
    const result = { status: "sampled", permission, invalidError, contextState: context.state, stages,
      nativeTrack: stream.getAudioTracks()[0] instanceof MediaStreamTrack,
      trackLabel: stream.getAudioTracks()[0].label,
      nativeSource: source instanceof MediaStreamAudioSourceNode, nativeMeter: meter instanceof AudioWorkletNode,
      devices: (await navigator.mediaDevices.enumerateDevices()).map(device => ({ kind: device.kind, label: device.label })),
      optional: Object.fromEntries(["bluetooth", "hid", "serial", "usb"].map(id => [id, id in navigator])) };
    if (options.holdOpen) {
      window.syntheticAudioLive = { context, stream, stats: () => ({ ...stats }), close: release };
      retained = true;
    }
    return result;
  } finally {
    if (!retained) await release();
  }
}

test("native synthetic audio delivers PCM across media policies and owned lifecycle", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-synthetic-audio-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-synthetic-audio-"));
  const server = createServer((request, response) => {
    if (request.url === "/meter.js") {
      response.writeHead(200, { "content-type": "application/javascript" }); response.end(syntheticInputProcessor); return;
    }
    response.writeHead(200, { "content-type": "text/html" });
    response.end(`<!doctype html><title>Synthetic input PCM fixture</title><button id="run">Read synthetic input</button><script>
      const probe=${probeSyntheticAudioInput.toString()};document.getElementById('run').onclick=()=>{window.syntheticAudioPromise=probe(window.syntheticAudioOptions);};</script>`);
  });
  const observations = [];
  let api, page, running = false, uncertain = false, failure, errors, origin, port;
  async function configure(permission, devices, optional) {
    const result = await api.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { schema: {
      capabilities: { permissions: [{ name: "microphone", state: permission, origin }] },
      media: { mediaDevices: devices, highSignalApis: optional }
    } } } });
    assert.equal(result.status, 200, JSON.stringify(result.body));
  }
  async function launch() {
    uncertain = true;
    observations.push({ phase: "launch-request", at: new Date().toISOString() });
    await writeFile(join(root, "observations.json"), JSON.stringify(observations, null, 2));
    const result = await api.request("/v1/profiles/profile-1/launch", { method: "POST", body: {} });
    running = result.body.profile?.status === "running"; observations.push({ phase: "launch-response", result });
    assert.equal(result.status, 202, JSON.stringify(result.body)); assert.equal(result.body.profile?.id, "profile-1"); assert.equal(running, true); uncertain = false;
    page = await connectChromiumPage(port); errors = [];
    page.on("Runtime.exceptionThrown", event => errors.push(event.exceptionDetails.text)); await page.send("Runtime.enable");
    const navigate = await api.request("/v1/profiles/profile-1/browser-control", { method: "POST", body: { action: "navigate", url: origin + "/" } });
    assert.equal(navigate.status, 200, JSON.stringify(navigate.body));
  }
  async function stop() {
    page?.close(); page = undefined;
    const result = await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} });
    assertProfileStopAcknowledged(result, "profile-1"); running = false; uncertain = false;
  }
  async function observe(tag, permission, devices, optional, holdOpen = false) {
    await page.evaluate(`window.syntheticAudioOptions=${JSON.stringify({ holdOpen })}`);
    const clicked = await api.request("/v1/profiles/profile-1/browser-control", { method: "POST", body: { action: "click", selector: "#run" } });
    assert.equal(clicked.status, 200, JSON.stringify(clicked.body));
    let actual;
    try { actual = await page.evaluate("syntheticAudioPromise"); }
    catch (error) { console.error(JSON.stringify({ tag, stage: await page.evaluate("window.syntheticAudioStage") })); throw error; }
    observations.push({ tag, permission, devices, optional, actual });
    assert.deepEqual(errors, [], JSON.stringify({ tag, errors }));
    assert.equal(actual.permission, permission); assert.equal(actual.invalidError, "TypeError");
    if (permission === "denied") {
      assert.equal(actual.status, "rejected"); assert.equal(actual.error, "NotAllowedError"); return actual;
    }
    assert.equal(actual.status, "sampled"); assert.equal(actual.contextState, "running");
    assert.ok(actual.nativeTrack && actual.nativeSource && actual.nativeMeter); assert.match(actual.trackLabel, /Fake/u);
    assert.equal(actual.stages.length, holdOpen ? 1 : 4);
    for (const stage of actual.stages) {
      assert.ok(stage.messages > 0 && stage.finite && stage.native, JSON.stringify({ tag, stage }));
      if (["capturing", "reenabled"].includes(stage.stage)) {
        assert.ok(stage.frames > 0 && stage.nonzero > 0 && Number.isFinite(stage.peak) && stage.peak > 0, JSON.stringify({ tag, stage }));
        assert.equal(stage.enabled, true); assert.equal(stage.readyState, "live"); assert.equal(stage.active, true);
      } else {
        assert.equal(stage.nonzero, 0); assert.equal(stage.peak, 0);
        if (stage.stage === "disabled") {
          assert.ok(stage.frames > 0); assert.equal(stage.enabled, false); assert.equal(stage.readyState, "live"); assert.equal(stage.active, true);
        } else { assert.equal(stage.readyState, "ended"); assert.equal(stage.active, false); }
      }
    }
    if (devices === "empty") assert.equal(actual.devices.length, 0);
    else assert.ok(actual.devices.some(device => device.kind === "audioinput" && /Fake/u.test(device.label)));
    assert.ok(Object.values(actual.optional).every(value => value === (optional === "real")));
    return actual;
  }
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done)); origin = `http://127.0.0.1:${server.address().port}`;
    const listener = portServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
    port = listener.address().port; await new Promise(done => listener.close(done));
    api = await startLocalApi(root);
    assert.equal((await api.request("/v1/runtime-settings/runtime-settings-1", { method: "PATCH", body: { runtimeSettings: {
      mode: "headless", launchArgs: { allowlist: ["--remote-debugging-port=*", "--use-fake-device-for-media-stream"],
        extraArgs: [`--remote-debugging-port=${port}`, "--use-fake-device-for-media-stream"] }
    } } })).status, 200);
    let sequence = 0;
    for (const [permission, devices, optional] of [["granted", "real", "real"], ["granted", "empty", "real"],
      ["granted", "real", "hidden"], ["granted", "empty", "hidden"], ["denied", "real", "real"], ["denied", "empty", "hidden"]]) {
      await configure(permission, devices, optional); await launch();
      if (sequence === 0) await page.evaluate("document.cookie='synthetic-audio-state=kept;path=/;max-age=3600';localStorage.setItem('synthetic-audio-state','kept')");
      await observe(`policy-${sequence++}`, permission, devices, optional); await stop();
    }
    await configure("granted", "empty", "hidden"); await launch();
    await observe("held-active-capture", "granted", "empty", "hidden", true);
    await configure("denied", "empty", "hidden");
    const before = await page.evaluate("syntheticAudioLive.stats()");
    const live = await page.evaluate(`(async()=>{const deadline=Date.now()+2500;
      while(syntheticAudioLive.stats().nonzero<=${before.nonzero}&&Date.now()<deadline)await new Promise(done=>setTimeout(done,30));
      return {permission:(await navigator.permissions.query({name:'microphone'})).state,stats:syntheticAudioLive.stats(),
        active:syntheticAudioLive.stream.active,readyState:syntheticAudioLive.stream.getAudioTracks()[0].readyState};})()`);
    assert.equal(live.permission, "granted"); assert.equal(live.active, true); assert.equal(live.readyState, "live");
    assert.ok(live.stats.frames > before.frames && live.stats.nonzero > before.nonzero); assert.deepEqual(errors, []);
    observations.push({ tag: "immutable-live-permission-pcm", before, live });
    await stop();
    await assert.rejects(fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) }), error => error.cause?.code === "ECONNREFUSED");
    assert.equal((await api.request("/v1/profiles/profile-1/browser-control", { method: "POST", body: { action: "pageState" } })).status, 503);
    await api.stop(); api = await startLocalApi(root);
    const persisted = (await api.request("/v1/fingerprints")).body.fingerprints.find(value => value.id === "fingerprint-1");
    assert.equal(persisted.schema.capabilities.permissions[0].state, "denied");
    await launch(); await observe("persisted-denial", "denied", "empty", "hidden");
    const stored = await page.evaluate("({cookie:document.cookie,value:localStorage.getItem('synthetic-audio-state')})");
    assert.match(stored.cookie, /synthetic-audio-state=kept/u); assert.equal(stored.value, "kept"); await stop();
    await configure("granted", "real", "real"); await launch(); await observe("recaptured-native-pcm", "granted", "real", "real"); await stop();
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API Profile/native permission/Browser Control click/AudioWorklet",
      backendEvidence: "fixture-only native synthetic audio source", syntheticPcmDelivered: true, fakeTrackLabels: true,
      nativeInvalidAndDeniedRejected: true, zeroInputWhileDisabledOrStopped: true, restoredInputOnReenable: true,
      enumerationAndOptionalDevicePoliciesRemainIndependent: true, immutableLivePermissionPcm: true,
      stopClosesActivePcmProcess: true, persistedPermissionAndBrowserState: true, nativeRecapture: true,
      physicalMicrophoneSamplesOrReleaseOrPromptOrFormalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-synthetic-audio-", failure,
      retainReason: uncertain ? "launch-outcome-unconfirmed" : undefined, operations: [
        () => writeFile(artifactPath("tests", `mp-078-i39-synthetic-audio-observations-${process.pid}.json`), JSON.stringify(observations, null, 2)),
        () => page?.close(), () => (running || uncertain) ? stop() : undefined, () => api?.stop(),
        () => new Promise((done, reject) => { server.closeAllConnections(); server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()); })
      ] });
  }
});
