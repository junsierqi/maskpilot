import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("bounded Profile actions reject invalid input and Bridge plans enforce ownership and carrier policy", () => {
  const result = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { parseProfileBrowserAction } from "./src/profile-core/index.ts";
    import { createFingerprint } from "./src/fingerprint-core/index.ts";
    import { createBrowserControlExecutionPlan, assertBrowserControlExecutionPlan } from "./src/browser-bridge/index.ts";
    import { createRuntimeExecutionBridge, createInMemoryRuntimeSessionRepository } from "./src/runtime-adapter/index.ts";
    import { createCarrierExecutorRegistry } from "./src/browser-carriers/index.ts";
    import { browserControlAuditProjection, createBrowserControlAudit, serializeBrowserControlAudit } from "./src/diagnostics-center/browser-control-audit.ts";
    for (const input of [null, [], {}, {action:"__proto__"}, {action:"rawCdp"}, {action:"pageState",method:"Runtime.evaluate"},
      {action:"navigate",url:"file:///private"}, {action:"navigate",url:"http://user:private@example.invalid/"},
      {action:"waitForSelector",selector:"input",timeoutMs:-1}, {action:"waitForSelector",selector:"input",timeoutMs:30001},
      {action:"waitForSelector",selector:"input",timeoutMs:1.5}, {action:"screenshot",fullPage:"true"},
      {action:"type",selector:"input",text:"x".repeat(65537)}, {action:"click",selector:""}, {action:"evaluateJson",expression:" "}]) {
      assert.throws(() => parseProfileBrowserAction(input));
    }
    assert.equal(parseProfileBrowserAction({action:"type",selector:"input",text:""}).text, "");
    assert.equal(parseProfileBrowserAction({action:"screenshot"}).fullPage, false);
    assert.equal(parseProfileBrowserAction({action:"navigate",url:"https://example.invalid"}).url, "https://example.invalid/");
    for(const expression of ["(()=>{while(true){}})()", "function(){return 1}", "new Date()", "document.title='changed'", "document.body.onclick",
      "window['constructor']", "window['con'+'structor']", "window.Function", "Object.values(window)",
      "({querySelector:document.write}).querySelector('changed')", "Array.from([{querySelector:document.write}]).at(0).querySelector('changed')",
      "JSON.parse('{}', String)", "({get value(){return 1}})", "({toJSON:document.write})", "Array.from(document.querySelectorAll('a'))", "Array.from(document.querySelectorAll('a'),String)",
      "[".repeat(34)+"0"+"]".repeat(34), "["+Array(260).fill("1").join(",")+"]"]) assert.throws(()=>parseProfileBrowserAction({action:"evaluateJson",expression}));
    for(const expression of ["document.querySelector('#name').value", "document.querySelectorAll('a').length", "({title:document.title,ready:document.readyState})", "({one:1}).one", "JSON.parse('{}').one", "document.body.dataset.once", "[true,1,null]", "'while(true){} function constructor'", "document.querySelector('#name')?.value ?? ''"]) {
      assert.equal(parseProfileBrowserAction({action:"evaluateJson",expression}).expression,expression);
    }
    const configuration = { profileId:"profile-1", fingerprint:createFingerprint({id:"fp",name:"Fixture"}), runtimeSettings:{id:"settings",target:"chromium",headless:true} };
    const intent = { profileId:"profile-1", requestedAt:new Date(), action:{action:"evaluateJson",expression:JSON.stringify("private-expression")} };
    const input = { configuration, intent, actionId:"action-1", sessionId:"session-1", launchPlanId:"launch-1" };
    const plan = createBrowserControlExecutionPlan(input);
    assert.equal(JSON.stringify(plan.requirements).includes("private-expression"), false);
    assert.throws(() => createBrowserControlExecutionPlan({...input,configuration:{...configuration,runtimeSettings:{...configuration.runtimeSettings,allowedCarriers:["args"]}}}));
    assert.throws(() => createBrowserControlExecutionPlan({...input,intent:{...intent,profileId:"other"}}));
    assert.throws(() => assertBrowserControlExecutionPlan({...plan,requirements:[{...plan.requirements[0],kind:"args"}]}));
    const events=[];
    let live={id:"session-1",profileId:"profile-1",planId:"launch-1",status:"running",schemaVersion:1,adapterKind:"chromium",targetBrowser:"chromium",startedAt:new Date(),updatedAt:new Date()};
    let calls=0;
    const adapter={kind:"chromium",launch:async()=>live,shutdown:async()=>live,status:async()=>live,attachCdp:async()=>({}),control:async()=>{calls++;return {evaluation:{value:"authorized-private-result"}};}};
    const bridge=createRuntimeExecutionBridge({adapter,sessions:createInMemoryRuntimeSessionRepository(),carrierRegistry:createCarrierExecutorRegistry([]),events:{record:async event=>events.push(event)}});
    const observed=await bridge.control({plan});
    assert.equal(observed.data.evaluation.value,"authorized-private-result");
    assert.equal(observed.carrierResult.status,"applied");
    assert.equal(JSON.stringify(events).includes("private-expression"),false);
    assert.equal(JSON.stringify(events).includes("authorized-private-result"),false);
    live={...live,profileId:"other"};
    await assert.rejects(bridge.control({plan})); assert.equal(calls,1);
    live={...live,profileId:"profile-1",status:"stopped"};
    await assert.rejects(bridge.control({plan})); assert.equal(calls,1);
    live={...live,status:"running"};
    adapter.control=async()=>{live={...live,status:"stopped"};return {pageState:{title:"stale"}};};
    assert.equal((await bridge.control({plan})).status,"failed");
    const audit=serializeBrowserControlAudit(createBrowserControlAudit({id:"audit-1",profileId:"profile-1",action:"browserControl.evaluateJson",risk:"high",status:"completed",createdAt:new Date(),updatedAt:new Date(),execution:{sessionId:"session-1",launchPlanId:"launch-1",actionPlanId:"action-1",carrier:"cdp",carrierStatus:"applied"}}));
    const projection=browserControlAuditProjection({...audit,payload:{expression:"private-expression",value:"authorized-private-result"},privatePath:"private-path"});
    assert.equal(JSON.stringify(projection).includes("private-"),false);
    assert.throws(()=>browserControlAuditProjection({...audit,status:"invented"}));
    assert.throws(()=>browserControlAuditProjection({...audit,execution:undefined}));
    console.log("bounded-control-fixtures-ok");
  `], { encoding: "utf8", windowsHide: true });
  assert.match(result, /bounded-control-fixtures-ok/);
});

test("Automation API scopes and in-flight replay isolate callers resources and error request IDs", () => {
  const result = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { createLocalAutomationService, createInMemoryAutomationProfilePort, AutomationRouteUnavailableError, buildBrowserControlApiContract } from "./src/automation-api/index.ts";
    const identityService=createLocalAutomationService({profilePort:createInMemoryAutomationProfilePort(),tokenScopes:{read:["management:read","profile:read"]}});
    const identityRequest={method:"GET",path:"/v1/profiles",headers:{"x-maskpilot-token":"read"}};
    const generated=await Promise.all(Array.from({length:20},()=>identityService.handle(identityRequest)));
    assert.equal(new Set(generated.map(response=>response.headers["x-maskpilot-request-id"])).size,20);
    assert.equal((await identityService.handle({...identityRequest,headers:{...identityRequest.headers,"x-maskpilot-request-id":"caller-owned"}})).headers["x-maskpilot-request-id"],"caller-owned");
    const injected=createLocalAutomationService({profilePort:createInMemoryAutomationProfilePort(),requestIdFactory:()=>"injected-id",tokenScopes:{read:["management:read","profile:read"]}});
    assert.equal((await injected.handle(identityRequest)).headers["x-maskpilot-request-id"],"injected-id");
    let release;
    const gate = new Promise(complete => release=complete);
    let calls=0;
    const service=createLocalAutomationService({profilePort:createInMemoryAutomationProfilePort(),tokenScopes:{one:["browser-control:run"],two:["browser-control:run"],read:["management:read"]},runtimePort:{status:async()=>"running",control:async(_id,input)=>{calls++;await gate;return {action:input.action,status:"completed",data:{input:{selector:input.selector}}};}}});
    const request=(token="one",profile="profile-1",selector="#apply",id="request-1")=>({method:"POST",path:"/v1/profiles/"+profile+"/browser-control",headers:{"x-maskpilot-token":token,"idempotency-key":"same-key","x-maskpilot-request-id":id},body:{action:"click",selector}});
    for(const action of buildBrowserControlApiContract().actions) assert.equal((await service.handle({...request("read"),body:{action:action.name}})).status,403);
    assert.equal(calls,0);
    const first=service.handle(request("one","profile-1","#apply","first"));
    const repeated=service.handle(request("one","profile-1","#apply","second"));
    const otherToken=service.handle(request("two"));
    const otherProfile=service.handle(request("one","profile-2"));
    await new Promise(complete=>setImmediate(complete));
    assert.equal(calls,3);
    assert.equal((await service.handle(request("one","profile-1","#different"))).status,409);
    release();
    const responses=await Promise.all([first,repeated,otherToken,otherProfile]);
    assert.equal(responses[0].headers["x-maskpilot-idempotency-replay"],"false");
    assert.equal(responses[1].headers["x-maskpilot-idempotency-replay"],"true");
    assert.equal(responses[1].headers["x-maskpilot-request-id"],"second");
    await service.handle(request()); assert.equal(calls,3);
    let releaseFailure;
    const failureGate=new Promise(complete=>releaseFailure=complete);
    const failing=createLocalAutomationService({profilePort:createInMemoryAutomationProfilePort(),tokenScopes:{one:["browser-control:run"]},runtimePort:{status:async()=>"running",control:async()=>{await failureGate;throw new AutomationRouteUnavailableError("Fixture failure");}}});
    const errorOne=failing.handle(request("one","profile-1","#apply","failure-one"));
    const errorTwo=failing.handle(request("one","profile-1","#apply","failure-two"));
    releaseFailure();
    const errors=await Promise.all([errorOne,errorTwo]);
    assert.equal(errors[0].status,503); assert.equal(errors[1].status,503);
    assert.equal(errors[1].body.requestId,"failure-two"); assert.equal(errors[1].body.error.requestId,"failure-two");
    console.log("control-api-replay-fixtures-ok");
  `], { encoding: "utf8", windowsHide: true });
  assert.match(result, /control-api-replay-fixtures-ok/);
});


