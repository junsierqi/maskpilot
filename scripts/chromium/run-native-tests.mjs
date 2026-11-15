import { spawn } from "node:child_process";
import { startStunDependency } from "../../tests/helpers/stun-dependency.mjs";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createHash } from "node:crypto";
import { snapshotNativeEvidence } from "../testing/native-evidence.mjs";

const args=process.argv.slice(2);
if(!args.length)throw new Error("Native test runner requires explicit Node test arguments");
const evidenceParent = resolve("runtime/native-tests");
await mkdir(evidenceParent, { recursive: true });
const evidenceRoot = await mkdtemp(join(evidenceParent, "attempt-"));
const before = await snapshotNativeEvidence(join(evidenceRoot, "before"));
console.log(JSON.stringify({ nativeEvidenceAttempt: evidenceRoot, before }));
const dependency=await startStunDependency();
let childOutcome;
try{
  const child=spawn(process.execPath,args,{stdio:"inherit",windowsHide:true});
  let interrupted;
  const interrupt=signal=>{interrupted??=signal;child.kill(signal);};
  const onInterrupt=()=>interrupt("SIGINT"),onTerminate=()=>interrupt("SIGTERM");
  process.on("SIGINT",onInterrupt);process.on("SIGTERM",onTerminate);
  try{
    const exit=await new Promise((done,reject)=>{child.once("error",reject);child.once("exit",(code,signal)=>done({code,signal}));});
    childOutcome = exit;
    if(interrupted||exit.signal)throw new Error(`Native test child was interrupted: ${interrupted??exit.signal}`);
    process.exitCode=exit.code??1;
  }finally{process.off("SIGINT",onInterrupt);process.off("SIGTERM",onTerminate);}
}finally{
  try {
    let after, snapshotError;
    try { after = await snapshotNativeEvidence(join(evidenceRoot, "after")); }
    catch (error) {
      snapshotError = error instanceof Error ? error.message : String(error);
      process.stderr.write("Native evidence preservation failed: " + snapshotError + "\n");
      process.exitCode ||= 1;
    }
    await writeFile(join(evidenceRoot, "result.json"), JSON.stringify({
      argumentSHA256: createHash("sha256").update(JSON.stringify(args)).digest("hex"),
      before, after, childOutcome, snapshotError
    }, null, 2));
  } finally {
    await dependency.stop();
  }
}
