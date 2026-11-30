import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { cleanupNativeFixture,assertProfileStopped,assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import { nativeHistogramCount } from "./helpers/native-histogram-observation.mjs";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, connectChromiumWebSocket, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { createPassivePermissionScopeServer, preparePassivePermissionScope, readPassivePermissionScope } from "./helpers/permissions-observation.mjs";

async function waitFor(read, label, timeout = 12000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const result = await read(); if (result) return result; await new Promise(done => setTimeout(done, 40)); }
  throw new Error(`Native location acceptance timed out: ${label}`);
}


async function startInheritedWatches() {
  window.inheritedLocationFrames = [];
  const results = [];
  for (const kind of ["blank", "srcdoc"]) {
    const frame = document.createElement("iframe"); frame.allow = "geolocation";
    const loaded = new Promise(done => { frame.onload = done; });
    if (kind === "blank") frame.src = "about:blank";
    else frame.srcdoc = "<!doctype html><title>Inherited native origin</title>";
    document.body.append(frame); await loaded; inheritedLocationFrames.push(frame);
    const actual = await frame.contentWindow.eval(`(async()=>{
      const permission=(await navigator.permissions.query({name:"geolocation"})).state;
      const result=await new Promise(complete=>{
        window.inheritedError=undefined;window.inheritedNativeError=false;
        window.inheritedWatch=navigator.geolocation.watchPosition(position=>complete({latitude:position.coords.latitude,native:position instanceof GeolocationPosition}),error=>{
          window.inheritedError=error.code;window.inheritedNativeError=error instanceof GeolocationPositionError;complete({error:error.code});
        },{timeout:3000,maximumAge:0});
      });return{permission,secure:isSecureContext,...result};
    })()`);
    results.push({ kind, url: frame.contentWindow.location.href, actual });
  }
  return results;
}

function assertInheritedReady(rows, latitude) {
  assert.deepEqual(rows.map(row => row.kind), ["blank", "srcdoc"]);
  for (const row of rows) {
    assert.equal(row.actual.permission, "granted"); assert.equal(row.actual.secure, true);
    assert.equal(row.actual.native, true); assert.equal(row.actual.latitude, latitude);
  }
}

async function assertInheritedDenied(page) {
  const snapshot = () => page.evaluate(`(async()=>Promise.all((window.inheritedLocationFrames??[]).map(async frame=>({
    url:frame.contentWindow.location.href,error:frame.contentWindow.inheritedError,native:frame.contentWindow.inheritedNativeError,
    permission:(await frame.contentWindow.navigator.permissions.query({name:"geolocation"})).state
  }))))()`);
  let rows;
  try { rows = await waitFor(async () => {
    const rows = await snapshot(); return rows.length === 2 && rows.every(row => row.error !== undefined) ? rows : undefined;
  }, "inherited frame native permission revocation"); }
  catch (error) { console.log(JSON.stringify({ inheritedRevocationFailure: await snapshot() })); throw error; }
  console.log(JSON.stringify({ inheritedNativeAfterRevocation: rows }));
  assert.deepEqual(rows.map(row => row.error), [1, 1]);
  assert.ok(rows.every(row => row.native && row.permission === "denied"));
}

async function observationServer() {
  const reports = [], servers = [], origins = [];
  for (let index = 0; index < 2; index++) {
    const server = createServer(async (request, response) => {
      const url = new URL(request.url, origins[index]);
      if (url.pathname === "/facts") {
        let body = ""; for await (const chunk of request) body += chunk;
        reports.push(JSON.parse(body)); response.writeHead(204); response.end(); return;
      }
      response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store", "permissions-policy": "geolocation=*" });
      const tag = url.searchParams.get("tag"), context = url.searchParams.get("context") ?? "page", run = url.searchParams.get("run") === "1";
      const config = JSON.stringify({ tag, context, run });
      response.end(`<!doctype html><html><head><title>Native fixed location</title><script>
        const config=${config};
        window.positionRead=()=>new Promise(complete=>{
          let returned;returned=navigator.geolocation.getCurrentPosition(position=>complete({ok:true,latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy,timestamp:position.timestamp,altitude:position.coords.altitude,heading:position.coords.heading,speed:position.coords.speed,nativePosition:position instanceof GeolocationPosition,nativeCoordinates:position.coords instanceof GeolocationCoordinates,returnedUndefined:returned===undefined}),error=>complete({ok:false,code:error.code,nativeError:error instanceof GeolocationPositionError}),{timeout:2500,maximumAge:0,enableHighAccuracy:true});
        });
        if(config.run)(async()=>{const state=(await navigator.permissions.query({name:"geolocation"})).state;const result=await positionRead();await fetch('/facts',{method:'POST',body:JSON.stringify({...config,state,result})});})();
        window.addEventListener('message',event=>{
          if(event.origin!==${JSON.stringify(origins[0])})return;
          if(event.data==='stop-controlled-watch')navigator.geolocation.clearWatch(window.controlledWatch);
          if(event.data==='start-controlled-watch'){
            navigator.geolocation.clearWatch(window.controlledWatch);
            const report=result=>fetch('/facts',{method:'POST',body:JSON.stringify({...config,phase:'watch',result})});
            window.controlledWatch=navigator.geolocation.watchPosition(position=>report({ok:true,latitude:position.coords.latitude}),error=>report({ok:false,code:error.code,nativeError:error instanceof GeolocationPositionError}),{maximumAge:0,timeout:3000});
          }
        });
      </script></head><body><a id="inherited-main" href="about:blank">Inherited blank</a><button id="popup">Open controlled popup</button><script>
        document.querySelector('#popup').onclick=()=>open('/?tag='+encodeURIComponent(config.tag)+'&context=popup&run=1');
      </script>${run && context === "page" ? `<iframe allow="geolocation" src="${origins[0]}/?tag=${encodeURIComponent(tag)}&context=same&run=1"></iframe><iframe allow="geolocation" src="${origins[1]}/?tag=${encodeURIComponent(tag)}&context=cross&run=1"></iframe><iframe allow="geolocation 'none'" src="${origins[0]}/?tag=${encodeURIComponent(tag)}&context=blocked&run=1"></iframe>` : ""}</body></html>`);
    });
    await new Promise(done => server.listen(0, "127.0.0.1", done)); servers.push(server); origins.push(`http://127.0.0.1:${server.address().port}`);
  }
  return { origins, reports, fact: (tag, context) => waitFor(() => reports.find(row => row.tag === tag && row.context === context), `${tag}/${context}`),
    async close() { for (const server of servers) { server.closeAllConnections(); await new Promise(done => server.close(done)); } } };
}

