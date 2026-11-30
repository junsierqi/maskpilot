import { artifactPath } from "../scripts/artifacts/paths.mjs";
import { resolve } from "node:path";
import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
﻿import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { createServer as portServer } from "node:net";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeFixture, assertProfileStopAcknowledged, assertNativeProfileAbsent } from "./helpers/native-fixture-cleanup.mjs";
import { mutedSpeechProbe } from "./helpers/native-speech-playback.mjs";

const deviceLabels = { audioinput: "Café 麦克风 🎙", videoinput: "Camera 图像 🎥", audiooutput: "Speaker 声音 🔊" };
async function availablePort() {
  const listener = portServer(); await new Promise((done, reject) => { listener.once("error", reject); listener.listen(0, "127.0.0.1", done); });
  const port = listener.address().port; await new Promise((done, reject) => listener.close(error => error ? reject(error) : done())); return port;
}

async function catalogProbe() {
  const voices = () => speechSynthesis.getVoices().map(voice => ({ name: voice.name, voiceURI: voice.voiceURI, lang: voice.lang, default: voice.default,
    localService: voice.localService, native: voice instanceof SpeechSynthesisVoice }));
  const deadline = Date.now() + 4000;
  while (!voices().length && Date.now() < deadline) await new Promise(done => setTimeout(done, 30));
  const devices = await navigator.mediaDevices.enumerateDevices();
  const getter = Object.getOwnPropertyDescriptor(MediaDeviceInfo.prototype, "label")?.get;
  let receiverError; try { getter.call({}); } catch (error) { receiverError = error.name; }
  return { devices: devices.map(device => ({ ...device.toJSON(), native: device instanceof MediaDeviceInfo, getterMatchesJSON: device.label === device.toJSON().label })),
    voices: voices(), receiverError, nativeLabelGetter: getter?.toString().includes("[native code]") === true };
}

async function captureAliasProbe() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  const pick = kind => devices.find(device => device.kind === kind && device.deviceId && !["default", "communications"].includes(device.deviceId));
  const video = pick("videoinput"), audio = pick("audioinput");
  if (!video || !audio) throw Error("Native synthetic capture sources are unavailable.");
  const stream = await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: video.deviceId }, width: { ideal: 320 }, height: { ideal: 240 } }, audio: { deviceId: { exact: audio.deviceId } } });
  try {
    const tracks = stream.getTracks().map(track => {
      const settings = track.getSettings(), device = track.kind === "video" ? video : audio;
      return { kind: track.kind, label: track.label, selected: settings.deviceId === device.deviceId, group: settings.groupId === device.groupId,
        labelMatchesDevice: track.label === device.label, native: track instanceof MediaStreamTrack, live: track.readyState === "live" };
    });
    const bitmap = await new ImageCapture(stream.getVideoTracks()[0]).grabFrame();
    let frame; try { frame = { width: bitmap.width, height: bitmap.height }; } finally { bitmap.close(); }
    const canvas = document.createElement("canvas"); canvas.width = 20; canvas.height = 10;
    const drawn = canvas.captureStream();
    let canvasUnchanged; try { canvasUnchanged = drawn.getVideoTracks()[0].label !== tracks.find(track => track.kind === "video").label; }
    finally { drawn.getTracks().forEach(track => track.stop()); }
    const context = new AudioContext(), generatedAudio = context.createMediaStreamDestination().stream;
    let webAudioUnchanged;
    try { webAudioUnchanged = generatedAudio.getAudioTracks()[0].label !== tracks.find(track => track.kind === "audio").label; }
    finally { generatedAudio.getTracks().forEach(track => track.stop()); await context.close(); }
    const sender = new RTCPeerConnection({ iceServers: [] }), receiver = new RTCPeerConnection({ iceServers: [] }), remoteTracks = [];
    let remoteUnchanged;
    try {
      receiver.ontrack = event => remoteTracks.push(event.track);
      for (const track of stream.getTracks()) sender.addTrack(track, stream);
      await sender.setLocalDescription(await sender.createOffer()); await receiver.setRemoteDescription(sender.localDescription);
      await receiver.setLocalDescription(await receiver.createAnswer()); await sender.setRemoteDescription(receiver.localDescription);
      remoteUnchanged = remoteTracks.length === 2 && remoteTracks.every(track => track instanceof MediaStreamTrack && !tracks.some(local => local.label === track.label));
    } finally { remoteTracks.forEach(track => track.stop()); sender.close(); receiver.close(); }
    const output = devices.find(device => device.kind === "audiooutput" && device.deviceId === "default");
    if (!output) throw Error("Native default output is unavailable.");
    const element = document.createElement("audio"); element.muted = true;
    await element.setSinkId(output.deviceId);
    const selectedOutput = element.sinkId === output.deviceId;
    let missingOutputError;
    try { await element.setSinkId("maskpilot-definitely-missing-output"); }
    catch (error) { missingOutputError = error.name; }
    return { tracks, frame, canvasUnchanged, webAudioUnchanged, remoteUnchanged, selectedOutput, missingOutputError };
  } finally { stream.getTracks().forEach(track => track.stop()); }
}

