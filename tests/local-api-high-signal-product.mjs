import { artifactPath } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { createServer as portServer } from "node:net";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { cleanupNativeFixture, assertProfileStopAcknowledged, releaseNativeResources, releaseNativeParserChild } from "./helpers/native-fixture-cleanup.mjs";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, connectChromiumWebSocket, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";

// This probe reads native bindings only; it never requests devices or changes policy.
function hardwareInventory() {
  const ids = ["bluetooth", "hid", "serial", "usb"];
  const constructors = ["Bluetooth", "BluetoothDevice", "BluetoothUUID", "BluetoothCharacteristicProperties",
    "BluetoothRemoteGATTCharacteristic", "BluetoothRemoteGATTDescriptor", "BluetoothRemoteGATTServer", "BluetoothRemoteGATTService",
    "BluetoothAdvertisingEvent", "BluetoothLEScan", "BluetoothManufacturerDataMap", "BluetoothServiceDataMap",
    "HID", "HIDDevice", "HIDConnectionEvent", "HIDInputReportEvent", "Serial", "SerialPort",
    "USB", "USBDevice", "USBConnectionEvent", "USBConfiguration", "USBInterface", "USBAlternateInterface", "USBEndpoint",
    "USBInTransferResult", "USBOutTransferResult", "USBIsochronousInTransferPacket", "USBIsochronousInTransferResult",
    "USBIsochronousOutTransferPacket", "USBIsochronousOutTransferResult"];
  const properties = {};
  for (const id of ids) {
    const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(navigator), id);
    const value = navigator[id];
    properties[id] = { present: id in navigator, type: typeof value, own: Object.hasOwn(navigator, id),
      prototypeMember: descriptor !== undefined,
      nativeGetter: descriptor?.get ? descriptor.get.toString().includes("[native code]") : null,
      sameObject: value === navigator[id], brand: value ? Object.prototype.toString.call(value) : null };
  }
  return { secure: isSecureContext, properties,
    constructors: Object.fromEntries(constructors.map(id => [id, typeof globalThis[id]])),
    unrelated: Object.fromEntries(["gpu", "mediaDevices", "permissions", "getBattery", "connection"].map(id => [id, id in navigator])) };
}

async function availablePort() {
  const listener = portServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
  const port = listener.address().port; await new Promise(done => listener.close(done)); return port;
}

