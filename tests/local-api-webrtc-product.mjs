import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { startStunObserver } from "./helpers/stun-observer.mjs";
import { cleanupNativeFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";

async function freePort() {
  const server = createNetServer();
  await new Promise(complete => server.listen(0, "127.0.0.1", complete));
  const port = server.address().port;
  await new Promise(complete => server.close(complete));
  return port;
}

test("Profile WebRTC block prevents native connections and controlled STUN traffic", { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-webrtc-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir()));
  assert.ok(basename(root).startsWith("maskpilot-webrtc-product-"));
  let endpoint;
  let bindingRequests = 0;
  const http = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html" });
    response.end("<!doctype html><title>Controlled native WebRTC observation</title>");
  });
  await new Promise(complete => http.listen(0, "127.0.0.1", complete));
  const profiles = [
    { id: "profile-1", fingerprint: "fingerprint-1", settings: "runtime-settings-1", policy: "default" },
    { id: "blocked", fingerprint: "blocked-fp", settings: "blocked-settings", policy: "block" }
  ];
  let api, failure;
  const running = new Set(), connections = new Map();
  async function launch(profile) {
    // Own a pending launch before its response can be lost.
    running.add(profile.id);
    const response = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    if (response.body.profile?.status === "running") running.add(profile.id);
    assert.equal(response.status, 202, JSON.stringify(response.body));
    connections.set(profile.id, await connectChromiumPage(profile.port));
    await connections.get(profile.id).send("Page.navigate", { url: `http://127.0.0.1:${http.address().port}/` });
    for (let attempt = 0; attempt < 30; attempt++) {
      if (await connections.get(profile.id).evaluate("document.title === 'Controlled native WebRTC observation'")) return;
      await new Promise(complete => setTimeout(complete, 50));
    }
    assert.fail("Controlled WebRTC page did not load.");
  }
  async function stop(profile) {
    connections.get(profile.id)?.close(); connections.delete(profile.id);
    const response = await api.request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} });
    assertProfileStopAcknowledged(response,profile.id); running.delete(profile.id);
  }
  async function observe(profile, blocked) {
    endpoint.assertHealthy?.();
    const before = bindingRequests;
    const expression = `(${observeContexts.toString()})(${JSON.stringify(endpoint.url)},${JSON.stringify(observeRtc.toString())})`;
    const response = await connections.get(profile.id).send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    assert.equal(response.exceptionDetails, undefined, JSON.stringify(response.exceptionDetails));
    const contexts = response.result.value;
    for (const name of ["page", "iframe", "popup"]) {
      assert.ok(contexts[name].nativeConstructor, name);
      assert.equal(contexts[name].invalidArgument, "TypeError", name);
      assert.equal(contexts[name].standard, blocked ? "NotSupportedError" : "created", name);
      if (contexts[name].legacy !== "absent") assert.equal(contexts[name].legacy, blocked ? "NotSupportedError" : "created", name);
      assert.equal(contexts[name].malformedConfiguration, blocked ? "NotSupportedError" : "SyntaxError", name);
    }
    await new Promise(complete => setTimeout(complete, 200));
    endpoint.assertHealthy?.();
    if (blocked) assert.equal(bindingRequests, before, "Blocked native construction must not contact the controlled STUN endpoint");
    else assert.ok(bindingRequests > before, "Default native connection must actually contact the controlled STUN endpoint");
    return contexts;
  }
  try {
    endpoint=await startStunObserver(()=>bindingRequests++);
    api = await startLocalApi(root);
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: "blocked", name: "Blocked WebRTC", fingerprintId: "blocked-fp", browserStorageId: "blocked-storage", proxyId: "blocked-proxy", runtimeSettingsId: "blocked-settings"
    } } })).status, 201);
    for (const profile of profiles) {
      profile.port = await freePort();
      assert.equal((await api.request(`/v1/fingerprints/${profile.fingerprint}`, { method: "PATCH", body: { fingerprint: { schema: { network: { webRtc: profile.policy } } } } })).status, 200);
      assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: {
        mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${profile.port}`] }
      } } })).status, 200);
      await launch(profile);
    }
    assert.equal((await api.request("/v1/fingerprints/blocked-fp", { method: "PATCH", body: { fingerprint: { schema: { network: { webRtc: "invalid-policy" } } } } })).status, 400);
    await observe(profiles[0], false);
    await observe(profiles[1], true);
    assert.equal((await api.request("/v1/fingerprints/blocked-fp", { method: "PATCH", body: { fingerprint: { schema: { network: { webRtc: "default" } } } } })).status, 200);
    await observe(profiles[1], true); // Running configuration remains immutable until relaunch.
    await stop(profiles[1]); await launch(profiles[1]); await observe(profiles[1], false);
    await stop(profiles[1]);
    assert.equal((await api.request("/v1/fingerprints/blocked-fp", { method: "PATCH", body: { fingerprint: { schema: { network: { webRtc: "block" } } } } })).status, 200);
    await observe(profiles[0], false);
    await stop(profiles[0]);
    await api.stop(); api = await startLocalApi(root);
    await launch(profiles[1]); await observe(profiles[1], true); await stop(profiles[1]);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API owned Chromium", contexts: ["page", "iframe", "popup"],
      nativeConstructorsPreserved: true, defaultStunRequestsObserved: bindingRequests, blockedStunRequests: 0,
      profileIsolation: true, runningConfigurationImmutable: true, returnToDefault: true, persistedBlockRelaunch: true,
      relayDnsTlsQuicProven: false }));
  } catch(error){failure=error;throw error;}finally {
    await cleanupNativeFixture({root,prefix:"maskpilot-webrtc-product-",failure,operations:[
      ...[...connections.values()].map(connection=>()=>connection.close()),
      ...[...running].map(id=>async()=>assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}}),id)),
      ()=>api?.stop(),()=>endpoint?.stop(),()=>new Promise(done=>http.close(done))
    ]});
  }
});

async function observeContexts(stunUrl, source) {
  const popup = window.open("about:blank", "_blank");
  if (!popup) throw new Error("Controlled popup was unavailable.");
  try {
    const result = { page: await eval(`(${source})`)(stunUrl) };
    const frame = document.createElement("iframe");
    try {
      const loaded = new Promise(complete => { frame.onload = complete; });
      frame.srcdoc = "<!doctype html><title>Native frame</title>"; document.body.append(frame); await loaded;
      result.iframe = await frame.contentWindow.eval(`(${source})`)(stunUrl);
    } finally { frame.remove(); }
    result.popup = await popup.eval(`(${source})`)(stunUrl);
    return result;
  } finally { popup.close(); }
}

async function observeRtc(stunUrl) {
  const result = { nativeConstructor: Function.prototype.toString.call(RTCPeerConnection).includes("[native code]") };
  try { const pc = new RTCPeerConnection(12); pc.close(); result.invalidArgument = "created"; } catch (error) { result.invalidArgument = error.name; }
  try { const pc = new RTCPeerConnection({ iceServers: [{ urls: "invalid-scheme:example.test" }] }); pc.close(); result.malformedConfiguration = "created"; } catch (error) { result.malformedConfiguration = error.name; }
  let pc;
  try {
    pc = new RTCPeerConnection({ iceServers: [{ urls: stunUrl }] }); result.standard = "created";
    pc.createDataChannel("controlled-observation");
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise(complete => setTimeout(complete, 1000));
  } catch (error) { result.standard = error.name; } finally { pc?.close(); }
  if (typeof webkitRTCPeerConnection !== "function") result.legacy = "absent";
  else try { const legacy = new webkitRTCPeerConnection(); legacy.close(); result.legacy = "created"; } catch (error) { result.legacy = error.name; }
  return result;
}

test("native WebRTC parser activates blocking only for the exact supported policy", { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-webrtc-parser-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-webrtc-parser-"));
  let api;
  try {
    api = await startLocalApi(root);
    const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import assert from "node:assert/strict";
      import {writeFile} from "node:fs/promises";import {join} from "node:path";
      import {createServer} from "node:net";
      import {createFingerprint} from "./src/fingerprint-core/index.ts";import {createExecutionPlan} from "./src/browser-bridge/index.ts";
      import {createChromiumProcessRuntimeAdapter} from "./tests/helpers/native-runtime-adapter.mjs";import {connectChromiumPage} from "./tests/helpers/chromium-cdp.mjs";
      const root=process.env.MASKPILOT_PARSER_ROOT;
      const adapter=createChromiumProcessRuntimeAdapter({defaultExecutablePath:process.env.MASKPILOT_PARSER_EXECUTABLE,defaultUserDataRoot:root});
      const base=createExecutionPlan({profileId:"parser",fingerprint:createFingerprint({id:"fp",name:"Parser"}),runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const cases=[undefined,null,{}, {webRtc:true},{webRtc:"BLOCK"},{webRtc:"unknown"},{webRtc:"default"},{webRtc:"relay-only"},{webRtc:"block"}];
      for(let index=0;index<cases.length;index++) {
        const server=createServer();await new Promise(done=>server.listen(0,"127.0.0.1",done));const port=server.address().port;await new Promise(done=>server.close(done));
        const id="parser-"+index,path=join(root,id+".json");
        await writeFile(path,JSON.stringify({schemaVersion:1,profileId:id,fingerprint:{network:cases[index]}}));
        let session,connection;
        try {
          session=await adapter.launch({sessionId:id,adapterKind:"chromium",plan:{...base,id,profileId:id},runtimeConfigPath:path,launchArgs:["--remote-debugging-port="+port],requestedAt:new Date()});
          assert.equal(session.status,"running");connection=await connectChromiumPage(port);
          const observed=await connection.evaluate('(()=>{try{const pc=new RTCPeerConnection();pc.close();return "created";}catch(e){return e.name;}})()');
          assert.equal(observed,index===cases.length-1?"NotSupportedError":"created",String(index));
        } finally {connection?.close();if(session)await adapter.shutdown(session.id);}
      }
      console.log(JSON.stringify({validationType:"real product-path",entry:"Runtime Adapter native parser",provesLocalApiWorkflow:false,nativePolicyInputs:cases.length,onlyExactBlockApplied:true}));
    `], { env: { ...process.env, MASKPILOT_PARSER_ROOT: root, MASKPILOT_PARSER_EXECUTABLE: api.connection.productExecutablePath }, encoding: "utf8", windowsHide: true, timeout: 80000 });
    assert.match(output, /"onlyExactBlockApplied":true/u); console.log(output.trim());
  } finally {
    await api?.stop(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});
