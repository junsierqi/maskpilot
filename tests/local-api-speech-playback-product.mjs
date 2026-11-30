import { resolve } from "node:path";
import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as portServer } from "node:net";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import { androidPhysicalFixture, observeAndroidPhysicalContext } from "./helpers/android-physical-context.mjs";

import { mutedSpeechProbe } from "./helpers/native-speech-playback.mjs";



test("owned native speech retains playback and queue behavior under real and empty catalogs", { timeout: 90000 }, async () => {
  const androidSchema = androidPhysicalFixture();
  const prefix = "maskpilot-speech-playback-", root = await mkdtemp(join(tmpdir(), prefix));
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
    response.end(`<!doctype html><title>Muted native speech acceptance</title><button id="run">Run muted speech</button><script>
      window.voiceEvents=0;speechSynthesis.addEventListener('voiceschanged',()=>voiceEvents++);speechSynthesis.getVoices();
      const probe=${mutedSpeechProbe.toString()};document.getElementById('run').onclick=()=>{window.speechAuditPromise=probe(window.speechAuditKind);};</script>`);
  });
  const observations = [];
  let api, page, failure, running = false, uncertain = false;
  const stop = async () => {
    if (!running && !uncertain) return;
    assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }), "profile-1");
    running = false; uncertain = false;
  };
  try {
    await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); });
    const listener = portServer();
    await new Promise((done, reject) => { listener.once("error", reject); listener.listen(0, "127.0.0.1", done); });
    const port = listener.address().port;
    await new Promise((done, reject) => listener.close(error => error ? reject(error) : done()));
    api = await startLocalApi(root);
    if (androidSchema) assert.equal((await api.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { schema: androidSchema } } })).status, 200);
    const args = [`--remote-debugging-port=${port}`];
    assert.equal((await api.request("/v1/runtime-settings/runtime-settings-1", { method: "PATCH", body: { runtimeSettings: {
      mode: "headful", launchArgs: { allowlist: args, extraArgs: args }
    } } })).status, 200);
    for (const policy of ["real", "empty"]) {
      assert.equal((await api.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { schema: { media: { speechVoices: policy } } } } })).status, 200);
      uncertain = true;
      const launch = await api.request("/v1/profiles/profile-1/launch", { method: "POST", body: {} });
      running = launch.body.profile?.status === "running"; assert.equal(launch.status, 202, JSON.stringify(launch.body)); assert.equal(running, true); uncertain = false;
      page = await connectChromiumPage(port);
      const product = (await page.send("Browser.getVersion")).product;
      const errors = []; page.on("Runtime.exceptionThrown", event => errors.push(event.exceptionDetails.text)); await page.send("Runtime.enable");
      await navigateChromiumFixture(page, `http://127.0.0.1:${server.address().port}/`);
      const android = await observeAndroidPhysicalContext(page, androidSchema);
      const catalog = await page.evaluate(`(async()=>{const deadline=Date.now()+4000;while(!voiceEvents&&Date.now()<deadline)await new Promise(done=>setTimeout(done,30));
        return {events:voiceEvents,voices:speechSynthesis.getVoices().map(voice=>({local:voice.localService,lang:voice.lang,default:voice.default}))};})()`);
      observations.push({ policy, product, catalog, ...(android ? { android } : {}) }); await writeFile(join(root, "observations.json"), JSON.stringify(observations, null, 2));
      assert.ok(catalog.events > 0); if (policy === "real") assert.ok(catalog.voices.length > 0 && catalog.voices.every(voice => voice.local)); else assert.equal(catalog.voices.length, 0);
      for (const kind of ["single", "queue"]) {
        await page.evaluate(`window.speechAuditKind=${JSON.stringify(kind)}`);
        assert.equal((await api.request("/v1/profiles/profile-1/browser-control", { method: "POST", body: { action: "click", selector: "#run" } })).status, 200);
        const actual = await page.evaluate("speechAuditPromise");
        observations.push({ policy, kind, product, actual }); await writeFile(join(root, "observations.json"), JSON.stringify(observations, null, 2));
        assert.deepEqual(errors, []); assert.equal(actual.userActivation, true);
        assert.equal(actual.receiverError, "TypeError"); assert.equal(actual.invalidError, "TypeError");
        assert.ok(actual.volumes.every(volume => volume === 0));
        assert.ok(actual.events.every(event => event.native && event.trusted && event.sameUtterance));
        assert.deepEqual(actual.states.before, { pending: false, speaking: false, paused: false });
        assert.deepEqual(actual.states.final, { pending: false, speaking: false, paused: false });
        assert.equal(actual.states.enqueued.speaking, true);
        const types = actual.events.map(event => event.type);
        assert.equal(types.filter(type => type === "start").length, 1);
        if (kind === "single") {
          assert.equal(actual.reason, "end"); assert.equal(types[0], "start"); assert.equal(types.at(-1), "end");
          assert.ok(!types.includes("error")); assert.equal(actual.states.enqueued.pending, false);
        } else {
          assert.equal(actual.reason, "cancelled-after-resume");
          assert.equal(actual.states.enqueued.pending, true);
          assert.equal(actual.states.pause0.paused, true); assert.equal(actual.states.resume0.paused, false);
          assert.ok(types.indexOf("start") < types.indexOf("pause") && types.indexOf("pause") < types.indexOf("resume") && types.indexOf("resume") < types.indexOf("error"));
          assert.deepEqual(actual.events.filter(event => event.type === "error").map(event => event.error), ["interrupted"]);
          assert.ok(actual.events.every(event => event.index === 0), "Cancelled queued utterance must not start");
        }
      }
      page.close(); page = undefined; await stop();
    }
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/Profile/owned native speech via controlled site clicks", acceptanceIds: ["SPK-A1", "SPK-A2", "SPK-A3"],
      catalogs: ["real", "empty"], utteranceVolume: 0, trustedNativeSingleAndQueue: true, acousticOutputOrCustomVoiceIdentityOrFormalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix, failure, retainReason: uncertain ? "launch-outcome-unconfirmed" : undefined, operations: [
      async () => {
        await mkdir(resolve(artifactDirectory("tests"), "mp-078-speech-playback"), { recursive: true });
        await writeFile(resolve(artifactDirectory("tests"), "mp-078-speech-playback/observations.json"), JSON.stringify(observations, null, 2));
      },
      () => page?.close(), stop, () => api?.stop(),
      () => new Promise((done, reject) => { server.closeAllConnections(); server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()); })
    ] });
  }
});
