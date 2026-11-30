import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

function run(source) {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", source], {
    encoding: "utf8", windowsHide: true, timeout: 20000
  });
}

test("optional hardware catalog stays Core-owned and only hidden projects native intent", () => {
  run(`
    import assert from "node:assert/strict";
    import {HIGH_SIGNAL_API_IDS,createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {buildChromiumRuntimeConfiguration} from "./src/browser-carriers/chromium-runtime-config.ts";
    import {createNativeConfigurationCarrierExecutor} from "./src/browser-carriers/index.ts";
    assert.deepEqual(HIGH_SIGNAL_API_IDS,["bluetooth","hid","serial","usb"]);
    assert.ok(Object.isFrozen(HIGH_SIGNAL_API_IDS));assert.throws(()=>HIGH_SIGNAL_API_IDS.push("gpu"),TypeError);
    for(const policy of [undefined,"real","diagnostic-only","hidden"]){
      const fingerprint=createFingerprint({id:"fp",name:"Optional devices",schema:{media:policy?{highSignalApis:policy}:{}}});
      const before=JSON.stringify(fingerprint);
      const plan=createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium"}});
      const requirement=plan.requirements.find(row=>row.id==="media.highSignalApis");
      assert.equal(requirement.kind,policy==="hidden"?"patch":"diagnostic-only");
      const configuration=buildChromiumRuntimeConfiguration(plan);
      assert.equal(configuration.fingerprint.media?.highSignalApis,policy==="hidden"?"hidden":undefined);
      assert.equal(buildChromiumRuntimeConfiguration({...plan,requirements:plan.requirements.filter(row=>row.id!=="media.highSignalApis")}).fingerprint.media?.highSignalApis,undefined);
      assert.equal(JSON.stringify(fingerprint),before);
      if(policy==="hidden"){
        const result=await createNativeConfigurationCarrierExecutor().execute(requirement,{});
        assert.equal(result.status,"prepared");assert.equal(result.diagnostic.actualValue.implementation,"chromium-source");
        assert.throws(()=>createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium",allowedCarriers:["args","config-only","diagnostic-only","hook","inject","cdp","proxy"]}}),error=>error.issues.some(issue=>issue.path==="requirements.media.highSignalApis.kind"));
      }
    }
    for(const highSignalApis of ["HIDDEN","invalid",null,[],false])assert.throws(()=>createFingerprint({id:"bad",name:"Invalid",schema:{media:{highSignalApis}}}));
  `);
});

test("optional API diagnostics require native complete facts and keep real mode observational", () => {
  run(`
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {observationsFromBrowserSnapshot} from "./src/diagnostics-center/browser-evidence.ts";
    const plan=policy=>createExecutionPlan({profileId:"profile",fingerprint:createFingerprint({id:"fp",name:"Optional devices",schema:{media:{highSignalApis:policy}}}),runtimeSettings:{id:"settings",target:"chromium"}});
    const hidden=plan("hidden"),absent={bluetooth:false,hid:false,serial:false,usb:false};
    const snapshot={profileId:"profile",sessionId:"session",planId:hidden.id,collectedAt:"2026-11-05T00:00:00Z",world:"isolated-reader",values:{optionalHardwareApis:absent},unavailable:{}};
    const row=(target,sample=snapshot)=>observationsFromBrowserSnapshot(target,sample).find(row=>row.requirementId==="media.highSignalApis");
    const passed=row(hidden);assert.equal(passed.status,"passed");assert.equal(passed.comparison,"match");
    assert.deepEqual(passed.expectedValue,absent);assert.deepEqual(passed.actualValue,absent);
    passed.actualValue.usb=true;assert.equal(absent.usb,false);
    const exposed={...absent,usb:true};assert.equal(row(hidden,{...snapshot,values:{optionalHardwareApis:exposed}}).status,"failed");
    for(const value of [undefined,null,[],{}, {...absent,usb:null},{...absent,hid:"false"}]){
      const unavailable=row(hidden,{...snapshot,values:{optionalHardwareApis:value}});
      assert.equal(unavailable.status,"unverified");assert.equal(unavailable.actualValue,undefined);
    }
    for(const sample of [{...snapshot,profileId:"foreign"},{...snapshot,world:undefined}])assert.equal(row(hidden,sample).status,"unverified");
    for(const policy of ["real","diagnostic-only"]){
      const actual=row(plan(policy),{...snapshot,values:{optionalHardwareApis:exposed}});
      assert.equal(actual.status,"partial");assert.equal(actual.expectedValue,undefined);assert.deepEqual(actual.actualValue,exposed);
    }
    assert.equal(observationsFromBrowserSnapshot(hidden).find(row=>row.requirementId==="media.highSignalApis").status,"unverified");
  `);
});
