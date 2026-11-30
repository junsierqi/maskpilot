import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeFixture,assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import { androidPhysicalFixture, observeAndroidPhysicalContext } from "./helpers/android-physical-context.mjs";

// This explicitly opt-in test opens real local inputs. Only aggregate metrics leave the page.
async function physicalMediaAction(action, expectedLabels) {
  const state = window.physicalCapture ??= {};
  if (action === "stop") {
    state.stream?.getTracks().forEach(track => track.stop());
    await state.audio?.close(); state.audio = undefined;
    return { active: state.stream?.active ?? false,
      ended: state.stream?.getTracks().every(track => track.readyState === "ended") ?? true };
  }
  if (state.stream?.active) throw new Error("The controlled page already owns active capture.");
  const permissions = await Promise.all(["camera", "microphone"].map(async name =>
    [name, (await navigator.permissions.query({ name })).state]));
  const devices = await navigator.mediaDevices.enumerateDevices();
  const inventory = Object.fromEntries(["videoinput", "audioinput"].map(kind =>
    [kind, devices.filter(device => device.kind === kind).length]));
  // Permission-denied enumeration can conceal IDs. An empty exact ID tests constraints, not permission.
  const pick = kind => devices.find(device => device.kind === kind && device.deviceId &&
    !["default", "communications"].includes(device.deviceId));
  const video = pick("videoinput"), audio = pick("audioinput");
  const constraints = action === "invalid" ? { video: false, audio: false }
    : action === "missing" ? { video: { deviceId: { exact: "maskpilot-definitely-missing-device" } } }
    : {
      video: action === "audio" ? false : video ? { deviceId: { exact: video.deviceId },
        width: { ideal: 320 }, height: { ideal: 240 } } : true,
      audio: action === "video" ? false : audio ? { deviceId: { exact: audio.deviceId } } : true
    };
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia(constraints); state.stream = stream; }
  catch (error) { return { status: "rejected", error: error.name, constraint: error.constraint, permissions, inventory }; }
  try {
    const tracks = stream.getTracks().map(track => {
      const settings = track.getSettings(), kind = track.kind === "video" ? "videoinput" : "audioinput";
      const device = devices.find(device => device.deviceId === settings.deviceId && device.kind === kind);
      return { kind: track.kind, native: track instanceof MediaStreamTrack, readyState: track.readyState,
        deviceCoherent: Boolean(device), groupCoherent: device?.groupId === settings.groupId,
        labelCoherent: device?.label === track.label, aliasMatches: !expectedLabels || track.label === expectedLabels[kind], width: settings.width, height: settings.height,
        sampleRate: settings.sampleRate };
    });
    let frame, pcm;
    if (stream.getVideoTracks().length) {
      let expired = false, timer;
      const pending = new ImageCapture(stream.getVideoTracks()[0]).grabFrame().then(bitmap => {
        if (expired) { bitmap.close(); throw new Error("Physical video frame expired."); }
        return bitmap;
      });
      try {
        const bitmap = await Promise.race([pending, new Promise((_, reject) => {
          timer = setTimeout(() => { expired = true; reject(new Error("Physical video frame timed out.")); }, 8000);
        })]);
        try { frame = { width: bitmap.width, height: bitmap.height }; } finally { bitmap.close(); }
      } finally { clearTimeout(timer); }
    }
    if (stream.getAudioTracks().length) {
      const context = new AudioContext(); state.audio = context;
      const code = `class Meter extends AudioWorkletProcessor {
        process(inputs) {
          const values = inputs[0]?.[0];
          if (values) this.port.postMessage({ frames: values.length,
            finite: values.every(Number.isFinite), nonzero: values.some(value => value !== 0) });
          return true;
        }
      } registerProcessor('physical-meter', Meter);`;
      const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
      try { await context.audioWorklet.addModule(url); } finally { URL.revokeObjectURL(url); }
      const source = context.createMediaStreamSource(stream), meter = new AudioWorkletNode(context, "physical-meter");
      const silence = context.createGain(); silence.gain.value = 0;
      source.connect(meter).connect(silence).connect(context.destination);
      let timer;
      try {
        const measured = new Promise((complete, reject) => {
          let callbacks = 0, frames = 0, finite = true, nonzero = false;
          timer = setTimeout(() => reject(new Error("Physical PCM delivery timed out.")), 8000);
          meter.port.onmessage = event => {
            callbacks++; frames += event.data.frames; finite &&= event.data.finite; nonzero ||= event.data.nonzero;
            if (callbacks >= 128) complete({ callbacks, frames, finite, nonzero, sampleRate: context.sampleRate });
          };
        });
        [, pcm] = await Promise.all([context.resume(), measured]);
      } finally {
        clearTimeout(timer); meter.port.onmessage = null; source.disconnect(); meter.disconnect(); silence.disconnect();
        await context.close(); state.audio = undefined;
      }
    }
    return { status: "captured", permissions, inventory, active: stream.active, tracks, frame, pcm,
      labelsMatchIntent: !expectedLabels || devices.every(device => !device.label || device.label === expectedLabels[device.kind]) };
  } catch (error) {
    stream.getTracks().forEach(track => track.stop());
    await state.audio?.close(); state.audio = undefined;
    throw error;
  }
}

