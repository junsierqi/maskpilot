import { artifactPath } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { cleanupNativeFixture, assertProfileStopAcknowledged, assertNativeProfileAbsent } from "./helpers/native-fixture-cleanup.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { assertClientRectsHitTest, clientRectsPolicyValues, clientRectsPage, clientRectsSnapshot } from "./helpers/client-rects-observation.mjs";

function ownedProfile(root, label) {
  const id = `${label}-${basename(root)}`;
  return { id, fp: `${id}-fp`, settings: `${id}-settings` };
}

async function createOwnedProfile(api, profile) {
  assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
    id: profile.id, name: "Native geometry", fingerprintId: profile.fp,
    browserStorageId: `${profile.id}-storage`, proxyId: `${profile.id}-proxy`, runtimeSettingsId: profile.settings
  } } })).status, 201);
}

async function stopOwnedProfile(api, root, id) {
  assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id);
  await assertNativeProfileAbsent({ profileId: id, executablePath: api.connection.productExecutablePath, userDataRoot: join(root, "profiles") });
}

async function closeServer(server) {
  server.closeAllConnections();
  await new Promise((done, reject) => server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()));
}

function scaled(actual, baseline, factors) {
  if (Array.isArray(baseline)) {
    assert.equal(actual.length, baseline.length); baseline.forEach((value, index) => scaled(actual[index], value, factors)); return;
  }
  for (const [key, value] of Object.entries(baseline)) {
    if (typeof value === "object") scaled(actual[key], value, factors);
    else {
      const factor = ["x", "width", "left", "right"].includes(key) ? factors.x : factors.y;
      assert.ok(Math.abs(actual[key] - value * factor) < 1e-9, `${key} must preserve the native affine geometry`);
    }
  }
}

