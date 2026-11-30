import "../../scripts/artifacts/environment.mjs";
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,realpathSync} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {basename,dirname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {WebSocket} from 'undici';
import {createNetworkShutdownPause,prepareNetworkShutdownControl} from './native-network-shutdown-control.mjs';
const root=realpathSync.native(process.env.MASKPILOT_STOP_PAUSE_ROOT??'');
assert.equal(dirname(root).toLowerCase(),realpathSync.native(tmpdir()).toLowerCase());
const cookieFixture=basename(root).startsWith('maskpilot-cookie-health-');
assert.ok(cookieFixture||basename(root).startsWith('maskpilot-network-flush-'));
assert.equal(root.toLowerCase(),realpathSync.native(process.env.MASKPILOT_APP_DATA??'').toLowerCase());
await prepareNetworkShutdownControl();
const arm=join(root,'native-stop-pause.json'),activationPath=join(root,'native-stop-pause-activation.json'),completionPath=join(root,'native-stop-pause-completion.json');
const original=WebSocket.prototype.send;
async function discoverProcesses(socket){
 const id=2147483647;
 return new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>finish(new Error('Owned process discovery timed out.')),2000);
  function finish(error,value){clearTimeout(timer);socket.removeEventListener('message',receive);socket.removeEventListener('close',closed);socket.removeEventListener('error',closed);error?reject(error):resolve(value);}
  function closed(){finish(new Error('Owned process discovery connection closed.'));}
  function receive(event){let reply;try{reply=JSON.parse(String(event.data))}catch{return}if(reply.id!==id)return;
   if(reply.error||!Array.isArray(reply.result?.processInfo)){finish(Object.assign(new Error('Owned process discovery failed.'),{code:'CONTROL_DISCOVERY_REJECTED'}));return}
   const main=reply.result.processInfo.filter(row=>row.type==='browser'),network=reply.result.processInfo.filter(row=>row.type==='network.mojom.NetworkService');
   if(main.length!==1||network.length!==1||![main[0].id,network[0].id].every(value=>Number.isSafeInteger(value)&&value>0)){finish(Object.assign(new Error('Owned process discovery is ambiguous.'),{code:'CONTROL_DISCOVERY_AMBIGUOUS'}));return}
   finish(undefined,{mainPid:main[0].id,networkPid:network[0].id});
  }
  socket.addEventListener('message',receive);socket.addEventListener('close',closed);socket.addEventListener('error',closed);
  try{original.call(socket,JSON.stringify({id,method:'SystemInfo.getProcessInfo'}))}catch(error){finish(error)}
 });
}
WebSocket.prototype.send=function(bytes){
 let packet;try{packet=JSON.parse(String(bytes))}catch{return original.call(this,bytes)}
 if(packet.method!=='Browser.close'||!new URL(this.url).pathname.startsWith('/devtools/browser/'))return original.call(this,bytes);
 let state;try{state=JSON.parse(readFileSync(arm,'utf8'))}catch(error){if(error.code!=='ENOENT')throw error;}
 if(state?.active!==true)return original.call(this,bytes);
 writeFileSync(arm,JSON.stringify({active:false}));const socket=this;let phase='process-discovery';
 void(async()=>{
  if(state.mainPid===undefined||state.networkPid===undefined){assert.ok(cookieFixture);state={...state,...await discoverProcesses(socket)};}
  phase='pause-activation';
  const control=await createNetworkShutdownPause({...state,root});const activation=await control.activated;
  const evidence={actualMethod:packet.method,forwarded:false,activation,build:control.build};
  await writeFile(activationPath,JSON.stringify(evidence),{flag:'wx'});
  phase='native-close-forward';original.call(socket,bytes);evidence.forwarded=true;await writeFile(activationPath,JSON.stringify(evidence));
  phase='pause-completion';
  const completion=await control.completed;await writeFile(completionPath,JSON.stringify({completion,forwarded:true}),{flag:'wx'});
 })().catch(async error=>{
  await writeFile(completionPath,JSON.stringify({setupError:true,phase,name:error?.name,code:error?.code}),{flag:'wx'}).catch(()=>{});
  socket.dispatchEvent(new MessageEvent('message',{data:JSON.stringify({id:packet.id,error:{code:-32000,message:'Controlled Network Service pause failed before native close.'}})}));
 });
};
