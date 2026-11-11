import { spawn } from "node:child_process";
import { startStunDependency } from "../../tests/helpers/stun-dependency.mjs";

const args=process.argv.slice(2);
if(!args.length)throw new Error("Native test runner requires explicit Node test arguments");
const dependency=await startStunDependency();
try{
  const child=spawn(process.execPath,args,{stdio:"inherit",windowsHide:true});
  let interrupted;
  const interrupt=signal=>{interrupted??=signal;child.kill(signal);};
  const onInterrupt=()=>interrupt("SIGINT"),onTerminate=()=>interrupt("SIGTERM");
  process.on("SIGINT",onInterrupt);process.on("SIGTERM",onTerminate);
  try{
    const exit=await new Promise((done,reject)=>{child.once("error",reject);child.once("exit",(code,signal)=>done({code,signal}));});
    if(interrupted||exit.signal)throw new Error(`Native test child was interrupted: ${interrupted??exit.signal}`);
    process.exitCode=exit.code??1;
  }finally{process.off("SIGINT",onInterrupt);process.off("SIGTERM",onTerminate);}
}finally{await dependency.stop();}
