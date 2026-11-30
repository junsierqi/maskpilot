import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("actual subprocess exit outcomes and owner contracts cannot turn a crash into successful shutdown", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {spawn} from 'node:child_process';
    import {closeChromiumProcess,waitForChromiumReady,terminateChromiumProcess} from './src/runtime-adapter/chromium-process.ts';
    import {EventEmitter} from 'node:events';
    import {RuntimeProcessExitError,createInMemoryRuntimeSessionRepository,createRuntimeExecutionBridge} from './src/runtime-adapter/index.ts';
    import {createProfile,createProfileApplicationService} from './src/profile-core/index.ts';
    import {profileOperationResponse} from './src/automation-api/responses.ts';
    for(const code of [0,23]) {
      const child=spawn(process.execPath,['-e','process.exit('+code+')'],{windowsHide:true,stdio:'ignore'});
      await new Promise((done,reject)=>{child.once('error',reject);child.once('exit',done);});
      if(code===0) await closeChromiumProcess(child,{});
      else {
        await assert.rejects(closeChromiumProcess(child,{}),RuntimeProcessExitError);
        await assert.rejects(waitForChromiumReady(child,1234),RuntimeProcessExitError);
      }
    }
    const owned=spawn(process.execPath,['-e','console.log("ready");setInterval(()=>{},1000)'],{windowsHide:true,stdio:['ignore','pipe','ignore']});
    const ended=new Promise((done,reject)=>{owned.once('error',reject);owned.once('exit',done);});
    await new Promise(done=>owned.stdout.once('data',done));owned.kill();await ended;
    await assert.rejects(closeChromiumProcess(owned,{}),RuntimeProcessExitError);
    // Synthetic callback scheduling distinguishes accepted force from an already-queued exit.
    for(const accepted of [false,true])for(const synchronous of [false,true]) {
      const queued=Object.assign(new EventEmitter(),{pid:1,exitCode:null,signalCode:null});
      queued.kill=()=>{const exit=()=>{queued.exitCode=0;queued.emit('exit',0,null);};if(synchronous)exit();else queueMicrotask(exit);return accepted;};
      assert.equal(await terminateChromiumProcess(queued),accepted);
      assert.equal(queued.listenerCount('exit'),0);
      assert.equal(queued.exitCode,0);
    }
    const initial={id:'runtime',profileId:'owner',planId:'plan',status:'running'};
    const delayed=spawn(process.execPath,['-e','console.log("ready");setTimeout(()=>process.exit(0),4200)'],{windowsHide:true,stdio:['ignore','pipe','ignore']});
    const delayedExit=new Promise((done,reject)=>{delayed.once('error',reject);delayed.once('exit',done);});
    try {
      await new Promise(done=>delayed.stdout.once('data',done));
      await closeChromiumProcess(delayed,{});
      await delayedExit;assert.equal(delayed.exitCode,0);assert.equal(delayed.signalCode,null);
    } finally {if(delayed.exitCode===null&&delayed.signalCode===null){delayed.kill();await delayedExit;}}
    for(const status of ['crashed','failed','running']) {
      const sessions=createInMemoryRuntimeSessionRepository(),events=[];await sessions.save(initial);
      const runtime=createRuntimeExecutionBridge({sessions,carrierRegistry:{},adapter:{shutdown:async()=>({...initial,status})},events:{record:async event=>events.push(event)}});
      await assert.rejects(runtime.shutdown(initial.id,new Date()));
      assert.equal((await sessions.read(initial.id)).status,status);assert.equal(events.some(event=>event.kind==='stopped'),false);
    }
    const records=new Map(),events=[];let observed='stopped';
    const references={fingerprintId:'fp',browserStorageId:'storage',proxyId:'proxy',runtimeSettingsId:'settings'};
    records.set('owner',createProfile({id:'owner',name:'Owner',status:'ready',references}));
    const service=createProfileApplicationService({profiles:{read:async id=>records.get(id),list:async()=>[...records.values()],create:async p=>records.set(p.id,p),update:async p=>records.set(p.id,p),delete:async id=>records.delete(id)},
      operations:{record:async event=>events.push(event)},runtime:{launch:async()=>{observed='running';return{status:'running'};},stop:async()=>{observed='crashed';return{status:'crashed',errorCode:'MP_RUNTIME_ABNORMAL_EXIT'};},status:async()=>observed}});
    await service.launch('owner');const crashed=await service.stop('owner');
    assert.equal(crashed.status,'crashed');assert.equal(service.runtimeAvailability(crashed),'inactive');assert.deepEqual(service.runtimeActions(crashed),['launch']);
    assert.equal(profileOperationResponse('stop','owner',crashed,{'x-maskpilot-request-id':'fixture'}).status,503);
    assert.equal(events.at(-1).errorCode,'MP_RUNTIME_ABNORMAL_EXIT');
    await service.launch('owner');observed='crashed';await service.reconcileStatus('owner');
    assert.equal(records.get('owner').status,'crashed');assert.equal(events.at(-1).errorCode,'MP_PROFILE_RUNTIME_CRASHED');
    const count=events.length;await service.reconcileStatus('owner');assert.equal(events.length,count);
    console.log(JSON.stringify({validationType:'fixture-only actual Node exits plus mock-only runtime/Profile contract controls',normalBrowserOrDesktopProven:false}));
  `], { encoding: "utf8", windowsHide: true, timeout: 30000 });
});