async function workerPresenceProbe() {
  const result = {}, cleanup = [];
  try {
    for (const kind of ["dedicated", "shared"]) {
      const worker = kind === "shared" ? new SharedWorker("/worker.js?kind=shared") : new Worker("/worker.js");
      const port = kind === "shared" ? worker.port : worker;
      cleanup.push(() => kind === "shared" ? port.close() : worker.terminate());
      result[kind] = await new Promise((done, reject) => {
        const timer = setTimeout(() => reject(Error("Native worker presence reply unavailable")), 5000); cleanup.push(() => clearTimeout(timer));
        port.onmessage = event => { clearTimeout(timer); done(event.data); };
        worker.onerror = () => { clearTimeout(timer); reject(Error("Native worker failed")); };
        if (kind === "shared") port.start();
      });
    }
    const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/media-scope/" + crypto.randomUUID() + "/" });
    cleanup.push(() => registration.unregister());
    const worker = registration.installing || registration.waiting || registration.active, end = Date.now() + 5000;
    if (!worker) throw Error("Native service worker unavailable");
    while (worker.state !== "activated" && Date.now() < end) await new Promise(done => setTimeout(done, 20));
    if (worker.state !== "activated") throw Error("Native service worker activation unavailable");
    result.service = await new Promise((done, reject) => {
      const channel = new MessageChannel(), timer = setTimeout(() => reject(Error("Native service worker presence reply unavailable")), 5000);
      cleanup.push(() => { clearTimeout(timer); channel.port1.close(); channel.port2.close(); });
      channel.port1.onmessage = event => { clearTimeout(timer); done(event.data); }; worker.postMessage({}, [channel.port2]);
    });
    return result;
  } finally { for (const release of cleanup.reverse()) await release(); }
}

function assertAliases(actual, labels) {
  assert.equal(actual.receiverError, "TypeError"); assert.equal(actual.nativeLabelGetter, true);
  assert.ok(actual.devices.length > 0 && actual.devices.every(device => device.native && device.getterMatchesJSON));
  for (const kind of ["audioinput", "videoinput"]) assert.ok(actual.devices.some(device => device.kind === kind && device.label));
  for (const device of actual.devices) if (device.label && labels[device.kind]) assert.equal(device.label, labels[device.kind]);
}

function assertVoiceObjects(actual, baseline, aliases) {
  assert.deepEqual(actual.map(voice => ({ ...voice, name: undefined })), baseline.map(voice => ({ ...voice, name: undefined })));
  for (const voice of actual) assert.equal(voice.name, aliases.find(alias => alias.voiceURI === voice.voiceURI)?.name ?? baseline.find(source => source.voiceURI === voice.voiceURI).name);
}

