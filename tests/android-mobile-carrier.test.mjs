import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { register } from "tsx/esm/api";
register();
const core=await import("../src/fingerprint-core/index.ts");
const bridge=await import("../src/browser-bridge/index.ts");
const carriers=await import("../src/browser-carriers/index.ts");
const wire=await import("../src/browser-carriers/chromium-runtime-config.ts");
const desktop=()=>bridge.createExecutionPlan({profileId:"mobile-wire",fingerprint:core.createFingerprint({id:"fp",name:"Mobile wire"}),runtimeSettings:{id:"rs",target:"chromium",headless:true}});
const mobile={mode:"android",model:'Model "Q" \\ device',orientation:"portrait",maxTouchPoints:5};
function plan(value=mobile,display={width:390,height:844,deviceScaleFactor:2.625}) {
  const base=bridge.createExecutionPlan({profileId:"mobile-wire",fingerprint:core.createFingerprint({id:"fp",name:"Mobile wire",schema:{browser:{majorVersion:149,userAgent:"Mozilla/5.0 (Linux; Android 14; K) Chrome/149.0.0.0 Mobile Safari/537.36",clientHintsPlatform:"Android",clientHintsMobile:true},hardware:{platform:"Linux armv8l"}}}),runtimeSettings:{id:"rs",target:"chromium",headless:true}});
  return {...base,requirements:[...base.requirements.filter(row=>!["display.screen","display.viewport"].includes(row.id)).map(row=>row.id==="identity.clientHintsMetadata"?{...row,expectedValue:{...row.expectedValue,model:value?.model}}:row),
    {id:"display.screen",expectedValue:display},{id:"display.viewport",expectedValue:display},{id:"mobile.android",expectedValue:value}]};
}
test("mobile carrier serializes one validated native object and conditionally requires compiled ownership",()=>{
  assert.equal(carriers.ANDROID_MOBILE_RUNTIME_CONTRACT,"android-mobile/v3");
  const before=desktop(); const native=wire.buildChromiumRuntimeConfiguration(before);
  assert.equal(Object.hasOwn(native.fingerprint,"mobile"),false);
  assert.equal(carriers.requiredChromiumRuntimeContracts(before).includes("android-mobile/v3"),false);
  const selected=plan(), snapshot=structuredClone(selected);
  assert.deepEqual(wire.chromiumMobileConfiguration(selected),mobile);
  const actual=wire.buildChromiumRuntimeConfiguration(selected);
  assert.deepEqual(actual.fingerprint.mobile,mobile);
  assert.equal(Object.hasOwn(actual.fingerprint.clientHints,"model"),false);
  assert.ok(carriers.requiredChromiumRuntimeContracts(selected).includes("android-mobile/v3"));
  assert.deepEqual(JSON.parse(wire.serializeChromiumRuntimeConfiguration(selected)).fingerprint.mobile,mobile);
  assert.deepEqual(selected,snapshot);
});
test("active mobile wire requires the same Android metadata dependency as its compiled parser",()=>{
  for(const platform of [undefined,"Windows",null,42]) {
    const selected=plan();selected.requirements=selected.requirements.map(row=>row.id==="identity.clientHintsMetadata"?{...row,expectedValue:{...row.expectedValue,platform}}:row);
    assert.throws(()=>wire.chromiumMobileConfiguration(selected),/mobile/u);
    assert.throws(()=>carriers.requiredChromiumRuntimeContracts(selected),/mobile/u);
  }
  const selected=plan();selected.requirements=selected.requirements.filter(row=>row.id!=="identity.clientHintsMetadata");
  assert.throws(()=>wire.buildChromiumRuntimeConfiguration(selected),/mobile/u);
});
test("mobile wire rejects malformed data, incompatible orientation and native numeric overflow without coercion",()=>{
  for(const value of [null,[],false,{},"android",{...mobile,mode:"native"},{...mobile,extra:true},
    ...[0,17,1.5,"5",NaN,Infinity].map(maxTouchPoints=>({...mobile,maxTouchPoints})),
    ...[""," ","A".repeat(129),"\n","\u4e2d",null].map(model=>({...mobile,model})),
    {...mobile,orientation:"landscape"},{...mobile,orientation:"north"}]) {
    assert.throws(()=>wire.chromiumMobileConfiguration(plan(value)),/mobile|Mobile/u);
    assert.throws(()=>carriers.requiredChromiumRuntimeContracts(plan(value)),/mobile|Mobile/u);
  }
  for(const display of [{width:0,height:844,deviceScaleFactor:2.625},{width:2147483647,height:844,deviceScaleFactor:2.625},{width:390,height:844,deviceScaleFactor:Infinity},{width:10000001,height:10000001,deviceScaleFactor:1}]) {
    assert.throws(()=>wire.chromiumMobileConfiguration(plan(mobile,display)),/Display|mobile/u);
  }
  for(const maxTouchPoints of [1,16]) assert.equal(wire.chromiumMobileConfiguration(plan({...mobile,maxTouchPoints})).maxTouchPoints,maxTouchPoints);
  assert.deepEqual(wire.chromiumMobileConfiguration(plan(mobile,{width:10000000,height:10000000,deviceScaleFactor:1})),mobile);
  assert.deepEqual(wire.chromiumMobileConfiguration(plan({...mobile,orientation:"landscape"},{width:844,height:390,deviceScaleFactor:2.625})).orientation,"landscape");
});
