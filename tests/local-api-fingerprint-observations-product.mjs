import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { cleanupNativeFixture,assertProfileStopped } from "./helpers/native-fixture-cleanup.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";

const backendArgs = ["--use-gl=angle", "--use-angle=swiftshader", "--max-active-webgl-contexts=1", "--enable-unsafe-webgpu",
  "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan", "--use-vulkan=swiftshader", "--use-fake-device-for-media-stream"];

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-native-observations-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-native-observations-"));
  const requests = [];
  const server = createServer((request, response) => {
    requests.push(request.url);
    const blocked = request.url.startsWith("/blocked"), zero = request.url.startsWith("/zero");
    response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store",
      ...(blocked ? { "content-security-policy": "default-src 'self';worker-src 'none';style-src 'unsafe-inline'" } : {}) });
    response.end(`<!doctype html><html${blocked ? ' style="transform:scale(1.1)"' : zero ? ' style="height:0;overflow:hidden"' : ""}><title>${blocked ? "Blocked probes" : zero ? "Zero geometry" : "Native observation control"}</title><body${zero ? ' style="margin:0;height:0"' : ""}>${zero ? "" : "Controlled native observations"}</body></html>`);
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const listener = createServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
  const port = listener.address().port; await new Promise(done => listener.close(done));
  let api, page, running = false, uncertainLaunch = false;
  const request = async (path, method = "GET", body, status = 200) => {
    const result = await api.request(path, { method, body }); assert.equal(result.status, status, JSON.stringify(result.body)); return result.body;
  };
  const stop = async () => { page?.close(); page = undefined; assertProfileStopped((await request("/v1/profiles/profile-1/stop", "POST", {}, 202)).profile,"profile-1"); running = false; };
  const launch = async (path = "/control") => {
    uncertainLaunch = true;
    await request("/v1/profiles/profile-1/launch", "POST", {}, 202); running = true; uncertainLaunch = false; page = await connectChromiumPage(port);
    await navigateChromiumFixture(page, origin + path); return page;
  };
  const patch = schema => request("/v1/fingerprints/fingerprint-1", "PATCH", { fingerprint: { schema } });
  const close = failure => cleanupNativeFixture({ root, prefix: "maskpilot-native-observations-", failure,
    retainReason: uncertainLaunch ? "launch-outcome-unconfirmed" : undefined, operations: [
    async () => { if (running || uncertainLaunch) assertProfileStopped((await request("/v1/profiles/profile-1/stop", "POST", {}, 202)).profile,"profile-1"); },
    () => page?.close(), () => api?.stop(),
    () => { server.closeAllConnections(); return new Promise((done, reject) => server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done())); }
  ] });
  try {
    api = await startLocalApi(root);
    const args = [...backendArgs, `--remote-debugging-port=${port}`];
    await request("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { mode: "headless", launchArgs: {
      allowlist: args, extraArgs: args
    } } });
    await request("/v1/profiles/profile-1", "PATCH", { profile: { startupUrl: origin + "/control" } });
    await patch({ graphics: { webglVendor: "Observation vendor", webglRenderer: "Observation renderer", canvasNoise: "stable", canvasNoiseSeed: "1", audioNoise: "stable", webgpu: "disabled" },
      fontText: { expectedFamilies: ["Arial"], clientRects: "stable-noise" },
      media: { plugins: "hidden", pdfViewer: "hidden", mediaDevices: "empty", speechVoices: "empty", highSignalApis: "hidden" },
      network: { webRtc: "block" }, capabilities: { permissions: [{ name: "geolocation", state: "denied", origin }] } });
    return { root, origin, requests, request, patch, launch, stop,
      page: () => page,
      diagnose: async () => (await request("/v1/profiles/profile-1/diagnostics", "POST", {}, 202)).report,
      async restart() { assert.equal(running, false); await api.stop(); api = await startLocalApi(root); },
      close
    };
  } catch (error) {
    await close(error); throw error;
  }
}

const observed = (report, id) => report.rows.find(row => row.kind === "observed" && row.requirementId === id);

