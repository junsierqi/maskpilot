import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rename, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { cleanupNativeFixture } from "./helpers/native-fixture-cleanup.mjs";

const run = code => execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", code], { stdio: "pipe", timeout: 30000, windowsHide: true });

test("Profile seed retains the filesystem coordination cause without exposing it as public error data", () => run(`
  import assert from 'node:assert/strict';import {mkdtemp,mkdir,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join,dirname,resolve} from 'node:path';
  import {createMaskPilotApplication} from './src/automation-api/composition.ts';
  import {ProfileRuntimeUnavailableError} from './src/profile-core/index.ts';
  import {PersistenceCoordinationError} from './src/persistence/index.ts';
  const root=await mkdtemp(join(tmpdir(),'maskpilot-seed-cause-'));assert.equal(dirname(root),resolve(tmpdir()));
  try {
    await mkdir(join(root,'idempotencyRecords.json'));
    const app=createMaskPilotApplication({persistenceRoot:root});
    await assert.rejects(app.seedProfileResources({profileId:'seed',profileName:'Seed',fingerprintId:'fp',browserStorageId:'bs',proxyId:'proxy',runtimeSettingsId:'settings'}),error=>{
      assert.ok(error instanceof ProfileRuntimeUnavailableError);
      assert.ok(error.cause instanceof PersistenceCoordinationError);
      assert.equal(error.cause.phase,'acquire');assert.equal(error.cause.cause.code,'EISDIR');
      assert.equal(error.message,'Profile management is busy or unavailable.');
      assert.equal(Object.getOwnPropertyDescriptor(error,'cause').enumerable,false);
      assert.equal(JSON.stringify(error).includes(root),false);assert.equal(JSON.stringify(error).includes('EISDIR'),false);
      return true;
    });
    assert.deepEqual(await app.profiles.list(),[]);
  }finally{await rm(root,{recursive:true,force:true});}
`));

test("real Local API seed exposes internal causes only in local startup stderr and returns a safe public storage error", { timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-seed-transport-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-seed-transport-"));
  const file = join(root, "persistence", "idempotencyRecords.json"), backup = join(root, "coordination-backup.json");
  let api, failure, backedUp = false;
  try {
    await mkdir(file, { recursive: true });
    await assert.rejects(startLocalApi(root), error => {
      assert.match(error.message, /ProfileRuntimeUnavailableError/u);
      assert.match(error.message, /PersistenceCoordinationError/u);
      assert.match(error.message, /EISDIR/u);
      return true;
    });
    await rmdir(file); api = await startLocalApi(root);
    await rename(file, backup); backedUp = true; await mkdir(file);
    const response = await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: "blocked-seed", name: "Blocked seed", fingerprintId: "blocked-fp", browserStorageId: "blocked-bs", proxyId: "blocked-proxy", runtimeSettingsId: "blocked-settings"
    } } });
    assert.equal(response.status, 503);
    assert.equal(response.body.error.message, "Profile management is busy or unavailable.");
    const publicBody = JSON.stringify(response.body);
    for (const privateValue of ["EISDIR", "PersistenceCoordinationError", "cause", root, "idempotencyRecords.json"]) assert.equal(publicBody.includes(privateValue), false, privateValue);
    const profiles = await api.request("/v1/profiles"); assert.equal(profiles.status, 200);
    assert.equal(profiles.body.profiles.some(profile => profile.id === "blocked-seed"), false);
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-seed-transport-", failure, operations: [
      async () => { if (backedUp) { await rmdir(file); await rename(backup, file); } },
      () => api?.stop()
    ] });
  }
});

