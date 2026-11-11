import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnStunPython, stunWslDistribution } from "./stun-dependency.mjs";
import { createSocket } from "node:dgram";
import { readFile } from "node:fs/promises";
import { isIP } from "node:net";

/** Observe actual controlled UDP traffic, separately from browser-side API results. */
export async function startStunObserver(onBinding) {
  const distribution = stunWslDistribution();
  if (distribution === undefined) {
    const socket = createSocket("udp4");
    let failure;socket.on("error",error=>{failure=error;});
    socket.on("message", message => {
      if (message.length >= 20 && message.readUInt16BE(0) === 1 && message.readUInt32BE(4) === 0x2112a442) onBinding();
    });
    try{await new Promise((done,reject)=>{socket.once("error",reject);socket.bind(0,"127.0.0.1",done);});}
    catch(error){socket.close();throw error;}
    return { url:`stun:127.0.0.1:${socket.address().port}`, assertHealthy(){if(failure)throw failure;},
      async stop(){await new Promise(done=>socket.close(done));if(failure)throw failure;} };
  }
  const source=await readFile(new URL("./stun-observer.py",import.meta.url),"utf8");
  const child=spawnStunPython(distribution,"import sys,json;__maskpilot_stun_source__=json.loads(sys.stdin.readline());exec(__maskpilot_stun_source__)");
  let failure, stderr="", buffer="", ready, bindings=0;
  const exited=new Promise(done=>{child.once("error",error=>{failure=error;done({error});});child.once("exit",(code,signal)=>done({code,signal}));});
  child.stdin.on("error",error=>{failure??=error;});
  child.stderr.on("data",data=>{stderr=(stderr+data).slice(-2000);});
  let stopped=false;
  async function stop(){
    if(stopped)return;stopped=true;child.stdin.end();let timer;
    try{
      const result=await Promise.race([exited,new Promise(resolve=>{timer=setTimeout(()=>resolve({timeout:true}),5000);})]);
      if(result.timeout){child.kill();throw new Error("Controlled WSL STUN provider normal exit was not confirmed");}
      assert.equal(result.code,0,JSON.stringify({result,stderr}));if(failure)throw failure;
      console.log(JSON.stringify({nativeStunObserver:"wsl-udp",url:ready&&`stun:${ready.host}:${ready.port}`,bindings,normalExit:true}));
    }finally{clearTimeout(timer);}
  }
  let timer;
  try{
    ready=await new Promise((done,reject)=>{
      const fail=error=>{failure=error;reject(error);};
      timer=setTimeout(()=>fail(new Error("Configured WSL STUN dependency did not start within15s")),15000);
      void exited.then(result=>{if(!stopped)fail(new Error("Controlled WSL STUN provider exited unexpectedly: "+JSON.stringify({result,stderr})));});
      child.stdout.on("data",data=>{
        buffer+=data;
        try{
          assert.ok(buffer.length<=10000,"Controlled STUN receipt exceeded its bound");
          for(let index;(index=buffer.indexOf("\n"))>=0;){
            const row=JSON.parse(buffer.slice(0,index));buffer=buffer.slice(index+1);
            if(row.kind==="ready"){
              assert.equal(ready,undefined);assert.equal(isIP(row.host),4);assert.ok(!row.host.startsWith("127.")&&row.host!=="0.0.0.0");
              assert.equal(row.sourceSha256,createHash("sha256").update(source).digest("hex"),"WSL must execute the exact observer source");
              assert.ok(Number.isInteger(row.port)&&row.port>0&&row.port<=65535);ready=row;done(row);
            }else{assert.equal(row.kind,"binding");assert.ok(ready);bindings++;onBinding();}
          }
        }catch(error){fail(error);}
      });
      child.stdin.write(JSON.stringify(source)+"\n");
    });
    return {url:`stun:${ready.host}:${ready.port}`,stop,assertHealthy(){if(failure)throw failure;}};
  }catch(error){try{await stop();}catch(cleanup){throw new AggregateError([error,cleanup],"Controlled STUN provider startup/release failed");}throw error;}
  finally{clearTimeout(timer);}
}
