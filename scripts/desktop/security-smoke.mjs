import { artifactDirectory } from "../artifacts/paths.mjs";
import "../artifacts/environment.mjs";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runBoundedNativeCommand } from "../../tests/helpers/native-command.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const evidenceRoot = join(artifactDirectory("tests"), "desktop-security");
await mkdir(evidenceRoot, { recursive: true });
const root = await mkdtemp(join(evidenceRoot, "attempt-"));
const resultPath = join(root, "result.json");
const mainPath = join(root, "main.mjs");
const policyUrl = pathToFileURL(join(repoRoot, "apps/desktop/src/content-policy.js")).href;
await writeFile(mainPath, `import assert from 'node:assert/strict';
import {app,BrowserWindow} from 'electron';
import {createServer} from 'node:http';
import {writeFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {restrictDesktopContents} from ${JSON.stringify(policyUrl)};
let window,server,remoteRequests=0,apiRequests=0;
const remotePaths=[];
const result={validationType:'actual Electron content-boundary component; not formal Desktop user workflow'};
setTimeout(()=>{console.error('Electron content-boundary fixture exceeded its15s bound');app.exit(1);},15000).unref();
void main();
async function main(){
 try{
  await app.whenReady();
  server=createServer((request,response)=>{
   if(request.url==='/api-probe'){apiRequests++;response.setHeader('Access-Control-Allow-Origin','*');response.end('{}');return;}
   if(request.url.startsWith('/v1/')){response.setHeader('Access-Control-Allow-Origin','*');response.setHeader('Content-Type','application/json');response.end(JSON.stringify({profiles:[],fingerprints:[],proxies:[],items:[],runtimeSettings:[],browserStorage:[]}));return;}
   remoteRequests++;remotePaths.push(request.url);response.end('<!doctype html><title>Untrusted control</title>');
  });
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const origin='http://127.0.0.1:'+server.address().port;
  const documentPath=${JSON.stringify(join(repoRoot, "src/desktop-ui/artifact/index.html"))};
  const documentUrl=pathToFileURL(documentPath).href;
  window=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,webviewTag:false,
   preload:${JSON.stringify(join(repoRoot, "apps/desktop/src/electron-preload.cjs"))},
   additionalArguments:['--maskpilot-local-api='+encodeURIComponent(JSON.stringify({url:origin,token:'artificial-component-token'}))]}});
  restrictDesktopContents(window.webContents,documentUrl);
  const rendererErrors=[];
  window.webContents.on('console-message',details=>{if(details.level==='error')rendererErrors.push(details.message);});
  await window.loadFile(documentPath);
  const controls=await window.webContents.executeJavaScript(\`({trusted:location.href,bridge:window.maskPilotDesktop?.getConnection()?.token==='artificial-component-token',nodeAbsent:typeof require==='undefined'&&typeof process==='undefined',rendered:!!document.querySelector('[data-view-target="profiles"]'),styled:getComputedStyle(document.querySelector('.app')).display==='grid'})\`);
  assert.equal(controls.trusted,documentUrl);assert.ok(controls.bridge&&controls.nodeAbsent&&controls.rendered&&controls.styled);
  result.trustedRendererAndPreload=controls;
  const content=await window.webContents.executeJavaScript(\`(async()=>{
   window.inlineExecuted=false;window.evalExecuted=false;window.policyViolations=[];
   document.addEventListener('securitypolicyviolation',e=>window.policyViolations.push(e.effectiveDirective));
   const script=document.createElement('script');script.textContent='window.inlineExecuted=true';document.head.append(script);
   try{new Function('window.evalExecuted=true')()}catch{}
   const response=await fetch(\${JSON.stringify(origin+'/api-probe')});
   const remote=document.createElement('script');remote.src=\${JSON.stringify(origin+'/remote-script')};document.head.append(remote);
   const frame=document.createElement('iframe');frame.src=\${JSON.stringify(origin+'/remote-frame')};document.body.append(frame);
   const popup=window.open(\${JSON.stringify(origin+'/popup')},'_blank');
   await new Promise(resolve=>setTimeout(resolve,100));
   frame.remove();remote.remove();script.remove();
   return {inlineBlocked:!window.inlineExecuted,evalBlocked:!window.evalExecuted,apiAllowed:response.ok,popupDenied:popup===null,violations:window.policyViolations};
  })()\`);
  assert.ok(content.inlineBlocked&&content.evalBlocked&&content.apiAllowed&&content.popupDenied);
  assert.ok(content.violations.includes('script-src-elem')&&content.violations.includes('frame-src'));
  result.contentPolicy=content;
  const navigation=new Promise(resolve=>window.webContents.once('will-frame-navigate',event=>resolve(event.defaultPrevented)));
  await window.webContents.executeJavaScript('location.href='+JSON.stringify(origin+'/navigate'));
  assert.equal(await navigation,true);assert.equal(window.webContents.getURL(),documentUrl);
  result.remoteNavigationBlocked=true;
  await window.webContents.executeJavaScript("location.hash='profiles'");
  assert.equal(window.webContents.getURL(),documentUrl+'#profiles');result.trustedFragmentPreserved=true;
  assert.equal(remoteRequests,0);assert.equal(apiRequests,1);assert.equal(BrowserWindow.getAllWindows().length,1);
  result.noRemoteRequestsOrPopup=true;result.apiRequests=apiRequests;result.remotePaths=remotePaths;
  result.rendererErrors=rendererErrors;
  window.close();window=undefined;
  await new Promise(resolve=>server.close(resolve));server=undefined;
  await writeFile(${JSON.stringify(resultPath)},JSON.stringify(result,null,2));app.quit();
 }catch(error){
  console.error(error);window?.destroy();if(server)await new Promise(resolve=>server.close(resolve));
  await writeFile(${JSON.stringify(resultPath)},JSON.stringify({...result,error:error.message,remoteRequests,remotePaths},null,2));app.exit(1);
 }
}
`);

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
delete env.NODE_OPTIONS;
const electronRoot = join(repoRoot, "node_modules", "electron");
const binary = join(electronRoot, "dist", (await readFile(join(electronRoot, "path.txt"), "utf8")).trim());
let streams, failure;
try {
  streams = await runBoundedNativeCommand(binary, [mainPath, `--user-data-dir=${join(root, "user-data")}`], {
    cwd: repoRoot, env, timeout: 30000, maxBuffer: 4 * 1024 * 1024
  });
} catch (error) {
  failure = error;
  streams = { stdout: error.stdout ?? "", stderr: error.stderr ?? "" };
}
await writeFile(join(root, "process.log"), streams.stdout + streams.stderr);
await writeFile(join(root, "command-result.json"), JSON.stringify({ ...streams,
  exitCode: failure ? (typeof failure.code === "number" ? failure.code : null) : 0,
  errorCode: typeof failure?.code === "string" ? failure.code : null,
  signal: failure?.signal ?? null, killed: failure?.killed ?? false,
  outerTimeoutMs: 30000, maxBuffer: 4 * 1024 * 1024 }, null, 2));
if (failure) throw new Error(`Electron security component failed: ${root}`, { cause: failure });
const exitCode = 0;
const result = JSON.parse(await readFile(resultPath, "utf8"));
assert.equal(result.remoteNavigationBlocked, true);
assert.equal(result.noRemoteRequestsOrPopup, true);
console.log(JSON.stringify({ marker: "MASKPILOT_DESKTOP_SECURITY_OK", root, exitCode, validationType: result.validationType }));
