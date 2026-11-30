import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("audio policy uses a native carrier and stable Fingerprint-owned seed without changing defaults", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {createDefaultCarrierExecutorRegistry} from "./src/browser-carriers/index.ts";
    import {buildChromiumRuntimeConfiguration} from "./src/browser-carriers/chromium-runtime-config.ts";
    const make=(id,audioNoise="stable",profileId="profile")=>createExecutionPlan({profileId,
      fingerprint:createFingerprint({id,name:id,schema:{graphics:{audioNoise}}}),runtimeSettings:{id:"settings",target:"chromium",headless:true}});
    const audio=plan=>buildChromiumRuntimeConfiguration(plan).fingerprint.audio;
    const stable=make("audio"),requirement=stable.requirements.find(item=>item.id==="graphics.audioNoise");
    assert.equal(requirement.kind,"patch");assert.deepEqual(requirement.expectedValue,{policy:"stable",seed:"audio"});
    assert.equal((await createDefaultCarrierExecutorRegistry().get("patch").execute(requirement,{profileId:"profile",planId:stable.id,target:"chromium"})).status,"prepared");
    assert.deepEqual(audio(stable),audio(make("audio","stable","other-profile")),"Sharing one Fingerprint must share its stable policy input");
    for(const id of ["1","😀","😁","a\\ud800"]) {
      assert.deepEqual(audio(make(id)),audio(make(id)));
      assert.ok(Number.isInteger(audio(make(id)).noiseSeed));assert.ok(audio(make(id)).noiseSeed>=0&&audio(make(id)).noiseSeed<=0x7fffffff);
    }
    assert.notEqual(audio(make("😀")).noiseSeed,audio(make("😁")).noiseSeed,"Full Unicode input must participate in the seed mapping");
    const off=make("audio","off");assert.equal(off.requirements.find(item=>item.id==="graphics.audioNoise").kind,"diagnostic-only");assert.equal(audio(off),undefined);
    assert.equal(audio({...stable,requirements:stable.requirements.filter(item=>item.id!=="graphics.audioNoise")}),undefined);
    for(const seed of [undefined,null,0,{},"", " "]) {
      const invalid={...stable,requirements:stable.requirements.map(item=>item.id==="graphics.audioNoise"?{...item,expectedValue:{policy:"stable",seed}}:item)};
      assert.throws(()=>audio(invalid),/stable Fingerprint seed/);
    }
    assert.equal(createFingerprint({id:"default",name:"Default"}).schema.graphics.audioNoise,"off");
    assert.throws(()=>createExecutionPlan({profileId:"profile",fingerprint:createFingerprint({id:"restricted",name:"Restricted",schema:{graphics:{audioNoise:"stable",webgpu:"report-only"}}}),
      runtimeSettings:{id:"settings",target:"chromium",headless:true,allowedCarriers:["args","config-only","diagnostic-only","hook","inject","cdp","proxy"]}}),
      error=>error.issues.some(issue=>issue.path==="requirements.graphics.audioNoise.kind"));
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});
