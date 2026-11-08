import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, connectChromiumWebSocket } from "./helpers/chromium-cdp.mjs";

async function availablePort() {
  const server=createPortServer();await new Promise(done=>server.listen(0,"127.0.0.1",done));
  const port=server.address().port;await new Promise(done=>server.close(done));return port;
}
async function assertPortReleased(port) {
  const probe=createPortServer();
  await new Promise((done,reject)=>{probe.once("error",reject);probe.listen(port,"127.0.0.1",done);});
  await new Promise(done=>probe.close(done));
}
function ownedMainPids(root, executable) {
  if(process.platform==="win32") {
    const literal=value=>"'"+value.replaceAll("'","''")+"'";
    const source=`@(Get-CimInstance Win32_Process -Filter ${literal("name = '"+basename(executable).replaceAll("'","''")+"'")} | Where-Object { $_.CommandLine -and $_.CommandLine.Contains(${literal(root)}) -and $_.CommandLine.Contains('--maskpilot-profile-id=') -and -not $_.CommandLine.Contains('--type=') } | Select-Object -ExpandProperty ProcessId) | ConvertTo-Json -Compress`;
    const value=JSON.parse(execFileSync("powershell.exe",["-NoProfile","-Command",source],{encoding:"utf8",timeout:10000,windowsHide:true}).trim()||"[]");
    return (Array.isArray(value)?value:[value]).map(Number).filter(pid=>Number.isInteger(pid)&&pid>0);
  }
  return execFileSync("ps",["-eo","pid=,args="],{encoding:"utf8",timeout:10000}).split("\n").filter(line=>line.includes(root)&&line.includes("--maskpilot-profile-id=")&&!line.includes("--type=")).map(line=>Number(line.trim().split(/\s/u)[0])).filter(pid=>Number.isInteger(pid)&&pid>0);
}
async function fixture(prefix) {
  const root=await mkdtemp(join(tmpdir(),prefix));
  assert.equal(dirname(resolve(root)),resolve(tmpdir()));assert.ok(basename(root).startsWith(prefix));
  const requests=[];
  let faultPort, faultWork, fixtureFailure, nativeExitInjected=false;
  const server=createServer((request,response)=>{
    const path=new URL(request.url,"http://127.0.0.1").pathname;
    requests.push({path,cookie:request.headers.cookie??""});
    if(path === "/download") { response.writeHead(200,{"content-type":"application/octet-stream","content-disposition":'attachment; filename="startup.txt"'});response.end("controlled startup download");return; }
    if(path === "/close-runtime" && faultPort) {
      faultWork=(async()=>{
        const info=await fetch(`http://127.0.0.1:${faultPort}/json/version`,{signal:AbortSignal.timeout(2000)}).then(result=>result.json());
        const browser=await connectChromiumWebSocket(info.webSocketDebuggerUrl);
        try { nativeExitInjected=true;await browser.send("Browser.close"); }
        catch(error) { if(!/closed the diagnostic connection/u.test(error.message))throw error; }
        finally { browser.close(); }
        if(!response.destroyed){response.writeHead(200);response.end("Closed during startup transport fault");}
      })().catch(error=>{fixtureFailure=error;if(!response.destroyed)response.destroy();});
      return;
    }
    if(path==="/redirect"){response.writeHead(302,{location:"/ready"});response.end();return;}
    response.writeHead(200,{"content-type":"text/html"});response.end("<!doctype html><title>Startup ready</title><p id='startup-ready'>Ready</p>");
  });
  await new Promise(done=>server.listen(0,"127.0.0.1",done));
  const origin=`http://127.0.0.1:${server.address().port}`;
  let api;
  try { api=await startLocalApi(root); }
  catch(error) { await new Promise(done=>server.close(done));await rm(root,{recursive:true,force:true});throw error; }
  const ids=new Set(["profile-1"]), pages=[];
  return {root,origin,requests,ids,pages,get api(){return api;},
    armNativeExit(port){faultPort=port;},get nativeExitInjected(){return nativeExitInjected;},get fixtureFailure(){return fixtureFailure;},
    async restart(){await api.stop();api=await startLocalApi(root);},
    async close(){
      await faultWork;
      pages.forEach(page=>page.close());
      for(const id of ids)await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}}).catch(()=>{});
      // Forced termination is teardown only, never acceptance for Stop or window close.
      for(const pid of ownedMainPids(root,api.connection.productExecutablePath)) {
        if(process.platform==="win32")execFileSync("taskkill",["/PID",String(pid),"/T","/F"],{stdio:"pipe",windowsHide:true});
        else process.kill(pid,"SIGKILL");
      }
      await api.stop();await new Promise(done=>server.close(done));await rm(root,{recursive:true,force:true});
    }
  };
}
const post=(f,id,action,body={})=>f.api.request(`/v1/profiles/${id}/${action}`,{method:"POST",body});
const patch=(f,id,body)=>f.api.request(`/v1/profiles/${id}`,{method:"PATCH",body:{profile:body}});
const initialization=async(f,id="browser-storage-1")=>(await f.api.request(`/v1/browser-storage/${id}`)).body.browserStorage.initialization;
const evidence=async(f,id="profile-1")=>(await f.api.request(`/v1/profiles/${id}/diagnostics`)).body.reports;