test("native Diagnose measures protected private samples without evicting page GPU or changing state", { timeout: 150000 }, async () => {
  const f = await fixture(); let failure;
  try {
    const page = await f.launch();
    assert.equal(await page.evaluate(`(() => {
      window.probeAudit = { getters:0, mutations:0, lost:0 };
      document.cookie = "diagnostic-state=kept; Path=/; Max-Age=3600"; localStorage.setItem("diagnostic-state", "kept");
      const canvas = document.createElement("canvas"); canvas.width = canvas.height = 2; document.body.append(canvas);
      window.userGl = canvas.getContext("webgl", { preserveDrawingBuffer:true });
      if (!userGl) throw new Error("Controlled main-thread GPU is unavailable");
      canvas.addEventListener("webglcontextlost", () => { probeAudit.lost++; });
      userGl.clearColor(0.25,0.5,0.75,1); userGl.clear(userGl.COLOR_BUFFER_BIT);
      const url = URL.createObjectURL(new Blob(["onmessage=e=>postMessage(e.data)"], {type:"text/javascript"}));
      window.userWorker = new Worker(url); window.userWorkerUrl = url;
      window.permissionQuery = navigator.permissions.query.bind(navigator.permissions);
      for(const key of ["userAgent","language","plugins","mediaDevices","permissions","gpu"]) Object.defineProperty(navigator,key,{configurable:true,get(){probeAudit.getters++;throw new Error("Page-defined getter");}});
      for(const key of ["FontFace","OfflineAudioContext","speechSynthesis"]) Object.defineProperty(window,key,{configurable:true,get(){probeAudit.getters++;throw new Error("Page-defined global");}});
      Element.prototype.getBoundingClientRect = function(){probeAudit.getters++;throw new Error("Page geometry getter");};
      HTMLCanvasElement.prototype.getContext = function(){probeAudit.getters++;throw new Error("Page canvas getter");};
      window.domObserver = new MutationObserver(() => { probeAudit.mutations++; }); domObserver.observe(document.documentElement,{subtree:true,attributes:true,childList:true,characterData:true});
      return new Promise((complete,reject)=>{const timer=setTimeout(()=>reject(new Error("Controlled worker readiness timed out")),5000);userWorker.onmessage=event=>{clearTimeout(timer);complete(event.data==="ready");};userWorker.postMessage("ready");});
    })()`), true, "Controlled user worker must acknowledge readiness");
    const state = () => page.evaluate(`(async()=>{const pixel=new Uint8Array(4);userGl.readPixels(0,0,1,1,userGl.RGBA,userGl.UNSIGNED_BYTE,pixel);return {url:location.href,body:document.body.innerHTML,cookie:document.cookie,storage:localStorage.getItem("diagnostic-state"),audit:{...probeAudit},lost:userGl.isContextLost(),pixel:Array.from(pixel),permission:(await permissionQuery({name:"geolocation"})).state};})()`);
    const before = await state(); assert.equal(before.lost, false); assert.equal(before.permission, "denied");
    const audioTypes = []; const off = page.on("WebAudio.contextCreated", event => audioTypes.push(event.context?.contextType));
    await page.send("WebAudio.enable");
    let first;
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const report = await f.diagnose(); first ??= report;
        for (const id of ["identity.userAgent", "graphics.webgl", "graphics.canvasNoise", "graphics.audioNoise", "graphics.webgpu", "fontText.expectedFamilies", "fontText.clientRects", "media.plugins", "media.pdfViewer", "media.mediaDevices", "capabilities.permissions"]) {
          assert.equal(observed(report, id)?.status, "passed", id + ": " + JSON.stringify(observed(report, id)));
        }
        assert.equal(observed(report, "graphics.webgl").actual.vendor, "Observation vendor");
        assert.equal(observed(report, "media.speechVoices").status, "partial");
        assert.match(observed(report, "media.speechVoices").message, /asynchronous/iu);
        assert.equal(observed(report, "network.webRtc").status, "unverified");
        assert.match(observed(report, "network.webRtc").message, /does not create peer/iu);
        assert.equal(observed(report, "context.propagation").status, "partial");
        assert.equal(observed(report, "context.propagation").actual.scope, "owned-dedicated-worker");
        assert.equal(observed(report, "context.propagation").actual.userAgent, observed(report, "identity.userAgent").actual);
        assert.deepEqual(await state(), before, "Diagnosis must preserve native page data/getters/geometry/GPU under the one-context limit");
      }
    } finally { off(); await page.send("WebAudio.disable"); }
    assert.ok(audioTypes.includes("offline"), "Native audio inspector must observe the private offline sample");
    assert.ok(audioTypes.every(type => type === "offline"), JSON.stringify(audioTypes));
    assert.equal(await page.evaluate('new Promise(done=>{userWorker.onmessage=e=>done(e.data);userWorker.postMessage("still-alive");})'), "still-alive");
    await f.patch({ graphics: { webglVendor: "Next vendor", canvasNoiseSeed: "2", audioNoise: "off", webgpu: "report-only" }, fontText: { clientRects: "native" },
      media: { plugins: "real", pdfViewer: "real", mediaDevices: "real" } });
    const mismatch = await f.diagnose();
    for (const id of ["graphics.webgl", "graphics.canvasNoise", "graphics.audioNoise", "fontText.clientRects"]) assert.equal(observed(mismatch, id)?.status, "failed", id);
    assert.equal(observed(mismatch, "graphics.canvasNoise").actual.sampleHash, observed(first, "graphics.canvasNoise").actual.sampleHash);
    assert.deepEqual(await state(), before);
    await f.stop(); await f.launch();
    const refreshed = await f.diagnose();
    for (const id of ["graphics.webgl", "graphics.canvasNoise", "graphics.audioNoise", "fontText.clientRects"]) assert.equal(observed(refreshed, id)?.status, "passed", id);
    assert.equal(observed(refreshed, "graphics.webgl").actual.vendor, "Next vendor");
    assert.notEqual(observed(refreshed, "graphics.canvasNoise").actual.sampleHash, observed(first, "graphics.canvasNoise").actual.sampleHash);
    assert.equal(observed(refreshed, "graphics.webgpu").status, "partial");
    const nativeAdapterAvailable = await f.page().evaluate('(async()=>navigator.gpu ? (await navigator.gpu.requestAdapter()) !== null : false)()');
    assert.equal(observed(refreshed, "graphics.webgpu").actual.adapterAvailable, nativeAdapterAvailable, "Report-only must preserve actual native backend availability");
    assert.equal(observed(refreshed, "media.pdfViewer").status, "partial"); assert.equal(observed(refreshed, "media.pdfViewer").actual, true);
    assert.equal(observed(refreshed, "media.mediaDevices").status, "partial"); assert.ok(observed(refreshed, "media.mediaDevices").actual.length > 0, "Synthetic native backend is a nonempty enumeration control");
    assert.equal(await f.page().evaluate('document.cookie.includes("diagnostic-state=kept") && localStorage.getItem("diagnostic-state")==="kept"'), true);
    await f.stop(); const reports = await f.request("/v1/profiles/profile-1/diagnostics");
    await f.restart(); assert.deepEqual(await f.request("/v1/profiles/profile-1/diagnostics"), reports);
    await f.launch(); assert.equal(observed(await f.diagnose(), "graphics.audioNoise").status, "passed"); await f.stop();
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API Profile Diagnose -> owned isolated/worker native probes -> persisted Diagnostics Center",
      softwareGpuAndSyntheticDeviceControls: true, protectedMainGettersUntouched: true, oneMainGpuContextPreserved: true, nativeOfflineAudioOnly: true,
      noDocumentCookieStoragePermissionChanges: true, observedRunningMismatches: true, stopRelaunchAndRestart: true, physicalIdentityOrPlaybackProven: false, formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally { await f.close(failure); }
});