test("conditional insertion distinguishes conflicts from unavailable storage without replacing records", () => run(`
  import assert from 'node:assert/strict';import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join,dirname,resolve} from 'node:path';
  import {createPersistenceRepositories,PersistenceRecordConflictError} from './src/persistence/index.ts';
  const root=await mkdtemp(join(tmpdir(),'maskpilot-review-conflict-'));assert.equal(dirname(root),resolve(tmpdir()));
  try { for(const backend of ['memory','file-store']) {
    const repository=createPersistenceRepositories({backend,fileStoreRoot:root}).proxies;
    const now=new Date(),record={dataset:'proxies',id:'same',version:1,data:{value:'original'},createdAt:now,updatedAt:now};
    await repository.put(record,{ifAbsent:true});
    await assert.rejects(repository.put({...record,data:{value:'replacement'}},{ifAbsent:true}),error=>error instanceof PersistenceRecordConflictError&&error.dataset==='proxies');
    assert.equal((await repository.get('same')).data.value,'original');
  }} finally {await rm(root,{recursive:true,force:true});}
`));

test("coordination serializes live owners and recovers callback and release failures without deleting foreign ownership", () => run(`
  import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
  import {createInMemoryPersistenceRepository,createPersistenceCoordinator,PersistenceCoordinationError} from './src/persistence/index.ts';
  const repository=createInMemoryPersistenceRepository('idempotencyRecords');
  const a=createPersistenceCoordinator(repository,{timeoutMs:40}),b=createPersistenceCoordinator(repository,{timeoutMs:40});
  let release,entered;const ready=new Promise(r=>entered=r),held=new Promise(r=>release=r);
  const first=a.run('same',async()=>{entered();await held;return 'first';});await ready;
  let secondRan=false;await assert.rejects(b.run('same',async()=>{secondRan=true;}),PersistenceCoordinationError);assert.equal(secondRan,false);
  assert.equal(await b.run('other',async()=>42),42,'unrelated scopes remain available');
  release();assert.equal(await first,'first');assert.equal(await b.run('same',async()=>43),43);
  await assert.rejects(a.run('throws',async()=>{throw new Error('callback');}),/callback/);
  assert.equal(await b.run('throws',async()=>44),44);
  let failRelease=true;
  const faulty={...repository,async mutate(id,transform){return repository.mutate(id,current=>{const next=transform(current);if(next===undefined&&failRelease)throw new Error('controlled release failure');return next;});}};
  await assert.rejects(createPersistenceCoordinator(faulty).run('release',async()=>1),e=>e instanceof PersistenceCoordinationError&&e.phase==='release');
  failRelease=false;assert.equal(await b.run('release',async()=>45),45,'inactive same-process ownership is recoverable');
  const key='coordination:'+createHash('sha256').update('corrupt').digest('hex');
  const now=new Date();await repository.put({dataset:'idempotencyRecords',id:key,version:1,createdAt:now,updatedAt:now,data:{kind:'unknown',pid:process.pid,token:'foreign'}});
  const before=await repository.get(key);await assert.rejects(a.run('corrupt',async()=>assert.fail('corrupt lease cannot execute')),PersistenceCoordinationError);assert.deepEqual(await repository.get(key),before);
  for(const timeoutMs of [0,NaN,30001])assert.throws(()=>createPersistenceCoordinator(repository,{timeoutMs}));
`));