test("configured startup sends initial Cookies on its first redirect request and preserves isolated native state across restart",{timeout:180000},async()=>{
  const f=await fixture("maskpilot-startup-native-");
  try{
    const port=await availablePort();
    assert.equal((await f.api.request("/v1/runtime-settings/runtime-settings-1",{method:"PATCH",body:{runtimeSettings:{mode:"headless",launchArgs:{extraArgs:[`--remote-debugging-port=${port}`]}}}})).status,200);
    assert.equal((await patch(f,"profile-1",{annotations:{notes:"Startup acceptance"},startupUrl:f.origin+"/redirect",initialCookies:[{name:"startup-initial",value:"controlled-first-request",url:f.origin,httpOnly:true,expires:Math.floor(Date.now()/1000)+86400}]})).status,200);
    const launch=await post(f,"profile-1","launch");assert.equal(launch.status,202,JSON.stringify(launch.body));
    assert.equal(f.requests.find(row=>row.path==="/redirect")?.cookie,"startup-initial=controlled-first-request");
    assert.equal(f.requests.find(row=>row.path==="/ready")?.cookie,"startup-initial=controlled-first-request");
    const page=await connectChromiumPage(port);f.pages.push(page);
    assert.equal(await page.evaluate("location.href"),f.origin+"/ready");assert.equal(await page.evaluate("document.cookie"),"");
    assert.equal((await initialization(f)).status,"applied");
    assert.ok((await evidence(f)).some(report=>report.rows.some(row=>row.kind==="operational"&&row.status==="passed"&&row.message?.includes("startup-navigation"))),"Diagnostics must retain actual startup execution evidence");
    const manual=await post(f,"profile-1","diagnostics");assert.equal(manual.status,202);
    assert.ok(manual.body.report.rows.some(row=>row.kind==="operational"&&row.message?.includes("startup-navigation")),"manual Diagnose must retain evidence of this session's actual startup");
    const pids=ownedMainPids(f.root,f.api.connection.productExecutablePath);assert.equal(pids.length,1);
    assert.equal((await patch(f,"profile-1",{annotations:{notes:"Running annotation"}})).status,200);
    assert.deepEqual(ownedMainPids(f.root,f.api.connection.productExecutablePath),pids);
    assert.equal((await patch(f,"profile-1",{startupUrl:f.origin+"/other"})).status,400);
    const other="startup-independent";f.ids.add(other);
    assert.equal((await f.api.request("/v1/profiles",{method:"POST",body:{profile:{id:other,name:other,fingerprintId:other+"-fp",proxyId:other+"-proxy",browserStorageId:other+"-bs",runtimeSettingsId:other+"-rs",startupUrl:f.origin+"/ready"}}})).status,201);
    assert.equal((await f.api.request(`/v1/runtime-settings/${other}-rs`,{method:"PATCH",body:{runtimeSettings:{mode:"headless"}}})).status,200);
    const beforeOther=f.requests.length;assert.equal((await post(f,other,"launch")).status,202);
    assert.equal(f.requests.slice(beforeOther).find(row=>row.path==="/ready")?.cookie,"");
    assert.equal((await post(f,other,"stop")).status,202);
    assert.equal((await f.api.request("/v1/browser-storage/browser-storage-1/clear",{method:"POST",body:{areas:["cookies"]}})).status,202);
    page.close();assert.equal((await post(f,"profile-1","stop")).status,202);await assertPortReleased(port);
    assert.deepEqual(ownedMainPids(f.root,f.api.connection.productExecutablePath),[]);
    await f.restart();
    const saved=(await f.api.request("/v1/profiles")).body.profiles.find(row=>row.id==="profile-1");assert.equal(saved.annotations.notes,"Running annotation");assert.equal(saved.startupUrl,f.origin+"/redirect");
    const beforeRestart=f.requests.length;assert.equal((await post(f,"profile-1","launch")).status,202);
    assert.equal(f.requests.slice(beforeRestart).find(row=>row.path==="/redirect")?.cookie,"","applied initialization must not replay after Clear/Stop/API restart");
    assert.equal((await post(f,"profile-1","stop")).status,202);
    assert.equal((await patch(f,"profile-1",{startupUrl:""})).status,200);
    const beforeDefault=f.requests.length;assert.equal((await post(f,"profile-1","launch")).status,202);
    const blank=await connectChromiumPage(port);f.pages.push(blank);assert.equal(await blank.evaluate("location.href"),"about:blank");assert.equal(f.requests.length,beforeDefault);
    assert.equal((await post(f,"profile-1","stop")).status,202);
    assert.equal((await patch(f,"profile-1",{startupUrl:f.origin+"/download"})).status,200);
    const beforeDownload=f.requests.length;assert.equal((await post(f,"profile-1","launch")).status,202);
    assert.equal(f.requests.slice(beforeDownload).find(row=>row.path==="/download")?.cookie,"");assert.equal(ownedMainPids(f.root,f.api.connection.productExecutablePath).length,1);
    const download=await post(f,"profile-1","browser-control",{action:"navigate",url:f.origin+"/download"});assert.equal(download.status,200,JSON.stringify(download.body));assert.equal(download.body.navigation.status,"download");
    assert.equal((await post(f,"profile-1","stop")).status,202);
    console.log(JSON.stringify({validationType:"real product-path",entry:"Local API/Profile/Bridge/owned Chromium",startupDownloadAndDirectDownload:true,firstRedirectCookieHeader:true,httpOnlyHidden:true,ownedStartupDiagnosticEvidence:true,runningAnnotationsRetainPid:true,activeStartupChangeRejected:true,independentProfile:true,normalApiRestartPreservesFields:true,clearDoesNotReplay:true,explicitStartupClearRestoresBlank:true,observationSupport:"native CDP reads only; navigation is the product startup path",formalDesktopProven:false}));
  }finally{await f.close();}
});

