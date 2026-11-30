import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("Proxy Core owns evidence dispatch preserves provider extensions and correlates checker results", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createProxyManagementService,createInMemoryProxyRepository,createProxyCheckResult} from "./src/proxy-core/index.ts";
    import {buildAutomationApiOperations,createLocalAutomationService} from "./src/automation-api/index.ts";
    const repository=createInMemoryProxyRepository(),calls=[];
    const service=createProxyManagementService({repository,checker:{async check(proxy,request){calls.push(request.kind);
      return {...createProxyCheckResult(proxy,request),status:"passed",geoFact:request.kind==="external-facts"?{country:"ZZ"}:undefined,unavailableFacts:undefined};}}});
    await service.create({id:"proxy",type:"http",host:"127.0.0.1",port:12345});
    const route=await service.check({proxyId:"proxy",kind:"route-evidence",targetUrl:"https://example.test/ip"});
    assert.equal(route.route.tunnel,"http-connect");assert.deepEqual(calls,[]);
    const provider=await service.check({proxyId:"proxy",kind:"external-facts"});
    assert.deepEqual(provider.geoFact,{country:"ZZ"});assert.deepEqual(calls,["external-facts"],"A real configured provider extension must remain usable");
    const before=await repository.readLastCheck("proxy");
    for(const mismatch of [{proxyId:"other"},{kind:"tcp-connectivity"}]) {
      const wrong=createProxyManagementService({repository,checker:{async check(proxy,request){return {...createProxyCheckResult(proxy,request),...mismatch};}}});
      await assert.rejects(wrong.check({proxyId:"proxy",kind:"exit-ip"}),/different request/);
      assert.deepEqual(await repository.readLastCheck("proxy"),before);assert.equal(await repository.readLastCheck("other"),undefined);
    }
    const operations=buildAutomationApiOperations();
    for(const id of ["proxy.create","proxy.update"]) {
      const operation=operations.find(item=>item.id===id);
      assert.equal(operation.requestSchema.properties.proxy.properties.credentials.properties.password.type,"string");
      assert.equal(operation.responseSchema.properties.proxy.properties.hasPassword.type,"boolean");
      assert.equal(operation.responseSchema.properties.proxy.properties.credentials,undefined);
    }
    const check=operations.find(item=>item.id==="proxy.check");
    assert.deepEqual(check.requestSchema.properties.kind.enum,["tcp-connectivity","exit-ip","route-evidence","external-facts"]);
    assert.deepEqual(check.requestSchema.required,[]);assert.equal(check.requestSchema.properties.timeoutMs.maximum,30000);
    let checked=0;
    const api=createLocalAutomationService({profilePort:{listProfiles:async()=>[],createProfile:async()=>({})},proxyPort:{check:async()=>{checked++;return{};}},tokenScopes:{reader:["management:read"]}});
    const denied=await api.handle({method:"POST",path:"/v1/proxies/proxy/check",headers:{"x-maskpilot-token":"reader"},body:{}});
    assert.equal(denied.status,403);assert.equal(checked,0);
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});
