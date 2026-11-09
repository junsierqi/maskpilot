import { execFileSync } from "node:child_process";
import test from "node:test";

test("Core identity parsing and Bridge resolution preserve explicit data and diagnose declared version coherence", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint,chromiumUserAgentMajor,resolveTimezone} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {buildChromiumRuntimeConfiguration} from "./src/browser-carriers/chromium-runtime-config.ts";
    import {observationsFromBrowserSnapshot} from "./src/diagnostics-center/browser-evidence.ts";
    assert.equal(chromiumUserAgentMajor("Mozilla/5.0 Chrome/126.0.0.0 Safari/537.36"),126);
    assert.equal(chromiumUserAgentMajor("Chromium/122"),122);
    for(const ua of [undefined,42,"Custom agent","Chrome/0","Chrome/126.0broken","NotChrome/126","Chrome/126 Chromium/126","Chrome/999999999999999999999999"]) {
      assert.equal(chromiumUserAgentMajor(ua),undefined,String(ua));
    }
    assert.equal(resolveTimezone("Etc/UTC"),"UTC");assert.equal(resolveTimezone("US/Eastern"),"America/New_York");
    for(const timezone of [undefined,null,42,""," UTC ","Not/A_Timezone","+05:00","-08:00"])assert.throws(()=>resolveTimezone(timezone),e=>e.name==="FingerprintValidationError");
    assert.equal(resolveTimezone("Etc/GMT+5"),"Etc/GMT+5");
    for(const platform of ["Win32","MacIntel","Linux x86_64","Configured platform"]) {
      const fingerprint=createFingerprint({id:"fp",name:"Identity",schema:{hardware:{platform},browser:{clientHintsPlatformVersion:"",clientHintsArchitecture:"",clientHintsBitness:""},locale:{timezone:"Etc/UTC"}}});
      const plan=createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const native=buildChromiumRuntimeConfiguration(plan).fingerprint;
      assert.equal(native.hardware.platform,platform);assert.equal(native.clientHints.platformVersion,"");assert.equal(native.clientHints.architecture,"");assert.equal(native.clientHints.bitness,"");
      assert.equal(native.locale.timezone,"UTC");assert.equal(fingerprint.schema.locale.timezone,"Etc/UTC");
      const snapshot={profileId:"profile",sessionId:"session",planId:plan.id,collectedAt:new Date().toISOString(),world:"isolated-reader",values:{userAgent:fingerprint.schema.browser.userAgent},unavailable:{}};
      const row=values=>observationsFromBrowserSnapshot(plan,{...snapshot,values}).find(r=>r.requirementId==="identity.browserMajor");
      assert.equal(row(snapshot.values).status,"passed");
      const mismatch=row({userAgent:"Chrome/777.0.0.0"});assert.equal(mismatch.status,"failed");assert.equal(mismatch.actualValue,777);
      const unknown=row({userAgent:"Custom agent"});assert.equal(unknown.status,"unverified");assert.match(unknown.message,/no single valid/);
      assert.equal(observationsFromBrowserSnapshot(plan,{...snapshot,profileId:"other"}).find(r=>r.requirementId==="identity.browserMajor").status,"unverified");
      assert.equal(observationsFromBrowserSnapshot(plan).find(r=>r.requirementId==="identity.browserMajor").status,"unverified");
    }
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});
