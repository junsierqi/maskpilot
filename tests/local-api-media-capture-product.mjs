import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as portServer } from "node:net";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";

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
  const contexts = ["page", "same", "cross"], running = new Set(), observations = [];
  let api;
  async function configure(profile, state, mediaDevices = "real") {
    const permissions = origins.flatMap(origin => ["camera", "microphone"].map(name => ({ name, state, origin })));
    const response = await api.request(`/v1/fingerprints/${profile.fingerprint}`, { method: "PATCH", body: {
      fingerprint: { schema: { capabilities: { permissions }, media: { mediaDevices } } }
    } });
    assert.equal(response.status, 200, JSON.stringify(response.body));
  }
  async function launch(profile) {
    const response = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    if (response.body.profile?.status === "running") running.add(profile.id);
    assert.equal(response.status, 202, JSON.stringify(response.body));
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
    assert.equal(stopped.status, 202); assert.equal(stopped.body.profile.status, "stopped");
    running.delete(profile.id);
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
  } finally {
    for (const profile of profiles) profile.page?.close();
    for (const id of running) await api?.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }).catch(() => {});
    await api?.stop(); await new Promise(done => server.close(done));
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
    await writeFile(`runtime/mp-078-i37-capture-observations-${process.pid}.json`, JSON.stringify(observations, null, 2));
  }
});