test("mock composition classifies a native action timeout as unconfirmed availability while retaining input failures", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createMaskPilotApplication} from "./src/automation-api/composition.ts";
    import {createLocalAutomationService,createInMemoryAutomationProfilePort} from "./src/automation-api/index.ts";
    const app=createMaskPilotApplication({runtimeAdapter:{kind:"chromium",launch:async()=>{},shutdown:async()=>{},status:async()=>undefined,attachCdp:async()=>({})}});
    await app.seedProfileResources({profileId:"profile-1",profileName:"Fixture",fingerprintId:"fp",browserStorageId:"bs",proxyId:"proxy",runtimeSettingsId:"settings"});
    let code="MP_BROWSER_ACTION_TIMEOUT";
    app.profiles.reconcileStatus=async()=>{};
    app.profiles.controlBrowser=async()=>({action:"navigate",profileId:"profile-1",status:"failed",code,message:code==="MP_BROWSER_ACTION_TIMEOUT"?"Browser navigation timed out.":"Controlled failure.",sessionId:"session",launchPlanId:"launch",actionPlanId:"action",carrierResult:{kind:"cdp",status:"failed"}});
    const service=createLocalAutomationService({profilePort:createInMemoryAutomationProfilePort(),tokenScopes:{fixture:["browser-control:run"]},runtimePort:{status:async()=>"running",control:(id,input,context)=>app.controlBrowserForProfile(id,input,context?.requestId)}});
    const request={method:"POST",path:"/v1/profiles/profile-1/browser-control",headers:{"x-maskpilot-token":"fixture"},body:{action:"navigate",url:"https://example.test/"}};
    const timeout=await service.handle(request);assert.equal(timeout.status,503);assert.equal(timeout.body.error.details.reason,"browser-control-timeout");assert.equal(timeout.body.error.details.outcome,"unconfirmed");
    code="MP_BROWSER_RUNTIME_UNAVAILABLE";assert.equal((await service.handle(request)).status,503);
    code="MP_BROWSER_SELECTOR_INVALID";assert.equal((await service.handle(request)).status,400);
    const audits=await app.browserControlAuditEvents("profile-1");assert.equal(audits.length,3);assert.ok(audits.every(event=>event.status==="failed"&&event.execution.carrierStatus==="failed"));
  `], {stdio:"pipe",windowsHide:true});
});
