import { artifactPath } from "../scripts/artifacts/paths.mjs";
import { resolve } from "node:path";
import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import { createServer } from "node:http";
import test from "node:test";
import { register } from "tsx/esm/api";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeFixture, assertNativeProfileAbsent, assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";
register();
const {createFingerprint}=await import("../src/fingerprint-core/index.ts");
const {createExecutionPlan}=await import("../src/browser-bridge/index.ts");
const {createNativeParserRuntime}=await import("./helpers/native-parser-runtime.mjs");

test("owned native mobile parser rejects invalid groups atomically and transports actual model to documents, workers and negotiated headers",{timeout:600000},async()=>{
  const prefix="maskpilot-mobile-parser-",root=await mkdtemp(join(tmpdir(),prefix));
  const requests=[],observations=[],owned=new Map(),pages=new Set(); let api,adapter,failure,executable;
  const server=createServer((request,response)=>{
    requests.push({url:request.url,model:request.headers['sec-ch-ua-model']??null});
    response.writeHead(200,{'content-type':'text/html','accept-ch':'Sec-CH-UA-Model'});
    response.end('<!doctype html><link rel="icon" href="data:,"><title>Native mobile parser</title>');
  });
  const mobile={mode:"android",model:'Parser "Device" \\ model',orientation:"portrait",maxTouchPoints:5};
  const cases=[{mobile:undefined,valid:true,configured:false},
    ...[mobile,{...mobile,model:"A",maxTouchPoints:1},{...mobile,model:"A".repeat(128),maxTouchPoints:16}].map(mobile=>({mobile,valid:true,configured:true})),
    ...[null,[],false,{}, {...mobile,mode:"native"},{...mobile,extra:true},{...mobile,orientation:"landscape"},{...mobile,orientation:"north"},
      ...[""," ","A".repeat(129),"\n","\0","\u007f","\u4e2d",null,7].map(model=>({...mobile,model})),
      ...[0,17,1.5,"5",null].map(maxTouchPoints=>({...mobile,maxTouchPoints}))].map(mobile=>({mobile,valid:false,configured:false})),
    {mobile,display:null,valid:false,configured:false},{mobile,display:{width:10000001,height:10000001,deviceScaleFactor:1},valid:false,configured:false},{mobile,platform:"Windows",valid:false,configured:false}];
  async function release(id) {
    const profileId=owned.get(id); const session=await adapter.status(id);
    if(session){assert.equal(session.id,id);assert.equal(session.profileId,profileId);const stopped=await adapter.shutdown(id);assert.equal(stopped.id,id);assert.equal(stopped.profileId,profileId);assert.equal(stopped.status,"stopped");}
    await assertNativeProfileAbsent({profileId,executablePath:executable,userDataRoot:join(root,"profiles")});owned.delete(id);
  }
  try{
    await new Promise(done=>server.listen(0,"127.0.0.1",done));api=await startLocalApi(root,{ipc:true});executable=api.connection.productExecutablePath;
    adapter=createNativeParserRuntime({defaultExecutablePath:executable,defaultUserDataRoot:join(root,"profiles")});
    let baseline;
    for(const [index,entry] of cases.entries()){
      const profileId=`mobile-parser-${basename(root)}-${index}`,id=`${profileId}-session`,config=join(root,`native-${index}.json`);
      const plan=createExecutionPlan({profileId,fingerprint:createFingerprint({id:`${profileId}-fp`,name:"Native mobile parser"}),runtimeSettings:{id:`${profileId}-rs`,target:"chromium",headless:true}});
      const fingerprint={userAgent:"Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36",clientHints:{platform:entry.platform??"Android",mobile:true},hardware:{platform:"Linux armv8l"},display:entry.display===undefined?{width:390,height:844,deviceScaleFactor:2.625}:entry.display,...(entry.mobile===undefined?{}:{mobile:entry.mobile})};
      await writeFile(config,JSON.stringify({schemaVersion:1,profileId,fingerprint}),{flag:"wx"});
      observations.push({index,input:entry,phase:"launch-attempt"});await writeFile(join(root,"observations.json"),JSON.stringify(observations,null,2));owned.set(id,profileId);
      const session=await adapter.launch({sessionId:id,adapterKind:"chromium",plan,runtimeConfigPath:config,startupUrl:"about:blank",requestedAt:new Date()});assert.equal(session.status,"running");
      const page=await connectChromiumPage(new URL(session.cdpEndpoint).port);pages.add(page);
      const engine=await page.send("Browser.getVersion");if(process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR)assert.equal(engine.product.match(/\/(\d+)\./u)[1],process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR);
      const capabilities=await page.send("Browser.getMaskPilotCapabilities"),receipt=await page.send("Browser.getMaskPilotMobileState");
      assert.ok(capabilities.contracts.includes("android-mobile/v3"));
      const initialNativeModel=await page.send("Page.getMaskPilotMobileModel");
      assert.equal(typeof initialNativeModel.model,"string");
      await navigateChromiumFixture(page,`http://127.0.0.1:${server.address().port}/first-${index}`);
      const value=await page.evaluate(`(async()=>{const documentModel=(await navigator.userAgentData.getHighEntropyValues(['model'])).model;const source="navigator.userAgentData.getHighEntropyValues(['model']).then(v=>postMessage({model:v.model})).catch(e=>postMessage({error:e.name}))";const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));const worker=new Worker(url);let timer;try{const workerModel=await new Promise((resolve,reject)=>{timer=setTimeout(()=>reject(Error('Native worker model unavailable')),3000);worker.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data.model);worker.onerror=()=>reject(Error('Native worker failed'))});await fetch('/negotiated-${index}');return{documentModel,workerModel}}finally{clearTimeout(timer);worker.terminate();URL.revokeObjectURL(url)}})()`);
      const headers=requests.filter(row=>row.url===`/negotiated-${index}`);Object.assign(observations.at(-1),{phase:"observed",engine:engine.product,receipt,initialNativeModel,value,headers});await writeFile(join(root,"observations.json"),JSON.stringify(observations,null,2));
      assert.deepEqual(receipt,{valid:entry.valid,configured:entry.configured});if(index===0)baseline=value.documentModel;
      const expected=entry.configured?entry.mobile.model:baseline;assert.equal(value.documentModel,expected);assert.equal(value.workerModel,expected);assert.equal(initialNativeModel.model,expected);
      assert.equal(headers.length,1);assert.equal(headers[0].model,JSON.stringify(expected));if(entry.configured)assert.notEqual(value.documentModel,baseline);
      page.close();pages.delete(page);await release(id);
    }
    console.log(JSON.stringify({validationType:"fixture-only actual owned native parser",entry:"verified owned native/raw bounded parser configuration -> actual document/worker/negotiated headers -> confirmed zero-exit shutdown",productProfileAdmissionProven:false,cases:cases.length,nativeViewportOrFormalDesktopProven:false}));
  }catch(error){failure=error;throw error;}
  finally{await cleanupNativeFixture({root,prefix,failure,operations:[
    async()=>{await mkdir(resolve(artifactDirectory("tests"), "mp-078-fingerprint/android-native-parser"),{recursive:true});await writeFile(artifactPath("tests", `mp-078-fingerprint/android-native-parser/parser-${process.pid}.json`),JSON.stringify(observations,null,2));},
    ...[...pages].map(page=>()=>page.close()),...[...owned.keys()].map(id=>()=>release(id)),()=>api?.shutdown(),()=>assertNativeFixtureRootAbsent(root),()=>api?.stop(),
    ()=>new Promise((done,reject)=>{server.closeAllConnections();server.close(error=>error&&error.code!=="ERR_SERVER_NOT_RUNNING"?reject(error):done());})
  ]});}
});
