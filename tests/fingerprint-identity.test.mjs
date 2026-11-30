import "../scripts/artifacts/environment.mjs";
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
      const clientHintsPlatform=platform==='MacIntel'?'macOS':platform.startsWith('Linux')?'Linux':'Windows';
      const userAgent=platform==='MacIntel'?'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5_0) Chrome/126.0.0.0':platform.startsWith('Linux')?'Mozilla/5.0 (X11; Linux x86_64) Chrome/126.0.0.0':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0';
      const fingerprint=createFingerprint({id:"fp",name:"Identity",schema:{hardware:{platform},browser:{userAgent,clientHintsPlatform,clientHintsPlatformVersion:"",clientHintsArchitecture:"",clientHintsBitness:""},locale:{timezone:"Etc/UTC"}}});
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


test("incomplete native Client Hints remain unverified without hiding complete mismatches", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {observationsFromBrowserSnapshot} from "./src/diagnostics-center/browser-evidence.ts";
    const fp=createFingerprint({id:"fp",name:"Native metadata",schema:{browser:{clientHintsPlatformVersion:"",clientHintsArchitecture:"",clientHintsBitness:""}}});
    const plan=createExecutionPlan({profileId:"profile",fingerprint:fp,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
    const expected=plan.requirements.find(r=>r.id==="identity.clientHintsMetadata").expectedValue;
    const observe=clientHints=>observationsFromBrowserSnapshot(plan,{profileId:plan.profileId,sessionId:"fixture",planId:plan.id,collectedAt:new Date().toISOString(),world:"isolated-reader",values:{clientHints},unavailable:{}}).find(r=>r.requirementId==="identity.clientHintsMetadata");
    assert.equal(observe(structuredClone(expected)).status,"passed");
    for(const key of Object.keys(expected)){
      const missing=structuredClone(expected);delete missing[key];const evidence=observe(missing);
      assert.equal(evidence.status,"unverified",key);assert.equal(evidence.actualValue[key],undefined,key);assert.equal(key in JSON.parse(JSON.stringify(evidence.actualValue)),false,key);
      assert.equal(observe({...structuredClone(expected),[key]:null}).status,"unverified",key+" malformed");
    }
    for(const brands of [null,{},[null],["unknown"],[{brand:"Chromium",version:126}]])assert.equal(observe({...structuredClone(expected),brands}).status,"unverified");
    for(const value of [null,[],"unknown",42])assert.equal(observe(value).status,"unverified");
    const low={brands:expected.brands,mobile:expected.mobile,platform:expected.platform};
    assert.deepEqual(JSON.parse(JSON.stringify(observe(low).actualValue)),low);
    assert.equal(observe({...structuredClone(expected),platformVersion:"9.1.0"}).status,"failed");
    assert.equal(observe({...structuredClone(expected),architecture:"arm"}).status,"failed");
    assert.equal(observe({...structuredClone(expected),brands:[]}).status,"failed");
  `], {encoding:"utf8",windowsHide:true,timeout:20000});
});


test("full-version coherence derives owner expectations and preserves missing native evidence", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint,chromiumUserAgentFullVersion,resolveClientHintsFullVersions} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {observationsFromBrowserSnapshot} from "./src/diagnostics-center/browser-evidence.ts";
    for (const ua of ["Chrome/130.7.8.9", "Chromium/130.7.8.9)", "(Chrome/130.7.8.9;)", "Chrome/130.7.8.9"+String.fromCharCode(0xfeff)]) {
      assert.equal(chromiumUserAgentFullVersion(ua),"130.7.8.9",ua);
    }
    for (const ua of [undefined,42,"custom","Chrome/130","Chrome/130.1.2","Chrome/130.1.2.3.4","Chrome/0.1.2.3","NotChrome/130.1.2.3","Chrome/130.1.2.3x","Chrome/130.1.2.3 Chromium/130","Chrome/9007199254740992.0.0.0","Chrome/130.1.2.3"+String.fromCharCode(0x85)]) assert.equal(chromiumUserAgentFullVersion(ua),undefined,String(ua));
    assert.equal(chromiumUserAgentFullVersion("Chrome/9007199254740991.0.0.0"),"9007199254740991.0.0.0");
    const brands=[{brand:"Chromium",version:"777"},{brand:"Google Chrome",version:"130.1.1.1"},{brand:"Other",version:"7"},{brand:"Explicit",version:"1.2.3.4"},{brand:"SameMajor",version:"130"}];
    const fp=createFingerprint({id:"fp",name:"Full versions",schema:{browser:{userAgent:"Chrome/130.7.8.9",majorVersion:130,clientHintsBrands:brands}}});
    const expected={uaFullVersion:"130.7.8.9",fullVersionList:[{brand:"Chromium",version:"130.7.8.9"},{brand:"Google Chrome",version:"130.7.8.9"},{brand:"Other",version:"7.0.0.0"},{brand:"Explicit",version:"1.2.3.4"},{brand:"SameMajor",version:"130.7.8.9"}]};
    assert.deepEqual(resolveClientHintsFullVersions(fp.schema),expected);assert.deepEqual(fp.schema.browser.clientHintsBrands,brands);
    const plan=createExecutionPlan({profileId:"profile",fingerprint:fp,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
    const requirement=plan.requirements.find(r=>r.id==="identity.clientHintsFullVersions");
    assert.equal(requirement.kind,"diagnostic-only");assert.deepEqual(requirement.expectedValue,expected);
    const snapshot={profileId:plan.profileId,sessionId:"fixture",planId:plan.id,collectedAt:new Date().toISOString(),world:"isolated-reader",values:{clientHints:expected},unavailable:{}};
    const observe=(value,extra={})=>observationsFromBrowserSnapshot(plan,{...snapshot,...extra,values:{clientHints:value}}).find(r=>r.requirementId===requirement.id);
    assert.equal(observe(expected).status,"passed");
    assert.equal(observe({...expected,uaFullVersion:"130.7.8.8"}).status,"failed");
    assert.equal(observe({...expected,fullVersionList:[]}).status,"failed");
    assert.equal(observe({...expected,fullVersionList:[{brand:"Chromium",version:"777.0.0.0"}]}).status,"failed");
    for(const value of [undefined,null,42,[],{}, {brands:[]}, {uaFullVersion:expected.uaFullVersion}, {fullVersionList:expected.fullVersionList}, {...expected,uaFullVersion:null}, {...expected,fullVersionList:[null]}, {...expected,fullVersionList:[{brand:"Chromium",version:130}]}]) assert.equal(observe(value).status,"unverified");
    for(const extra of [{profileId:"other"},{world:undefined}]) assert.equal(observe(expected,extra).status,"unverified");
    assert.equal(observationsFromBrowserSnapshot(plan).find(r=>r.requirementId===requirement.id).status,"unverified");
    const unknown=createFingerprint({id:"unknown",name:"Unknown",schema:{browser:{userAgent:"Custom agent"}}});
    assert.equal(resolveClientHintsFullVersions(unknown.schema),undefined);
    const unknownPlan=createExecutionPlan({profileId:"profile",fingerprint:unknown,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
    const row=observationsFromBrowserSnapshot(unknownPlan,{...snapshot,planId:unknownPlan.id}).find(r=>r.requirementId===requirement.id);
    assert.equal(row.status,"unverified");assert.deepEqual(row.actualValue,expected);assert.match(row.message,/no engine-version fallback/);
  `], {encoding:"utf8",windowsHide:true,timeout:20000});
});
