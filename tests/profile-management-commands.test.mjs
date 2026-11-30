import "../scripts/artifacts/environment.mjs";
﻿import { execFileSync } from "node:child_process";
import test from "node:test";

test("Profile management commands guard preparation, active bindings and unavailable stop without losing state", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createProfileApplicationService, ProfileRuntimeUnavailableError} from "./src/profile-core/index.ts";
    const rows=new Map(), refs={fingerprintId:"f",browserStorageId:"s",proxyId:"p",runtimeSettingsId:"r"};
    const repository={async list(){return [...rows.values()];},async create(p){rows.set(p.id,p);},async read(id){return rows.get(id);},async update(p){rows.set(p.id,p);},async delete(id){rows.delete(id);}};
    let live, prepared=0, rejectOwner=false, entered, release;
    const runtime={async status(){return live;},async launch(){live="running";return {status:"running"};},async stop(){throw new ProfileRuntimeUnavailableError();}};
    const core=createProfileApplicationService({profiles:repository,runtime,resources:{async validate(id,references){if(rejectOwner)throw Error("owner rejected");assert.equal(references.browserStorageId,"s");}}});
    await core.create({id:"one",name:"One",status:"ready",references:refs});
    const preparation={async apply(){prepared++;}};
    await assert.rejects(core.create({id:"one",name:"Duplicate",references:refs},preparation));
    await assert.rejects(core.update("absent",{name:"Missing"},preparation));assert.equal(prepared,0);
    rejectOwner=true;const original=await core.read("one");await assert.rejects(core.update("one",{name:"Rejected"}));assert.equal(await core.read("one"),original);rejectOwner=false;
    const gate=new Promise(done=>release=done), started=new Promise(done=>entered=done);
    const saving=core.update("one",{name:"Saved"},{async apply(){entered();await gate;}});await started;
    assert.deepEqual(core.configurationActions(original),{delete:false,edit:false,bindResources:false,initializeCookies:false});
    await assert.rejects(core.launch("one"));release();await saving;
    await core.launch("one");const running=await core.read("one");
    assert.deepEqual(core.configurationActions(running),{delete:false,edit:true,bindResources:false,initializeCookies:false});
    await assert.rejects(core.update("one",{references:{proxyId:"next"}},preparation));
    await assert.rejects(core.update("one",{},{...preparation,requiresInactiveRuntime:true}));assert.equal(prepared,0);
    await core.update("one",{name:"Running metadata"});assert.equal((await core.read("one")).name,"Running metadata");
    const beforeStop=await core.read("one");await assert.rejects(core.stop("one"),ProfileRuntimeUnavailableError);assert.deepEqual(await core.read("one"),beforeStop);
    await assert.rejects(core.delete("one"));let deleted=false;
    await assert.rejects(core.withUnboundResource("proxyId","p",async()=>{deleted=true;}));assert.equal(deleted,false);
    await core.withUnboundResource("proxyId","unused",async()=>{deleted=true;});assert.equal(deleted,true);
    live="stopped";await core.reconcileStatus("one");await core.update("one",{references:{proxyId:"next"}},preparation);assert.equal(prepared,1);
  `], { stdio: "pipe", timeout: 20000, windowsHide: true });
});

test("Profile Proxy binding requires Profile write permission before dispatching a management port", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createLocalAutomationService} from "./src/automation-api/index.ts";
    let calls=0;
    const api=createLocalAutomationService({tokenScopes:{limited:["management:write"],allowed:["management:write","profile:write"]},proxyPort:{async bindProfile(profileId,proxyId){calls++;return {profileId,proxyId};}}});
    const request=token=>api.handle({method:"POST",path:"/v1/profiles/one/proxy",headers:{"x-maskpilot-token":token},body:{proxyId:"p"}});
    assert.equal((await request("limited")).status,403);assert.equal(calls,0);
    assert.equal((await request("allowed")).status,200);assert.equal(calls,1);
  `], { stdio: "pipe", timeout: 20000, windowsHide: true });
});
