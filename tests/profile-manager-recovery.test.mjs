import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("Runtime Adapter inspection verifies existing directory and exact process bindings without mutation", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {mkdtemp,mkdir,writeFile,readFile,readdir,rm,symlink} from 'node:fs/promises';import {existsSync} from 'node:fs';import {tmpdir} from 'node:os';import {join,dirname,resolve} from 'node:path';
    import {inspectChromiumProfile} from './src/runtime-adapter/profile-inspection.ts';
    import {resolveRuntimeProfileDirectory,profileDirectoryKey} from './src/runtime-adapter/profile-directory.ts';
    const root=await mkdtemp(join(tmpdir(),'maskpilot-profile-inspection-'));assert.equal(dirname(resolve(root)),resolve(tmpdir()));
    try {
      const profileId='profile '+String.fromCodePoint(0x3b1),userDataRoot=join(root,'root with spaces'),executablePath=join(root,'product.exe'),otherExe=join(root,'other.exe');
      await writeFile(executablePath,'fixture');await writeFile(otherExe,'fixture');
      const {path}=await resolveRuntimeProfileDirectory({profileId,userDataRoot});const marker=join(path,'.maskpilot-owner.json'),bytes=await readFile(marker);
      const input={profileId,userDataRoot,executablePath},empty={platform:'win32',readProcesses:async()=>[]};
      const before=JSON.stringify(await readdir(root,{recursive:true}));
      assert.equal((await inspectChromiumProfile(input,empty)).state,'absent');
      const row={pid:321,executablePath,arguments:[executablePath,'--maskpilot-profile-id='+profileId,'--user-data-dir='+path]};
      const probe=rows=>inspectChromiumProfile(input,{platform:'win32',readProcesses:async()=>rows});
      assert.equal((await probe([row])).state,'active');
      assert.equal((await probe([{...row,arguments:[...row.arguments,'--','--maskpilot-profile-id=foreign','--user-data-dir=ignored']}])).state,'active');
      assert.equal((await probe([{...row,arguments:[executablePath,'--',...row.arguments.slice(1)]}])).state,'absent');
      assert.equal((await probe([{...row,arguments:[executablePath,'--MASKPILOT-PROFILE-ID',profileId,'--USER-DATA-DIR',path]}])).state,'active');
      assert.equal((await probe([{...row,arguments:[...row.arguments,'--type=renderer']}])).state,'absent');
      const other=join(root,'other root');await mkdir(other);
      for(const item of [{...row,executablePath:otherExe},{...row,arguments:[executablePath,'--maskpilot-profile-id=foreign','--user-data-dir='+path]},{...row,arguments:[executablePath,'--maskpilot-profile-id='+profileId,'--user-data-dir='+other]},{...row,arguments:null},{...row,executablePath:null},{...row,arguments:[executablePath,'--maskpilot-profile-id='+profileId,'--user-data-dir=relative']}])assert.equal((await probe([item])).state,'unavailable');
      assert.equal((await inspectChromiumProfile(input,{platform:'win32',readProcesses:async()=>{throw Error('private-query-error');}})).state,'unavailable');
      assert.equal((await inspectChromiumProfile(input,{platform:'linux',readProcesses:async()=>assert.fail('unsupported platform queried')})).reason,'unsupported-platform');
      await writeFile(marker,JSON.stringify({schemaVersion:1,profileId:'foreign'}));assert.equal((await inspectChromiumProfile(input,empty)).state,'unavailable');await writeFile(marker,bytes);
      await writeFile(marker,'{bad marker');assert.equal((await inspectChromiumProfile(input,empty)).state,'unavailable');assert.equal(await readFile(marker,'utf8'),'{bad marker');await writeFile(marker,bytes);
      const missing=join(root,'missing root');assert.equal((await inspectChromiumProfile({...input,userDataRoot:missing},empty)).state,'unavailable');assert.equal(existsSync(missing),false);
      assert.deepEqual(await readFile(marker),bytes);assert.equal(JSON.stringify((await readdir(root,{recursive:true})).filter(name=>!String(name).startsWith('other root'))),before);
      const previousId='previous-owned',previous=join(userDataRoot,previousId);await mkdir(previous);await writeFile(join(previous,'.maskpilot-owner.json'),JSON.stringify({schemaVersion:1,profileId:previousId}));
      assert.equal((await inspectChromiumProfile({...input,profileId:previousId},empty)).state,'absent');
      const linkedId='linked-owned',linked=join(userDataRoot,'.maskpilot-native-v1',profileDirectoryKey(linkedId));await symlink(previous,linked,'junction');
      assert.equal((await inspectChromiumProfile({...input,profileId:linkedId},empty)).state,'unavailable');

    } finally {await rm(root,{recursive:true,force:true});}
  `], { stdio: "pipe", windowsHide: true, timeout: 20000 });
});

test("Profile Core recovers only confirmed absent sessions under coordination and preserves newer state", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createProfileApplicationService,ProfileRuntimeUnavailableError} from './src/profile-core/index.ts';
    const rows=new Map(),refs={fingerprintId:'f',browserStorageId:'s',proxyId:'p',runtimeSettingsId:'r'},events=[],scopes=[];
    const repository={async list(){return [...rows.values()];},async create(p){rows.set(p.id,p);},async read(id){return rows.get(id);},async update(p){rows.set(p.id,p);},async delete(id){rows.delete(id);}};
    let state='unowned',live,release,entered,stopCalls=0;
    const runtime={async status(){return live;},async inspectUntracked(){assert.ok(scopes.includes('profile-command:one'));if(entered)entered();if(release)await release.promise;return {state};},async launch(){live='running';return {status:'running'};},async stop(){stopCalls++;live='stopped';return {status:'stopped'};}};
    const core=createProfileApplicationService({profiles:repository,runtime,operations:{async record(event){events.push(event);}},coordination:{async run(scope,operation){scopes.push(scope);try{return await operation();}finally{scopes.splice(scopes.lastIndexOf(scope),1);}}}});
    await core.create({id:'one',name:'Original',status:'running',references:refs,annotations:{notes:'Retain notes'}});events.length=0;
    const before=JSON.stringify(await core.read('one'));
    await core.reconcileStatus('one');assert.equal(core.runtimeAvailability(await core.read('one')),'unowned');assert.deepEqual(core.runtimeActions(await core.read('one')),[]);
    await assert.rejects(core.stop('one'),ProfileRuntimeUnavailableError);assert.equal(stopCalls,0);assert.equal(JSON.stringify(await core.read('one')),before);
    state='unavailable';await core.reconcileStatus('one');assert.equal(core.runtimeAvailability(await core.read('one')),'unavailable');assert.equal(JSON.stringify(await core.read('one')),before);
    state='absent';let resolve;release={promise:new Promise(done=>resolve=done)};const inside=new Promise(done=>entered=done);
    const checking=core.reconcileStatus('one');await inside;assert.deepEqual(core.runtimeActions(await core.read('one')),[]);await assert.rejects(core.launch('one'));
    const changed={...await core.read('one'),name:'Newer independent edit'};await repository.update(changed);resolve();await checking;release=undefined;entered=undefined;
    assert.equal((await core.read('one')).status,'running');assert.equal((await core.read('one')).name,'Newer independent edit');assert.equal(events.length,0);
    const originalCreatedAt=(await core.read('one')).createdAt;
    const recovered=await core.reconcileStatus('one');assert.equal(recovered.status,'crashed');assert.deepEqual(recovered.references,refs);assert.equal(recovered.annotations.notes,'Retain notes');assert.deepEqual(recovered.createdAt,originalCreatedAt);
    assert.deepEqual(core.runtimeActions(recovered),['launch']);assert.equal(events.filter(event=>event.kind==='recovery').length,1);
    assert.equal((await core.launch('one')).status,'running');assert.equal(core.runtimeAvailability(await core.read('one')),'owned');
    assert.equal((await core.stop('one')).status,'stopped');assert.equal(stopCalls,1);assert.deepEqual((await core.read('one')).references,refs);
    console.log(JSON.stringify({validationType:'mock-only',unownedAndUnavailablePreserveRecord:true,confirmedAbsenceAllowsRecovery:true,commandCoordinationAndNewerSnapshot:true,normalOwnedStartStop:true}));
  `], { stdio: "pipe", windowsHide: true, timeout: 20000 });
});