test("native media display aliases preserve IDs, selected capture and actual voice backend across configuration and lifecycle", { timeout: 240000 }, async () => {
  const prefix = "maskpilot-media-alias-", root = await mkdtemp(join(tmpdir(), prefix)), id = "media-" + basename(root);
  const ids = [id, id + "-independent"], ports = [await availablePort(), await availablePort()];
  const running = new Set(), uncertain = new Set(), pages = new Set(), observations = [], lifetime = [];
  let api, failure, origins;
  const handler = (request, response) => {
    response.setHeader("cache-control", "no-store");
    const url = new URL(request.url, "http://fixture.invalid");
    if (["/worker.js", "/sw.js"].includes(url.pathname)) {
      response.setHeader("content-type", "text/javascript");
      const sample = "({mediaDevices:'mediaDevices' in navigator,speechSynthesis:'speechSynthesis' in self,SpeechSynthesisVoice:'SpeechSynthesisVoice' in self})";
      response.end(url.pathname === "/sw.js" ? `self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));self.onmessage=e=>e.ports[0].postMessage(${sample});`
        : url.searchParams.get("kind") === "shared" ? `self.onconnect=e=>{e.ports[0].postMessage(${sample});self.close();};` : `postMessage(${sample});self.close();`);
      return;
    }
    response.setHeader("content-type", "text/html");
    response.end(`<!doctype html><title>Native display metadata acceptance</title><button id="speak">Muted native speech</button><button id="popup">Open controlled popup</button><button id="display">Capture this controlled tab</button><script>
      const catalogProbe=${catalogProbe.toString()};const captureAliasProbe=${captureAliasProbe.toString()};const mutedSpeechProbe=${mutedSpeechProbe.toString()};
      document.getElementById('speak').onclick=()=>{window.speechAuditPromise=mutedSpeechProbe(window.speechAuditKind,window.speechAuditVoiceURI);};
      document.getElementById('popup').onclick=()=>{window.nativeMediaPopup=window.open('/popup');};
      document.getElementById('display').onclick=()=>{window.displayAuditPromise=(async()=>{
        const stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false,preferCurrentTab:true,selfBrowserSurface:'include'});
        try{const track=stream.getVideoTracks()[0];return{native:track instanceof MediaStreamTrack,displaySurface:track.getSettings().displaySurface,
          live:track.readyState==='live',labelIsAlias:${JSON.stringify(Object.values(deviceLabels))}.includes(track.label)};}
        finally{stream.getTracks().forEach(track=>track.stop());}})();};
      addEventListener('message',async event=>{if((event.source!==parent&&event.source!==opener)||!${JSON.stringify(origins)}.includes(event.origin)||event.data?.type!=='catalog')return;
        try{event.source.postMessage({id:event.data.id,value:await catalogProbe()},event.origin);}catch(error){event.source.postMessage({id:event.data.id,error:error.name},event.origin);}});
      </script>`);
  };
  const servers = [createServer(handler), createServer(handler)];
  const request = async (path, method = "GET", body, expected = 200, extra = {}) => {
    const result = await api.request(path, { method, body, ...extra }); assert.equal(result.status, expected, JSON.stringify(result.body)); return result.body;
  };
  const save = (profile, schema) => request(`/v1/fingerprints/${profile}-fp`, "PATCH", { fingerprint: { schema } });
  const stop = async profile => {
    if (!running.has(profile) && !uncertain.has(profile)) return;
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${profile}/stop`, { method: "POST", body: {} }), profile);
    running.delete(profile); uncertain.delete(profile); lifetime.push({ profile, action: "stopped" });
  };
  async function launch(profile) {
    uncertain.add(profile); lifetime.push({ profile, action: "launch-request" });
    const result = await api.request(`/v1/profiles/${profile}/launch`, { method: "POST", body: {} });
    lifetime.push({ profile, action: "launch-response", httpStatus: result.status, returnedProfileId: result.body.profile?.id, returnedStatus: result.body.profile?.status });
    if (result.status === 202 && result.body.profile?.id === profile && result.body.profile.status === "running") { running.add(profile); uncertain.delete(profile); }
    assert.equal(result.status, 202, JSON.stringify(result.body)); assert.equal(result.body.profile?.status, "running");
    const page = await connectChromiumPage(ports[ids.indexOf(profile)]); pages.add(page); await navigateChromiumFixture(page, origins[0] + "/"); return page;
  }
  async function release(page, profile) { page.close(); pages.delete(page); await stop(profile); await assertNativeProfileAbsent({ profileId: profile,
    executablePath: api.connection.productExecutablePath, userDataRoot: join(root, "profiles") }); }
  try {
    for (const server of servers) await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); });
    origins = servers.map(server => `http://127.0.0.1:${server.address().port}`);
    api = await startLocalApi(root);
    for (const [index, profile] of ids.entries()) {
      await request("/v1/profiles", "POST", { profile: { id: profile, name: "Media aliases " + index, fingerprintId: profile + "-fp", browserStorageId: profile + "-bs", proxyId: profile + "-proxy", runtimeSettingsId: profile + "-rs" } }, 201);
      await request(`/v1/runtime-settings/${profile}-rs`, "PATCH", { runtimeSettings: { mode: "headful", launchArgs: {
        allowlist: ["--remote-debugging-port=*", "--use-fake-device-for-media-stream", "--auto-select-tab-capture-source-by-title=*"],
        extraArgs: [`--remote-debugging-port=${ports[index]}`, "--use-fake-device-for-media-stream", "--auto-select-tab-capture-source-by-title=Native display metadata acceptance"] } } });
      await save(profile, { capabilities: { permissions: origins.flatMap(origin => ["camera", "microphone"].map(name => ({ name, state: "granted", origin }))) } });
    }
    const fingerprintFile = join(root, "persistence", "fingerprints.json");
    await api.stop();
    // Fixture-only historical input; actual API reads and native launch must not rewrite it.
    const stored = JSON.parse(await readFile(fingerprintFile, "utf8")), historical = stored.find(row => row.id === id + "-fp");
    assert.deepEqual(historical.data.schema.mediaMetadata, { deviceLabels: {}, voiceNames: [] }); delete historical.data.schema.mediaMetadata;
    await writeFile(fingerprintFile, JSON.stringify(stored)); const historicalBytes = await readFile(fingerprintFile);
    api = await startLocalApi(root);
    assert.deepEqual((await request("/v1/fingerprints")).fingerprints.find(row => row.id === id + "-fp").schema.mediaMetadata, { deviceLabels: {}, voiceNames: [] });
    assert.deepEqual(await readFile(fingerprintFile), historicalBytes);
    let page = await launch(id), baseline = await page.evaluate("catalogProbe()");
    const product = (await page.send("Browser.getVersion")).product;
    if (process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR) assert.equal(/\/(\d+)\./u.exec(product)?.[1], process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR);
    assert.ok(baseline.voices.length > 1, "Selected nondefault source evidence requires multiple native voices");
    const source = baseline.voices.find(voice => voice.localService && !voice.default);
    assert.ok(source, "A native nondefault synthesis source is required");
    const voiceNames = [{ voiceURI: source.voiceURI, name: "Voix 展示 🎵" }];
    const desired = { media: { mediaDevices: "metadata", speechVoices: "custom" }, mediaMetadata: { deviceLabels, voiceNames } };
    await page.evaluate("localStorage.setItem('media-alias-state','kept');document.cookie='media-alias-state=kept;path=/;max-age=3600'");
    const nativeCapture = await page.evaluate("captureAliasProbe()"); assert.ok(nativeCapture.tracks.every(track => track.selected && track.group && track.labelMatchesDevice && track.native && track.live));
    await release(page, id);
    assert.deepEqual(await readFile(fingerprintFile), historicalBytes);
    observations.push({ phase: "historical-native-mode", product, historicalMissingGroupRestoredWithoutWrites: true, inputSetup: "fixture-only stopped task-owned dataset" });
    page = await launch(id); const nativeAgain = await page.evaluate("catalogProbe()");
    assert.deepEqual(nativeAgain.devices.map(device => ({ ...device, groupId: undefined })), baseline.devices.map(device => ({ ...device, groupId: undefined })));
    assert.ok(nativeAgain.devices.every((device, index) => device.groupId && device.groupId !== baseline.devices[index].groupId), "Native control keeps document-specific group privacy salts");
    assert.deepEqual((await page.evaluate("catalogProbe()")).devices, nativeAgain.devices);
    observations.push({ phase: "native-group-lifecycle-control", aliasesEnabled: false, sameDocumentGroupsStable: true, newDocumentGroupsRotate: true });
    baseline = nativeAgain; await release(page, id); assert.deepEqual(await readFile(fingerprintFile), historicalBytes);
    for (const mediaMetadata of [{ deviceLabels: { deviceId: "replacement" } }, { voiceNames: [{ voiceURI: source.voiceURI, name: "Alias", lang: "fake" }] },
      { voiceNames: [{ voiceURI: source.voiceURI, name: "One" }, { voiceURI: source.voiceURI, name: "Two" }] }]) {
      const before = await readFile(fingerprintFile); await saveInvalid(mediaMetadata); assert.deepEqual(await readFile(fingerprintFile), before);
    }
    async function saveInvalid(mediaMetadata) { await request(`/v1/fingerprints/${id}-fp`, "PATCH", { fingerprint: { schema: { mediaMetadata } } }, 400); }
    const beforeUnauthorized = await readFile(fingerprintFile);
    await request(`/v1/fingerprints/${id}-fp`, "PATCH", { fingerprint: { schema: desired } }, 401, { token: null }); assert.deepEqual(await readFile(fingerprintFile), beforeUnauthorized);
    await save(id, desired); page = await launch(id);
    const prepared = await page.send("Browser.getMaskPilotCapabilities");
    assert.ok(prepared.contracts.includes("media-metadata/v1")); assert.equal(prepared.mediaMetadataValid, true); assert.equal(prepared.deviceLabelKinds, 3); assert.equal(prepared.voiceNameAliases, 1);
    const actual = await page.evaluate("catalogProbe()"); assertAliases(actual, deviceLabels); assertVoiceObjects(actual.voices, baseline.voices, voiceNames);
    assert.deepEqual(actual.devices.map(device => ({ ...device, label: undefined, groupId: undefined })), baseline.devices.map(device => ({ ...device, label: undefined, groupId: undefined })), "Original native IDs/count/order survive normal restart");
    assert.ok(actual.devices.every((device, index) => device.groupId && device.groupId !== baseline.devices[index].groupId), "Aliases preserve the independently observed native document-scoped group lifecycle");
    assert.deepEqual((await page.evaluate("catalogProbe()")).devices, actual.devices);
    const capture = await page.evaluate("captureAliasProbe()"); assert.ok(capture.tracks.every(track => track.selected && track.group && track.labelMatchesDevice && track.native && track.live));
    for (const track of capture.tracks) assert.equal(track.label, deviceLabels[track.kind === "video" ? "videoinput" : "audioinput"]);
    assert.ok(capture.frame.width > 0 && capture.frame.height > 0); assert.equal(capture.canvasUnchanged, true); assert.equal(capture.webAudioUnchanged, true); assert.equal(capture.remoteUnchanged, true);
    assert.equal(capture.selectedOutput, true); assert.equal(capture.missingOutputError, "NotFoundError");
    observations.push({ phase: "native-labels-and-selection", deviceCounts: Object.fromEntries(Object.keys(deviceLabels).map(kind => [kind, actual.devices.filter(device => device.kind === kind).length])), capture, prepared,
      originalNativeIdentityUnchanged: true, originalVoiceIdentityUnchanged: true });
    for (const origin of origins) {
      const child = await page.evaluate(`(async()=>{const frame=document.createElement('iframe');frame.allow='camera *; microphone *';frame.src=${JSON.stringify(origin + "/frame")};
        await new Promise((done,reject)=>{const t=setTimeout(()=>reject(Error('Frame load unavailable')),5000);frame.onload=()=>{clearTimeout(t);done();};document.body.append(frame);});
        try{return await new Promise((done,reject)=>{const id=crypto.randomUUID(),timer=setTimeout(()=>{removeEventListener('message',onMessage);reject(Error('Frame catalog unavailable'));},5000);
        function onMessage(event){if(event.source!==frame.contentWindow||event.origin!==${JSON.stringify(origin)}||event.data?.id!==id)return;clearTimeout(timer);removeEventListener('message',onMessage);event.data.error?reject(Error(event.data.error)):done(event.data.value);}
        addEventListener('message',onMessage);frame.contentWindow.postMessage({type:'catalog',id},${JSON.stringify(origin)});});}finally{frame.remove();}})()`);
      assertAliases(child, deviceLabels); assertVoiceObjects(child.voices, baseline.voices, voiceNames);
    }
    await request(`/v1/profiles/${id}/browser-control`, "POST", { action: "click", selector: "#popup" });
    const popup = await page.evaluate(`(async()=>{const popup=window.nativeMediaPopup;if(!popup)throw Error('Controlled popup is unavailable');
      try{const end=Date.now()+5000;while((popup.location.pathname!=='/popup'||popup.document.readyState!=='complete')&&Date.now()<end)await new Promise(done=>setTimeout(done,20));
      if(popup.location.pathname!=='/popup'||popup.document.readyState!=='complete')throw Error('Controlled popup document is unavailable');
      return await new Promise((done,reject)=>{const id=crypto.randomUUID(),timer=setTimeout(()=>{removeEventListener('message',onMessage);reject(Error('Popup catalog unavailable'));},5000);
      function onMessage(event){if(event.source!==popup||event.origin!==location.origin||event.data?.id!==id)return;clearTimeout(timer);removeEventListener('message',onMessage);event.data.error?reject(Error(event.data.error)):done(event.data.value);}
      addEventListener('message',onMessage);popup.postMessage({type:'catalog',id},location.origin);});}finally{popup.close();}})()`);
    assertAliases(popup, deviceLabels); assertVoiceObjects(popup.voices, baseline.voices, voiceNames);
    await request(`/v1/profiles/${id}/browser-control`, "POST", { action: "click", selector: "#display" });
    const display = await page.evaluate("displayAuditPromise"); assert.deepEqual(display, { native: true, displaySurface: "browser", live: true, labelIsAlias: false });
    observations.push({ phase: "controlled-owned-tab-negative", display, fixtureSelection: "exact controlled tab title only; no desktop/window capture" });
    const workers = await page.evaluate(`(${workerPresenceProbe.toString()})()`);
    for (const kind of ["dedicated", "shared", "service"]) assert.deepEqual(workers[kind], { mediaDevices: false, speechSynthesis: false, SpeechSynthesisVoice: false });
    for (const kind of ["single", "queue"]) {
      const events = []; let traceDone, timer;
      const complete = new Promise((done, reject) => { traceDone = done; timer = setTimeout(() => reject(Error("Native trace completion unavailable")), 10000); });
      const offData = page.on("Tracing.dataCollected", value => { for (const event of value.value ?? []) if (event.name === "MaskPilot.NativeVoiceOutput") events.push({ nativeVoiceName: event.args?.nativeVoiceName, speakAccepted: event.args?.speakAccepted }); });
      const offDone = page.on("Tracing.tracingComplete", () => { clearTimeout(timer); traceDone(); });
      try {
        await page.send("Tracing.start", { categories: "-*,audio", transferMode: "ReportEvents" });
        await page.evaluate(`window.speechAuditKind=${JSON.stringify(kind)};window.speechAuditVoiceURI=${JSON.stringify(source.voiceURI)}`);
        await request(`/v1/profiles/${id}/browser-control`, "POST", { action: "click", selector: "#speak" });
        const speech = await page.evaluate("speechAuditPromise");
        await page.send("Tracing.end"); await complete;
        observations.push({ phase: "selected-native-voice", kind, speech, selectedNativeVoiceEvents: events });
        assert.equal(speech.userActivation, true); assert.ok(speech.volumes.every(volume => volume === 0)); assert.ok(speech.events.every(event => event.native && event.trusted && event.sameUtterance));
        assert.equal(speech.reason, kind === "single" ? "end" : "cancelled-after-resume");
        assert.equal(speech.events.filter(event => event.type === "start").length, 1);
        assert.ok(events.length > 0 && events.every(event => event.speakAccepted === true && event.nativeVoiceName === source.name), "Actual SAPI selected voice must be the original nondefault source");
      } finally { clearTimeout(timer); offData(); offDone(); }
    }
    observations.push({ phase: "independent-launch-request" });
    const control = await launch(ids[1]); observations.push({ phase: "independent-catalog-request" });
    const independent = await control.evaluate("catalogProbe()");
    assert.deepEqual(independent.voices, baseline.voices); assert.ok(independent.devices.every(device => !Object.values(deviceLabels).includes(device.label)));
    const diagnose = async () => (await request(`/v1/profiles/${id}/diagnostics`, "POST", {}, 202)).report.rows.filter(row => row.kind === "observed" && ["media.deviceLabels", "media.voiceNames"].includes(row.requirementId));
    observations.push({ phase: "passive-alias-diagnose-request" });
    const firstReport = await diagnose(); assert.equal(firstReport.length, 2); assert.ok(firstReport.every(row => row.status === "passed"));
    await page.evaluate("window.nativeMediaDescriptors={device:Object.getOwnPropertyDescriptor(MediaDeviceInfo.prototype,'label'),voice:Object.getOwnPropertyDescriptor(SpeechSynthesisVoice.prototype,'name')};window.nativeMediaGetterCalls=0;true");
    try {
      await page.evaluate(`Object.defineProperty(MediaDeviceInfo.prototype,'label',{configurable:true,get(){nativeMediaGetterCalls++;throw Error('Page-defined label getter must not run in isolated Diagnose');}});
        Object.defineProperty(SpeechSynthesisVoice.prototype,'name',{configurable:true,get(){nativeMediaGetterCalls++;return 'Page-defined false voice name';}});true`);
      assert.ok((await diagnose()).every(row => row.status === "passed"));
      assert.equal(await page.evaluate("nativeMediaGetterCalls"), 0);
    }
    finally { await page.evaluate("Object.defineProperty(MediaDeviceInfo.prototype,'label',nativeMediaDescriptors.device);Object.defineProperty(SpeechSynthesisVoice.prototype,'name',nativeMediaDescriptors.voice);delete window.nativeMediaDescriptors"); }
    await save(id, { mediaMetadata: { deviceLabels: { ...deviceLabels, audioinput: "New saved label" }, voiceNames: [{ ...voiceNames[0], name: "New saved voice" }] } });
    const mismatch = await diagnose(); assert.equal(mismatch.length, 2); assert.ok(mismatch.every(row => row.status === "failed"));
    assertAliases(await page.evaluate("catalogProbe()"), deviceLabels); await release(page, id);
    await release(control, ids[1]); await api.stop(); api = await startLocalApi(root);
    page = await launch(id); const persisted = await page.evaluate("catalogProbe()");
    assertAliases(persisted, { ...deviceLabels, audioinput: "New saved label" }); assertVoiceObjects(persisted.voices, baseline.voices, [{ ...voiceNames[0], name: "New saved voice" }]);
    assert.deepEqual(await page.evaluate("({value:localStorage.getItem('media-alias-state'),cookie:document.cookie.includes('media-alias-state=kept')})"), { value: "kept", cookie: true });
    await release(page, id);
    await save(id, { media: { mediaDevices: "metadata", speechVoices: "custom" }, capabilities: { permissions: origins.flatMap(origin => ["camera", "microphone"].map(name => ({ name, state: "denied", origin }))) },
      mediaMetadata: { voiceNames: [{ voiceURI: "MaskPilot definitely unavailable native voice", name: "Missing source" }] } });
    page = await launch(id); const hidden = await page.evaluate("catalogProbe()"); assert.ok(hidden.devices.every(device => device.label === ""));
    const unavailable = await diagnose(); assert.equal(unavailable.length, 2); assert.ok(unavailable.every(row => row.status === "partial"));
    const denial = await page.evaluate("navigator.mediaDevices.getUserMedia({audio:true,video:true}).then(stream=>{stream.getTracks().forEach(track=>track.stop());return 'unexpected';},error=>error.name)"); assert.equal(denial, "NotAllowedError");
    await release(page, id);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/Profile/Bridge/owned native device and voice metadata", sources: "synthetic camera/microphone and exact controlled owned-tab capture",
      nativeIDsGroupsAndSelectedCapturePreserved: true, actualSelectedNondefaultSapiVoice: true, contexts: ["page", "same-frame", "cross-frame", "popup", "dedicated/shared/service-worker absence"],
      nativeOutputSelectionAndNonDeviceLabelsPreserved: true, protectedReaderIgnoresPageGetters: true,
      denialMissingSourcesIsolationImmutableLiveAndRestart: true, rawAudioVideoOrFullTraceStored: false, physicalOrAcousticOrFormalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix, failure, retainReason: uncertain.size ? "launch-outcome-unconfirmed" : undefined, operations: [
      async () => { await mkdir(resolve(artifactDirectory("tests"), "mp-078-media-metadata"), { recursive: true }); await writeFile(artifactPath("tests", `mp-078-media-metadata/observations-${process.pid}.json`), JSON.stringify({ observations, lifetime }, null, 2)); },
      ...[...pages].map(page => () => page.close()), ...ids.map(profile => () => stop(profile)), () => api?.stop(),
      ...servers.map(server => () => new Promise((done, reject) => { server.closeAllConnections(); server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()); }))
    ] });
  }
});

