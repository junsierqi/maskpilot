import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("Core observations and action projections respect pending and newer runtime commands", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createProfileApplicationService} from "./src/profile-core/index.ts";
    import {toProfileProjection} from "./src/automation-api/projections.ts";
    const records=new Map(), references={fingerprintId:"f",browserStorageId:"s",proxyId:"p",runtimeSettingsId:"r"};
    const repository={async create(p){records.set(p.id,p);},async read(id){return records.get(id);},async update(p){records.set(p.id,p);},async delete(id){records.delete(id);}};
    const gate=()=>{let resolve;const promise=new Promise(done=>resolve=done);return {promise,resolve};};
    let live,launchGate,stopGate,statusGate,statusReads=0,launchFails=false;
    const runtime={async status(){statusReads++;const held=statusGate;return held?held.promise:live;},
      async launch(){if(launchGate)await launchGate.promise;if(launchFails)throw Error("private failure");return {status:"running"};},
      async stop(){if(stopGate)await stopGate.promise;return {status:"stopped"};}};
    const service=createProfileApplicationService({profiles:repository,runtime});
    await service.create({id:"profile",name:"Profile",status:"ready",references});
    await service.create({id:"other",name:"Other",status:"ready",references});
    const tick=()=>new Promise(done=>setImmediate(done));
    launchGate=gate();const launching=service.launch("profile");await tick();
    live="running";const reads=statusReads;
    assert.equal((await service.reconcileStatus("profile")).status,"starting");
    assert.equal(statusReads,reads,"do not observe over an owned transition");
    assert.deepEqual(service.runtimeActions(await service.read("profile")),[]);
    assert.deepEqual(toProfileProjection(await service.read("profile"),service.runtimeActions(await service.read("profile"))).availableActions,[]);
    assert.deepEqual(service.runtimeActions(await service.read("other")),["launch"]);
    launchGate.resolve();assert.equal((await launching).status,"running");launchGate=undefined;
    assert.deepEqual(service.runtimeActions(await service.read("profile")),["stop"]);
    stopGate=gate();const stopping=service.stop("profile");await tick();live="stopped";
    assert.equal((await service.reconcileStatus("profile")).status,"stopping");
    assert.deepEqual(service.runtimeActions(await service.read("profile")),[]);
    stopGate.resolve();assert.equal((await stopping).status,"stopped");stopGate=undefined;
    assert.deepEqual(service.runtimeActions(await service.read("profile")),["launch"]);
    statusGate=gate();const held=statusGate;const observation=service.reconcileStatus("profile");await tick();
    statusGate=undefined;live=undefined;await service.launch("profile");await service.stop("profile");
    held.resolve("running");assert.equal((await observation).status,"stopped");
    assert.equal((await service.read("profile")).status,"stopped","old observation must not resurrect running state");
    launchFails=true;assert.equal((await service.launch("profile")).status,"failed");
    assert.deepEqual(service.runtimeActions(await service.read("profile")),["launch"]);
    assert.deepEqual((await service.read("profile")).references,references);
    console.log(JSON.stringify({validationType:"mock-only",pendingStatePreserved:true,actionsRestored:true,staleObservationRejected:true,independentProfile:true}));
  `], { stdio: "pipe", timeout: 20000, windowsHide: true });
});

test("observed runtime failure records its safe cause once and rejects stale detail observations", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createProfileApplicationService} from './src/profile-core/index.ts';
    const rows=new Map(),events=[],references={fingerprintId:'f',browserStorageId:'s',proxyId:'p',runtimeSettingsId:'r'};
    const repository={async create(p){rows.set(p.id,p)},async read(id){return rows.get(id)},async update(p){rows.set(p.id,p)},async delete(id){rows.delete(id)}};
    let live,held,unavailable=false;
    const runtime={async status(){return live},async launch(){return {status:'running'}},async stop(){return {status:'stopped'}},
      async failureDetails(){if(held)return held;if(unavailable)throw Error('private-details-marker');return {message:'Native storage cleanup was not confirmed.',errorCode:'MP_RUNTIME_NATIVE_SHUTDOWN_UNCONFIRMED'}}};
    const service=createProfileApplicationService({profiles:repository,runtime,operations:{async record(event){events.push(event)}}});
    await service.create({id:'observed',name:'Observed',status:'ready',references});await service.launch('observed');live='failed';
    assert.equal((await service.reconcileStatus('observed')).status,'failed');
    let failures=events.filter(row=>row.kind==='failure');assert.equal(failures.length,1);assert.equal(failures[0].errorCode,'MP_RUNTIME_NATIVE_SHUTDOWN_UNCONFIRMED');
    await service.reconcileStatus('observed');assert.equal(events.filter(row=>row.kind==='failure').length,1);
    live=undefined;await service.launch('observed');live='failed';unavailable=true;
    assert.equal((await service.reconcileStatus('observed')).status,'failed');
    failures=events.filter(row=>row.kind==='failure');assert.equal(failures.length,2);assert.equal(failures[1].errorCode,'MP_PROFILE_RUNTIME_FAILED');assert.equal(JSON.stringify(failures).includes('private-details-marker'),false);
    live=undefined;await service.launch('observed');live='failed';let release;
    held=new Promise(done=>release=done);const pending=service.reconcileStatus('observed');await new Promise(done=>setImmediate(done));
    await service.stop('observed');held=undefined;release({message:'Stale failure',errorCode:'MP_RUNTIME_NATIVE_SHUTDOWN_UNCONFIRMED'});
    assert.equal((await pending).status,'stopped');assert.equal(events.filter(row=>row.kind==='failure').length,2);
    assert.deepEqual((await service.read('observed')).references,references);
    console.log(JSON.stringify({validationType:'mock-only',safeObservedFailureRecorded:true,duplicateFailureSuppressed:true,unavailableDetailsExplicit:true,staleDetailsRejected:true}));
  `], {stdio:"pipe",timeout:20000,windowsHide:true});
});
