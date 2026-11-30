import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("Bridge projects native numeric precision without mutating Fingerprint Core data", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {buildChromiumRuntimeConfiguration,chromiumDisplayConfiguration} from "./src/browser-carriers/chromium-runtime-config.ts";
    const make=values=>createFingerprint({id:"numeric",name:"Numeric",schema:values});
    const planFor=fingerprint=>createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
    for(const memory of [0.25,0.5,0.1,8,3.4028234663852886e38]) {
      const fingerprint=make({hardware:{concurrency:0xffffffff,deviceMemory:memory},display:{deviceScaleFactor:1.1}});
      const plan=planFor(fingerprint),value=id=>plan.requirements.find(item=>item.id===id).expectedValue;
      assert.equal(fingerprint.schema.hardware.deviceMemory,memory);
      assert.equal(fingerprint.schema.display.deviceScaleFactor,1.1);
      assert.equal(value("hardware.concurrency"),0xffffffff);
      assert.equal(value("hardware.deviceMemory"),Math.fround(memory));
      for(const id of ["display.screen","display.viewport"])assert.equal(value(id).deviceScaleFactor,Math.fround(1.1));
      assert.equal(value("context.propagation").display.deviceScaleFactor,Math.fround(1.1));
      const native=buildChromiumRuntimeConfiguration(plan);
      assert.equal(native.fingerprint.hardware.cpuCores,0xffffffff);
      assert.equal(native.fingerprint.hardware.memoryGb,Math.fround(memory));
      assert.equal(native.fingerprint.display.deviceScaleFactor,Math.fround(1.1));
      const wrongMemory={...plan,requirements:plan.requirements.map(item=>item.id==="hardware.deviceMemory"?{...item,expectedValue:0.1}:item)};
      assert.throws(()=>buildChromiumRuntimeConfiguration(wrongMemory),/native numeric limits/);
      const wrongScale={...plan,requirements:plan.requirements.map(item=>item.id==="display.screen"?{...item,expectedValue:{...item.expectedValue,deviceScaleFactor:1.1}}:item)};
      assert.throws(()=>chromiumDisplayConfiguration(wrongScale),/native numeric limits/);
    }
    for(const schema of [
      {hardware:{concurrency:0x100000000}}, {hardware:{deviceMemory:1e100}}, {hardware:{deviceMemory:1e-100}},
      {display:{deviceScaleFactor:1e100}}, {display:{deviceScaleFactor:1e-100}}
    ]) assert.throws(()=>planFor(make(schema)),error=>error.name==="BrowserBridgeValidationError"&&/native numeric limits/.test(error.message));
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});
