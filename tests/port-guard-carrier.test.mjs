import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("local port protection uses a bounded native projection without changing Core data", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {chromiumPortGuardConfiguration as project} from "./src/browser-carriers/chromium-port-guard.ts";
    import {buildChromiumRuntimeConfiguration as configuration} from "./src/browser-carriers/chromium-runtime-config.ts";
    import {createNativeConfigurationCarrierExecutor,createRuntimeScriptCarrierExecutor} from "./src/browser-carriers/index.ts";
    import {buildChromiumLaunchArgs} from "./src/runtime-adapter/index.ts";
    const make=(policy,ports=[])=>{
      const fingerprint=createFingerprint({id:"fp",name:"Ports",schema:{network:{portGuard:policy,portAllowlist:ports}}});
      const before=JSON.stringify(fingerprint);
      const plan=createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      assert.equal(JSON.stringify(fingerprint),before);
      assert.deepEqual(fingerprint.schema.network.portAllowlist,ports);
      return plan;
    };
    for(const [policy,kind] of [["off","config-only"],["block-localhost","patch"]]) {
      const plan=make(policy,[65535,1,443,80,443]),before=JSON.stringify(plan);
      const requirement=plan.requirements.find(item=>item.id==="network.portGuard");
      assert.equal(requirement.kind,kind);
      if(policy==="off") {assert.equal(project(plan),undefined);assert.equal(configuration(plan).fingerprint.network,undefined);continue;}
      const projected=project(plan),bitmap=Buffer.from(projected.allowlistBitmap,"base64");
      assert.equal(bitmap.length,8192);assert.equal(projected.allowlistBitmap.length,10924);
      const allowed=port=>Boolean(bitmap[port>>>3]&(1<<(port&7)));
      for(const port of [1,80,443,65535])assert.equal(allowed(port),true);
      for(const port of [0,2,79,81,442,444,65534])assert.equal(allowed(port),false);
      assert.deepEqual(configuration(plan).fingerprint.network.portGuard,projected);
      assert.equal(JSON.stringify(plan),before);
      const result=await createNativeConfigurationCarrierExecutor().execute(requirement,{});
      assert.equal(result.status,"prepared");assert.equal(result.diagnostic.actualValue.implementation,"chromium-source");
      assert.equal((await createRuntimeScriptCarrierExecutor("hook").execute({...requirement,kind:"hook"},{})).status,"unsupported");
      for(const kind of ["hook","config-only","diagnostic-only"])assert.equal(project({...plan,requirements:[{...requirement,kind}]}),undefined);
      for(const allowlist of [undefined,null,{},[0],[65536],[1.5],["80"],[undefined],Array(1)])
        assert.throws(()=>project({...plan,requirements:[{...requirement,expectedValue:{policy,allowlist}}]}),/Local port allowlist/);
    }
    const empty=Buffer.from(project(make("block-localhost")).allowlistBitmap,"base64");assert.ok(empty.every(value=>value===0));
    const all=project(make("block-localhost",Array.from({length:65535},(_,index)=>index+1)));
    const full=Buffer.from(all.allowlistBitmap,"base64");assert.equal(full[0],254);assert.ok(full.subarray(1).every(value=>value===255));
    assert.equal(all.allowlistBitmap.length,10924);
    const fp=createFingerprint({id:"fp",name:"No patch",schema:{network:{portGuard:"block-localhost"}}});
    assert.throws(()=>createExecutionPlan({profileId:"profile",fingerprint:fp,runtimeSettings:{id:"settings",target:"chromium",headless:true,allowedCarriers:["hook","inject","args","cdp","proxy","config-only","diagnostic-only"]}}),error=>error.issues.some(issue=>issue.path==="requirements.network.portGuard.kind"));
    const input={profileId:"profile",userDataDir:"owned",cdpPort:1,startupUrl:"about:blank"};
    const key="maskpilot-network-config",variants=["--"+key+"=untrusted","-"+key," --"+key+" "];
    if(process.platform==="win32")variants.push("/"+key.toUpperCase()+"=untrusted",String.fromCharCode(0x85)+"--"+key.toUpperCase()+"=untrusted"+String.fromCharCode(0x85));
    for(const argument of variants)assert.throws(()=>buildChromiumLaunchArgs({...input,extraArgs:[argument]}),error=>error.code==="MP_RUNTIME_OWNED_ARGUMENT"&&!error.message.includes("untrusted"));
  `], { stdio: "pipe" });
});
