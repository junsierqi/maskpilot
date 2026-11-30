import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { cleanupNativeFixture,assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import { nativeGraphicsBackendArgs, assertNativeGraphicsBackend } from "./helpers/native-graphics-backend.mjs";
import {canvasPixelFormatSnapshot,assertCanvasPixelFormats} from "./helpers/canvas-pixel-formats.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { graphicsContextSnapshot, graphicsSnapshotIssues } from "../scripts/chromium/graphics-observation.mjs";

test("Profile GPU identity and Canvas remain coherent across native page and worker contexts", async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-graphics-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir()));
  assert.ok(basename(root).startsWith("maskpilot-graphics-product-"));
  const server = createServer((request, response) => {
    if (request.url === "/pixel.png") {
      response.writeHead(200, { "content-type": "image/png" });
      response.end(Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAAXNSR0IArs4c6QAAAA1JREFUGFdjYGBg+A8AAQQBAHAgZQsAAAAASUVORK5CYII=", "base64"));
      return;
    }
    if (["/worker.js","/shared-worker.js","/formats-worker.js","/formats-shared-worker.js"].includes(request.url)) {
      response.writeHead(200, { "content-type": "text/javascript" });
      const snapshot=request.url.startsWith("/formats-")?canvasPixelFormatSnapshot:graphicsContextSnapshot;
      response.end(!request.url.includes("shared-worker")
        ? `onmessage = async event => postMessage(await (${snapshot.toString()})(event.data));`
        : `onconnect = event => { const port = event.ports[0]; port.onmessage = async message => port.postMessage(await (${snapshot.toString()})(message.data)); port.start(); };`);
    } else {
      response.writeHead(200, { "content-type": "text/html" });
      response.end("<!doctype html><title>Controlled Profile graphics observation</title>");
    }
  });
  let api, failure;
  const running = new Set(), uncertainLaunches = new Set();
  const connections = new Map();
  const observations = {};
  let kernelMajor;
  try {
    await new Promise(complete => server.listen(0, "127.0.0.1", complete));
    api = await startLocalApi(root);
    const profiles = [
      { id: "profile-1", fingerprint: "fingerprint-1", settings: "runtime-settings-1", vendor: "MaskPilot GPU Vendor A", renderer: "MaskPilot GPU Renderer A", noise: "stable", rgba: [1, 0, 0, 255], dpr: 2 },
      { id: "graphics-profile-2", fingerprint: "graphics-fingerprint-2", settings: "graphics-settings-2", vendor: "MaskPilot GPU \u5382\u5546 \u{1f680}", renderer: "MaskPilot GPU \u6e32\u67d3\u5668 \u{1f680}", noise: "off", rgba: [0, 0, 0, 255], dpr: 1 }
    ];
    const created = await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: profiles[1].id, name: "Independent graphics Profile", fingerprintId: profiles[1].fingerprint,
      browserStorageId: "graphics-storage-2", proxyId: "graphics-proxy-2", runtimeSettingsId: profiles[1].settings
    } } });
    assert.equal(created.status, 201);
    for (const profile of profiles) {
      const portServer = createNetServer();
      await new Promise(complete => portServer.listen(0, "127.0.0.1", complete));
      profile.port = portServer.address().port;
      await new Promise(complete => portServer.close(complete));
      assert.equal((await api.request(`/v1/fingerprints/${profile.fingerprint}`, { method: "PATCH", body: { fingerprint: { schema: { graphics: {
        webglVendor: profile.vendor, webglRenderer: profile.renderer, canvasNoise: profile.noise, canvasNoiseSeed: "2"
      }, display: { width: 1512, height: 982, deviceScaleFactor: profile.dpr } } } } })).status, 200);
      assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: {
        mode: "headless", launchArgs: { allowlist: ["--remote-debugging-port=*", ...nativeGraphicsBackendArgs],
          extraArgs: [`--remote-debugging-port=${profile.port}`, ...nativeGraphicsBackendArgs] }
      } } })).status, 200);
      await launch(profile);
      observations[profile.id + "-backend"] = await assertNativeGraphicsBackend(profile.port);
      const product=(await connections.get(profile.id).send("Browser.getVersion")).product;
      const observedMajor=Number(/(?:Chrome|Chromium)\/(\d+)\./u.exec(product)?.[1]);
      if(process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR)assert.equal(String(observedMajor),process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR);
      if(kernelMajor===undefined)kernelMajor=observedMajor;else assert.equal(observedMajor,kernelMajor);
      assert.equal(await connections.get(profile.id).evaluate("devicePixelRatio"), profile.dpr);
      const values = await observe(profile);
      observations[profile.id] = values;
      await writeFile(resolve(artifactDirectory("tests"), "product-graphics-observations.json"), JSON.stringify(observations, null, 2));
      check(profile, values);
    }
    const pixelFormats={};
    for(const sample of ["sdr","hdr","special"]){
      const stable=await observeFormats(profiles[0],sample),native=await observeFormats(profiles[1],sample);
      pixelFormats[sample]={stable,native};observations.pixelFormats=pixelFormats;
      await writeFile(resolve(artifactDirectory("tests"), "product-graphics-observations.json"),JSON.stringify(observations,null,2));
      assertCanvasPixelFormats(stable,native,kernelMajor);
    }
    observations.pixelFormats=pixelFormats;
    for (const fillStyle of ["rgba(200, 100, 50, 0.5)", "rgba(0, 0, 0, 0)", "rgb(255, 255, 255)"]) {
      const values = await observe(profiles[0], { fillStyle });
      observations[fillStyle] = values;
      for (const [context, snapshot] of Object.entries(values)) {
        assert.deepEqual(graphicsSnapshotIssues(snapshot, { vendor: profiles[0].vendor, renderer: profiles[0].renderer }), [], `${context} ${fillStyle} pixel coherence`);
        assert.deepEqual(snapshot.canvas.first, values.page.canvas.first, `${context} ${fillStyle} cross-context readback`);
      }
    }
    await writeFile(resolve(artifactDirectory("tests"), "product-graphics-observations.json"), JSON.stringify(observations, null, 2));
    const nativeErrors = await connections.get(profiles[0].id).evaluate(`(${observeNativeCanvasErrors.toString()})(${server.address().port})`);
    assert.deepEqual(nativeErrors, { emptyDataUrl: "data:,", emptyBlob: true, emptyOffscreen: "IndexSizeError",
      taintedReadback: "SecurityError", taintedDataUrl: "SecurityError", taintedBlob: "SecurityError", malformedImageRejected: true,
      invalidMime: "image/png", lossyTypes: ["image/jpeg", "image/webp"], sourcePreserved: true, contextDisposed: true });
    assert.equal((await api.request(`/v1/profiles/${profiles[0].id}/runtime-status`)).body.status, "running");
    check(profiles[0], await observe(profiles[0]));
    for (const profile of profiles) await stop(profile);
    await api.stop();
    api = await startLocalApi(root);
    await launch(profiles[0]);
    const afterRestart = await observe(profiles[0]);
    check(profiles[0], afterRestart);
    assert.equal(afterRestart.page.canvas.encodedHash, observations[profiles[0].id].page.canvas.encodedHash);
    for(const sample of ["sdr","hdr","special"]){
      const restoredFormats=await observeFormats(profiles[0],sample);
      assertCanvasPixelFormats(restoredFormats,pixelFormats[sample].native,kernelMajor);
      assert.deepEqual(restoredFormats,pixelFormats[sample].stable,"Native pixel formats persist on normal API restart: "+sample);
    }
    console.log(JSON.stringify({ status: "ok", validationType: "real product-path", path: "Local API -> Profile Core -> Browser Bridge -> Browser Carriers -> Runtime Adapter -> MaskPilot Chromium",
      contexts: Object.keys(afterRestart), webglVersions: [1, 2], profileIsolation: true, persistedRelaunch: true, nativeKernelMajor:kernelMajor, nativePixelFormatsObserved:true, independentPngPixelsAndPrecision:true,
      extensionErrorsPreserved: true, maskedStringsPreserved: true, contextLossPreserved: true, stableCanvas: true, deviceScales: profiles.map(profile => profile.dpr) }));

    async function launch(profile) {
      uncertainLaunches.add(profile.id);
      const result = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
      assert.equal(result.status, 202);
      assert.equal(result.body.profile.status, "running");
      running.add(profile.id); uncertainLaunches.delete(profile.id);
      connections.set(profile.id, await connectChromiumPage(profile.port));
    }
    async function stop(profile) {
      connections.get(profile.id)?.close(); connections.delete(profile.id);
      const result = await api.request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} });
      assertProfileStopAcknowledged(result,profile.id);
      running.delete(profile.id); uncertainLaunches.delete(profile.id);
    }
    async function observe(profile, options = {}) {
      const cdp = connections.get(profile.id), url = `http://127.0.0.1:${server.address().port}/`;
      await cdp.send("Page.navigate", { url });
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline && !await cdp.evaluate(`location.href === ${JSON.stringify(url)} && document.readyState === "complete"`)) await new Promise(complete => setTimeout(complete, 50));
      return cdp.evaluate(`(${collectContextGraphics.toString()})(${graphicsContextSnapshot.toString()}, ${JSON.stringify(options)})`);
    }
    async function observeFormats(profile,sample){
      return connections.get(profile.id).evaluate(`(${collectContextGraphics.toString()})(${canvasPixelFormatSnapshot.toString()},${JSON.stringify({pixelFormats:true,sample})})`);
    }
    function check(profile, values) {
      for (const context of ["page", "iframe"]) assert.equal(values[context].offscreen?.apiAvailable, true, `${context} main-thread OffscreenCanvas`);
      for (const [context, snapshot] of Object.entries(values)) assert.deepEqual(graphicsSnapshotIssues(snapshot, {
        vendor: profile.vendor, renderer: profile.renderer, rgba: profile.rgba
      }), [], `${profile.id} ${context} graphics mismatch; raw evidence stays in the ignored local artifact.`);
    }
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-graphics-product-", failure,
      retainReason: uncertainLaunches.size ? "launch-outcome-unconfirmed" : undefined, operations: [
        ...[...new Set([...running, ...uncertainLaunches])].map(id => async () => {
          const result=await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}});
          assertProfileStopAcknowledged(result,id);
          running.delete(id);uncertainLaunches.delete(id);
        }),
        ...[...connections.values()].map(connection=>()=>connection.close()),
        ()=>api?.stop(), ()=>server.closeAllConnections(),
        ()=>new Promise((complete,reject)=>server.close(error=>error&&error.code!=="ERR_SERVER_NOT_RUNNING"?reject(error):complete()))
      ] });
  }
});

