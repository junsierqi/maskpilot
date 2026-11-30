import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { cleanupNativeFixture, assertProfileStopAcknowledged, cleanupNativeApiFixture } from "./helpers/native-fixture-cleanup.mjs";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, connectChromiumWebSocket } from "./helpers/chromium-cdp.mjs";

function pdfDocument() {
  const objects = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R >>", "<< /Length 0 >>\nstream\n\nendstream"];
  let result = "%PDF-1.4\n"; const offsets = [0];
  for (const [index, object] of objects.entries()) { offsets.push(Buffer.byteLength(result)); result += `${index + 1} 0 obj\n${object}\nendobj\n`; }
  const xref = Buffer.byteLength(result);
  result += `xref\n0 5\n0000000000 65535 f \n${offsets.slice(1).map(offset => `${String(offset).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return result;
}

function pluginProbe() {
  const plugins = navigator.plugins, mimes = navigator.mimeTypes;
  let pluginsError, pdfError;
  try { Object.getOwnPropertyDescriptor(Navigator.prototype, "plugins").get.call({}); } catch (error) { pluginsError = error.name; }
  try { Object.getOwnPropertyDescriptor(Navigator.prototype, "pdfViewerEnabled").get.call({}); } catch (error) { pdfError = error.name; }
  return { plugins: plugins.length, mimes: mimes.length, pdf: navigator.pdfViewerEnabled,
    sameObjects: plugins === navigator.plugins && mimes === navigator.mimeTypes,
    brands: [Object.prototype.toString.call(plugins), Object.prototype.toString.call(mimes)], pluginsError, pdfError,
    indexedNamed: [...plugins].every(plugin => plugins.item([...plugins].indexOf(plugin)) === plugin && plugins.namedItem(plugin.name) === plugin && plugins[plugin.name] === plugin),
    nativeLinks: [...mimes].every(mime => mime.enabledPlugin === plugins[0] && plugins[0].namedItem(mime.type)?.type === mime.type && mimes.namedItem(mime.type) === mime),
    misses: plugins.item(9999) === null && plugins.namedItem("missing-maskpilot-plugin") === null && mimes.item(9999) === null,
    nativeBindings: Object.getOwnPropertyDescriptor(Navigator.prototype, "plugins").get.toString().includes("[native code]") };
}

test("Profile plugin and PDF policies share native capability without persisting the launch override", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-pdf-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-pdf-product-"));
  const server = createServer((request, response) => {
    if (request.url.startsWith("/document.pdf")) { response.writeHead(200, { "Content-Type": "application/pdf" }); response.end(pdfDocument()); }
    else { response.writeHead(200, { "Content-Type": "text/html" }); response.end("<!doctype html><title>Native PDF policy</title>"); }
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const profiles = [{ id: "profile-1", fp: "fingerprint-1", settings: "runtime-settings-1" },
    { id: "pdf-independent", fp: "pdf-independent-fp", settings: "pdf-independent-settings" }];
  let api, failure, navigationCount=0; const running = new Set(), connections = new Map();
  async function configure(profile, plugins, pdfViewer) {
    const result = await api.request(`/v1/fingerprints/${profile.fp}`, { method: "PATCH", body: { fingerprint: { schema: { media: { plugins, pdfViewer, speechVoices: "empty" } } } } });
    assert.equal(result.status, 200); assert.equal(result.body.fingerprint.schema.media.plugins, plugins); assert.equal(result.body.fingerprint.schema.media.pdfViewer, pdfViewer);
    profile.plugins = plugins; profile.pdfViewer = pdfViewer;
  }
  async function launch(profile) {
    // Own a pending launch before its response can be lost.
    running.add(profile.id);
    const result = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    if (result.body.profile?.status === "running") running.add(profile.id);
    assert.equal(result.status, 202, JSON.stringify(result.body));
    const cdp = await connectChromiumPage(profile.port); connections.set(profile.id, cdp); profile.speechObserved = false;
    await cdp.send("Browser.setDownloadBehavior", { behavior: "deny" });
    await cdp.send("Page.navigate", { url: origin });
    for (let i = 0; i < 50 && !(await cdp.evaluate('document.title === "Native PDF policy"')); i++) await new Promise(done => setTimeout(done, 50));
    assert.equal(await cdp.evaluate("document.title"), "Native PDF policy");
    await observeSpeech(profile);
    const report = await api.request(`/v1/profiles/${profile.id}/diagnostics`, { method: "POST", body: {} });
    assert.equal(report.status, 202);
    const effective = profile.plugins === "hidden" || profile.pdfViewer === "hidden" ? "hidden" : "real";
    for (const id of ["media.plugins", "media.pdfViewer"]) assert.equal(report.body.report.rows.find(row => row.kind === "planned" && row.requirementId === id)?.expected, effective);
    return cdp;
  }
  async function stop(profile) {
    connections.get(profile.id)?.close(); connections.delete(profile.id);
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} }),profile.id); running.delete(profile.id);
  }
  async function observe(profile, hidden) {
    const cdp = connections.get(profile.id);
    const observed = await cdp.send("Runtime.evaluate", { expression: `(async()=>{
      const probe=${pluginProbe.toString()};const frame=document.createElement('iframe');const loaded=new Promise(done=>frame.onload=done);frame.src='/frame';document.body.append(frame);
      const popup=window.open('about:blank','_blank');if(!popup)throw Error('Native popup unavailable');
      try {await loaded;return [probe(),frame.contentWindow.eval('('+probe.toString()+')()'),popup.eval('('+probe.toString()+')()')];}finally{popup.close();frame.remove();}
    })()`, awaitPromise: true, returnByValue: true, userGesture: true });
    assert.equal(observed.exceptionDetails, undefined, JSON.stringify(observed.exceptionDetails));
    for (const value of observed.result.value) {
      assert.equal(value.plugins, hidden ? 0 : 5); assert.equal(value.mimes, hidden ? 0 : 2); assert.equal(value.pdf, !hidden);
      assert.deepEqual(value.brands, ["[object PluginArray]", "[object MimeTypeArray]"]);
      assert.equal(value.pluginsError, "TypeError"); assert.equal(value.pdfError, "TypeError");
      for (const key of ["sameObjects", "indexedNamed", "nativeLinks", "misses", "nativeBindings"]) assert.equal(value[key], true, key);
    }
    await observeSpeech(profile);
    return cdp;
  }
  async function observeSpeech(profile) {
    const speech = await connections.get(profile.id).evaluate(`(async () => {
      let events = 0; const synthesis = speechSynthesis, listener = () => events++;
      synthesis.addEventListener("voiceschanged", listener);
      try {
        synthesis.getVoices(); const deadline = Date.now() + 4000;
        while (${!profile.speechObserved} && !events && Date.now() < deadline) await new Promise(done => setTimeout(done, 50));
        return { events, count: synthesis.getVoices().length };
      } finally { synthesis.removeEventListener("voiceschanged", listener); }
    })()`);
    if (!profile.speechObserved) assert.ok(speech.events > 0, "Combined media policy requires an actual native catalog callback");
    assert.equal(speech.count, 0, "PDF mapping must retain independent speech policy"); profile.speechObserved = true;
  }
  async function pdfNavigation(profile, hidden) {
    const cdp = connections.get(profile.id);
    const version = await (await fetch(`http://127.0.0.1:${profile.port}/json/version`)).json();
    const browser = await connectChromiumWebSocket(version.webSocketDebuggerUrl), downloads = [], progress = [];
    browser.on("Browser.downloadWillBegin", event => downloads.push(event));
    browser.on("Browser.downloadProgress", event => progress.push(event));
    const contexts=new Map();
    const unsubscribe=cdp.on("Runtime.executionContextCreated",event=>{if(event.context.auxData?.isDefault)contexts.set(event.context.auxData.frameId,event.context.id);});
    let viewerSession;
    try {
      await cdp.send("Runtime.enable");
      await browser.send("Browser.setDownloadBehavior", { behavior: "deny", eventsEnabled: true });
      const url = `${origin}/document.pdf?hidden=${hidden}`;
      const navigation = await cdp.send("Page.navigate", { url });
      let tree, targets, viewerState, viewer = false;
      const probe="(()=>{const v=document.querySelector('pdf-viewer');return {url:location.href,loaded:v?.loadState_,progress:v?.loadProgress_,originalUrl:v?.originalUrl,error:v?.showErrorDialog}})()";
      const frames=tree=>[tree.frame,...(tree.childFrames??[]).flatMap(frames)];
      for (let i = 0; i < 60; i++) {
        tree = await cdp.send("Page.getFrameTree");
        targets=(await browser.send("Target.getTargets")).targetInfos;
        const main=targets.find(target=>target.targetId===tree.frameTree.frame.id);
        const legacy=targets.filter(target=>target.type==="webview"&&target.browserContextId===main?.browserContextId&&target.url.startsWith("chrome-extension://"));
        assert.ok(legacy.length<=1,"Native PDF webview binding must be unambiguous");
        const child=targets.find(target=>target.type==="iframe"&&target.parentId===tree.frameTree.frame.id&&target.url.startsWith("chrome-extension://"))??legacy[0];
        if(child){
          viewerSession??=(await browser.send("Target.attachToTarget",{targetId:child.targetId,flatten:true})).sessionId;
          viewerState=await browser.evaluate(probe,viewerSession);
        }else{
          const frame=frames(tree.frameTree).find(frame=>frame.url.startsWith("chrome-extension://"));
          const contextId=frame&&contexts.get(frame.id);
          if(contextId){const evaluated=await cdp.send("Runtime.evaluate",{expression:probe,contextId,returnByValue:true});
            assert.equal(evaluated.exceptionDetails,undefined);viewerState=evaluated.result.value;}
        }
        viewer=viewerState?.loaded==="success"&&viewerState.progress===100&&viewerState.originalUrl===url;
        if (viewer || (hidden && downloads.length && progress.some(event => event.state === "canceled"))) break;
        await new Promise(done => setTimeout(done, 100));
      }
      const evidence={profileId:profile.id,hidden,url,navigation,tree,targets,viewerState,viewer,downloads,progress};
      const number=++navigationCount;
      await writeFile(join(root,`pdf-navigation-${number}.json`),JSON.stringify(evidence,null,2));
      const screenshot=await cdp.send("Page.captureScreenshot");await writeFile(join(root,`pdf-navigation-${number}.png`),Buffer.from(screenshot.data,"base64"));
      assert.equal(viewer, !hidden, JSON.stringify(evidence));
      if (hidden) {
        assert.equal(downloads.length, 1, "Hidden capability must trigger an actual native download event");
        assert.equal(downloads[0].url, url);
        assert.ok(progress.some(event => event.guid === downloads[0].guid && event.state === "canceled"), "Deny policy must cancel the native download");
      } else assert.equal(downloads.length, 0);
      console.log(JSON.stringify({ validationType: "real product-path", pdfHidden: hidden, nativeInlineViewer: viewer, viewerState, navigation, downloads, progress }));
    } finally { unsubscribe();if(viewerSession)await browser.send("Target.detachFromTarget",{sessionId:viewerSession}).catch(()=>{});browser.close(); }
  }
  try {
    api = await startLocalApi(root, { ipc: true });
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: { id: profiles[1].id, name: "Independent PDF", fingerprintId: profiles[1].fp,
      browserStorageId: "pdf-storage", proxyId: "pdf-proxy", runtimeSettingsId: profiles[1].settings } } })).status, 201);
    for (const profile of profiles) {
      const portServer = createServer(); await new Promise(done => portServer.listen(0, "127.0.0.1", done)); profile.port = portServer.address().port; await new Promise(done => portServer.close(done));
      assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: { mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${profile.port}`] } } } })).status, 200);
      await configure(profile, "real", "real");
    }
    await launch(profiles[0]); await observe(profiles[0], false); await pdfNavigation(profiles[0], false); await stop(profiles[0]);
    await launch(profiles[1]); await observe(profiles[1], false);
    for (const [plugins, pdf] of [["hidden", "real"], ["real", "hidden"], ["hidden", "hidden"]]) {
      await configure(profiles[0], plugins, pdf); await launch(profiles[0]); await observe(profiles[0], true); await pdfNavigation(profiles[0], true);
      await observe(profiles[1], false); await stop(profiles[0]);
    }
    await configure(profiles[0], "real", "real"); await launch(profiles[0]); await observe(profiles[0], false);
    await configure(profiles[0], "hidden", "hidden"); await observe(profiles[0], false);
    const before = (await api.request("/v1/fingerprints")).body.fingerprints.find(value => value.id === profiles[0].fp);
    for (const media of [{ plugins: "invalid" }, { pdfViewer: false }, { pdfViewer: "HIDDEN" }]) {
      assert.equal((await api.request(`/v1/fingerprints/${profiles[0].fp}`, { method: "PATCH", body: { fingerprint: { schema: { media } } } })).status, 400);
      assert.deepEqual((await api.request("/v1/fingerprints")).body.fingerprints.find(value => value.id === profiles[0].fp), before);
    }
    await stop(profiles[0]); await stop(profiles[1]); await api.stop(); api = await startLocalApi(root, { ipc: true });
    await launch(profiles[0]); await observe(profiles[0], true); await stop(profiles[0]);
    await configure(profiles[0], "real", "real"); await launch(profiles[0]); await observe(profiles[0], false); await stop(profiles[0]);
    async function preferenceFiles(directory) {
      for (const entry of await readdir(directory, { withFileTypes: true })) {
        const file = join(directory, entry.name);
        if (entry.isDirectory()) await preferenceFiles(file);
        else if (entry.name === "Preferences") assert.notEqual(JSON.parse(await readFile(file, "utf8")).plugins?.always_open_pdf_externally, true, "Launch override must not persist as a user preference");
      }
    }
    await preferenceFiles(root);
  } catch(error){failure=error;throw error;}finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-pdf-product-",api,failure,before:[
      ...[...connections.values()].map(connection=>()=>connection.close()),
      ...[...running].map(id=>async()=>assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}}),id))
    ],after:[()=>new Promise(done=>server.close(done))]});
  }
});


test("native PDF parser applies only exact hidden policy and retains durable user preferences", { timeout: 150000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-pdf-parser-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-pdf-parser-"));
  let api;
  let fixtureFailure;
  try {
    api = await startLocalApi(root, { ipc: true });
    const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import assert from "node:assert/strict";import {readFile,writeFile,mkdir} from "node:fs/promises";import {join} from "node:path";
      import {createServer} from "node:http";import {createFingerprint} from "./src/fingerprint-core/index.ts";
      import {createExecutionPlan} from "./src/browser-bridge/index.ts";import {createChromiumProcessRuntimeAdapter} from "./tests/helpers/native-runtime-adapter.mjs";
      import {releaseNativeResources} from "./tests/helpers/native-fixture-cleanup.mjs";

      import {connectChromiumPage} from "./tests/helpers/chromium-cdp.mjs";
      const root=process.env.MASKPILOT_PDF_PARSER_ROOT;
      const adapter=createChromiumProcessRuntimeAdapter({defaultExecutablePath:process.env.MASKPILOT_PDF_PARSER_EXECUTABLE,defaultUserDataRoot:root});
      const base=createExecutionPlan({profileId:"parser",fingerprint:createFingerprint({id:"parser-fp",name:"Parser"}),runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const cases=[undefined,null,[],{},{pdfViewer:"real"},{pdfViewer:"HIDDEN"},{pdfViewer:true},{pdfViewer:[]},{pdfViewer:"hidden"}];
      for(let index=0;index<cases.length+2;index++) {
        const listener=createServer();await new Promise(done=>listener.listen(0,"127.0.0.1",done));const port=listener.address().port;await new Promise(done=>listener.close(done));
        const id="pdf-parser-"+index,path=join(root,id+".json"),data=join(root,id),preferences=join(data,"Default","Preferences");
        const userDisabled=index>=cases.length;
        if(userDisabled){await mkdir(join(data,"Default"),{recursive:true});await writeFile(preferences,JSON.stringify({plugins:{always_open_pdf_externally:true}}));}
        await writeFile(path,JSON.stringify({schemaVersion:1,profileId:id,fingerprint:{media: index<cases.length?cases[index]:{pdfViewer:index===cases.length?"real":"hidden"}}}));
        let session,connection,parserFailure;
        try {
          session=await adapter.launch({sessionId:id,adapterKind:"chromium",plan:{...base,id,profileId:id},runtimeConfigPath:path,userDataDir:data,launchArgs:["--remote-debugging-port="+port],requestedAt:new Date()});assert.equal(session.status,"running");
          connection=await connectChromiumPage(port);const actual=await connection.evaluate("({pdf:navigator.pdfViewerEnabled,plugins:navigator.plugins.length,mimes:navigator.mimeTypes.length})");
          const hidden=index===cases.length-1||userDisabled;assert.deepEqual(actual,{pdf:!hidden,plugins:hidden?0:5,mimes:hidden?0:2});
        } catch(error){parserFailure=error;throw error;} finally {await releaseNativeResources({failure:parserFailure,operations:[()=>connection?.close(),()=>session?adapter.shutdown(session.id):undefined]});}
        const persisted=JSON.parse(await readFile(preferences,"utf8"));assert.equal(persisted.plugins?.always_open_pdf_externally===true,userDisabled,"Native launch must preserve user preference while default real respects it");
      }
      console.log(JSON.stringify({validationType:"real product-path",entry:"Runtime Adapter native parser",provesLocalApiWorkflow:false,nativeInputs:cases.length,userPreferenceCases:2,onlyExactHiddenApplies:true,userPreferencePreserved:true}));
    `], {env:{...process.env,MASKPILOT_PDF_PARSER_ROOT:root,MASKPILOT_PDF_PARSER_EXECUTABLE:api.connection.productExecutablePath},encoding:"utf8",windowsHide:true,timeout:140000});
    assert.match(output, /"onlyExactHiddenApplies":true/);console.log(output.trim());
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-pdf-parser-",api,failure:fixtureFailure,before:[

    ],after:[]});
  }
});
