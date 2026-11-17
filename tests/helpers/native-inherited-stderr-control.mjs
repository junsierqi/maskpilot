import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {trackChromiumNativeShutdown,waitForChromiumNativeShutdownResult} from '../../src/runtime-adapter/chromium-native-lifecycle.ts';
const code=`const {spawn}=require('node:child_process');const child=spawn(process.execPath,['-e','setTimeout(()=>{},4000)'],{detached:true,windowsHide:true,stdio:['ignore','ignore',process.stderr]});child.once('spawn',()=>{child.unref();process.stderr.write('HOLDER:'+child.pid+'\\nMASKPILOT_NATIVE_SHUTDOWN:/devtools/browser/fixture-pipe\\n',()=>process.exit(0));});`;
const child=spawn(process.execPath,['-e',code],{windowsHide:true,stdio:['ignore','ignore','pipe']});
let holderText='';child.stderr.on('data',bytes=>{holderText+=String(bytes)});
const closed=once(child,'close'),exited=once(child,'exit');trackChromiumNativeShutdown(child,'ws://127.0.0.1:43210/devtools/browser/fixture-pipe',true);
const outcome=await exited;assert.equal(outcome[0],0);const start=performance.now();const result=await waitForChromiumNativeShutdownResult(child);const resolvedMs=performance.now()-start,destroyedAtResult=child.stderr.destroyed;
const holderPid=Number(/HOLDER:([0-9]+)/u.exec(holderText)?.[1]);let holderAlive=false;try{process.kill(holderPid,0);holderAlive=true}catch{}
const closedOutcome=await closed;assert.equal(closedOutcome[0],0);
const closeMs=performance.now()-start;assert.equal(result,'unverified');assert.equal(holderAlive,true,'A live descendant must hold the inherited pipe.');assert.equal(destroyedAtResult,true,'Terminal observation must close its owned diagnostic descriptor.');assert.ok(closeMs<3000,'Child close cannot wait for the independent holder lifetime.');
const releaseDeadline=Date.now()+7000;let holderReleased=false;while(Date.now()<releaseDeadline){try{process.kill(holderPid,0)}catch{holderReleased=true;break}await new Promise(done=>setTimeout(done,25));}assert.equal(holderReleased,true,'The controlled holder must finish naturally before fixture completion.');
console.log(JSON.stringify({validationType:'fixture-only actual OS inherited stderr handle',result,resolvedMs,destroyedAtResult,holderPid,holderAlive,closeMs,holderReleased,naturalHolderExitMs:4000,productBrowserProven:false}));