test("optional hardware visibility uses native bindings across contexts and Profile lifecycle", { timeout: 240000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-optional-hardware-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-optional-hardware-"));
  let origins;
  const probe = `(${hardwareInventory.toString()})()`;
  const server = createServer((request, response) => {
    if (["/dedicated.js", "/shared.js", "/service.js"].includes(request.url)) {
      response.writeHead(200, { "content-type": "application/javascript", "service-worker-allowed": "/" });
      const prefix = `const early=${probe};const observe=()=>({early,current:${probe}});`;
      if (request.url === "/dedicated.js") response.end(prefix + "postMessage(observe());");
      if (request.url === "/shared.js") response.end(prefix + "onconnect=event=>event.ports[0].postMessage(observe());");
      if (request.url === "/service.js") response.end(prefix + "oninstall=event=>event.waitUntil(skipWaiting());onactivate=event=>event.waitUntil(clients.claim());onmessage=event=>event.ports[0].postMessage(observe());");
      return;
    }
    response.writeHead(200, { "content-type": "text/html" });
    const frames = request.url === "/" ? `<button id="popup" onclick="window.hardwarePopup=window.open('/popup')">Open controlled popup</button>
      <iframe id="same" src="/frame" onload="this.dataset.ready='true'"></iframe>
      <iframe id="cross" src="${origins[1]}/frame" onload="this.dataset.ready='true'"></iframe>
      <iframe id="insecure" src="${origins[2]}/frame" onload="this.dataset.ready='true'"></iframe>` : "";
    response.end(`<!doctype html><title>Optional hardware native fixture</title><script>
      window.hardwareEarly=${probe};
      addEventListener('message',event=>{
        if(event.source!==parent||event.data?.type!=='hardware-inventory')return;
        event.source.postMessage({id:event.data.id,early:hardwareEarly,current:${probe}},event.origin);
      });</script>${frames}`);
  });
  const profiles = [
    { id: "profile-1", fp: "fingerprint-1", settings: "runtime-settings-1" },
    { id: "hardware-independent", fp: "hardware-independent-fp", settings: "hardware-independent-settings" }
  ];
  const running = new Set(), observations = [], baselines = new Map();
  let api, failure;
  async function configure(profile, policy) {
    const result = await api.request(`/v1/fingerprints/${profile.fp}`, { method: "PATCH", body: {
      fingerprint: { schema: { media: { highSignalApis: policy } } }
    } });
    assert.equal(result.status, 200, JSON.stringify(result.body));
    assert.equal(result.body.fingerprint.schema.media.highSignalApis, policy);
  }
  async function launch(profile) {
    // Own a pending launch before its response can be lost.
    running.add(profile.id);
    const result = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    if (result.body.profile?.status === "running") running.add(profile.id);
    assert.equal(result.status, 202, JSON.stringify(result.body));
    profile.page = await connectChromiumPage(profile.port);
    const navigation = await api.request(`/v1/profiles/${profile.id}/browser-control`, { method: "POST", body: { action: "navigate", url: origins[0] + "/" } });
    assert.equal(navigation.status, 200, JSON.stringify(navigation.body));
    assert.equal(await profile.page.evaluate(`(async()=>{const deadline=Date.now()+5000;
      while(document.querySelectorAll('iframe[data-ready="true"]').length!==3&&Date.now()<deadline)await new Promise(done=>setTimeout(done,25));
      return document.querySelectorAll('iframe[data-ready="true"]').length;})()`), 3);
  }
  async function stop(profile) {
    profile.page?.close(); profile.page = undefined;
    const result = await api.request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} });
    assertProfileStopAcknowledged(result, profile.id); running.delete(profile.id);
  }
  function verify(context, value, hidden, establish) {
    for (const [phase, actual] of Object.entries(value)) {
      if (establish) baselines.set(context + "/" + phase, actual);
      const baseline = baselines.get(context + "/" + phase); assert.ok(baseline, context);
      assert.equal(actual.secure, context !== "insecure");
      assert.deepEqual(actual.unrelated, baseline.unrelated, context + " unrelated APIs");
      if (!hidden) { assert.deepEqual(actual, baseline, context + "/" + phase); continue; }
      for (const [id, property] of Object.entries(actual.properties)) {
        assert.deepEqual(property, { present: false, type: "undefined", own: false, prototypeMember: false,
          nativeGetter: null, sameObject: true, brand: null }, context + "/" + phase + "/" + id);
      }
      assert.ok(Object.values(actual.constructors).every(type => type === "undefined"), context + "/" + phase + " constructors");
    }
    observations.push({ context, hidden, value });
  }
  async function observe(profile, hidden, establish = false) {
    const page = profile.page;
    verify("page", await page.evaluate(`({early:hardwareEarly,current:${probe}})`), hidden, establish);
    for (const context of ["same", "cross", "insecure"]) {
      const value = await page.evaluate(`new Promise((resolve,reject)=>{
        const frame=document.getElementById(${JSON.stringify(context)}),id=crypto.randomUUID(),origin=new URL(frame.src).origin;
        const cleanup=()=>{clearTimeout(timer);removeEventListener('message',listener);};
        const listener=event=>{if(event.source!==frame.contentWindow||event.origin!==origin||event.data?.id!==id)return;
          cleanup();resolve({early:event.data.early,current:event.data.current});};
        const timer=setTimeout(()=>{cleanup();reject(new Error('Hardware ${context} frame timed out: '+frame.src));},4000);
        addEventListener('message',listener);frame.contentWindow.postMessage({type:'hardware-inventory',id},origin);
      })`);
      verify(context, value, hidden, establish);
    }
    const click = await api.request(`/v1/profiles/${profile.id}/browser-control`, { method: "POST", body: { action: "click", selector: "#popup" } });
    assert.equal(click.status, 200, JSON.stringify(click.body));
    const popup = await page.evaluate(`(async()=>{try{const deadline=Date.now()+4000;
      while(!window.hardwarePopup?.hardwareEarly&&Date.now()<deadline)await new Promise(done=>setTimeout(done,20));
      if(!hardwarePopup?.hardwareEarly)throw new Error('Native popup unavailable.');
      return {early:hardwarePopup.hardwareEarly,current:hardwarePopup.eval(${JSON.stringify(probe)})};
    }finally{window.hardwarePopup?.close();}})()`);
    verify("popup", popup, hidden, establish);
    for (const context of ["dedicated", "shared", "service"]) {
      const value = await page.evaluate(`(async()=>{
        let worker,port,registration;
        try{return await new Promise((resolve,reject)=>{
          const timer=setTimeout(()=>reject(new Error('Native hardware ${context} worker timed out.')),5000);
          const complete=value=>{clearTimeout(timer);resolve(value);};
          const fail=error=>{clearTimeout(timer);reject(error);};
          void (async()=>{
            if(${JSON.stringify(context)}==='dedicated'){
              worker=new Worker('/dedicated.js');worker.onmessage=event=>complete(event.data);worker.onerror=()=>fail(new Error('Worker failed.'));
            }else if(${JSON.stringify(context)}==='shared'){
              worker=new SharedWorker('/shared.js');port=worker.port;port.onmessage=event=>complete(event.data);port.start();
              worker.onerror=()=>fail(new Error('Shared worker failed.'));
            }else{
              registration=await navigator.serviceWorker.register('/service.js');await navigator.serviceWorker.ready;
              const channel=new MessageChannel();port=channel.port1;port.onmessage=event=>complete(event.data);
              registration.active.postMessage('inventory',[channel.port2]);
            }
          })().catch(fail);
        });}finally{worker?.terminate?.();port?.close();if(registration)await registration.unregister();}
      })()`);
      verify(context, value, hidden, establish);
    }
  }
  async function diagnose(profile, expected) {
    const result = await api.request(`/v1/profiles/${profile.id}/diagnostics`, { method: "POST", body: {} });
    assert.equal(result.status, 202, JSON.stringify(result.body));
    const row = result.body.report.rows.find(row => row.requirementId === "media.highSignalApis" && row.kind === "observed" && row.status === expected);
    assert.ok(row, JSON.stringify(result.body.report.rows.filter(row => row.requirementId === "media.highSignalApis")));
    if (expected === "passed") assert.deepEqual(row.actual, { bluetooth: false, hid: false, serial: false, usb: false });
    if (expected === "partial") assert.deepEqual(row.actual, { bluetooth: true, hid: true, serial: true, usb: true });
    if (expected === "unverified") assert.equal(row.actual, undefined);
    observations.push({ diagnostic: expected, row });
  }
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    origins = [`http://127.0.0.1:${server.address().port}`, `http://localhost:${server.address().port}`, `http://maskpilot-insecure.test:${server.address().port}`];
    api = await startLocalApi(root);
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: profiles[1].id, name: "Independent optional hardware", fingerprintId: profiles[1].fp,
      browserStorageId: "hardware-storage", proxyId: "hardware-proxy", runtimeSettingsId: profiles[1].settings
    } } })).status, 201);
    const featureArgs = ["--enable-experimental-web-platform-features",
      "--enable-blink-features=Serial,WebBluetooth,WebBluetoothGetDevices,WebBluetoothScanning,WebBluetoothWatchAdvertisements,WebHID,WebHIDOnServiceWorkers,WebUSB,WebUSBOnDedicatedWorkers,WebUSBOnServiceWorkers",
      "--host-resolver-rules=MAP maskpilot-insecure.test 127.0.0.1"];
    for (const profile of profiles) {
      profile.port = await availablePort();
      assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: {
        mode: "headless", launchArgs: { allowlist: ["--remote-debugging-port=*", ...featureArgs],
          extraArgs: [`--remote-debugging-port=${profile.port}`, ...featureArgs] }
      } } })).status, 200);
      await configure(profile, "real");
    }
    const [primary, independent] = profiles;
    await launch(primary); await observe(primary, false, true); await diagnose(primary, "partial");
    await writeFile(join(root,"native-baselines.json"),JSON.stringify(Object.fromEntries(baselines),null,2));
    const product=(await primary.page.send("Browser.getVersion")).product;
    const major=Number(/(?:Chrome|Chromium)\/(\d+)\./u.exec(product)?.[1]);
    assert.ok(major===122||major===149,"New native worker exposure requires qualification");
    if(process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR)assert.equal(String(major),process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR);
    const positive = baselines.get("page/early");
    assert.ok(Object.values(positive.properties).every(value => value.present && value.prototypeMember && value.nativeGetter && value.sameObject && !value.own));
    assert.ok(Object.values(positive.constructors).every(type => type === "function"), JSON.stringify(positive.constructors));
    for (const id of ["serial", "usb"]) assert.equal(baselines.get("dedicated/early").properties[id].present, true);
    for (const id of ["hid", "usb"]) assert.equal(baselines.get("service/early").properties[id].present, true);
    assert.equal(baselines.get("dedicated/early").properties.bluetooth.present, false);
    assert.equal(baselines.get("dedicated/early").properties.hid.present, major===149);
    assert.ok(Object.values(baselines.get("shared/early").properties).every(value => !value.present));
    assert.ok(Object.values(baselines.get("insecure/early").properties).every(value => !value.present));
    await primary.page.evaluate("document.cookie='hardware-state=kept;path=/;max-age=3600';localStorage.setItem('hardware-state','kept')");
    await configure(primary, "hidden"); await observe(primary, false); await stop(primary);
    await launch(independent); await observe(independent, false);
    await launch(primary); await observe(primary, true); await observe(independent, false); await diagnose(primary, "passed");
    const saved = (await api.request("/v1/fingerprints")).body;
    for (const policy of ["HIDDEN", "invalid", false, null, []]) {
      assert.equal((await api.request(`/v1/fingerprints/${primary.fp}`, { method: "PATCH", body: { fingerprint: { schema: { media: { highSignalApis: policy } } } } })).status, 400);
      assert.deepEqual((await api.request("/v1/fingerprints")).body, saved);
    }
    await primary.page.evaluate("window.hardwareGetterCalls=0;Object.defineProperty(Navigator.prototype,'usb',{configurable:true,get(){hardwareGetterCalls++;return {poison:true}}});window.hardwareState='kept'");
    await diagnose(primary, "passed");
    assert.deepEqual(await primary.page.evaluate("({calls:hardwareGetterCalls,state:hardwareState,own:Object.hasOwn(Navigator.prototype,'usb')})"), { calls: 0, state: "kept", own: true });
    await primary.page.evaluate("delete Navigator.prototype.usb");
    await stop(primary); await diagnose(primary, "unverified"); await stop(independent);
    await api.stop(); api = await startLocalApi(root);
    await launch(primary); await observe(primary, true); await diagnose(primary, "passed");
    const stored = await primary.page.evaluate("({cookie:document.cookie,value:localStorage.getItem('hardware-state')})");
    assert.match(stored.cookie, /hardware-state=kept/u); assert.equal(stored.value, "kept");
    await configure(primary, "diagnostic-only"); await observe(primary, true); await stop(primary);
    await launch(primary); await observe(primary, false); await diagnose(primary, "partial"); await stop(primary);
    await configure(primary, "real"); await launch(primary); await observe(primary, false); await stop(primary);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API Profile/Bridge/owned native Chromium/Diagnose",
      firstScriptAndSettled: true, contexts: [...new Set(observations.filter(row => row.context).map(row => row.context))],
      nativePropertiesAndConstructors: true, explicitFeatureOverrides: true, profileIsolationAndLiveSnapshots: true,
      parserInputRollback: true, persistentRelaunchAndBrowserState: true, isolatedReaderPoisoning: true,
      physicalHardwareOrChooserOrFormalDesktopProven: false }));
  } catch(error){failure=error;throw error;}finally {
    await cleanupNativeFixture({root,prefix:"maskpilot-optional-hardware-",failure,operations:[
      ()=>writeFile(artifactPath("tests", `mp-078-i38-hardware-observations-${process.pid}.json`),JSON.stringify(observations,null,2)),
      ...profiles.map(profile=>()=>profile.page?.close()),
      ...[...running].map(id=>async()=>assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}}),id)),
      ()=>api?.stop(),()=>new Promise(done=>server.close(done))
    ]});
  }
});