test("unconfigured permission overrides preserve the selected kernel's native origin scope without location reads", { timeout: 45000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-native-permission-scope-"));
  const fixture = await createPassivePermissionScopeServer(), port = await availablePort();
  let api, page, browser, failure, running = false, uncertainLaunch = false;
  const request = async (path, method = "GET", body, status = 200) => { const result = await api.request(path, { method, body }); assert.equal(result.status, status, JSON.stringify(result.body)); return result.body; };
  try {
    api = await startLocalApi(root);
    await request("/v1/fingerprints/fingerprint-1", "PATCH", { fingerprint: { schema: { capabilities: { permissions: [] }, location: { mode: "native" } } } });
    await request("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] } } });
    uncertainLaunch = true; const launched = await request("/v1/profiles/profile-1/launch", "POST", {}, 202);
    assert.equal(launched.profile.status, "running"); running = true; uncertainLaunch = false;
    page = await connectChromiumPage(port);
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); browser = await connectChromiumWebSocket(version.webSocketDebuggerUrl);
    const product = (await browser.send("Browser.getVersion")).product, major = Number(/(?:Chrome|Chromium)\/(\d+)\./u.exec(product)?.[1]);
    assert.ok([122, 149].includes(major)); if (process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR) assert.equal(String(major), process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR);
    await browser.send("Browser.setPermission", { permission: { name: "geolocation" }, setting: "granted" });
    await preparePassivePermissionScope(page, fixture);
    const read = requestId => readPassivePermissionScope(page, fixture, requestId);
    assert.deepEqual(await read("granted"), { parent: "granted", child: "granted" });
    await browser.send("Browser.setPermission", { permission: { name: "geolocation" }, setting: "denied", origin: fixture.origins[1] });
    const childOriginDenied = await read("child-origin");
    assert.deepEqual(childOriginDenied, { parent: "granted", child: major === 149 ? "granted" : "denied" });
    await browser.send("Browser.setPermission", { permission: { name: "geolocation" }, setting: "denied", origin: fixture.origins[0] });
    assert.deepEqual(await read("parent-origin"), { parent: "denied", child: "denied" });
    assert.equal(await nativeHistogramCount(browser, "MaskPilot.Geolocation.Request"), 0, "Passive permission queries must not request a physical position");
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Profile without configured permission overrides -> owned native query control", nativeProduct: product, configuredOriginScope: false, nativeChildOriginDenied: childOriginDenied, locationRequests: 0, formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-native-permission-scope-", failure, retainReason: uncertainLaunch ? "launch-outcome-unconfirmed" : undefined, operations: [
      async () => { if (running || uncertainLaunch) assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }), "profile-1"); },
      () => page?.close(), () => browser?.close(), () => api?.stop(), () => fixture.close()
    ] });
  }
});