async function collectContextGraphics(readSnapshot, options = {}) {
  const page = await readSnapshot(options);
  const frame = document.createElement("iframe");
  frame.src = "/frame";
  const loaded = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Frame observation timeout.")), 3000);
    frame.onload = () => { clearTimeout(timeout); resolve(); };
    frame.onerror = () => { clearTimeout(timeout); reject(new Error("Frame observation error.")); };
  });
  document.body.appendChild(frame);
  let iframe;
  try {
    await loaded;
    iframe = await frame.contentWindow.eval("(" + readSnapshot.toString() + ")(" + JSON.stringify(options) + ")");
  } finally { frame.remove(); }

  const receive = (owner, port) => new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Worker graphics observation timeout.")), 3000);
    port.onmessage = event => { clearTimeout(timeout); resolve(event.data); };
    port.onmessageerror = () => { clearTimeout(timeout); reject(new Error("Worker graphics message error.")); };
    owner.onerror = () => { clearTimeout(timeout); reject(new Error("Worker graphics observation error.")); };
    port.start?.();
    port.postMessage(options);
  });
  const worker = new Worker(options.pixelFormats?"/formats-worker.js":"/worker.js");
  let dedicated;
  try { dedicated = await receive(worker, worker); }
  finally { worker.terminate(); }
  const sharedWorker = new SharedWorker(options.pixelFormats?"/formats-shared-worker.js":"/shared-worker.js");
  let shared;
  try { shared = await receive(sharedWorker, sharedWorker.port); }
  finally { sharedWorker.port.close(); }
  return { page, iframe, dedicated, shared };
}