test("native optional hardware parser applies only exact hidden including media-only forwarding", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-optional-hardware-parser-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-optional-hardware-parser-"));
  let api, failure;
  try {
    api = await startLocalApi(root);
    // The child owns its HTTP fixture, so synchronous supervision cannot block it.
    const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import assert from "node:assert/strict";import {writeFile} from "node:fs/promises";import {join,basename} from "node:path";
      import {createServer} from "node:http";import {createServer as portServer} from "node:net";
      import {createFingerprint} from "./src/fingerprint-core/index.ts";
      import {createExecutionPlan} from "./src/browser-bridge/index.ts";
      import {createChromiumProcessRuntimeAdapter} from "./tests/helpers/native-runtime-adapter.mjs";
      import {connectChromiumPage,navigateChromiumFixture} from "./tests/helpers/chromium-cdp.mjs";
      import {releaseNativeResources,assertNativeProfileAbsent} from "./tests/helpers/native-fixture-cleanup.mjs";
      import {artifactPath} from "./scripts/artifacts/paths.mjs";
      const root=process.env.MASKPILOT_HARDWARE_PARSER_ROOT,probe=${JSON.stringify(hardwareInventory.toString())};
      const server=createServer((_request,response)=>{response.writeHead(200,{"content-type":"text/html"});
        response.end('<!doctype html><title>Native hardware parser</title><script>window.hardwareEarly=('+probe+')()</script>');});
      await new Promise(done=>server.listen(0,'127.0.0.1',done));
      const adapter=createChromiumProcessRuntimeAdapter({defaultExecutablePath:process.env.MASKPILOT_HARDWARE_PARSER_EXECUTABLE,defaultUserDataRoot:root});
      const base=createExecutionPlan({profileId:'parser',fingerprint:createFingerprint({id:'parser-fp',name:'Parser'}),runtimeSettings:{id:'settings',target:'chromium',headless:true}});
      const cases=[undefined,null,[],{}, {highSignalApis:'real'},{highSignalApis:'diagnostic-only'},
        {highSignalApis:'HIDDEN'},{highSignalApis:'hidden '},{highSignalApis:true},{highSignalApis:[]},{highSignalApis:{}},{highSignalApis:null},{highSignalApis:'hidden'}];
      let baseline,failure;const observations=[];
      try {for(let index=0;index<cases.length;index++){
        const listener=portServer();await new Promise(done=>listener.listen(0,'127.0.0.1',done));
        const port=listener.address().port;await new Promise(done=>listener.close(done));
        const id='hardware-parser-'+basename(root)+'-'+index,path=join(root,id+'.json');
        await writeFile(path,JSON.stringify({schemaVersion:1,profileId:id,fingerprint:{media:cases[index]}}));
        let session,page,caseFailure;
        const row={index,id,phase:'launch-pending',startedAt:new Date().toISOString()};observations.push(row);
        await writeFile(join(root,'observations.json'),JSON.stringify(observations,null,2));
        try{
          session=await adapter.launch({sessionId:id,adapterKind:'chromium',plan:{...base,id,profileId:id},runtimeConfigPath:path,
            startupUrl:'about:blank',launchArgs:['--remote-debugging-port='+port],requestedAt:new Date()});
          row.phase='running';row.session=session;
          await writeFile(join(root,'observations.json'),JSON.stringify(observations,null,2));
          assert.equal(session.status,'running');page=await connectChromiumPage(port);await navigateChromiumFixture(page,'http://127.0.0.1:'+server.address().port+'/');
          let ready=false;for(let attempt=0;attempt<60;attempt++){
            ready=await page.evaluate("document.title==='Native hardware parser'&&!!window.hardwareEarly");
            if(ready)break;await new Promise(done=>setTimeout(done,50));}assert.ok(ready,ready?undefined:JSON.stringify({stage:"controlled-parser-fixture",caseIndex:index,page:await page.evaluate("({url:location.href,title:document.title,state:document.readyState,early:!!window.hardwareEarly})")}));
          const actual=await page.evaluate('({early:hardwareEarly,current:('+probe+')()})');
          row.phase='observed';row.actual=actual;
          await writeFile(join(root,'observations.json'),JSON.stringify(observations,null,2));
          if(index===0){baseline=actual;assert.ok(Object.values(actual.early.properties).every(value=>value.present));}
          if(index===cases.length-1){
            for(const value of Object.values(actual)){
              assert.ok(Object.values(value.properties).every(property=>!property.present&&!property.prototypeMember&&property.type==='undefined'));
              assert.ok(Object.values(value.constructors).every(type=>type==='undefined'));
              assert.deepEqual(value.unrelated,baseline.early.unrelated);
            }
          }else assert.deepEqual(actual,baseline,'Missing or malformed native policy must preserve defaults');
        }catch(error){caseFailure=error;row.error={name:error.name,message:error.message};throw error;}finally{
          await releaseNativeResources({failure:caseFailure,operations:[
            ()=>page?.close(),async()=>{
              const owned=session??await adapter.status(id);
              if(owned){assert.equal(owned.id,id);assert.equal(owned.profileId,id);
                const stopped=await adapter.shutdown(id);assert.equal(stopped.id,id);assert.equal(stopped.profileId,id);assert.equal(stopped.status,'stopped');row.stopped=stopped;}
            },async()=>{row.absence=await assertNativeProfileAbsent({profileId:id,executablePath:process.env.MASKPILOT_HARDWARE_PARSER_EXECUTABLE,userDataRoot:root});},
            ()=>writeFile(join(root,'observations.json'),JSON.stringify(observations,null,2))
          ]});
        }
      }}catch(error){failure=error;throw error;}finally{await releaseNativeResources({failure,operations:[
        ()=>writeFile(artifactPath('tests','mp-078-i38-native-parser-'+process.pid+'.json'),JSON.stringify(observations,null,2)),
        ()=>new Promise(done=>server.close(done))
      ]});}
      console.log(JSON.stringify({validationType:'real product-path',entry:'Runtime Adapter native parser',provesLocalApiWorkflow:false,
        nativeInputs:cases.length,onlyExactHiddenApplies:true,mediaOnlyRendererForwardingObserved:true,defaultNativePositiveControls:true}));
    `], { env: { ...process.env, MASKPILOT_HARDWARE_PARSER_ROOT: root,
      MASKPILOT_HARDWARE_PARSER_EXECUTABLE: api.connection.productExecutablePath },
      encoding: "utf8", windowsHide: true, timeout: 170000, maxBuffer: 2 * 1024 * 1024 });
    assert.match(output, /"onlyExactHiddenApplies":true/u); console.log(output.trim());
  } catch(error){failure=error;if(error.stdout)console.log(String(error.stdout));throw error;}finally {
    await cleanupNativeFixture({root,prefix:"maskpilot-optional-hardware-parser-",failure,
      retainReason:failure?"parser-outcome-unconfirmed":undefined,operations:[()=>api?.stop()]});
  }
});

test("native renderer snapshots are authoritative and never append the full file", { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-renderer-snapshot-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-renderer-snapshot-"));
  const server = createServer((request, response) => {
    if (request.url === "/abort") { request.socket.destroy(); return; }
    const send = () => {
      response.writeHead(200, { "content-type": "text/html" });
      response.end("<!doctype html><title>Renderer input ownership</title>");
    };
    if (request.url === "/delayed") setTimeout(send, 3000); else send();
  });
  let api, failure;
  const observations = [];
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done)); api = await startLocalApi(root);
    const path = join(root, "full-input.json"), marker = "MaskPilotFileSnapshotOnly/1.0";
    const bytes = JSON.stringify({ schemaVersion: 1, profileId: "snapshot-parser", fingerprint: {
      userAgent: marker, locale: { language: "fr-FR", languages: ["fr-FR", "en-US"] }, media: { highSignalApis: "hidden" }
    } });
    await writeFile(path, bytes);
    const projected = policy => JSON.stringify({ fingerprint: {
      locale: { language: "ja-JP", languages: ["ja-JP", "en-US"] }, media: { highSignalApis: policy }
    } });
    const cases = [undefined, "{}", "null", "[]", "not-json", "", projected("real"), projected("hidden")];
    let baseline;
    for (const [index, projection] of cases.entries()) {
      const port = await availablePort();
      // Deliberately lower-entry parser coverage: managed Profile arguments reject this private switch.
      const child = spawn(api.connection.productExecutablePath, ["--headless=new", "--no-first-run", "--no-default-browser-check",
        `--user-data-dir=${join(root, "raw-" + index)}`, `--remote-debugging-port=${port}`,
        `--maskpilot-runtime-config=${path}`, "--maskpilot-profile-id=snapshot-parser",
        ...(projection === undefined ? [] : [`--maskpilot-renderer-config=${projection}`]),
        "about:blank"], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
      let nativeStderr = "";
      child.stderr.on("data", chunk => { nativeStderr = (nativeStderr + chunk.toString()).slice(-4096); });
      const row = { index, phase: "launch-pending", startedAt: new Date().toISOString() };
      observations.push(row);
      child.on("error", error => { row.spawnError = { name: error.name, message: error.message }; });
      child.once("exit", (code, signal) => { row.exitEvent = { code, signal, at: new Date().toISOString() }; });
      let page, browser;
      let caseFailure;
      try {
        await writeFile(join(root, "observations.json"), JSON.stringify(observations, null, 2));
        page = await connectChromiumPage(port);
        if (index === 1) await assert.rejects(navigateChromiumFixture(page, `http://127.0.0.1:${server.address().port}/abort`), /Controlled fixture navigation failed/u);
        const started = Date.now();
        await navigateChromiumFixture(page, `http://127.0.0.1:${server.address().port}/${index === 0 ? "delayed" : ""}`);
        if (index === 0) assert.ok(Date.now() - started >= 2500, "The native fixture must exceed the old bootstrap polling window.");
        let ready = false;
        for (let attempt = 0; attempt < 60; attempt++) {
          ready = await page.evaluate("document.title==='Renderer input ownership'");
          if (ready) break; await new Promise(done => setTimeout(done, 50));
        }
        assert.ok(ready);
        const actual = await page.evaluate("({ua:navigator.userAgent,language:navigator.language,languages:Array.from(navigator.languages),presence:Object.fromEntries(['bluetooth','hid','serial','usb'].map(id=>[id,id in navigator]))})");
        row.phase = "observed"; row.actual = actual;
        await writeFile(join(root, "observations.json"), JSON.stringify(observations, null, 2));
        if (index === 0) {
          assert.equal(actual.ua, marker); assert.deepEqual(actual.languages, ["fr-FR", "en-US"]);
          assert.ok(Object.values(actual.presence).every(value => !value));
        } else if (index < 6) {
          assert.notEqual(actual.ua, marker); assert.ok(Object.values(actual.presence).every(Boolean));
          baseline ??= actual; assert.deepEqual(actual, baseline);
        } else {
          assert.notEqual(actual.ua, marker); assert.equal(actual.language, "ja-JP");
          assert.deepEqual(actual.languages, ["ja-JP", "en-US"]);
          assert.ok(Object.values(actual.presence).every(value => value === (index === 6)));
        }
        assert.equal(await readFile(path, "utf8"), bytes);
      } catch(error){caseFailure=error;row.error={name:error.name,message:error.message};throw error;}finally {
        await releaseNativeResources({failure:caseFailure,operations:[
          ()=>page?.close(),
          ()=>releaseNativeParserChild({child,observation:row,close:async()=>{
            const version = await (await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(1000) })).json();
            browser = await connectChromiumWebSocket(version.webSocketDebuggerUrl);
            await browser.send("Browser.close");
          }}),
          ()=>browser?.close(),
          ()=>{row.stderrTail=nativeStderr;return writeFile(join(root,"observations.json"),JSON.stringify(observations,null,2));}
        ]});
      }
    }
    console.log(JSON.stringify({ validationType: "real product-path", entry: "owned Chromium direct native parser",
      provesLocalApiOrRuntimeAdapterWorkflow: false, nativeInputs: cases.length, fullFileOrSnapshotNeverBoth: true,
      malformedSnapshotDoesNotReadFile: true, exactLanguageOrderPreserved: true, normalNativeExit: true,
      delayedControlledDocumentLoaded: true, nativeNavigationErrorRejectedAndRecovered: true }));
  } catch(error){failure=error;throw error;}finally {
    await cleanupNativeFixture({root,prefix:"maskpilot-renderer-snapshot-",failure,operations:[
      ()=>writeFile(artifactPath("tests", `mp-078-i38-snapshot-observations-${process.pid}.json`),JSON.stringify(observations,null,2)),
      ()=>api?.stop(),()=>new Promise(done=>server.close(done))
    ]});
  }
});
