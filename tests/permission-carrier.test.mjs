import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("native permission scope derives only from effective scoped Bridge commands without rewriting Core data", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createFingerprint} from './src/fingerprint-core/index.ts';
    import {createExecutionPlan} from './src/browser-bridge/index.ts';
    import {buildChromiumRuntimeConfiguration} from './src/browser-carriers/chromium-runtime-config.ts';
    for(const [permissions,enabled] of [
      [[],false],[[{name:'geolocation',state:'granted'}],false],
      [[{name:'geolocation',state:'default',origin:'https://scope.example/a'}],false],
      [[{name:'geolocation',state:'denied',origin:'https://scope.example/a'}],true],
      [[{name:'geolocation',state:'granted',origin:'https://scope.example/a'},{name:'geolocation',state:'default',origin:'https://scope.example/b'}],false]
    ]){
      const fingerprint=createFingerprint({id:'scope',name:'Scope',schema:{capabilities:{permissions}}});
      const before=JSON.stringify(fingerprint);const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};freeze(fingerprint);
      const plan=createExecutionPlan({profileId:'profile',fingerprint,runtimeSettings:{id:'settings',target:'chromium',headless:true}});
      assert.deepEqual(buildChromiumRuntimeConfiguration(plan).fingerprint.permissions,enabled?{originScope:'requesting-origin'}:undefined);
      assert.equal(JSON.stringify(fingerprint),before);
    }
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});

