import { execFileSync } from "node:child_process";
import test from "node:test";

const run = code => execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", code], { stdio: "pipe", timeout: 30000, windowsHide: true });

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
    const coordinator=createPersistenceCoordinator(repositories.idempotencyRecords,{timeoutMs:80});
    const path=join(root,'idempotencyRecords.json'),before=await readFile(path,'utf8');
    await assert.rejects(coordinator.run('held',async()=>assert.fail('live owner must exclude another process')),PersistenceCoordinationError);
    assert.equal(await readFile(path,'utf8'),before,'failed acquisition leaves the live owner record byte-for-byte intact');
    assert.equal(await coordinator.run('independent',async()=>46),46,'data-file locks are not held across the worker await');
    child.kill();await exit;child=undefined;
    assert.equal(await coordinator.run('held',async()=>47),47,'an exited process cannot retain a command forever');
    assert.deepEqual((await repositories.idempotencyRecords.list()).records,[]);
  }finally{if(child){child.kill();await exit;}await rm(root,{recursive:true,force:true});}
`));