test("native error pages retain a live Profile while command loss and diagnostics failure keep initialization retryable",{timeout:180000},async()=>{
  const f=await fixture("maskpilot-startup-failure-");
  try{
    const port=await availablePort();let unavailable=await availablePort();
    while(unavailable===port)unavailable=await availablePort();
    assert.equal((await f.api.request("/v1/runtime-settings/runtime-settings-1",{method:"PATCH",body:{runtimeSettings:{mode:"headless",launchArgs:{extraArgs:[`--remote-debugging-port=${port}`]}}}})).status,200);
    assert.equal((await patch(f,"profile-1",{startupUrl:`http://127.0.0.1:${unavailable}/unavailable`,initialCookies:[{name:"retry-initial",value:"controlled-retry",url:f.origin,httpOnly:true}]})).status,200);
    assert.equal((await post(f,"profile-1","launch")).status,202);
    assert.equal((await f.api.request("/v1/profiles/profile-1/runtime-status")).body.status,"running");assert.equal((await initialization(f)).status,"applied");
    assert.equal(ownedMainPids(f.root,f.api.connection.productExecutablePath).length,1);
    assert.ok((await evidence(f)).some(report=>report.rows.some(row=>row.kind==="operational"&&row.status==="failed"&&row.message?.includes("native network-error page"))),"native error pages must be diagnostic failures without failing the browser launch");
    assert.equal((await post(f,"profile-1","stop")).status,202);
    assert.equal((await patch(f,"profile-1",{startupUrl:f.origin+"/close-runtime",initialCookies:[{name:"retry-initial",value:"controlled-command-retry",url:f.origin,httpOnly:true}]})).status,200);
    f.armNativeExit(port);
    assert.equal((await post(f,"profile-1","launch")).status,503);
    assert.equal(f.nativeExitInjected,true,"owned browser-level close is explicit command-loss fault setup, not user-window acceptance");assert.equal(f.fixtureFailure,undefined);
    assert.equal(f.requests.find(row=>row.path==="/close-runtime")?.cookie,"retry-initial=controlled-command-retry");
    assert.equal((await f.api.request("/v1/profiles/profile-1/runtime-status")).body.status,"failed");assert.equal((await initialization(f)).status,"pending");
    assert.deepEqual(ownedMainPids(f.root,f.api.connection.productExecutablePath),[]);await assertPortReleased(port);
    const logs=(await f.api.request("/v1/profiles/profile-1/launch-logs")).body.launchLogs;assert.ok(logs.some(row=>row.detail.startsWith("Configured startup navigation failed")));
    assert.ok((await evidence(f)).some(report=>report.rows.some(row=>row.kind==="operational"&&row.status==="failed"&&row.message?.includes("startup-navigation"))));
    assert.equal((await patch(f,"profile-1",{startupUrl:f.origin+"/ready"})).status,200);
    assert.equal((await post(f,"profile-1","launch")).status,202);assert.equal(f.requests.find(row=>row.path==="/ready")?.cookie,"retry-initial=controlled-command-retry");assert.equal((await initialization(f)).status,"applied");
    assert.equal((await post(f,"profile-1","stop")).status,202);
    assert.equal((await patch(f,"profile-1",{initialCookies:[{name:"retry-initial",value:"diagnostics-retry",url:f.origin,httpOnly:true}]})).status,200);
    const file=join(f.root,"persistence","diagnosticReports.json"),before=await readFile(file);await writeFile(file,"{controlled-diagnostic-fault");
    try{
      assert.equal((await post(f,"profile-1","launch")).status,503);assert.equal((await initialization(f)).status,"pending");
      assert.deepEqual(ownedMainPids(f.root,f.api.connection.productExecutablePath),[]);await assertPortReleased(port);
    }finally{await writeFile(file,before);}
    const beforeRetry=f.requests.length;assert.equal((await post(f,"profile-1","launch")).status,202);
    assert.equal(f.requests.slice(beforeRetry).find(row=>row.path==="/ready")?.cookie,"retry-initial=diagnostics-retry");assert.equal((await initialization(f)).status,"applied");
    assert.equal((await post(f,"profile-1","stop")).status,202);
    console.log(JSON.stringify({validationType:"real product-path",entry:"Local API/Profile/Bridge/owned Chromium",nativeNetworkErrorPageRetainsRunningBrowser:true,importAcknowledgedForLiveErrorPage:true,actualCommandLossFails:true,failedStartupDiagnosticEvidence:true,pendingInitializationRetained:true,nativeProcessAndPortReleased:true,correctedStartupRetries:true,diagnosticStorageFailureDoesNotAcknowledge:true,firstRetryRequestCookieHeader:true,forcedCleanupIsNotAcceptance:true,formalDesktopProven:false}));
  }finally{await f.close();}
});