test("native permission origin scope parser requires its exact opt-in token and preserves default kernel behavior", { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-permission-scope-parser-"));
  let api, failure, qualified = false;
  try {
    api = await startLocalApi(root);
    const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import assert from 'node:assert/strict';import {writeFile,readFile} from 'node:fs/promises';import {join} from 'node:path';import {createServer} from 'node:net';
      import {createFingerprint} from './src/fingerprint-core/index.ts';import {createExecutionPlan} from './src/browser-bridge/index.ts';
      import {createChromiumProcessRuntimeAdapter} from "./tests/helpers/native-runtime-adapter.mjs";
      import {connectChromiumPage,connectChromiumWebSocket} from './tests/helpers/chromium-cdp.mjs';
      import {createPassivePermissionScopeServer,preparePassivePermissionScope,readPassivePermissionScope} from './tests/helpers/permissions-observation.mjs';
      import {nativeHistogramCount} from './tests/helpers/native-histogram-observation.mjs';
      import {releaseNativeResources} from './tests/helpers/native-fixture-cleanup.mjs';
      const root=process.env.MASKPILOT_PERMISSION_PARSER_ROOT,fixture=await createPassivePermissionScopeServer();
      const adapter=createChromiumProcessRuntimeAdapter({defaultExecutablePath:process.env.MASKPILOT_PERMISSION_PARSER_EXECUTABLE,defaultUserDataRoot:join(root,'profiles')});
      const base=createExecutionPlan({profileId:'parser',fingerprint:createFingerprint({id:'fp',name:'Scope parser'}),runtimeSettings:{id:'settings',target:'chromium',headless:true}});
      const cases=[undefined,null,[],false,{}, {originScope:42},{originScope:'requesting-origin '},{originScope:'embedding-origin'},{originScope:'requesting-origin'}],majors=new Set();let failure;
      try{for(let index=0;index<cases.length;index++){
        const listener=createServer();await new Promise(done=>listener.listen(0,'127.0.0.1',done));const port=listener.address().port;await new Promise(done=>listener.close(done));
        const id='permission-parser-'+index,path=join(root,id+'.json'),text=JSON.stringify({schemaVersion:1,profileId:id,fingerprint:{permissions:cases[index]}});await writeFile(path,text);
        let session,page,browser,caseFailure;
        try{
          session=await adapter.launch({sessionId:id,adapterKind:'chromium',plan:{...base,id,profileId:id},runtimeConfigPath:path,startupUrl:'about:blank',launchArgs:['--remote-debugging-port='+port],requestedAt:new Date()});assert.equal(session.status,'running');
          page=await connectChromiumPage(port);const version=await(await fetch('http://127.0.0.1:'+port+'/json/version')).json();browser=await connectChromiumWebSocket(version.webSocketDebuggerUrl);
          const product=(await browser.send('Browser.getVersion')).product,major=Number(/(?:Chrome|Chromium)\\/(\\d+)\\./u.exec(product)?.[1]);assert.ok([122,149].includes(major));majors.add(major);if(process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR)assert.equal(String(major),process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR);
          await browser.send('Browser.setPermission',{permission:{name:'geolocation'},setting:'granted'});await preparePassivePermissionScope(page,fixture);
          assert.deepEqual(await readPassivePermissionScope(page,fixture,id+'-initial'),{parent:'granted',child:'granted'});
          await browser.send('Browser.setPermission',{permission:{name:'geolocation'},setting:'denied',origin:fixture.origins[1]});
          const requesting=major===122||index===cases.length-1;
          assert.deepEqual(await readPassivePermissionScope(page,fixture,id+'-child'),{parent:'granted',child:requesting?'denied':'granted'},'native scope token '+index);
          assert.equal(await nativeHistogramCount(browser,'MaskPilot.Geolocation.Request'),0);
        }catch(error){caseFailure=error;throw error;}finally{
          await releaseNativeResources({failure:caseFailure,operations:[async()=>{if(session){const stopped=await adapter.shutdown(session.id);assert.equal(stopped.id,session.id);assert.equal(stopped.status,'stopped');}},()=>page?.close(),()=>browser?.close()]});
        }
        assert.equal(await readFile(path,'utf8'),text);
      }}catch(error){failure=error;throw error;}finally{await releaseNativeResources({failure,operations:[()=>fixture.close()]});}
      console.log(JSON.stringify({validationType:'real owned-runtime lower native parser',entry:'Runtime Adapter supplied JSON -> native permission query',provesApiOrFormalDesktopWorkflow:false,nativeInputs:cases.length,kernelMajors:[...majors],exactScopedOptIn:true,invalidAndOmittedRetainNativeScope:true,callerFilesPreserved:true,locationRequests:0}));
    `], { env: { ...process.env, MASKPILOT_PERMISSION_PARSER_ROOT: root, MASKPILOT_PERMISSION_PARSER_EXECUTABLE: api.connection.productExecutablePath }, encoding: "utf8", windowsHide: true, timeout: 110000 });
    assert.match(output, /"exactScopedOptIn":true/u); console.log(output.trim()); qualified = true;
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-permission-scope-parser-", failure,
      retainReason: qualified ? undefined : "parser-acceptance-unconfirmed", operations: [() => api?.stop()] });
  }
});

async function availablePort() { const server = createServer(); await new Promise(done => server.listen(0, "127.0.0.1", done)); const port = server.address().port; await new Promise(done => server.close(done)); return port; }

test("owned fixed location preserves native permission, context, watch, isolation and restart behavior with truthful Diagnose", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-geolocation-native-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-geolocation-native-"));
  const fixture = await observationServer(), port = await availablePort(), secondPort = await availablePort();
  let api, page, browser, secondPage, secondBrowser, failure; const running = new Set(), uncertainLaunches = new Set();
  const request = async (path, method = "GET", body, status = 200) => { const result = await api.request(path, { method, body }); assert.equal(result.status, status, JSON.stringify(result.body)); return result.body; };
  const patch = schema => request("/v1/fingerprints/fingerprint-1", "PATCH", { fingerprint: { schema } });
  const origin = fixture.origins[0], first = { mode: "override", latitude: -33.865143, longitude: 151.2099, accuracy: 12.5 }, next = { mode: "override", latitude: 0, longitude: -180, accuracy: 0 };
  const row = report => report.rows.find(row => row.kind === "observed" && row.requirementId === "locale.geolocation");
  const step = name => console.log(JSON.stringify({ nativeLocationStep: name }));
  const diagnose = async () => row((await request("/v1/profiles/profile-1/diagnostics", "POST", {}, 202)).report);
  async function rootConnection(port) { const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); return connectChromiumWebSocket(version.webSocketDebuggerUrl); }
  const count = connection => nativeHistogramCount(connection, "MaskPilot.Geolocation.Request");
  async function launchProfile(id) {
    uncertainLaunches.add(id); await request(`/v1/profiles/${id}/launch`, "POST", {}, 202);
    running.add(id); uncertainLaunches.delete(id);
  }
  async function launch(tag, run = true) {
    await request("/v1/profiles/profile-1", "PATCH", { profile: { startupUrl: `${origin}/?tag=${tag}&run=${run ? 1 : 0}` } });
    await launchProfile("profile-1");
    page = await connectChromiumPage(port); browser = await rootConnection(port);
  }
  async function stop() {
    assertProfileStopped((await request("/v1/profiles/profile-1/stop", "POST", {}, 202)).profile, "profile-1");
    running.delete("profile-1"); page?.close(); browser?.close(); page = browser = undefined;
  }
  function position(result, expected) {
    assert.equal(result.ok, true, JSON.stringify(result));
    for (const key of ["latitude", "longitude", "accuracy"]) assert.equal(result[key], expected[key], key);
    assert.equal(result.nativePosition, true); assert.equal(result.nativeCoordinates, true); assert.equal(result.returnedUndefined, true);
    assert.ok(Number.isFinite(result.timestamp) && result.timestamp > 0);
    assert.equal(result.altitude, null); assert.equal(result.heading, null); assert.equal(result.speed, null);
  }
  try {
    api = await startLocalApi(root);
    const args = [`--remote-debugging-port=${port}`];
    await request("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { allowlist: args, extraArgs: args } } });
    await patch({ location: { mode: "native" }, capabilities: { permissions: [] } });
    await launch("native-permission-baseline", false);
    const nativePermissionBaseline = await page.evaluate('(async()=> (await navigator.permissions.query({name:"geolocation"})).state)()');
    assert.ok(["prompt", "denied"].includes(nativePermissionBaseline), "A passive baseline must not silently grant location");
    assert.equal(await count(browser), 0);
    const baselineConfigs = await readdir(join(root, "runtime-configs")); assert.equal(baselineConfigs.length, 1);
    const baselineWire = JSON.parse(await readFile(join(root, "runtime-configs", baselineConfigs[0]), "utf8"));
    assert.equal(baselineWire.fingerprint.location, undefined); assert.equal(baselineWire.fingerprint.permissions, undefined);
    console.log(JSON.stringify({ nativePermissionBaseline, nativeProduct: (await browser.send("Browser.getVersion")).product, fixedProviderConfigured: false, locationRequests: 0 }));
    await stop();
    // Origin-specific revocation exercises the managed requesting-origin contract.
    // Global-only policies deliberately retain the selected kernel's native scope.
    await patch({ location: first, capabilities: { permissions: fixture.origins.map(origin => ({ name: "geolocation", state: "granted", origin })) } });
    await launch("initial");
    const nativeConfigs = await readdir(join(root, "runtime-configs"));
    assert.equal(nativeConfigs.length, 1);
    const nativeConfig = JSON.parse(await readFile(join(root, "runtime-configs", nativeConfigs[0]), "utf8"));
    assert.equal(nativeConfig.fingerprint.permissions.originScope, "requesting-origin");
    step("initial native gate and first-script contexts");
    assert.equal((await browser.send("Browser.getHistogram", { name: "MaskPilot.Geolocation.FixedProvider", delta: false })).histogram.sum, 1);
    for (const context of ["page", "same", "cross"]) { const fact = await fixture.fact("initial", context); assert.equal(fact.state, "granted"); assert.equal(fact.result.ok, true, JSON.stringify(fact)); position(fact.result, first); }
    assert.ok(await count(browser) >= 3, "Native request counter requires an actual positive request control");
    assert.equal((await fixture.fact("initial", "blocked")).result.code, 1);
    step("popup and original-parent visibility");
    await request("/v1/profiles/profile-1/browser-control", "POST", { action: "click", selector: "#popup" }); position((await fixture.fact("initial", "popup")).result, first);
    console.log(JSON.stringify({ originalParentVisibilityAfterPopup: await page.evaluate("document.visibilityState") }));
    await page.send("Page.bringToFront"); assert.equal(await page.evaluate("document.visibilityState"), "visible");
    assert.equal((await browser.send("Browser.getHistogram", { name: "MaskPilot.Geolocation.FixedProvider", delta: false })).histogram.sum, 1);
    step("eligible native Diagnose and absent worker API"); assert.equal((await diagnose()).status, "passed");
    assert.equal(await page.evaluate(`new Promise((complete,reject)=>{const worker=new Worker(URL.createObjectURL(new Blob(['postMessage("geolocation" in navigator)'])));worker.onmessage=event=>{worker.terminate();complete(event.data)};worker.onerror=reject;})`), false);
    // Native watcher cancellation, separate from process cleanup.
    step("native watch cancellation");
    assert.equal(await page.evaluate(`new Promise(complete=>{window.watchCount=0;const id=navigator.geolocation.watchPosition(()=>{watchCount++;navigator.geolocation.clearWatch(id);setTimeout(()=>complete(watchCount),200);},error=>complete({code:error.code}),{timeout:2000,maximumAge:0});})`), 1);
    position(await page.evaluate("positionRead()"), first); assert.equal(await page.evaluate("watchCount"), 1);
    step("active watch and same-accuracy fresh requests");
    assert.equal(await page.evaluate(`new Promise(complete=>{window.revokedError=undefined;window.revokedCount=0;window.revokedWatch=navigator.geolocation.watchPosition(()=>{revokedCount++;complete(true)},error=>{window.revokedError=error.code;complete(false);},{timeout:3000,maximumAge:0});})`), true);
    const sameAccuracy = await page.evaluate(`new Promise(complete=>navigator.geolocation.getCurrentPosition(position=>complete({ok:true,latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy}),error=>complete({ok:false,code:error.code}),{timeout:2000,maximumAge:0,enableHighAccuracy:false}))`);
    assert.equal(sameAccuracy.ok, true, JSON.stringify(sameAccuracy)); assert.equal(sameAccuracy.latitude, first.latitude);
    position(await page.evaluate("positionRead()"), first);
    step("cross-origin watch revocation preserves parent");
    await page.evaluate(`document.querySelector('iframe[src*="context=cross"]').contentWindow.postMessage('start-controlled-watch', ${JSON.stringify(fixture.origins[1])})`);
    await waitFor(() => fixture.reports.find(row => row.tag === "initial" && row.context === "cross" && row.phase === "watch" && row.result.ok), "cross-origin native watch ready");
    const parentCount = await page.evaluate("revokedCount");
    await browser.send("Browser.setPermission", { permission: { name: "geolocation" }, setting: "denied", origin: fixture.origins[1] });
    const childDenied = await waitFor(() => fixture.reports.find(row => row.tag === "initial" && row.context === "cross" && row.phase === "watch" && row.result.code === 1), "cross-origin native permission revocation");
    assert.equal(childDenied.result.nativeError, true);
    assert.equal(await page.evaluate('(async()=> (await navigator.permissions.query({name:"geolocation"})).state)()'), "granted");
    await waitFor(async () => await page.evaluate("revokedCount") > parentCount, "parent native watch remains live", 3000);
    await browser.send("Browser.setPermission", { permission: { name: "geolocation" }, setting: "granted", origin: fixture.origins[1] });
    assertInheritedReady(await page.evaluate(`(${startInheritedWatches.toString()})()`), first.latitude);
    step("permission revocation and native error"); await browser.send("Browser.setPermission", { permission: { name: "geolocation" }, setting: "denied", origin });
    assert.equal(await page.evaluate('(async()=> (await navigator.permissions.query({name:"geolocation"})).state)()'), "denied");
    try { assert.equal(await waitFor(() => page.evaluate("window.revokedError"), "native watcher permission revocation"), 1); }
    catch (error) {
      console.log(JSON.stringify({ revocationFailure: await page.evaluate('(async()=>({state:(await navigator.permissions.query({name:"geolocation"})).state,callbacks:window.revokedCount,error:window.revokedError,visibility:document.visibilityState,url:location.href}))()') }));
      throw error;
    }
    await assertInheritedDenied(page);
    await page.evaluate("navigator.geolocation.clearWatch(revokedWatch)");
    const denied = await page.evaluate("positionRead()"); assert.equal(denied.ok, false); assert.equal(denied.code, 1); assert.equal(denied.nativeError, true);
    assert.equal((await diagnose()).status, "partial");
    await browser.send("Browser.setPermission", { permission: { name: "geolocation" }, setting: "granted", origin });
    position(await page.evaluate("positionRead()"), first);
    await page.evaluate(`window.poisonedGeo=0;Object.defineProperty(navigator,"geolocation",{get(){poisonedGeo++;throw Error("Page-defined geolocation");}})`);
    assert.equal((await diagnose()).status, "passed"); assert.equal(await page.evaluate("poisonedGeo"), 0);
    step("immutable running mismatch and normal restart");
    await patch({ location: { mode: "native" } }); assert.equal((await diagnose()).status, "failed"); await patch({ location: first });
    await patch({ location: next }); const mismatch = await diagnose(); assert.equal(mismatch.status, "failed"); assert.equal(mismatch.actual.latitude, first.latitude);
    await stop(); await launch("next"); for (const context of ["page", "same", "cross"]) position((await fixture.fact("next", context)).result, next);
    assert.equal((await diagnose()).status, "passed"); await stop(); await api.stop(); api = await startLocalApi(root);
    await launch("restart"); position((await fixture.fact("restart", "page")).result, next); await stop();
    step("native coordinate endpoints");
    for (const [index, location] of [
      { mode: "override", latitude: 90, longitude: 180, accuracy: 0 },
      { mode: "override", latitude: -90, longitude: -180, accuracy: 0.125 },
      { mode: "override", latitude: 0, longitude: 0, accuracy: Number.MIN_VALUE },
      { mode: "override", latitude: Number.MIN_VALUE, longitude: -Number.MIN_VALUE, accuracy: 0 },
      { mode: "override", latitude: 89.99999999999999, longitude: -179.99999999999997, accuracy: Number.MAX_VALUE },
      { mode: "override", latitude: -89.99999999999999, longitude: 179.99999999999997, accuracy: 0.125 }
    ].entries()) {
      await patch({ location }); await launch("boundary-" + index, false); position(await page.evaluate("positionRead()"), location); assert.equal((await diagnose()).status, "passed"); await stop();
    }
    // Explicit restoration preserves the native provider but never requests physical coordinates.
    await patch({ location: { mode: "native" } }); await launch("native", false);
    const before = await count(browser); assert.equal(before, 0); assert.equal((await diagnose()).status, "partial"); assert.equal(await count(browser), before);
    await patch({ location: first }); assert.equal((await diagnose()).status, "failed"); assert.equal(await count(browser), before); await stop();
    step("nontrustworthy HTTP origin retains native geolocation denial");
    await patch({ capabilities: { permissions: [] } });
    const insecureArgs = [...args, "--host-resolver-rules=MAP maskpilot-location.test 127.0.0.1"];
    await request("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { launchArgs: { allowlist: insecureArgs, extraArgs: insecureArgs } } });
    const insecureUrl = origin.replace("127.0.0.1", "maskpilot-location.test") + "/?tag=insecure&context=insecure&run=1";
    await request("/v1/profiles/profile-1", "PATCH", { profile: { startupUrl: insecureUrl } });
    await launchProfile("profile-1");
    page = await connectChromiumPage(port); browser = await rootConnection(port);
    assert.equal(await page.evaluate("isSecureContext"), false);
    const insecureFact = await fixture.fact("insecure", "insecure");
    assert.equal(insecureFact.state, "denied"); assert.equal(insecureFact.result.ok, false);
    assert.equal(insecureFact.result.code, 1); assert.equal(insecureFact.result.nativeError, true);
    assert.equal((await browser.send("Browser.getHistogram", { name: "MaskPilot.Geolocation.FixedProvider", delta: false })).histogram.sum, 1);
    const insecureBeforeDiagnose = await count(browser);
    assert.equal((await diagnose()).status, "partial"); assert.equal(await count(browser), insecureBeforeDiagnose);
    await stop();
    await request("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { launchArgs: { allowlist: args, extraArgs: args } } });
    // A fixed provider without an acknowledged grant must not prompt or make a location request.
    await patch({ capabilities: { permissions: [] } }); await launch("prompt", false);
    assert.equal(await page.evaluate('(async()=> (await navigator.permissions.query({name:"geolocation"})).state)()'), nativePermissionBaseline);
    assert.equal((await diagnose()).status, "partial"); assert.equal(await count(browser), 0); await stop();
    await patch({ capabilities: { permissions: [{ name: "geolocation", state: "denied" }] } }); await launch("denied");
    for (const context of ["page", "same", "cross"]) { const fact = await fixture.fact("denied", context); assert.equal(fact.result.ok, false); assert.equal(fact.result.code, 1); }
    await stop();
    await request("/v1/fingerprints", "POST", { fingerprint: { id: "native-independent", name: "Independent native", schema: { capabilities: { permissions: [{ name: "geolocation", state: "denied" }] } } } }, 201);
    await request("/v1/profiles", "POST", { profile: { id: "independent", name: "Independent", fingerprintId: "native-independent", proxyId: "proxy-1", browserStorageId: "independent-storage", runtimeSettingsId: "independent-settings" } }, 201);
    const secondArgs = [`--remote-debugging-port=${secondPort}`]; await request("/v1/runtime-settings/independent-settings", "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { allowlist: secondArgs, extraArgs: secondArgs } } });
    await request("/v1/profiles/independent", "PATCH", { profile: { startupUrl: `${origin}/?tag=independent&run=1&context=isolated` } });
    await launchProfile("independent"); secondPage = await connectChromiumPage(secondPort); secondBrowser = await rootConnection(secondPort);
    assert.equal((await fixture.fact("independent", "isolated")).result.code, 1); assert.equal((await secondBrowser.send("Browser.getHistogram", { name: "MaskPilot.Geolocation.FixedProvider", delta: false })).histogram.sum, 0);
    await patch({ capabilities: { permissions: [{ name: "geolocation", state: "granted" }] } }); await launch("parallel"); position((await fixture.fact("parallel", "page")).result, first);
    assert.equal((await secondBrowser.send("Browser.getHistogram", { name: "MaskPilot.Geolocation.FixedProvider", delta: false })).histogram.sum, 0);
    assert.equal(await page.evaluate(`new Promise(complete=>{window.activeStopWatch=navigator.geolocation.watchPosition(()=>complete(true),error=>complete({code:error.code}),{maximumAge:0,timeout:2000});})`), true);
    await stop(); await launch("after-active-stop", false); position(await page.evaluate("positionRead()"), first); await stop();
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/Profile/owned Chromium W3C geolocation", firstScriptAndEligibleFramesPopup: true, nativeObjectsAndErrors: true, watchCancelAndRevoke: true, immutableRunningAndRestart: true, profileIsolation: true, passiveNoPhysicalOrPrompt: true, protectedReader: true, physicalLocationOrAndroidHardwareProven: false, formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-geolocation-native-",
      retainReason: uncertainLaunches.size ? "launch-outcome-unconfirmed" : undefined, operations: [
      ...[...new Set([...running, ...uncertainLaunches])].map(id => async () => { assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }),id); }),
      () => page?.close(), () => browser?.close(), () => secondPage?.close(), () => secondBrowser?.close(),
      () => api?.stop(), () => fixture.close()
    ], failure });
  }
});

test("ordinary native geolocation context retains controlled override and origin-scoped watch revocation", { timeout: 45000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-location-default-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-location-default-"));
  const fixture = await observationServer(), port = await availablePort(); let api, page, browser, running = false, uncertainLaunch = false, failure;
  const request = async (path, method = "GET", body, status = 200) => { const result = await api.request(path, { method, body }); assert.equal(result.status, status, JSON.stringify(result.body)); return result.body; };
  try {
    api = await startLocalApi(root); const origin = fixture.origins[0], args = [`--remote-debugging-port=${port}`];
    await request("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { allowlist: args, extraArgs: args } } });
    await request("/v1/fingerprints/fingerprint-1", "PATCH", { fingerprint: { schema: { capabilities: { permissions: fixture.origins.map(origin => ({ name: "geolocation", state: "granted", origin })) } } } });
    uncertainLaunch = true; await request("/v1/profiles/profile-1/launch", "POST", {}, 202); running = true; uncertainLaunch = false; page = await connectChromiumPage(port);
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); browser = await connectChromiumWebSocket(version.webSocketDebuggerUrl);
    assert.equal((await browser.send("Browser.getHistogram", { name: "MaskPilot.Geolocation.FixedProvider", delta: false })).histogram.sum, 0);
    // Controlled DevTools input exercises the ordinary context without physical reads.
    await page.send("Emulation.setGeolocationOverride", { latitude: 12.5, longitude: -45.25, accuracy: 2 });
    await navigateChromiumFixture(page, origin + "/?tag=default-context&run=0"); await page.send("Page.bringToFront");
    const position = await page.evaluate(`new Promise(complete=>{window.defaultError=undefined;window.defaultCount=0;window.defaultWatch=navigator.geolocation.watchPosition(position=>{window.defaultCount++;complete({latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy,native:position instanceof GeolocationPosition});},error=>{window.defaultError=error.code;complete({error:error.code});},{timeout:3000,maximumAge:0});})`);
    assert.deepEqual(position, { latitude: 12.5, longitude: -45.25, accuracy: 2, native: true });
    await page.evaluate(`new Promise(done=>{const frame=document.createElement('iframe');frame.id='ordinary-cross';frame.allow='geolocation';frame.src=${JSON.stringify(fixture.origins[1] + '/?tag=ordinary-cross&context=cross&run=0')};frame.onload=done;document.body.append(frame);})`);
    await page.evaluate(`document.getElementById('ordinary-cross').contentWindow.postMessage('start-controlled-watch',${JSON.stringify(fixture.origins[1])})`);
    let childReady;
    try { childReady=await waitFor(()=>fixture.reports.find(row=>row.tag==='ordinary-cross'&&row.phase==='watch'&&row.result.ok),'ordinary child watch ready'); }
    catch(error){console.log(JSON.stringify({ordinaryCrossReadyFailure:fixture.reports}));throw error;}
    assert.equal(childReady.result.latitude,12.5);
    await browser.send('Browser.setPermission',{permission:{name:'geolocation'},setting:'denied',origin:fixture.origins[1]});
    await waitFor(()=>fixture.reports.find(row=>row.tag==='ordinary-cross'&&row.phase==='watch'&&row.result.code===1),'ordinary child watch denied');
    const before=await page.evaluate('(async()=>({error:window.defaultError,count:window.defaultCount,permission:(await navigator.permissions.query({name:"geolocation"})).state}))()');
    console.log(JSON.stringify({ordinaryParentAfterChildRevoked:before}));assert.equal(before.permission,'granted');assert.equal(before.error,undefined);
    await page.send('Emulation.setGeolocationOverride',{latitude:13.5,longitude:-45.25,accuracy:2});
    await waitFor(()=>page.evaluate('window.defaultCount>1'),'ordinary parent watch remains active');
    assertInheritedReady(await page.evaluate(`(${startInheritedWatches.toString()})()`), 13.5);
    await browser.send("Browser.setPermission", { permission: { name: "geolocation" }, setting: "denied", origin });
    assert.equal(await waitFor(() => page.evaluate("window.defaultError"), "ordinary-context native watch revoke"), 1);
    assert.equal(await page.evaluate('(async()=> (await navigator.permissions.query({name:"geolocation"})).state)()'), "denied");
    await assertInheritedDenied(page);
    await page.evaluate("navigator.geolocation.clearWatch(defaultWatch)");
    console.log(JSON.stringify({ validationType: "real product-path", entry: "owned native ordinary context with controlled DevTools position input", fixedProviderGateFalse: true, originSubscriptionRevoke: true, crossOriginParentWatchPreserved: true, physicalLocationOrFingerprintFixedProviderProven: false, formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    // Release the controlled native watch before detaching its override-owning agent.
    await cleanupNativeFixture({ root, prefix: "maskpilot-location-default-", retainReason: uncertainLaunch ? "launch-outcome-unconfirmed" : undefined, operations: [
      () => page?.evaluate("if(window.defaultWatch) navigator.geolocation.clearWatch(defaultWatch);for(const frame of window.inheritedLocationFrames??[])frame.contentWindow.navigator.geolocation.clearWatch(frame.contentWindow.inheritedWatch);"),
      async () => { if (running || uncertainLaunch) assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }),"profile-1"); },
      () => page?.close(), () => browser?.close(), () => api?.stop(), () => fixture.close()
    ], failure });
  }
});

test("native location file parser bounds values and fixed-provider startup fails closed before traffic on a false gate", { timeout: 150000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-location-parser-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-location-parser-"));
  let api, qualified = false, failure;
  try {
    api = await startLocalApi(root);
    const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import assert from "node:assert/strict";import {writeFile,readFile} from "node:fs/promises";import {join} from "node:path";import {createServer} from "node:http";
      import {createFingerprint} from "./src/fingerprint-core/index.ts";import {createExecutionPlan} from "./src/browser-bridge/index.ts";
      import {createChromiumProcessRuntimeAdapter} from "./tests/helpers/native-runtime-adapter.mjs";
      import {releaseNativeResources} from "./tests/helpers/native-fixture-cleanup.mjs";
      import {connectChromiumWebSocket} from "./tests/helpers/chromium-cdp.mjs";
      const root=process.env.MASKPILOT_LOCATION_PARSER_ROOT;
      const adapter=createChromiumProcessRuntimeAdapter({defaultExecutablePath:process.env.MASKPILOT_LOCATION_PARSER_EXECUTABLE,defaultUserDataRoot:root});
      const plan=location=>createExecutionPlan({profileId:"parser",fingerprint:createFingerprint({id:"fp",name:"Parser",schema:location?{location}:{}}),runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const valid={mode:"override",latitude:0,longitude:0,accuracy:0};
      const invalid=[undefined,null,[],false,{}, {mode:"native"}, {mode:"Override",latitude:0,longitude:0,accuracy:0}, {mode:"override"},
        ...["latitude","longitude","accuracy"].map(key=>({...valid,[key]:"0"})),{...valid,latitude:91},{...valid,longitude:-181},{...valid,accuracy:-1}];
      const cases=[...invalid,valid,{...valid,latitude:90,longitude:180},{...valid,latitude:-90,longitude:-180,accuracy:0.125},{...valid,latitude:-33.865143,longitude:151.2099,accuracy:12.5}];
      for(let index=0;index<cases.length;index++) {
        const listener=createServer();await new Promise(done=>listener.listen(0,"127.0.0.1",done));const port=listener.address().port;await new Promise(done=>listener.close(done));
        const id="location-parser-"+index,path=join(root,id+".json");await writeFile(path,JSON.stringify({schemaVersion:1,profileId:id,fingerprint:{location:cases[index]}}));let session,browser,caseFailure;
        try {
          session=await adapter.launch({sessionId:id,adapterKind:"chromium",plan:{...plan(),id,profileId:id},runtimeConfigPath:path,startupUrl:"about:blank",launchArgs:["--remote-debugging-port="+port],requestedAt:new Date()});assert.equal(session.status,"running");
          const version=await(await fetch("http://127.0.0.1:"+port+"/json/version")).json();browser=await connectChromiumWebSocket(version.webSocketDebuggerUrl);
          const gate=await browser.send("Browser.getHistogram",{name:"MaskPilot.Geolocation.FixedProvider",delta:false});assert.equal(gate.histogram.count,1);assert.equal(gate.histogram.sum,index>=invalid.length?1:0,"native file parser case "+index);
          await assert.rejects(()=>browser.send("Browser.getHistogram",{name:"MaskPilot.Geolocation.Request",delta:false}),/Histogram not found|Cannot find histogram|not found/);
        }catch(error){caseFailure=error;throw error;}finally{
          await releaseNativeResources({failure:caseFailure,operations:[()=>browser?.close(),async()=>{if(session){const stopped=await adapter.shutdown(session.id);assert.equal(stopped.id,session.id);assert.equal(stopped.status,"stopped");}}]});
        }
      }
      let visits=0;const http=createServer((q,r)=>{visits++;r.end("Controlled startup must not be visited");});await new Promise(done=>http.listen(0,"127.0.0.1",done));
      const id="false-location-gate",path=join(root,"false-native.json"),bytes=JSON.stringify({schemaVersion:1,profileId:id,fingerprint:{}});await writeFile(path,bytes);
      try {
        await assert.rejects(()=>adapter.launch({sessionId:id,adapterKind:"chromium",plan:{...plan(valid),id,profileId:id},runtimeConfigPath:path,startupUrl:"http://127.0.0.1:"+http.address().port+"/",requestedAt:new Date()}),/cannot confirm the native fixed-location provider/);
        assert.equal(visits,0);assert.equal(await readFile(path,"utf8"),bytes);assert.equal(await adapter.status(id),undefined);
        const inspections=[],deadline=Date.now()+20000;
        do {
          const observation=await adapter.inspectProfile({profileId:id,userDataRoot:root});inspections.push(observation);
          if(observation.state==="absent")break;
          if(observation.reason==="ambiguous-binding"||observation.reason==="directory-unavailable"||observation.reason==="unsupported-platform")break;
          await new Promise(done=>setTimeout(done,100));
        }while(Date.now()<deadline);
        console.log(JSON.stringify({failedStartupNativeInspections:inspections}));
        assert.equal(inspections.at(-1)?.state,"absent",JSON.stringify(inspections));
      }finally{http.closeAllConnections();await new Promise(done=>http.close(done));}
      console.log(JSON.stringify({validationType:"real product-path",entry:"Runtime Adapter owned-native file parser and failed startup",nativeInputs:cases.length,actualFalseGateRejectsBeforeTraffic:true,confirmedNativeProcessAbsent:true,callerFilePreserved:true,noPhysicalPositionRequested:true,formalDesktopProven:false}));
    `], { env: { ...process.env, MASKPILOT_LOCATION_PARSER_ROOT: root, MASKPILOT_LOCATION_PARSER_EXECUTABLE: api.connection.productExecutablePath }, encoding: "utf8", windowsHide: true, timeout: 140000 });
    assert.match(output, /"actualFalseGateRejectsBeforeTraffic":true/u); console.log(output.trim()); qualified = true;
  } catch (error) { failure = error; throw error; }
  finally { await cleanupNativeFixture({ root, prefix: "maskpilot-location-parser-", operations: [() => api?.stop()], retainReason: qualified ? undefined : "parser-acceptance-unconfirmed", failure }); }
});

