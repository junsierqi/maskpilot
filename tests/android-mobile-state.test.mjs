import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { register } from "tsx/esm/api";
register();
const runtime=await import("../src/runtime-adapter/chromium-mobile.ts");

test("native mobile parser state reader preserves true, false and invalid-configuration facts without treating them as application",async()=>{
  for(const state of [{valid:true,configured:false},{valid:true,configured:true},{valid:false,configured:false}]) {
    const methods=[];const actual=await runtime.readChromiumMobileState({async send(method){methods.push(method);return state;}});
    assert.deepEqual(actual,state);assert.deepEqual(methods,["Browser.getMaskPilotMobileState"]);
  }
  for(const state of [null,[],false,{}, {valid:1,configured:false},{valid:true,configured:"false"}]) {
    await assert.rejects(runtime.readChromiumMobileState({async send(){return state;}}),/invalid/u);
  }
  const unavailable=new Error("native unavailable");
  await assert.rejects(runtime.readChromiumMobileState({async send(){throw unavailable;}}),error=>error===unavailable);
});
