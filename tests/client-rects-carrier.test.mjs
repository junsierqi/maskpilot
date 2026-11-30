import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("ClientRects planning keeps policy resource identity and bounded native configuration separate", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {createNativeConfigurationCarrierExecutor,createRuntimeScriptCarrierExecutor} from "./src/browser-carriers/index.ts";
    import {buildChromiumRuntimeConfiguration as configuration} from "./src/browser-carriers/chromium-runtime-config.ts";
    const make=(policy,id="resource",profileId="first")=>{
      const fp=createFingerprint({id,name:"Rectangles",schema:{fontText:{clientRects:policy}}});
      const before=JSON.stringify(fp);
      const plan=createExecutionPlan({profileId,fingerprint:fp,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      assert.equal(JSON.stringify(fp),before);
      return plan;
    };
    for (const [policy,kind] of [["native","config-only"],["diagnostic-only","diagnostic-only"],["stable-noise","patch"]]) {
      const plan=make(policy), requirement=plan.requirements.find(row=>row.id==="fontText.clientRects");
      assert.equal(requirement.kind,kind); assert.deepEqual(requirement.expectedValue,{policy,seed:"resource"});
      const fonts=configuration(plan).fingerprint.fonts;
      assert.ok(fonts.expectedFamilies.length>0);
      if(policy==="stable-noise") {
        assert.equal(fonts.clientRects.policy,policy);
        assert.ok(Number.isInteger(fonts.clientRects.noiseSeed)&&fonts.clientRects.noiseSeed>=0&&fonts.clientRects.noiseSeed<=0x7fffffff);
        const result=await createNativeConfigurationCarrierExecutor().execute(requirement,{});
        assert.equal(result.status,"prepared");
        assert.equal(result.diagnostic.actualValue.implementation,"chromium-source");
        assert.equal((await createRuntimeScriptCarrierExecutor("hook").execute({...requirement,kind:"hook"},{})).status,"unsupported");
      } else assert.equal(fonts.clientRects,undefined);
    }
    const seed=(id,profile)=>configuration(make("stable-noise",id,profile)).fingerprint.fonts.clientRects.noiseSeed;
    assert.equal(seed("resource","first"),seed("resource","second"));
    assert.notEqual(seed("resource","first"),seed("independent","first"));
    const plan=make("stable-noise");
    for(const bad of [undefined,null,"",0,false,{}]) {
      const invalid={...plan,requirements:plan.requirements.map(row=>row.id==="fontText.clientRects"?{...row,expectedValue:{policy:"stable-noise",seed:bad}}:row)};
      assert.throws(()=>configuration(invalid),/stable Fingerprint seed/);
    }
  `], { stdio: "pipe" });
});