test("native media parser rejects malformed active aliases atomically and preserves inactive defaults", { timeout: 240000 }, async () => {
  const prefix = "maskpilot-media-parser-", root = await mkdtemp(join(tmpdir(), prefix)), profileId = "media-" + basename(root);
  const observations = [], owned = new Set(), pages = new Set(); let api, adapter, executable, failure;
  const server = createServer((_request, response) => { response.end("<!doctype html><title>Native media parser</title>"); });
  async function release(id) {
    const session = await adapter.status(id);
    if (session) {
      assert.equal(session.id, id); assert.equal(session.profileId, profileId);
      const stopped = await adapter.shutdown(id); assert.equal(stopped.id, id); assert.equal(stopped.profileId, profileId); assert.equal(stopped.status, "stopped");
    }
    await assertNativeProfileAbsent({ profileId, executablePath: executable, userDataRoot: join(root, "profiles") }); owned.delete(id);
  }
  try {
    await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); }); const origin = `http://127.0.0.1:${server.address().port}`;
    api = await startLocalApi(root); executable = api.connection.productExecutablePath;
    const { register } = await import("tsx/esm/api"); register();
    const { createFingerprint } = await import("../src/fingerprint-core/index.ts"), { createExecutionPlan } = await import("../src/browser-bridge/index.ts");
    const { createNativeParserRuntime } = await import("./helpers/native-parser-runtime.mjs");
    const plan = createExecutionPlan({ profileId, fingerprint: createFingerprint({ id: profileId + "-fp", name: "Native parser" }), runtimeSettings: { id: "raw-settings", target: "chromium", headless: true } });
    adapter = createNativeParserRuntime({ defaultExecutablePath: executable, defaultUserDataRoot: join(root, "profiles") });
    const voiceAliases = Array.from({ length: 32 }, (_, index) => ({ voiceURI: "Native source " + index, name: "Display " + index }));
    const emoji = String.fromCodePoint(0x1f600);
    const cases = [
      { media: undefined, valid: true, labels: {}, voices: 0 },
      { media: { deviceLabels, voiceNames: voiceAliases }, valid: true, labels: {}, voices: 0 },
      { media: { mediaDevices: "metadata", deviceLabels }, valid: true, labels: deviceLabels, voices: 0 },
      { media: { mediaDevices: "metadata", deviceLabels: { videoinput: "😀".repeat(256) } }, valid: true, labels: { videoinput: "😀".repeat(256) }, voices: 0 },
      { media: { speechVoices: "custom", voiceNames: voiceAliases }, valid: true, labels: {}, voices: 32 },
      { media: { mediaDevices: "metadata", deviceLabels: Object.fromEntries(Object.keys(deviceLabels).map(kind => [kind, emoji.repeat(256)])),
          speechVoices: "custom", voiceNames: [{ voiceURI: emoji.repeat(128), name: emoji.repeat(128) }] },
        valid: true, labels: Object.fromEntries(Object.keys(deviceLabels).map(kind => [kind, emoji.repeat(256)])), voices: 1 },
      { media: { mediaDevices: "metadata", deviceLabels: Object.fromEntries(Object.keys(deviceLabels).map(kind => [kind, emoji.repeat(256)])),
          speechVoices: "custom", voiceNames: [{ voiceURI: emoji.repeat(128), name: emoji.repeat(128) + "x" }] },
        valid: false, labels: {}, voices: 0 },
      ...[undefined, null, [], {}, { deviceId: "replacement" }, { audioinput: "" }, { audioinput: "x\nvalue" }, { videoinput: "x".repeat(513) }, { videoinput: "\ud800" }, { audioinput: "\ufdd0" }, { videoinput: "\u{10ffff}" }, { audioinput: "\u0085" }]
        .map(labels => ({ media: { mediaDevices: "metadata", deviceLabels: labels }, valid: false, labels: {}, voices: 0 })),
      ...[[], [{ voiceURI: "a", name: "Alias", lang: "fake" }], [{ voiceURI: "a", name: "One" }, { voiceURI: "a", name: "Two" }], [...voiceAliases, { voiceURI: "extra", name: "Extra" }]]
        .map(voiceNames => ({ media: { mediaDevices: "metadata", deviceLabels, speechVoices: "custom", voiceNames }, valid: false, labels: {}, voices: 0 }))
    ];
    for (const [index, entry] of cases.entries()) {
      const id = profileId + "-session-" + index, config = join(root, "native-" + index + ".json");
      await writeFile(config, JSON.stringify({ schemaVersion: 1, profileId, fingerprint: { ...(entry.media === undefined ? {} : { media: entry.media }) } }), { flag: "wx" });
      owned.add(id);
      const session = await adapter.launch({ sessionId: id, adapterKind: "chromium", plan: { ...plan, id: plan.id + ":" + index }, runtimeConfigPath: config,
        launchArgs: ["--use-fake-device-for-media-stream"], startupUrl: "about:blank", requestedAt: new Date() });
      assert.equal(session.id, id); assert.equal(session.status, "running");
      const page = await connectChromiumPage(new URL(session.cdpEndpoint).port); pages.add(page);
      for (const name of ["camera", "microphone"]) await page.send("Browser.setPermission", { permission: { name }, setting: "granted", origin });
      await navigateChromiumFixture(page, origin + "/");
      const actual = await page.send("Browser.getMaskPilotCapabilities");
      assert.equal(actual.mediaMetadataValid, entry.valid, "Native parser validity case " + index); assert.equal(actual.deviceLabelKinds, Object.keys(entry.labels).length); assert.equal(actual.voiceNameAliases, entry.voices);
      const devices = await page.evaluate("navigator.mediaDevices.enumerateDevices().then(devices=>devices.map(device=>({kind:device.kind,label:device.label})))");
      if (entry.labels.audioinput === emoji.repeat(256)) {
        const label = devices.find(device => device.kind === "audioinput").label;
        assert.equal(label.length, 512); assert.ok([...label].every(character => character.codePointAt(0) === 0x1f600));
      }
      for (const [kind, label] of Object.entries(entry.labels)) assert.ok(devices.some(device => device.kind === kind && device.label === label), "Valid native label case " + index);
      if (!Object.keys(entry.labels).length) assert.ok(devices.every(device => !Object.values(deviceLabels).includes(device.label)), "Invalid or inactive aliases cannot partly execute");
      observations.push({ index, valid: actual.mediaMetadataValid, deviceLabelKinds: actual.deviceLabelKinds, voiceNameAliases: actual.voiceNameAliases, nativeApplicationMatched: true });
      await writeFile(join(root, "observations.json"), JSON.stringify(observations, null, 2));
      page.close(); pages.delete(page); await release(id);
    }
    console.log(JSON.stringify({ validationType: "fixture-only actual owned native parser", entry: "raw owned native JSON parser; Profile admission not exercised", cases: cases.length,
      activeRulesAtomic: true, inactiveRulesNotExecuted: true, unicodeAndBoundariesObserved: true, capabilityCountsOnlyForUnmatchedVoices: true,
      permissionSetup: "explicit lower-level Browser.setPermission fixture", localApiWorkflowOrFormalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix, failure, retainReason: owned.size ? "native-parser-release-unconfirmed" : undefined, operations: [
      async () => { await mkdir(resolve(artifactDirectory("tests"), "mp-078-media-metadata"), { recursive: true }); await writeFile(artifactPath("tests", `mp-078-media-metadata/parser-${process.pid}.json`), JSON.stringify(observations, null, 2)); },
      ...[...pages].map(page => () => page.close()), ...[...owned].map(id => () => release(id)), () => api?.stop(),
      () => new Promise((done, reject) => { server.closeAllConnections(); server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()); })
    ] });
  }
});