async function observeNativeCanvasErrors(port) {
  const empty = document.createElement("canvas"); empty.width = 0;
  const emptyDataUrl = empty.toDataURL();
  const emptyBlob = await new Promise(resolve => empty.toBlob(value => resolve(value === null)));
  let emptyOffscreen;
  try { await new OffscreenCanvas(0, 1).convertToBlob(); } catch (error) { emptyOffscreen = error.name; }
  const image = new Image();
  const loaded = new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error("Cross-origin image fixture load error.")); });
  image.src = "http://localhost:" + port + "/pixel.png";
  await loaded;
  const tainted = document.createElement("canvas"); tainted.width = tainted.height = 1;
  tainted.getContext("2d").drawImage(image, 0, 0);
  const errorName = operation => { try { operation(); return "none"; } catch (error) { return error.name; } };
  const taintedReadback = errorName(() => tainted.getContext("2d").getImageData(0, 0, 1, 1));
  const taintedDataUrl = errorName(() => tainted.toDataURL());
  const taintedBlob = errorName(() => tainted.toBlob(() => {}));
  let malformedImageRejected = false;
  try { (await createImageBitmap(new Blob(["invalid"], { type: "image/png" }))).close(); }
  catch { malformedImageRejected = true; }
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d"); context.fillStyle = "rgb(0,0,0)"; context.fillRect(0, 0, 1, 1);
  const before = Array.from(context.getImageData(0, 0, 1, 1).data);
  const blobFor = type => new Promise(resolve => canvas.toBlob(resolve, type));
  const invalidMime = (await blobFor("image/unsupported-maskpilot"))?.type;
  const lossyTypes = [];
  for (const type of ["image/jpeg", "image/webp"]) lossyTypes.push((await blobFor(type))?.type);
  const sourcePreserved = JSON.stringify(before) === JSON.stringify(Array.from(context.getImageData(0, 0, 1, 1).data));
  const frame = document.createElement("iframe");
  const frameLoaded = new Promise(resolve => { frame.onload = resolve; });
  frame.src = "/frame"; document.body.appendChild(frame); await frameLoaded;
  const cancelled = frame.contentDocument.createElement("canvas"); cancelled.width = cancelled.height = 512;
  cancelled.toBlob(() => {}); frame.remove();
  await new Promise(resolve => setTimeout(resolve, 25));
  return { emptyDataUrl, emptyBlob, emptyOffscreen, taintedReadback, taintedDataUrl, taintedBlob,
    malformedImageRejected, invalidMime, lossyTypes, sourcePreserved, contextDisposed: !frame.isConnected };
}