test("real physical media preserves native device coherence, permission isolation and stop/restart", { timeout: 180000 }, async () => {
  const androidSchema = androidPhysicalFixture();
  const facts = [], observations = [];
  const server = createServer(async (request, response) => {
    if (request.method === "POST" && request.url === "/facts") {
      let body = "";
      for await (const chunk of request) {
        body += chunk;
        if (body.length > 16384) { response.writeHead(413); response.end(); return; }
      }
      facts.push(JSON.parse(body)); response.writeHead(204); response.end(); return;
    }
    response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
    response.end(`<!doctype html><title>Physical media metrics</title><script>
      const run = ${physicalMediaAction.toString()};
      for (const action of ['joint','video','audio','invalid','missing','stop']) {
        const button = document.createElement('button'); button.id = action; button.textContent = action;
        button.onclick = async () => {
          let result; try { result = await run(action, window.physicalExpectedLabels); }
          catch (error) { result = { status: 'probe-failure', error: error.message }; }
          await fetch('/facts', { method: 'POST', body: JSON.stringify({ action,
            profile: new URL(location.href).searchParams.get('profile'), result }) });
        };
        document.addEventListener('DOMContentLoaded', () => document.body.append(button));
      }</script>`);
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const root = await mkdtemp(join(tmpdir(), "maskpilot-physical-media-"));
  let api, page, running = false, independentRunning = false, failure;
  const aliases = { audioinput: "Physical 麦克风 🎙", videoinput: "Physical 摄像头 🎥", audiooutput: "Physical 输出 🔊" };
  let expectedLabels;
  const uncertainLaunches = new Set();
  const request = (path, method, body) => api.request(path, { method, body });
  async function action(name, profileId = "profile-1") {
    const count = facts.length;
    const click = await request(`/v1/profiles/${profileId}/browser-control`, "POST", { action: "click", selector: `#${name}` });
    assert.equal(click.status, 200, JSON.stringify(click.body));
    const end = Date.now() + 22000;
    while (facts.length === count && Date.now() < end) await new Promise(done => setTimeout(done, 30));
    assert.equal(facts.length, count + 1, `Physical site callback: ${profileId}/${name}`);
    const fact = facts.at(-1); assert.equal(fact.profile, profileId); assert.equal(fact.action, name);
    observations.push(fact); return fact.result;
  }
  async function stop() {
    if (running || uncertainLaunches.has("profile-1")) {
      const stopped = await request("/v1/profiles/profile-1/stop", "POST", {});
      assertProfileStopAcknowledged(stopped,"profile-1"); running = false;
    }
    page?.close(); page = undefined;
  }
  const listener = createServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
  const port = listener.address().port; await new Promise(done => listener.close(done));
  async function launch() {
    uncertainLaunches.add("profile-1");
    const launched = await request("/v1/profiles/profile-1/launch", "POST", {});
    running = launched.body.profile?.status === "running";
    assert.equal(launched.status, 202, JSON.stringify(launched.body)); assert.equal(running, true);
    uncertainLaunches.delete("profile-1");
    page = await connectChromiumPage(port); await navigateChromiumFixture(page, `${origin}/?profile=profile-1`);
    const android = await observeAndroidPhysicalContext(page, androidSchema);
    if (android) observations.push({ phase: "actual-android-context", ...android });
    await page.evaluate(`window.physicalExpectedLabels=${JSON.stringify(expectedLabels ?? null)}`);
    await page.send("Page.bringToFront");
  }
  function captured(result, kinds) {
    assert.equal(result.status, "captured", JSON.stringify(result)); assert.equal(result.active, true);
    assert.deepEqual(result.permissions, [["camera", "granted"], ["microphone", "granted"]]);
    assert.deepEqual(result.tracks.map(track => track.kind).sort(), [...kinds].sort());
    assert.ok(result.tracks.every(track => track.native && track.readyState === "live" &&
      track.deviceCoherent && track.groupCoherent && track.labelCoherent && track.aliasMatches), JSON.stringify(result));
    assert.equal(result.labelsMatchIntent, true);
    if (kinds.includes("video")) assert.ok(result.frame.width > 0 && result.frame.height > 0);
    if (kinds.includes("audio")) assert.ok(result.pcm.callbacks >= 128 && result.pcm.frames > 0 && result.pcm.finite);
  }
  function denied(result) {
    assert.equal(result.status, "rejected"); assert.equal(result.error, "NotAllowedError");
    assert.deepEqual(result.permissions, [["camera", "denied"], ["microphone", "denied"]]);
  }
  try {
    api = await startLocalApi(root);
    const configuredAndroid = androidSchema ? await request("/v1/fingerprints/fingerprint-1", "PATCH", { fingerprint: { schema: androidSchema } }) : undefined;
    if (configuredAndroid) assert.equal(configuredAndroid.status, 200, JSON.stringify(configuredAndroid.body));
    const args = [`--remote-debugging-port=${port}`];
    assert.equal((await request("/v1/runtime-settings/runtime-settings-1", "PATCH", {
      runtimeSettings: { mode: "headful", launchArgs: { allowlist: args, extraArgs: args } }
    })).status, 200);
    const configure = (state, mode = "real") => {
      expectedLabels = mode === "metadata" ? aliases : undefined;
      return request("/v1/fingerprints/fingerprint-1", "PATCH", { fingerprint: { schema: {
        media: { mediaDevices: mode }, mediaMetadata: { deviceLabels: aliases },
        capabilities: { permissions: ["camera", "microphone"].map(name => ({ name, state, origin })) }
      } } });
    };
    assert.equal((await configure("granted")).status, 200); await launch();
    for (const [name, kinds] of [["joint", ["audio", "video"]], ["video", ["video"]], ["audio", ["audio"]]]) {
      captured(await action(name), kinds); assert.deepEqual(await action("stop"), { active: false, ended: true });
    }
    assert.equal((await request("/v1/fingerprints", "POST", { fingerprint: { id: "physical-denied-fp", name: "Physical denied", schema: {
      ...(androidSchema ?? {}),
      media: { mediaDevices: "real" }, capabilities: { permissions: ["camera", "microphone"].map(name => ({ name, state: "denied", origin })) }
    } } })).status, 201);
    assert.equal((await request("/v1/profiles", "POST", { profile: { id: "physical-denied", name: "Physical denied",
      fingerprintId: "physical-denied-fp", proxyId: "proxy-1", browserStorageId: "physical-denied-storage",
      runtimeSettingsId: "physical-denied-settings", startupUrl: `${origin}/?profile=physical-denied` }
    })).status, 201);
    uncertainLaunches.add("physical-denied");
    const independent = await request("/v1/profiles/physical-denied/launch", "POST", {});
    independentRunning = independent.body.profile?.status === "running";
    assert.equal(independent.status, 202, JSON.stringify(independent.body)); assert.equal(independentRunning, true);
    uncertainLaunches.delete("physical-denied");
    assert.equal((await request("/v1/profiles/physical-denied/browser-control", "POST", {
      action: "waitForSelector", selector: "#joint", timeoutMs: 5000
    })).status, 200);
    denied(await action("joint", "physical-denied"));
    assertProfileStopAcknowledged(await request("/v1/profiles/physical-denied/stop", "POST", {}),"physical-denied"); independentRunning = false;
    await page.send("Page.bringToFront");
    assert.equal((await action("invalid")).error, "TypeError"); assert.equal((await action("missing")).error, "OverconstrainedError");
    captured(await action("joint"), ["audio", "video"]); await stop();
    await assert.rejects(fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) }),
      error => error.cause?.code === "ECONNREFUSED", "A timeout cannot establish native listener closure.");
    await api.stop(); api = await startLocalApi(root);
    await launch(); captured(await action("joint"), ["audio", "video"]);
    assert.deepEqual(await action("stop"), { active: false, ended: true }); await stop();
    assert.equal((await configure("granted", "metadata")).status, 200); await launch();
    for (const [name, kinds] of [["joint", ["audio", "video"]], ["video", ["video"]], ["audio", ["audio"]]]) {
      captured(await action(name), kinds); assert.deepEqual(await action("stop"), { active: false, ended: true });
    }
    assert.equal((await action("missing")).error, "OverconstrainedError"); await stop();
    await api.stop(); api = await startLocalApi(root); await launch();
    captured(await action("joint"), ["audio", "video"]); assert.deepEqual(await action("stop"), { active: false, ended: true }); await stop();
    assert.equal((await configure("denied", "metadata")).status, 200); await launch();
    for (const name of ["video", "audio", "joint"]) denied(await action(name));
    await stop();
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/Profile/owned-native physical capture via controlled site clicks",
      noFakeDeviceOrPermissionFlags: true, rawVideoAudioPersisted: false, observations,
      displayAliasAndSelectedPhysicalTrackCoherence: true, formalDesktopPromptOrSpeechOutputProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-physical-media-", failure,
      retainReason: uncertainLaunches.size ? "launch-outcome-unconfirmed" : undefined, operations: [
      async () => { if (running) await action("stop"); },
      async () => { if (independentRunning || uncertainLaunches.has("physical-denied")) assertProfileStopAcknowledged(await request("/v1/profiles/physical-denied/stop", "POST", {}),"physical-denied"); },
      stop, () => page?.close(), () => api?.stop(),
      () => { server.closeAllConnections(); return new Promise((done, reject) => server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done())); }
    ] });
  }
});
