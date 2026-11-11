import assert from "node:assert/strict";
import { spawn } from "node:child_process";

export function stunWslDistribution() {
  const distribution=process.env.MASKPILOT_TEST_STUN_WSL_DISTRIBUTION;
  if(distribution===undefined)return;
  assert.equal(process.platform,"win32","The configured WSL dependency requires Windows");
  assert.ok(distribution.length>0&&distribution.length<=100&&!/[\x00-\x1f]/u.test(distribution));
  return distribution;
}

export function spawnStunPython(distribution,program) {
  return spawn("wsl.exe",["-d",distribution,"--cd","/","--exec","/usr/bin/python3","-u","-c",program],{
    windowsHide:true,stdio:["pipe","pipe","pipe"]
  });
}

/** Ready dependency setup is separate from bounded browser/endpoint observations. */
export async function startStunDependency() {
  const distribution=stunWslDistribution();
  if(distribution===undefined)return {stop:async()=>{}};
  const child=spawnStunPython(distribution,"import sys;print(123,flush=True);sys.stdin.read()");
  let failure,stopped=false,output="",stderr="";
  const exited=new Promise(done=>{child.once("error",error=>{failure=error;done({error:error.message});});child.once("exit",(code,signal)=>done({code,signal}));});
  child.stdin.on("error",error=>{failure??=error;});child.stderr.on("data",data=>{stderr=(stderr+data).slice(-2000);});
  async function stop(){
    if(stopped)return;stopped=true;child.stdin.end();let timer;
    try{
      const result=await Promise.race([exited,new Promise(done=>{timer=setTimeout(()=>done({unconfirmed:true}),5000);})]);
      if(result.unconfirmed){child.kill();throw new Error("WSL dependency normal release was not confirmed");}
      assert.equal(result.code,0,JSON.stringify({result,stderr}));if(failure)throw failure;
      console.log(JSON.stringify({nativeStunDependency:"wsl",normalExit:true}));
    }finally{clearTimeout(timer);}
  }
  let timer;
  try{
    const start=Date.now();await new Promise((done,reject)=>{
      timer=setTimeout(()=>reject(new Error("Configured WSL dependency did not become ready within60s")),60000);
      void exited.then(result=>{if(!stopped){failure=new Error("Configured WSL dependency exited unexpectedly: "+JSON.stringify({result,stderr}));reject(failure);}});
      child.stdout.on("data",data=>{output+=data;if(output.length>1000)reject(new Error("WSL dependency readiness exceeded its bound"));else if(output.trim()==="123")done();});
    });
    console.log(JSON.stringify({nativeStunDependency:"wsl",ready:true,milliseconds:Date.now()-start}));return {stop};
  }catch(error){try{await stop();}catch(cleanup){throw new AggregateError([error,cleanup],"WSL dependency setup/release failed");}throw error;}
  finally{clearTimeout(timer);}
}