test("native permission carrier retains defaults and maps explicit origin commands without unsafe fallback", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {createPermissionCarrierExecutor,createRuntimeScriptCarrierExecutor} from "./src/browser-carriers/index.ts";
    import {chromiumPermissionCommands} from "./src/browser-carriers/chromium-permissions.ts";
    const fp=createFingerprint({id:"fp",name:"Permissions",schema:{capabilities:{permissions:[{name:"geolocation",state:"granted",origin:"https://example.test/path"}]}}});
    const freeze=value=>{if(value&&typeof value==="object"){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};freeze(fp);
    const before=JSON.stringify(fp),plan=createExecutionPlan({profileId:"profile",fingerprint:fp,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
    const requirement=plan.requirements.find(row=>row.id==="capabilities.permissions");assert.equal(requirement.kind,"cdp");assert.equal(JSON.stringify(fp),before);
    const executor=createPermissionCarrierExecutor(),commands=[];
    const context={planId:plan.id,profileId:"profile",target:"chromium",runtimeSessionId:"session",runtime:{setPermission:async command=>commands.push(command)}};
    assert.equal((await executor.execute(requirement,{})).status,"unsupported");
    assert.equal((await createRuntimeScriptCarrierExecutor("hook").execute({...requirement,kind:"hook"},{})).status,"unsupported");
    assert.equal((await executor.execute(requirement,context)).status,"applied");
    assert.deepEqual(commands,[{permission:{name:"geolocation"},setting:"granted",origin:"https://example.test"}]);
    const records=[{name:"geolocation",state:"denied",origin:"https://example.test/a"},{name:"geolocation",state:"default",origin:"https://example.test/b"},
      {name:"notifications",state:"granted"},{name:"notifications",state:"prompt"}];
    assert.deepEqual(chromiumPermissionCommands(records),[{permission:{name:"notifications"},setting:"prompt"}]);
    for(const value of [[],[{name:"geolocation",state:"default"}]])assert.equal((await executor.execute({...requirement,expectedValue:value},{})).status,"skipped");
    for(const value of [null,{},[null],[{name:4,state:"granted"}],[{name:"x",state:"bad"}],[{name:"x",state:"granted",origin:4}]]) {
      const size=commands.length;assert.equal((await executor.execute({...requirement,expectedValue:value},context)).status,"failed");assert.equal(commands.length,size);
    }
    const failed=await executor.execute(requirement,{...context,runtime:{setPermission:async()=>{throw Error("private transport details");}}});
    assert.equal(failed.status,"failed");assert.ok(!JSON.stringify(failed).includes("private transport details"));
    assert.equal((await executor.execute({...requirement,id:"unknown"},context)).status,"unsupported");
  `], { stdio: "pipe" });
});

test("runtime completion applies carriers before startup and cleans up carrier and startup failures", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {createDefaultCarrierExecutorRegistry} from "./src/browser-carriers/index.ts";
    import {createRuntimeExecutionBridge,createInMemoryRuntimeSessionRepository,createRuntimeSession,markRuntimeSessionRunning,stopRuntimeSession,RuntimeAdapterError,RuntimeNativeConfigurationError,RuntimeCookieStoreUnavailableError} from "./src/runtime-adapter/index.ts";
    const plan=createExecutionPlan({profileId:"profile",fingerprint:createFingerprint({id:"fp",name:"Permissions",schema:{capabilities:{permissions:[{name:"geolocation",state:"denied"}]}}}),runtimeSettings:{id:"settings",target:"chromium",headless:true}});
    for(const failure of ["none","carrier","startup","native-readiness","no-completion","native-plan","empty-plan","cookie-readiness","cleanup-unknown","cleanup-foreign-id","cleanup-foreign-profile","cleanup-foreign-plan","cleanup-active"]) {
      const nativePlan={...plan,requirements:plan.requirements.filter(row=>row.kind!=="cdp")};
      const steps=[],sessions=createInMemoryRuntimeSessionRepository(),request={sessionId:"session",plan:failure==="empty-plan"?{...plan,requirements:[]}:failure==="native-plan"?nativePlan:plan,adapterKind:"chromium",startupUrl:"https://startup.test",requestedAt:new Date()};
      let launched;
      const adapter={kind:"chromium",launch:async input=>{steps.push("launch");assert.equal(input.deferStartupUntilCarriers,failure==="no-completion"?undefined:true);assert.equal(input.startupUrl,request.startupUrl);launched=markRuntimeSessionRunning(createRuntimeSession({request:input}));return launched;},
        carrierRuntime:()=>({setPermission:async()=>{steps.push("permission");if(failure==="carrier")throw Error("transport");}}),
        shutdown:async id=>{steps.push("shutdown");assert.equal(id,request.sessionId);if(failure==="cleanup-unknown")return undefined;if(failure==="cleanup-active")return launched;const stopped=stopRuntimeSession(launched);if(failure==="cleanup-foreign-id")return {...stopped,id:"foreign"};if(failure==="cleanup-foreign-profile")return {...stopped,profileId:"foreign"};if(failure==="cleanup-foreign-plan")return {...stopped,planId:"foreign"};return stopped;},status:async()=>undefined,attachCdp:async()=>{},
        ...(failure==="no-completion"?{}:{completeLaunch:async()=>{steps.push("startup");if(failure==="startup"||failure.startsWith("cleanup-"))throw Error("navigation");if(failure==="cookie-readiness")throw new RuntimeCookieStoreUnavailableError("unavailable");if(failure==="native-readiness")throw new RuntimeNativeConfigurationError("unsupported");}})};
      const execution=createRuntimeExecutionBridge({adapter,carrierRegistry:createDefaultCarrierExecutorRegistry(),sessions}).launch(request);
      if(failure.startsWith("cleanup-")) {
        await assert.rejects(execution,failure==="cleanup-unknown"?Error:RuntimeAdapterError);
        assert.deepEqual(steps,["launch","permission","startup","shutdown"]);
        const retained=await sessions.read("session");assert.equal(retained.status,"failed");assert.equal(retained.failure.code,"MP_RUNTIME_STARTUP_FAILED");
        continue;
      }
      const result=await execution;
      if(failure==="carrier") {assert.equal(result.session.status,"failed");assert.deepEqual(steps,["launch","permission","shutdown"]);}
      else if(failure==="startup") {assert.equal(result.session.failure.code,"MP_RUNTIME_STARTUP_FAILED");assert.deepEqual(steps,["launch","permission","startup","shutdown"]);assert.equal(result.carrierResults.find(row=>row.requirementId==="capabilities.permissions").status,"applied");}
      else if(failure==="cookie-readiness") {assert.equal(result.session.status,"failed");assert.equal(result.session.failure.code,"MP_RUNTIME_COOKIE_STORE_UNAVAILABLE");assert.deepEqual(steps,["launch","permission","startup","shutdown"]);assert.equal(result.carrierResults.find(row=>row.requirementId==="capabilities.permissions").status,"applied");}
      else if(failure==="native-readiness") {assert.equal(result.session.status,"failed");assert.equal(result.session.failure.code,"MP_RUNTIME_TIMEZONE_UNSUPPORTED");assert.equal(result.carrierResults.find(row=>row.requirementId==="locale.timezone").status,"failed");assert.deepEqual(steps,["launch","permission","startup","shutdown"]);}
      else {assert.equal(result.session.status,"running");assert.deepEqual(steps,failure==="none"?["launch","permission","startup"]:["native-plan","empty-plan"].includes(failure)?["launch","startup"]:["launch","permission"]);}
      assert.equal((await sessions.read("session")).status,result.session.status);
    }
  `], { stdio: "pipe" });
});