test("independent file-store workers preserve live leases and reclaim an exited owner after its command dies", () => run(`
  import assert from 'node:assert/strict';import {spawn} from 'node:child_process';import {once} from 'node:events';
  import {mkdtemp,rm,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
  import {createPersistenceRepositories,createPersistenceCoordinator,PersistenceCoordinationError} from './src/persistence/index.ts';
  const root=await mkdtemp(join(tmpdir(),'maskpilot-coordination-'));let child,exit;
  try{
    const worker=\
      "import {createPersistenceRepositories,createPersistenceCoordinator} from './src/persistence/index.ts';"+
      "const r=createPersistenceRepositories({backend:'file-store',fileStoreRoot:process.env.MASKPILOT_COORDINATION_ROOT});"+
      "await createPersistenceCoordinator(r.idempotencyRecords).run('held',async()=>{process.stdout.write('READY\\\\n');process.stdin.resume();await new Promise(resolve=>process.stdin.once('end',resolve));});";
    child=spawn(process.execPath,['--import','tsx','--input-type=module','-e',worker],{env:{...process.env,MASKPILOT_COORDINATION_ROOT:root},stdio:['pipe','pipe','pipe'],windowsHide:true});
    exit=once(child,'exit');let stderr='';child.stderr.on('data',chunk=>stderr+=chunk);
    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('worker readiness: '+stderr)),10000);child.stdout.on('data',chunk=>{if(String(chunk).includes('READY')){clearTimeout(timer);resolve();}});child.once('exit',()=>{clearTimeout(timer);reject(new Error('early worker exit: '+stderr));});});
    const repositories=createPersistenceRepositories({backend:'file-store',fileStoreRoot:root});
    const coordinator=createPersistenceCoordinator(repositories.idempotencyRecords);
    const shortWait=createPersistenceCoordinator(repositories.idempotencyRecords,{timeoutMs:80});
    const path=join(root,'idempotencyRecords.json'),before=await readFile(path,'utf8');
    await assert.rejects(shortWait.run('held',async()=>assert.fail('live owner must exclude another process')),PersistenceCoordinationError);
    assert.equal(await readFile(path,'utf8'),before,'failed acquisition leaves the live owner record byte-for-byte intact');
    assert.equal(await coordinator.run('independent',async()=>46),46,'data-file locks are not held across the worker await');
    child.kill();await exit;child=undefined;
    assert.equal(await coordinator.run('held',async()=>47),47,'an exited process cannot retain a command forever');
    assert.deepEqual((await repositories.idempotencyRecords.list()).records,[]);
  }finally{if(child){child.kill();await exit;}await rm(root,{recursive:true,force:true});}
`));


test("busy lease polling avoids write-lock contention and still rechecks every atomic claim", () => run(`
  import assert from 'node:assert/strict';
  import {createInMemoryPersistenceRepository,createPersistenceCoordinator,PersistenceCoordinationError} from './src/persistence/index.ts';
  const repository=createInMemoryPersistenceRepository('idempotencyRecords');
  let finish,entered;const ready=new Promise(r=>entered=r),held=new Promise(r=>finish=r);
  const owner=createPersistenceCoordinator(repository).run('held',async()=>{entered();await held;});await ready;
  let writes=0,reads=0;
  const observed={...repository,async get(id){reads++;return repository.get(id);},async mutate(id,transform){writes++;return repository.mutate(id,transform);}};
  try {
    await assert.rejects(createPersistenceCoordinator(observed,{timeoutMs:40}).run('held',async()=>assert.fail('live lease cannot execute')),e=>e instanceof PersistenceCoordinationError&&e.phase==='acquire');
    assert.equal(writes,0,'waiting on a known live lease must not take the shared write lock');assert.ok(reads>0);
    // A stale absent read cannot displace a live owner in the atomic claim.
    await assert.rejects(createPersistenceCoordinator({...observed,async get(){return undefined;}},{timeoutMs:40}).run('held',async()=>assert.fail('atomic winner must remain owner')),PersistenceCoordinationError);
    assert.ok(writes>0);const before=await repository.list();
    const unavailable={...repository,async get(){throw Object.assign(new Error('controlled read unavailable'),{code:'EACCES'});}};
    await assert.rejects(createPersistenceCoordinator(unavailable).run('other',async()=>assert.fail('failed reads must not execute')),e=>e instanceof PersistenceCoordinationError&&e.cause.code==='EACCES');
    assert.deepEqual(await repository.list(),before);
  }finally{finish();await owner;}
  assert.equal(await createPersistenceCoordinator(observed).run('held',async()=>48),48);
`));


