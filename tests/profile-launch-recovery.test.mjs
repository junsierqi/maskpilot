import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("Profile Core recovery enforces lifecycle runtime availability and operation exclusion", () => {
  const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createProfileApplicationService,createProfileLaunchIntent,profileRuntimeActions,ProfileRuntimeUnavailableError} from "./src/profile-core/index.ts";
    import {toProfileProjection} from "./src/automation-api/projections.ts";
    import {createLocalAutomationService,buildAutomationApiOperations} from "./src/automation-api/index.ts";
    for(const operation of buildAutomationApiOperations().filter(op=>["profile.create","profile.update","profile.launch","profile.stop"].includes(op.id))) {
      assert.deepEqual(operation.responseSchema.properties.profile.properties.availableActions.items.enum,["launch","stop"]);
      assert.ok(operation.responseSchema.properties.profile.required.includes("availableActions"));
    }
    const references={fingerprintId:"fp",browserStorageId:"bs",proxyId:"proxy",runtimeSettingsId:"settings"};
    const rows=new Map(),operations=[];let calls=0,live,launchError=false,statusError=false,release,stopError=false,stopRelease;
    const repository={async create(p){rows.set(p.id,p);},async read(id){return rows.get(id);},async update(p){rows.set(p.id,p);},async delete(id){rows.delete(id);}};
    const runtime={async status(){if(statusError)throw Error("private dependency failure");return live;},
      async launch(){calls++;if(release)await release.promise;if(launchError)throw Error("private runtime failure");return {status:"running"};},async stop(){if(stopRelease)await stopRelease;if(stopError)throw Error("private stop failure");return {status:"stopped"};}};
    const service=createProfileApplicationService({profiles:repository,runtime,operations:{async record(o){operations.push(o);}}});
    const add=async(status,id=status)=>service.create({id,name:id,status,references});
    for(const [status,actions] of Object.entries({created:[],ready:["launch"],starting:["stop"],running:["stop"],stopping:[],stopped:["launch"],failed:["launch"],crashed:["launch"],archived:[],unknown:[]})) {
      assert.deepEqual(profileRuntimeActions({status}),actions);
      assert.deepEqual(toProfileProjection({status}).availableActions,actions);
      if(status==="unknown")continue;
      const p=await add(status);
      if(actions.includes("launch")) {
        assert.equal(createProfileLaunchIntent(p).profileId,status);
        assert.equal((await service.launch(status)).status,"running");
        assert.deepEqual((await service.read(status)).references,references);
        assert.equal((await service.stop(status)).status,"stopped");
      } else await assert.rejects(service.launch(status),/not ready/);
    }
    await add("failed","guarded");const before=await service.read("guarded"),beforeCalls=calls,beforeOps=operations.length;
    for(const status of ["running","starting","stopping"]) {live=status;await assert.rejects(service.launch("guarded"),/active runtime/);}
    live="archived";await assert.rejects(service.launch("guarded"),ProfileRuntimeUnavailableError);
    live=undefined;statusError=true;await assert.rejects(service.launch("guarded"),ProfileRuntimeUnavailableError);
    assert.deepEqual(await service.read("guarded"),before);assert.equal(calls,beforeCalls);assert.equal(operations.length,beforeOps);
    const unavailable=createProfileApplicationService({profiles:repository});
    await assert.rejects(unavailable.launch("guarded"),ProfileRuntimeUnavailableError);
    const api=createLocalAutomationService({profilePort:{listProfiles:async()=>[],createProfile:async()=>({}),launchProfile:id=>service.launch(id)},tokenScopes:{owner:["management:write","launch:run"],reader:["management:read"]}});
    const req={method:"POST",path:"/v1/profiles/guarded/launch",headers:{"x-maskpilot-token":"owner","x-maskpilot-request-id":"recovery-unavailable"},body:{}};
    const failure=await api.handle(req);assert.equal(failure.status,503);assert.equal(failure.body.error.code,"MP_AUTOMATION_UNAVAILABLE");assert.equal(JSON.stringify(failure).includes("private dependency"),false);
    assert.equal((await api.handle({...req,headers:{"x-maskpilot-token":"reader"}})).status,403);
    statusError=false;launchError=true;
    for(let i=0;i<2;i++)assert.equal((await service.launch("guarded")).status,"failed");
    assert.equal(operations.filter(o=>o.profileId==="guarded"&&o.kind==="failure").length,2);
    assert.equal(JSON.stringify(operations).includes("private runtime failure"),false);
    launchError=false;let complete;release={promise:new Promise(done=>complete=done)};
    const first=service.launch("guarded");
    await assert.rejects(service.launch("guarded"),/already in progress/);
    await assert.rejects(service.stop("guarded"),/already in progress/);
    await new Promise(done=>setImmediate(done));
    assert.equal((await service.read("guarded")).status,"starting");
    await add("ready","independent");release=undefined;
    assert.equal((await service.launch("independent")).status,"running");
    complete();assert.equal((await first).status,"running");
    assert.equal((await service.stop("guarded")).status,"stopped");
    assert.equal((await service.launch("guarded")).status,"running");
    live="running";stopError=true;
    assert.equal((await service.stop("guarded")).status,"failed");
    await assert.rejects(service.launch("guarded"),/active runtime/);
    stopError=false;live="stopped";assert.equal((await service.launch("guarded")).status,"running");
    let stopComplete;stopRelease=new Promise(done=>stopComplete=done);
    const stopping=service.stop("guarded");await new Promise(done=>setImmediate(done));
    assert.equal((await service.read("guarded")).status,"stopping");
    await assert.rejects(service.launch("guarded"),/already in progress/);
    stopComplete();assert.equal((await stopping).status,"stopped");stopRelease=undefined;
    assert.equal((await service.launch("guarded")).status,"running");
    assert.deepEqual(profileRuntimeActions({status:"failed"}),["launch"]);
    console.log("functional-only recovery state, projection, unavailable, permissions, rollback and concurrency matrices passed");
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
  assert.match(output, /functional-only recovery state/);
});