test("native ClientRects stable policy preserves geometry contracts and resource stability", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-client-rects-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-client-rects-"));
  const reports = [];
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname === "/observe") {
      let body = ""; for await (const part of request) { body += part; if (body.length > 40000) { response.writeHead(413); response.end(); return; } }
      reports.push(JSON.parse(body)); response.end("ok"); return;
    }
    const tag = url.searchParams.get("tag"), context = url.pathname.slice(1) || "page", query = `?tag=${encodeURIComponent(tag)}`;
    const frames = context === "page" ? `<iframe src='/same${query}'></iframe><iframe src='http://localhost:${server.address().port}/cross${query}'></iframe>` : "";
    response.writeHead(200, { "Content-Type": "text/html" }); response.end(clientRectsPage(clientRectsSnapshot, { tag, context, frames }));
  });
  let api, connection, failure, port, counter = 0;
  const listener = createServer();
  const first = ownedProfile(root, "rectangles"), running = new Set();
  async function patch(policy, profile = first) {
    const result = await api.request(`/v1/fingerprints/${profile.fp}`, { method: "PATCH", body: { fingerprint: { schema: { fontText: { clientRects: policy } } } } });
    assert.equal(result.status, 200);
  }
  async function action(body, profile = first) {
    const result = await api.request(`/v1/profiles/${profile.id}/browser-control`, { method: "POST", body });
    assert.equal(result.status, 200, JSON.stringify(result.body)); return result.body;
  }
  async function create(id, sharedFingerprint) {
    id = `${id}-${basename(root)}`;
    const profile = { id, fp: sharedFingerprint ?? `${id}-fp`, settings: `${id}-settings` };
    await createOwnedProfile(api, profile);
    assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: { mode: "headless" } } })).status, 200);
    return profile;
  }
  async function observed(tag, context, phase = "settled") {
    const deadline = Date.now() + 10000;
    while (!reports.some(row => row.tag === tag && row.context === context && row.phase === phase) && Date.now() < deadline) await new Promise(done => setTimeout(done, 50));
    const row = reports.find(row => row.tag === tag && row.context === context && row.phase === phase);
    assert.ok(row, `Missing ${context}/${phase}`); assert.deepEqual(row.first, row.repeat);
    assert.ok(Object.values(row.contracts).every(Boolean), JSON.stringify(row.contracts));
    try { assertClientRectsHitTest(row); }
    catch (error) {
      await writeFile(artifactPath("tests", `mp-078-i36-hit-test-failure-${process.pid}.json`), JSON.stringify(reports, null, 2));
      throw error;
    }
    return row;
  }
  async function launch(policy, profile = first) {
    await patch(policy, profile);
    running.add(profile.id);
    const result = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    assert.equal(result.status, 202, JSON.stringify(result.body));
    assert.equal(result.body.profile?.id, profile.id); assert.equal(result.body.profile?.status, "running");
    if (profile.id === first.id) connection = await connectChromiumPage(port);
    const tag = `layout-${counter++}`;
    await action({ action: "navigate", url: `http://127.0.0.1:${server.address().port}/?tag=${tag}` }, profile);
    const values = {};
    for (const context of ["page", "same", "cross"]) for (const phase of ["early", "settled"]) values[`${context}/${phase}`] = await observed(tag, context, phase);
    return { tag, values };
  }
  async function stop(profile = first) {
    if (profile.id === first.id) { connection?.close(); connection = undefined; }
    await stopOwnedProfile(api, root, profile.id); running.delete(profile.id);
  }
  try {
    await new Promise(done => listener.listen(0, "127.0.0.1", done));
    port = listener.address().port; await closeServer(listener);
    await new Promise(done => server.listen(0, "0.0.0.0", done)); api = await startLocalApi(root);
    await createOwnedProfile(api, first);
    assert.equal((await api.request(`/v1/runtime-settings/${first.settings}`, { method: "PATCH", body: { runtimeSettings: { mode: "headless", launchArgs: {
      allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${port}`]
    } } } })).status, 200);
    const baseline = await launch("native");
    await action({ action: "click", selector: "#popup" }); const nativePopup = await observed(baseline.tag, "popup"); await stop();
    const noisy = await launch("stable-noise");
    const nativeRect = baseline.values["page/settled"].first.probe.element, noisyRect = noisy.values["page/settled"].first.probe.element;
    const factors = { x: noisyRect.width / nativeRect.width, y: noisyRect.height / nativeRect.height };
    for (const factor of Object.values(factors)) { assert.notEqual(factor, 1, "Explicit stable policy must actually perturb native geometry"); assert.ok(Math.abs(factor - 1) <= 0.0000015); }
    for (const [key, value] of Object.entries(noisy.values)) {
      scaled(value.first, baseline.values[key].first, factors); scaled(value.scrolled, baseline.values[key].scrolled, factors);
      scaled(value.zoomed, baseline.values[key].zoomed, factors);
      assert.deepEqual(value.internal, baseline.values[key].internal, "Internal layout, native constructors and SVG local geometry must remain unchanged");
    }
    const saved = await api.request("/v1/fingerprints"); assert.equal(saved.status, 200);
    assert.equal((await api.request(`/v1/fingerprints/${first.fp}`, { method: "PATCH", body: { fingerprint: { schema: { fontText: { clientRects: "invalid-policy" } } } } })).status, 400);
    assert.deepEqual((await api.request("/v1/fingerprints")).body, saved.body);
    await patch("native");
    assert.deepEqual(await connection.evaluate(`(${clientRectsSnapshot.toString()})().first`),
      noisy.values["page/settled"].first, "A running resource edit must not change launched native geometry");
    await patch("stable-noise");
    await connection.evaluate("(()=>{document.cookie='rectangle-state=kept; Path=/; Max-Age=3600'; localStorage.setItem('rectangle-state','kept'); return true;})()");
    const independent = await create("independent-rectangles"), shared = await create("shared-rectangles", first.fp);
    const other = await launch("stable-noise", independent), sameResource = await launch("stable-noise", shared);
    assert.notDeepEqual(other.values["page/settled"].first.probe.element, noisy.values["page/settled"].first.probe.element);
    assert.deepEqual(sameResource.values["page/settled"].first, noisy.values["page/settled"].first);
    await stop(independent); await stop(shared);
    await action({ action: "click", selector: "#popup" });
    const popup = await observed(noisy.tag, "popup");
    scaled(popup.first, nativePopup.first, factors); scaled(popup.zoomed, nativePopup.zoomed, factors);
    await stop();
    const repeated = await launch("stable-noise"); assert.deepEqual(repeated.values["page/settled"].first, noisy.values["page/settled"].first); await stop();
    assert.equal((await api.request(`/v1/runtime-settings/${first.settings}`, { method: "PATCH", body: { runtimeSettings: { mode: "headful" } } })).status, 200);
    const headful = await launch("stable-noise");
    for (const [key, value] of Object.entries(headful.values)) assert.deepEqual(value.first, noisy.values[key].first);
    await stop(); await api.stop(); api = await startLocalApi(root);
    const persisted = await launch("stable-noise"); assert.deepEqual(persisted.values["page/settled"].first, noisy.values["page/settled"].first);
    const state = await connection.evaluate("({cookie:document.cookie,storage:localStorage.getItem('rectangle-state')})");
    assert.match(state.cookie, /rectangle-state=kept/u); assert.equal(state.storage, "kept"); await stop();
    const restored = await launch("diagnostic-only"); assert.deepEqual(restored.values["page/settled"].first, baseline.values["page/settled"].first); await stop();
    const native = await launch("native"); assert.deepEqual(native.values["page/settled"].first, baseline.values["page/settled"].first); await stop();
    assert.equal((await api.request(`/v1/fingerprints/${first.fp}`, { method: "PATCH", body: { fingerprint: { schema: { display: { deviceScaleFactor: 1.25 } } } } })).status, 200);
    const fractionalNative = await launch("native"); assert.equal(fractionalNative.values["page/settled"].internal.deviceScaleFactor, 1.25);
    await action({ action: "click", selector: "#popup" }); const fractionalNativePopup = await observed(fractionalNative.tag, "popup"); await stop();
    const fractionalNoisy = await launch("stable-noise");
    for (const [key, value] of Object.entries(fractionalNoisy.values)) {
      scaled(value.first, fractionalNative.values[key].first, factors); scaled(value.scrolled, fractionalNative.values[key].scrolled, factors);
      scaled(value.zoomed, fractionalNative.values[key].zoomed, factors); assert.deepEqual(value.internal, fractionalNative.values[key].internal);
    }
    await action({ action: "click", selector: "#popup" }); const fractionalPopup = await observed(fractionalNoisy.tag, "popup");
    scaled(fractionalPopup.first, fractionalNativePopup.first, factors); scaled(fractionalPopup.zoomed, fractionalNativePopup.zoomed, factors);
    await stop();
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API native geometry", repeatedReads: true,
      affineCoherence: true, nativeContractsAndLayout: true, earlyFramesAndPopup: true, stableRelaunch: true, diagnosticOnlyRestored: true,
      resourceIsolationAndSharedIdentity: true, runningSnapshot: true, invalidPolicyRollback: true, headfulAndApiRestart: true, persistentBrowserState: true,
      cssZoomAndFractionalDpr: true,
      fixtureSupport: "CDP for controlled site state and running reads, not Browser Control query acceptance", physicalFontsOrFormalDesktopProven: false }));
  } catch (error) { failure = error; throw error; } finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-client-rects-", failure, operations: [
      () => connection?.close(),
      ...[...running].map(id => () => stopOwnedProfile(api, root, id)),
      () => writeFile(artifactPath("tests", `mp-078-i36-rectangle-observations-${process.pid}.json`), JSON.stringify(reports, null, 2)),
      () => api?.stop(), () => closeServer(server), () => closeServer(listener)
    ] });
  }
});

test("native ClientRects parser preserves default geometry and forwards policy-only configuration", { timeout: 150000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-client-rects-parser-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-client-rects-parser-"));
  const server = createServer((request, response) => {
    response.writeHead(200, { "Content-Type": "text/html" });
    response.end(request.url.startsWith("/observe") ? "ok" : clientRectsPage(clientRectsSnapshot, { tag: "parser", context: "page" }));
  });
  let api, failure, qualified = false;
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done)); api = await startLocalApi(root);
    const { stdout: output } = await promisify(execFile)(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import assert from "node:assert/strict";
      import {execFileSync} from "node:child_process";
      import {createServer} from "node:http";
      import {readFile,writeFile} from "node:fs/promises";
      import {basename,join} from "node:path";
      import {createFingerprint} from "./src/fingerprint-core/index.ts";
      import {createExecutionPlan} from "./src/browser-bridge/index.ts";
      import {createChromiumProcessRuntimeAdapter} from "./tests/helpers/native-runtime-adapter.mjs";
      import {releaseNativeResources,assertNativeProfileAbsent} from "./tests/helpers/native-fixture-cleanup.mjs";
      import {connectChromiumPage,connectChromiumWebSocket} from "./tests/helpers/chromium-cdp.mjs";
      const root=process.env.MASKPILOT_RECTS_PARSER_ROOT;
      const adapter=createChromiumProcessRuntimeAdapter({defaultExecutablePath:process.env.MASKPILOT_RECTS_PARSER_EXECUTABLE,defaultUserDataRoot:root});
      const base=createExecutionPlan({profileId:"parser",fingerprint:createFingerprint({id:"fp",name:"Parser"}),runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const plan={...base,requirements:base.requirements.filter(row=>!row.id.startsWith("fontText."))};
      const compare=${scaled.toString()}; const snapshot=${clientRectsSnapshot.toString()};
      const policyValues=${clientRectsPolicyValues.toString()};const hitTest=${assertClientRectsHitTest.toString()};
      const observations=[],receipts=[];
      const cases=[undefined,{},null,false,"stable-noise",{policy:"native",noiseSeed:0},{policy:" stable-noise",noiseSeed:0},
        {policy:"stable-noise"},{policy:"stable-noise",noiseSeed:-1},{policy:"stable-noise",noiseSeed:2147483648},
        {policy:"stable-noise",noiseSeed:0.5},{policy:"stable-noise",noiseSeed:"0"},{policy:"stable-noise",noiseSeed:false},
        {policy:"stable-noise",noiseSeed:null},{policy:"stable-noise",noiseSeed:0},{policy:"stable-noise",noiseSeed:2147483647}];
      let baseline;
      for(const [index,rects]of cases.entries()) {
        const listener=createServer();await new Promise(done=>listener.listen(0,"127.0.0.1",done));const port=listener.address().port;await new Promise(done=>listener.close(done));
        const id=basename(root)+"-rects-parser-"+index,path=join(root,id+".json");
        await writeFile(path,JSON.stringify({schemaVersion:1,profileId:id,fingerprint:{fonts:{clientRects:rects}}}));
        let session,connection,caseFailure;
        try {
          session=await adapter.launch({sessionId:id,adapterKind:"chromium",plan:{...plan,id,profileId:id},runtimeConfigPath:path,launchArgs:["--remote-debugging-port="+port],requestedAt:new Date()});
          assert.equal(session.status,"running");connection=await connectChromiumPage(port);
          await connection.send("Page.navigate",{url:process.env.MASKPILOT_RECTS_PARSER_ORIGIN});
          for(let attempt=0;attempt<50&&!(await connection.evaluate("document.readyState==='complete'&&document.querySelector('#probe')!==null"));attempt++)await new Promise(done=>setTimeout(done,50));
          assert.equal(await connection.evaluate("document.title"),"Native rectangle policy");
          const actual=await connection.evaluate("("+snapshot.toString()+")()");
          observations.push({index,input:rects,actual});await writeFile(join(root,"observations.json"),JSON.stringify(observations,null,2));
          hitTest({...actual,tag:"parser-"+index,context:"page",phase:"settled"});
          assert.ok(Object.values(actual.contracts).every(Boolean));assert.deepEqual(actual.first,actual.repeat);
          if(index===0)baseline=actual;
          if(index<cases.length-2)assert.deepEqual(policyValues(actual),policyValues(baseline),"Absent/malformed/native policy must preserve native geometry");
          else {
            const a=actual.first.probe.element,b=baseline.first.probe.element;
            const factors={x:a.width/b.width,y:a.height/b.height};
            for(const factor of Object.values(factors)){assert.notEqual(factor,1);assert.ok(Math.abs(factor-1)<=0.0000015);}
            compare(actual.first,baseline.first,factors);compare(actual.scrolled,baseline.scrolled,factors);compare(actual.zoomed,baseline.zoomed,factors);assert.deepEqual(actual.internal,baseline.internal);
            if(index===cases.length-1) {
              const version=await(await fetch("http://127.0.0.1:"+port+"/json/version")).json();const browser=await connectChromiumWebSocket(version.webSocketDebuggerUrl);
              try {
                const processes=await browser.send("SystemInfo.getProcessInfo"),renderers=processes.processInfo.filter(info=>info.type==="renderer");assert.ok(renderers.length>0);
                const lines=[];
                for(const info of renderers){assert.ok(Number.isInteger(info.id)&&info.id>0);
                  if(process.platform==="win32")lines.push(execFileSync("powershell",["-NoProfile","-Command","(Get-CimInstance Win32_Process -Filter 'ProcessId="+info.id+"').CommandLine"],{encoding:"utf8",windowsHide:true,timeout:10000}));
                  else if(process.platform==="linux")lines.push(await readFile("/proc/"+info.id+"/cmdline","utf8"));
                  else lines.push(execFileSync("ps",["-p",String(info.id),"-o","command="],{encoding:"utf8",timeout:10000}));
                }
                assert.ok(lines.some(line=>line.includes("--maskpilot-renderer-config=")&&line.includes("clientRects")&&line.includes("stable-noise")),"Rectangle-only native policy must reach real renderer arguments");
              } finally {browser.close();}
            }
          }
        } catch(error){caseFailure=error;throw error;}finally{
          await releaseNativeResources({failure:caseFailure,operations:[()=>connection?.close(),async()=>{
            const owned=session??await adapter.status(id);
            assert.ok(owned,"Attempted parser launch must have an owned session");
            assert.equal(owned.id,id);assert.equal(owned.profileId,id);const stopped=await adapter.shutdown(owned.id);
            receipts.push(stopped);await writeFile(join(root,"stop-receipts.json"),JSON.stringify(receipts,null,2));
            assert.equal(stopped.id,id);assert.equal(stopped.profileId,id);assert.equal(stopped.status,"stopped");
          },()=>assertNativeProfileAbsent({profileId:id,executablePath:process.env.MASKPILOT_RECTS_PARSER_EXECUTABLE,userDataRoot:root})]});
        }
      }
      console.log(JSON.stringify({validationType:"real product-path",entry:"Runtime Adapter native parser",provesLocalApiWorkflow:false,
        nativeInputs:cases.length,onlyExactStableSeedApplies:true,zeroAndMaximumSeed:true,nativeGeometryPreserved:true,actualRectangleOnlyRendererArguments:true}));
    `], { env: { ...process.env, MASKPILOT_RECTS_PARSER_ROOT: root, MASKPILOT_RECTS_PARSER_EXECUTABLE: api.connection.productExecutablePath,
      MASKPILOT_RECTS_PARSER_ORIGIN: `http://127.0.0.1:${server.address().port}/` }, encoding: "utf8", windowsHide: true, timeout: 140000 });
    qualified = true;
    assert.match(output, /"onlyExactStableSeedApplies":true/u); console.log(output.trim());
  } catch(error){failure=error;throw error;}finally{
    await cleanupNativeFixture({root,prefix:"maskpilot-client-rects-parser-",failure,
      retainReason:qualified?undefined:"parser-completion-unconfirmed",operations:[()=>api?.stop(),()=>closeServer(server)]});
  }
});

async function nativeFontTextSnapshot() {
  const sample = "Wiimmmmmilll0123456789";
  const context = document.createElement("canvas").getContext("2d");
  const rows = {}, localFaces = {};
  function measure(family) {
    const font = `32px ${family}`;
    context.font = font;
    const metrics = context.measureText(sample), repeat = context.measureText(sample);
    const span = document.createElement("span");
    span.textContent = sample; span.style.cssText = `font:${font};white-space:pre;display:inline-block`;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    const text = document.createElementNS(svg.namespaceURI, "text");
    text.textContent = sample; text.style.font = font; svg.append(text);
    document.body.append(span, svg);
    try {
      const range = document.createRange(); range.selectNodeContents(span);
      return { canvas: metrics.width, repeat: repeat.width, css: span.getBoundingClientRect().width,
        range: range.getBoundingClientRect().width, svg: text.getComputedTextLength(), ink: text.getBBox().width,
        ascent: metrics.actualBoundingBoxAscent, descent: metrics.actualBoundingBoxDescent, native: metrics instanceof TextMetrics };
    } finally { span.remove(); svg.remove(); }
  }
  for (const family of ["Arial", "Times New Roman", "Consolas", "Courier New", "arial", "MaskPilotMissingFamily"]) rows[family] = measure(JSON.stringify(family));
  for (const family of ["serif", "sans-serif", "monospace", '"Consolas", "Arial"', '"MaskPilotMissingFamily", "Arial"']) rows[family] = measure(family);
  for (const family of ["Arial", "Times New Roman", "Consolas", "Courier New"]) {
    const face = new FontFace("NativeFontAudit", `local(${JSON.stringify(family)})`);
    try {
      await face.load(); document.fonts.add(face);
      localFaces[family] = { status: face.status, native: face instanceof FontFace, metrics: measure('"NativeFontAudit"') };
    } catch (error) { localFaces[family] = { status: face.status, error: error.name }; }
    finally { document.fonts.delete(face); }
  }
  let invalidReceiver, invalidFont;
  try { CanvasRenderingContext2D.prototype.measureText.call({}, sample); } catch (error) { invalidReceiver = error.name; }
  try { document.fonts.check("definitely invalid size"); } catch (error) { invalidFont = error.name; }
  return { rows, localFaces, invalidReceiver, invalidFont };
}

function assertNativeFontMetrics(observed) {
  assert.equal(observed.invalidReceiver, "TypeError"); assert.equal(observed.invalidFont, "SyntaxError");
  const metrics = [...Object.values(observed.rows), ...Object.values(observed.localFaces).flatMap(face => face.metrics ? [face.metrics] : [])];
  for (const value of metrics) {
    assert.equal(value.native, true); assert.ok(value.canvas > 0);
    for (const field of ["canvas", "repeat", "css", "range", "svg", "ink", "ascent", "descent"]) assert.ok(Number.isFinite(value[field]), field);
    for (const field of ["repeat", "css", "range", "svg"]) assert.equal(value[field], value.canvas, `${field} must preserve native Latin advance`);
  }
}

test("native font restrictions preserve installed metrics, fallback and session snapshots", { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-font-text-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-font-text-"));
  const server = createServer((_request, response) => {
    response.writeHead(200, { "Content-Type": "text/html" }); response.end("<!doctype html><title>Native font text</title>");
  });
  const families = ["Arial", "Times New Roman", "Consolas", "Courier New"], observations = [], pageErrors = [];
  let api, page, failure, port, running = false;
  const profile = ownedProfile(root, "font-text");
  async function configure(expectedFamilies) {
    return api.request(`/v1/fingerprints/${profile.fp}`, { method: "PATCH", body: { fingerprint: { schema: {
      fontText: { expectedFamilies, clientRects: "native" }
    } } } });
  }
  async function read() {
    const observed = await page.evaluate(`(${nativeFontTextSnapshot.toString()})()`);
    assertNativeFontMetrics(observed); observations.push(observed); return observed;
  }
  async function launch() {
    running = true;
    const result = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    assert.equal(result.status, 202, JSON.stringify(result.body));
    assert.equal(result.body.profile?.id, profile.id); assert.equal(result.body.profile?.status, "running");
    page = await connectChromiumPage(port);
    page.on("Runtime.exceptionThrown", event => pageErrors.push(event.exceptionDetails.text)); await page.send("Runtime.enable");
    assert.equal((await api.request(`/v1/profiles/${profile.id}/browser-control`, { method: "POST", body: {
      action: "navigate", url: `http://127.0.0.1:${server.address().port}/`
    } })).status, 200);
    return read();
  }
  async function stop() {
    page?.close(); page = undefined;
    await stopOwnedProfile(api, root, profile.id); running = false;
  }
  const listener = createServer();
  try {
    await new Promise(done => listener.listen(0, "127.0.0.1", done));
    port = listener.address().port; await closeServer(listener);
    await new Promise(done => server.listen(0, "127.0.0.1", done)); api = await startLocalApi(root);
    await createOwnedProfile(api, profile);
    assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: {
      mode: "headless", launchArgs: { allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${port}`] }
    } } })).status, 200);
    assert.equal((await configure(families)).status, 200);
    const baseline = await launch();
    assert.equal(new Set(families.map(family => baseline.rows[family].canvas)).size, families.length, "Installed native controls must have distinct metrics");
    for (const family of families) {
      assert.equal(baseline.localFaces[family].status, "loaded"); assert.equal(baseline.localFaces[family].native, true);
      assert.deepEqual(baseline.localFaces[family].metrics, baseline.rows[family]);
    }
    assert.deepEqual(baseline.rows.arial, baseline.rows.Arial);
    assert.deepEqual(baseline.rows['"Consolas", "Arial"'], baseline.rows.Consolas);
    assert.deepEqual(baseline.rows['"MaskPilotMissingFamily", "Arial"'], baseline.rows.Arial);
    assert.equal((await configure(["Arial"])).status, 200);
    assert.deepEqual(await read(), baseline, "A live Core edit must not mutate the launched font snapshot"); await stop();
    const restricted = await launch();
    assert.deepEqual(restricted.rows.Arial, baseline.rows.Arial);
    assert.deepEqual(restricted.localFaces.Arial, baseline.localFaces.Arial);
    for (const family of families.slice(1)) {
      assert.deepEqual(restricted.localFaces[family], { status: "error", error: "NetworkError" });
      assert.deepEqual(restricted.rows[family], restricted.rows['"MaskPilotMissingFamily", "Arial"']);
    }
    assert.deepEqual(restricted.rows['"Consolas", "Arial"'], restricted.rows.Arial);
    const saved = await api.request("/v1/fingerprints"); assert.equal(saved.status, 200);
    for (const invalid of [[], [" "], [42], null]) assert.equal((await configure(invalid)).status, 400);
    assert.deepEqual((await api.request("/v1/fingerprints")).body, saved.body);
    assert.deepEqual(await read(), restricted, "Invalid updates must preserve native live state");
    await page.evaluate("(()=>{document.cookie='font-state=kept; Path=/; Max-Age=3600';localStorage.setItem('font-state','kept');return true;})()");
    await stop();
    assert.equal((await configure(["arial"])).status, 200);
    assert.deepEqual(await launch(), restricted, "Family matching must preserve native ASCII case behavior"); await stop();
    for (const selected of ["Times New Roman", "Consolas"]) {
      assert.equal((await configure([selected])).status, 200);
      const actual = await launch();
      assert.deepEqual(actual.rows[selected], baseline.rows[selected]);
      assert.deepEqual(actual.localFaces[selected], baseline.localFaces[selected]);
      for (const family of families.filter(value => value !== selected)) assert.deepEqual(actual.localFaces[family], { status: "error", error: "NetworkError" });
      assert.deepEqual(actual.rows['"MaskPilotMissingFamily", "Arial"'], actual.rows.MaskPilotMissingFamily);
      await stop();
    }
    assert.equal((await configure(families)).status, 200);
    await api.stop(); api = await startLocalApi(root);
    assert.deepEqual(await launch(), baseline, "Normal API restart/relaunch must restore the persisted font selection");
    const state = await page.evaluate("({cookie:document.cookie,storage:localStorage.getItem('font-state')})");
    assert.match(state.cookie, /font-state=kept/u); assert.equal(state.storage, "kept"); await stop();
    assert.deepEqual(pageErrors, []);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API native font/text",
      installedPositiveControls: families.length, canvasCssRangeSvgLatinAdvance: true, localFontFaceRestriction: true,
      explicitFallbackAndCaseMatching: true, immutableLiveSnapshot: true, invalidUpdateRollback: true, apiRestartAndPersistentState: true,
      fixtureSupport: "Controlled Latin text and CDP reads, not formal Desktop or full font identity acceptance",
      otherFontsScriptsPlatformsOrWebfontCoverageProven: false }));
  } catch (error) { failure = error; throw error; } finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-font-text-", failure, operations: [
      () => page?.close(),
      ...(running ? [() => stopOwnedProfile(api, root, profile.id)] : []),
      () => writeFile(artifactPath("tests", `mp-078-i41-font-observations-${process.pid}.json`), JSON.stringify(observations, null, 2)),
      () => api?.stop(), () => closeServer(server), () => closeServer(listener)
    ] });
  }
});