test("native Diagnose never accepts an initially empty voice snapshot as filtering proof", { timeout: 90000 }, async () => {
  const f = await fixture(); let failure;
  try {
    await f.patch({ media: { speechVoices: "real" } }); const page = await f.launch();
    await f.patch({ media: { speechVoices: "empty" } });
    const initial = observed(await f.diagnose(), "media.speechVoices");
    if (initial.status === "partial") { assert.deepEqual(initial.actual, []); assert.match(initial.message, /asynchronous/iu); }
    else { assert.equal(initial.status, "failed"); assert.ok(initial.actual.length > 0); }
    const positive = await page.evaluate(`(async()=>{const synthesis=speechSynthesis;const deadline=Date.now()+4000;while(!synthesis.getVoices().length&&Date.now()<deadline)await new Promise(done=>setTimeout(done,50));return synthesis.getVoices().length;})()`);
    assert.ok(positive > 0, "Native real catalog is required as a filtering counterexample");
    const mismatch = observed(await f.diagnose(), "media.speechVoices");
    assert.equal(mismatch.status, "failed"); assert.equal(mismatch.actual.length, positive);
    await f.stop(); await f.launch();
    const empty = observed(await f.diagnose(), "media.speechVoices");
    assert.equal(empty.status, "partial"); assert.deepEqual(empty.actual, []); await f.stop();
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Profile Diagnose/native voice initialization and changed-running/relaunch",
      positiveNativeCatalog: true, initialEmptyNeverPolicyPass: true, realCatalogMismatchDetected: true, savedEmptyAppliesAfterRelaunch: true,
      physicalVoiceIdentityOrPlaybackOrFormalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally { await f.close(failure); }
});

test("native Diagnose retains field-specific CSP geometry font and selection limitations", { timeout: 120000 }, async () => {
  const f = await fixture(); let failure;
  try {
    let page = await f.launch("/blocked");
    assert.notEqual(await page.evaluate("getComputedStyle(document.documentElement).transform"), "none");
    const blocked = await f.diagnose();
    for (const id of ["graphics.webgl", "graphics.canvasNoise", "graphics.webgpu"]) {
      assert.equal(observed(blocked, id)?.status, "unverified"); assert.match(observed(blocked, id).message, /policy|worker/iu);
    }
    for (const id of ["identity.userAgent", "graphics.audioNoise", "fontText.expectedFamilies", "media.mediaDevices", "capabilities.permissions"]) assert.equal(observed(blocked, id)?.status, "passed", id);
    assert.equal(observed(blocked, "fontText.clientRects").status, "partial");
    await navigateChromiumFixture(page, f.origin + "/zero");
    assert.equal((await page.evaluate("document.documentElement.getBoundingClientRect().height")), 0);
    assert.equal(observed(await f.diagnose(), "fontText.clientRects").status, "partial");
    const injection = 'Arial"),url(' + f.origin + '/font-escape)';
    await f.patch({ fontText: { expectedFamilies: [injection] } }); await f.stop(); page = await f.launch();
    assert.equal(observed(await f.diagnose(), "fontText.expectedFamilies").status, "failed");
    assert.equal(f.requests.some(url => url.includes("font-escape")), false, "Local font sampling must not turn family text into network sources");
    const variants = Array.from({ length: 20 }, (_, bits) => [..."Arial"].map((character, index) => bits & 1 << index ? character.toUpperCase() : character.toLowerCase()).join(""));
    const permissions = Array.from({ length: 40 }, (_, index) => ({ name: "maskpilot-unsupported-query-" + index, state: "default" }));
    await f.patch({ fontText: { expectedFamilies: variants }, capabilities: { permissions } }); await f.stop(); page = await f.launch();
    const bounded = await f.diagnose();
    assert.equal(observed(bounded, "fontText.expectedFamilies").status, "partial"); assert.equal(observed(bounded, "fontText.expectedFamilies").actual.length, 16);
    assert.equal(observed(bounded, "capabilities.permissions").status, "partial"); assert.equal(observed(bounded, "capabilities.permissions").actual.entries.length, 32);
    await f.patch({ media: { mediaDevices: "metadata", speechVoices: "custom" },
      mediaMetadata: { deviceLabels: { audioinput: "Configured microphone alias" }, voiceNames: [{ voiceURI: "MaskPilot definitely unavailable native voice", name: "Configured voice alias" }] } });
    const custom = await f.diagnose();
    for (const id of ["media.mediaDevices", "media.speechVoices", "media.deviceLabels", "media.voiceNames"]) assert.equal(observed(custom, id)?.status, "partial");
    assert.match(observed(custom, "media.voiceNames").message, /Missing|loading/u);
    assert.equal(observed(custom, "network.portGuard").status, "partial"); assert.match(observed(custom, "network.portGuard").message, /endpoint/iu);
    await f.stop();
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Profile Diagnose/native document and capability boundaries",
      realWorkerCspRespected: true, zeroAndTransformedGeometryExplicit: true, missingFontAndEscapedLocalLookup: true, boundedNativeFontAndPermissionQueries: true,
      customModesNotFalselyPassed: true, noUnconfiguredEndpointEvidenceClaim: true, formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally { await f.close(failure); }
});
