import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { mkdtemp,writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { register } from "tsx/esm/api";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage,navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeFixture,assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import { bindPrivateDebuggerFixture } from "./helpers/private-debugger-client.mjs";
register();
const {connectChromiumEndpoint,ChromiumCommandError,createChromiumReaderContext}=await import("../src/runtime-adapter/chromium-connection.ts");

test("owned renderer crash preserves protocol cause and allows normal Profile recovery",{timeout:120000},async()=>{
  const prefix="maskpilot-renderer-lifecycle-",root=await mkdtemp(join(tmpdir(),prefix));
  const id=`renderer-lifecycle-${process.pid}`,observations=[];let api,page,reader,releaseReaderAuth,failure,owned=false;
  const site=createServer((_q,r)=>{r.writeHead(200,{"content-type":"text/html"});r.end("<!doctype html><title>Controlled renderer lifecycle</title>");});
  const save=()=>writeFile(join(root,"observations.json"),JSON.stringify(observations,null,2));
  const command=async(path,method,body,status=200)=>{const r=await api.request(path,{method,body});assert.equal(r.status,status,JSON.stringify(r.body));return r;};
  const stop=async()=>{assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}}),id);owned=false;};
  try{
    await new Promise(done=>site.listen(0,"127.0.0.1",done));api=await startLocalApi(root);
    const listener=createServer();await new Promise(done=>listener.listen(0,"127.0.0.1",done));const port=listener.address().port;await new Promise(done=>listener.close(done));
    await command("/v1/profiles","POST",{profile:{id,name:"Renderer lifecycle",fingerprintId:id+"-fp",browserStorageId:id+"-storage",proxyId:id+"-proxy",runtimeSettingsId:id+"-settings"}},201);
    await command(`/v1/fingerprints/${id}-fp`,"PATCH",{fingerprint:{schema:{privacy:{doNotTrack:"enabled"}}}});
    const url=`http://127.0.0.1:${site.address().port}/`;
    await command(`/v1/runtime-settings/${id}-settings`,"PATCH",{runtimeSettings:{mode:"headless",startupUrl:url,launchArgs:{allowlist:["--remote-debugging-port=*"],extraArgs:[`--remote-debugging-port=${port}`]}}});
    owned=true;await command(`/v1/profiles/${id}/launch`,"POST",{},202);page=await connectChromiumPage(port);await navigateChromiumFixture(page,url);
    const version=await page.send("Browser.getVersion");if(process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR)assert.equal(/(?:Chrome|Chromium)\/(\d+)\./u.exec(version.product)?.[1],process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR);
    await page.evaluate("document.cookie='renderer-lifecycle=kept;Max-Age=3600;Path=/';localStorage.setItem('renderer-lifecycle','kept')");
    releaseReaderAuth=await bindPrivateDebuggerFixture(new URL(`http://127.0.0.1:${port}`));
    reader=await connectChromiumEndpoint(new URL(`http://127.0.0.1:${port}`),page.endpoint,"page");let crashEvents=0;reader.on("Inspector.targetCrashed",()=>crashEvents++);
    const pending=reader.send("Runtime.evaluate",{expression:"(globalThis.__maskpilotPending=true,new Promise(()=>{}))",awaitPromise:true,returnByValue:true}).then(value=>({value}),error=>({error}));
    // A different CDP connection cannot acknowledge this connection's queued evaluation.
    const started=await reader.send("Runtime.evaluate",{expression:"globalThis.__maskpilotPending===true",returnByValue:true});
    observations.push({stage:"pending-evaluation-ready",ready:started.result?.value});await save();
    assert.equal(started.result?.value,true);
    const induced=await page.send("Page.crash").then(()=>({unexpectedCompletion:true}),error=>({error:error.message}));
    const result=await pending;observations.push({version:version.product,induced,crashEvents,error:result.error&&{message:result.error.message,reason:result.error.reason,contextLoss:result.error.contextLoss}});await save();
    assert.ok(result.error instanceof ChromiumCommandError);assert.equal(result.error.contextLoss,"renderer-crashed");assert.equal(result.error.reason,"context-unavailable");assert.equal(crashEvents,1);
    await assert.rejects(reader.send("Page.getFrameTree"),error=>error.contextLoss==="renderer-crashed");
    const action=await api.request(`/v1/profiles/${id}/browser-control`,{method:"POST",body:{action:"pageState"}});observations.push({action});await save();assert.equal(action.status,503);
    assert.equal((await command(`/v1/profiles/${id}/runtime-status`,"GET")).body.status,"running");
    const unavailableReport=(await command(`/v1/profiles/${id}/diagnostics`,"POST",{},202)).body.report;
    const unavailableDnt=unavailableReport.rows.find(row=>row.kind==="observed"&&row.requirementId==="privacy.doNotTrack");
    observations.push({stage:"crashed-native-dnt-observation",row:unavailableDnt});await save();
    assert.equal(unavailableDnt.status,"unverified");assert.equal(unavailableDnt.actual,undefined);assert.match(unavailableDnt.message,/renderer crashed/iu);
    reader.close();reader=undefined;
    const late=await connectChromiumEndpoint(new URL(`http://127.0.0.1:${port}`),page.endpoint,"page");
    try{
      let error;try{await createChromiumReaderContext(late);}catch(value){error=value;}
      observations.push({stage:"fresh-reader-native-crash",error:error&&{message:error.message,reason:error.reason,contextLoss:error.contextLoss}});await save();
      assert.ok(error instanceof ChromiumCommandError);assert.equal(error.contextLoss,"renderer-crashed");assert.equal(error.reason,"context-unavailable");
    }finally{late.close();}
    page.close();page=undefined;await stop();releaseReaderAuth();releaseReaderAuth=undefined;
    owned=true;await command(`/v1/profiles/${id}/launch`,"POST",{},202);page=await connectChromiumPage(port);await navigateChromiumFixture(page,url);
    const recovered=await page.evaluate("({title:document.title,cookie:document.cookie,storage:localStorage.getItem('renderer-lifecycle')})");observations.push({recovered});await save();assert.equal(recovered.title,"Controlled renderer lifecycle");assert.match(recovered.cookie,/renderer-lifecycle=kept/u);assert.equal(recovered.storage,"kept");
    assert.equal(await page.evaluate("navigator.doNotTrack"),"1");
    const recoveredDnt=(await command(`/v1/profiles/${id}/diagnostics`,"POST",{},202)).body.report.rows.find(row=>row.kind==="observed"&&row.requirementId==="privacy.doNotTrack");
    assert.equal(recoveredDnt.status,"passed");assert.equal(recoveredDnt.actual,"1");observations.push({stage:"recovered-native-dnt-observation",row:recoveredDnt});await save();
    assert.equal((await command(`/v1/profiles/${id}/browser-control`,"POST",{action:"pageState"})).status,200);page.close();page=undefined;await stop();
    console.log(JSON.stringify({validationType:"real product-path",entry:"Local API Profile/native renderer fault/normal Stop/relaunch",kernel:version.product,pendingReadinessAcknowledgedOnSameConnection:true,pendingAndFutureRequestsKeepCrashCause:true,freshReaderKeepsNativeCrashCause:true,browserSurvives:true,pageStateUnavailableThenRecovered:true,persistentState:true,faultSupport:"Page.crash is controlled negative evidence, not a normal user close flow",formalDesktopProven:false}));
  }catch(error){failure=error;throw error;}finally{
    await cleanupNativeFixture({root,prefix,failure,operations:[()=>save(),()=>reader?.close(),()=>page?.close(),()=>releaseReaderAuth?.(),async()=>{if(owned)await stop();},()=>api?.stop(),async()=>{if(site.listening)await new Promise(done=>site.close(done));}]});
  }
});