test("exact retained native grant follows actual inherited main-document security origin in Diagnose", { timeout: 45000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-location-origin-dx-")), fixture = await observationServer();
  let api, page, browser, running = false, uncertainLaunch = false, failure;
  try {
    api = await startLocalApi(root);
    const request = async (path, method, body, status = 200) => {
      const response = await api.request(path, { method, body });
      assert.equal(response.status, status, JSON.stringify(response.body)); return response.body;
    };
    const listener = createServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
    const port = listener.address().port; await new Promise(done => listener.close(done));
    const args = [`--remote-debugging-port=${port}`], origin = fixture.origins[0];
    const coordinates = { latitude: 12.5, longitude: -45.25, accuracy: 2 };
    await request("/v1/runtime-settings/runtime-settings-1", "PATCH", {
      runtimeSettings: { mode: "headless", launchArgs: { allowlist: args, extraArgs: args } }
    });
    await request("/v1/fingerprints/fingerprint-1", "PATCH", { fingerprint: { schema: {
      location: { mode: "override", ...coordinates }, capabilities: { permissions: [{ name: "geolocation", state: "granted", origin }] }
    } } });
    await request("/v1/profiles/profile-1", "PATCH", { profile: { startupUrl: `${origin}/?tag=origin-dx&run=0` } });
    uncertainLaunch = true; await request("/v1/profiles/profile-1/launch", "POST", {}, 202); running = true; uncertainLaunch = false;
    page = await connectChromiumPage(port);
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    browser = await connectChromiumWebSocket(version.webSocketDebuggerUrl);
    assert.equal((await browser.send("Browser.getHistogram", { name: "MaskPilot.Geolocation.FixedProvider", delta: false })).histogram.sum, 1);
    const diagnose = async () => {
      const result = await request("/v1/profiles/profile-1/diagnostics", "POST", {}, 202);
      return result.report.rows.find(row => row.kind === "observed" && row.requirementId === "locale.geolocation");
    };
    assert.equal((await diagnose()).status, "passed");
    await request("/v1/profiles/profile-1/browser-control", "POST", { action: "click", selector: "#inherited-main" });
    await waitFor(() => page.evaluate('location.href==="about:blank"'), "inherited main document");
    const actual = await page.evaluate(`(async()=>({url:location.href,urlOrigin:location.origin,securityOrigin:globalThis.origin,
      secure:isSecureContext,permission:(await navigator.permissions.query({name:"geolocation"})).state}))()`);
    console.log(JSON.stringify({ inheritedMainNativeOrigin: actual }));
    assert.equal(actual.securityOrigin, origin); assert.equal(actual.secure, true); assert.equal(actual.permission, "granted");
    const position = await page.evaluate(`new Promise(complete=>navigator.geolocation.getCurrentPosition(position=>complete({
      latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy,native:position instanceof GeolocationPosition
    }),error=>complete({error:error.code}),{timeout:2000,maximumAge:0}))`);
    assert.deepEqual(position, { ...coordinates, native: true });
    const report = await diagnose(); console.log(JSON.stringify({ inheritedMainNativeDiagnostic: report })); assert.equal(report.status, "passed");
    await page.evaluate(`window.poisonedOriginReads=0;Object.defineProperty(window,"origin",{configurable:true,get(){
      poisonedOriginReads++;throw Error("Controlled main-world origin getter");}});true`);
    assert.equal((await diagnose()).status, "passed"); assert.equal(await page.evaluate("poisonedOriginReads"), 0);
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-location-origin-dx-", failure,
      retainReason: uncertainLaunch ? "launch-outcome-unconfirmed" : undefined, operations: [
      async () => { if (running || uncertainLaunch) assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }),"profile-1"); },
      () => page?.close(), () => browser?.close(), () => api?.stop(), () => fixture.close()
    ] });
  }
});