test("same-coordinator contenders cannot overtake a delayed older acquisition", () => run(`
  import assert from 'node:assert/strict';
  import {createInMemoryPersistenceRepository,createPersistenceCoordinator} from './src/persistence/index.ts';
  const repository=createInMemoryPersistenceRepository('idempotencyRecords');
  let reads=0,unblockRead,releaseOwner,entered;
  const delayedRead=new Promise(r=>unblockRead=r),ready=new Promise(r=>entered=r),held=new Promise(r=>releaseOwner=r);
  const observed={...repository,async get(id){if(++reads===2)await delayedRead;return repository.get(id);}};
  const coordinator=createPersistenceCoordinator(observed,{timeoutMs:1000}),order=[];
  const owner=coordinator.run('same',async()=>{entered();await held;});await ready;
  const older=coordinator.run('same',async()=>{order.push('older');});
  const newer=coordinator.run('same',async()=>{order.push('newer');});
  releaseOwner();await owner;
  try{await new Promise(r=>setTimeout(r,80));assert.deepEqual(order,[],'newer acquisition cannot bypass the delayed older contender');}
  finally{unblockRead();await Promise.all([older,newer]);}
  assert.deepEqual(order,['older','newer']);
`));


test("queued timeouts preserve the live predecessor and independently release other scopes", () => run(`
  import assert from 'node:assert/strict';
  import {createInMemoryPersistenceRepository,createPersistenceCoordinator,PersistenceCoordinationError} from './src/persistence/index.ts';
  const repository=createInMemoryPersistenceRepository('idempotencyRecords'),coordinator=createPersistenceCoordinator(repository,{timeoutMs:60});
  let releaseOwner,entered;const ready=new Promise(r=>entered=r),held=new Promise(r=>releaseOwner=r);
  const owner=coordinator.run('same',async()=>{entered();await held;});await ready;
  try{
    const expired=coordinator.run('same',async()=>assert.fail('expired queued work cannot execute'));
    await assert.rejects(expired,e=>e instanceof PersistenceCoordinationError&&e.phase==='acquire');
    assert.equal(await coordinator.run('independent',async()=>49),49);
    const following=coordinator.run('same',async()=>assert.fail('expired predecessor cannot release a live owner'));
    await assert.rejects(following,PersistenceCoordinationError);
    assert.equal((await repository.list()).records.length,1);
  }finally{releaseOwner();await owner;}
  await assert.rejects(coordinator.run('same',async()=>{throw Error('callback failure');}),/callback failure/);
  assert.equal(await coordinator.run('same',async()=>50),50);
  assert.deepEqual((await repository.list()).records,[]);
`));

test("expired coordination cannot execute before delayed timers or after delayed storage acknowledgement", () => run(`
  import assert from 'node:assert/strict';
  import {createInMemoryPersistenceRepository,createPersistenceCoordinator,PersistenceCoordinationError} from './src/persistence/index.ts';
  const repository=createInMemoryPersistenceRepository('idempotencyRecords');
  const coordinator=createPersistenceCoordinator(repository,{timeoutMs:150});
  let release,enter,executed=false;const held=new Promise(r=>release=r),ready=new Promise(r=>enter=r);
  const owner=coordinator.run('same',async()=>{enter();await held;});await ready;
  const expired=coordinator.run('same',async()=>{executed=true;});
  const rejection=assert.rejects(expired,e=>e instanceof PersistenceCoordinationError&&e.phase==='acquire');
  // A due timer cannot run until after these Promise continuations release the predecessor.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,220);release();await owner;await rejection;
  assert.equal(executed,false);assert.deepEqual((await repository.list()).records,[]);
  assert.equal(await coordinator.run('same',async()=>51),51);
  for(const delay of ['read','ack']){
    let delayed=false,callbacks=0;
    const slow={...repository,async get(id){if(delay==='read'&&!delayed){delayed=true;await new Promise(r=>setTimeout(r,220));}return repository.get(id);},
      async mutate(id,transform){const result=await repository.mutate(id,transform);if(delay==='ack'&&!delayed){delayed=true;await new Promise(r=>setTimeout(r,220));}return result;}};
    await assert.rejects(createPersistenceCoordinator(slow,{timeoutMs:150}).run(delay,async()=>{callbacks++;}),e=>e instanceof PersistenceCoordinationError&&e.phase==='acquire');
    assert.equal(callbacks,0);assert.deepEqual((await repository.list()).records,[],delay+' must release an acknowledged expired claim');
    assert.equal(await coordinator.run(delay,async()=>52),52);
  }
`));
