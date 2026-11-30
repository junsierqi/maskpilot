import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

function run(code) {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", code], { stdio: "pipe", timeout: 30000 });
}

test("Cookie initialization keeps retryable intent and acknowledges only its captured generation", () => run(`
  import assert from 'node:assert/strict';
  import {createBrowserStorageService,createInMemoryBrowserStorageRepository,createBrowserStorageReference} from './src/browser-storage/index.ts';
  const repository=createInMemoryBrowserStorageRepository();
  const a=createBrowserStorageReference({id:'a',profileId:'owner'}),b=createBrowserStorageReference({id:'b',profileId:'other'});
  let failImport=true,imports=0,release,gate;
  const service=createBrowserStorageService({repository,runtime:{
    async importCookies(profileId,cookies){assert.equal(profileId,'owner');imports++;if(failImport)throw new Error('unavailable');if(gate)await gate;},
    async exportCookies(){return [];},async clear(){throw new Error('unused');}
  }});
  await service.saveReference(a);await service.saveReference(b);
  const cookies=[{name:'session',value:'private-initial-value',url:'https://example.test',httpOnly:true}];
  await assert.rejects(service.initialization.schedule({...a,profileId:'other'},cookies,'bad'));
  await assert.rejects(service.initialization.schedule(a,[...cookies,{name:'bad name',value:'x',domain:'example.test'}],'bad'));
  await assert.rejects(service.initialization.schedule(a,Array(501).fill(cookies[0]),'too-many'));
  await assert.rejects(service.initialization.schedule(a,[...cookies,{...cookies[0],partitionKeyOpaque:true}],'unsupported-policy'),/unsupported attributes/);
  await assert.rejects(service.importCookies({reference:a,cookies:[...cookies,{...cookies[0],futureSecurityPolicy:true}]}),/unsupported attributes/);
  assert.equal(imports,0,'unsupported mixed batches must never reach the runtime');
  assert.equal(await service.initialization.describe(a),undefined);
  await service.initialization.schedule(a,cookies,'first');
  await assert.rejects(service.initialization.apply(a),/unavailable/);
  assert.deepEqual(await service.initialization.describe(a),{status:'pending',cookieCount:1});
  assert.equal(await service.initialization.describe(b),undefined);
  failImport=false;
  gate=new Promise(resolve=>{release=resolve;});
  const apply=service.initialization.apply(a); await new Promise(resolve=>setImmediate(resolve));
  await service.initialization.schedule(a,[{...cookies[0],value:'newer-private-value'}],'second');
  release();gate=undefined;await apply;
  assert.equal((await repository.initialization.read('a')).generation,'second');
  assert.equal((await service.initialization.describe(a)).status,'pending','old import must not consume replacement intent');
  const acknowledge=repository.initialization.acknowledge;
  repository.initialization.acknowledge=async()=>{throw new Error('disk unavailable');};
  await assert.rejects(service.initialization.apply(a),/disk unavailable/);
  assert.equal((await service.initialization.describe(a)).status,'pending');
  repository.initialization.acknowledge=acknowledge;
  await service.initialization.apply(a);
  const count=imports; await service.initialization.apply(a); assert.equal(imports,count,'applied batch must not replay');
  assert.deepEqual(await service.initialization.describe(a),{status:'applied',cookieCount:1});
  assert.deepEqual((await repository.initialization.read('a')).cookies,[],'acknowledged queue drops secrets');
  await service.initialization.schedule(a,[],'empty');await service.initialization.apply(a);
  assert.deepEqual(await service.initialization.describe(a),{status:'applied',cookieCount:0});
  await repository.deleteByProfile('owner');assert.equal(await repository.initialization.read('a'),undefined);
  await assert.rejects(repository.initialization.acknowledge(a,'missing',new Date()),/disappeared/);
`));

test("independent persistent Cookie initialization repositories retain ownership and reject corrupt records", () => run(`
  import assert from 'node:assert/strict';
  import {mkdtemp,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
  import {createPersistenceRepositories} from './src/persistence/index.ts';
  import {createPersistentBrowserStorageRepository} from './src/automation-api/composition/repositories.ts';
  import {createBrowserStorageService,createBrowserStorageReference} from './src/browser-storage/index.ts';
  const root=await mkdtemp(join(tmpdir(),'maskpilot-initial-'));
  try {
    const p=createPersistenceRepositories({backend:'file-store',fileStoreRoot:root});
    const other=createPersistenceRepositories({backend:'file-store',fileStoreRoot:root});
    const r1=createPersistentBrowserStorageRepository(p.browserStorage),r2=createPersistentBrowserStorageRepository(other.browserStorage);
    const a=createBrowserStorageReference({id:'a',profileId:'owner'}),b=createBrowserStorageReference({id:'b',profileId:'other'});
    const service=createBrowserStorageService({repository:r1});await service.saveReference(a);await service.saveReference(b);
    await service.initialization.schedule(a,[{name:'session',value:'private',domain:'example.test'}],'first');
    const first=await r2.initialization.read('a');assert.equal(first.generation,'first');
    await r2.initialization.save({...first,generation:'second'});
    await r1.initialization.acknowledge(a,'first',new Date());assert.equal((await r2.initialization.read('a')).status,'pending');
    await assert.rejects(r2.initialization.save({...first,profileId:'other'}));
    await assert.rejects(r2.initialization.acknowledge({...a,profileId:'other'},'second',new Date()));
    await r1.initialization.acknowledge(a,'second',new Date());
    const reloaded=await r2.initialization.read('a');assert.equal(reloaded.status,'applied');assert.deepEqual(reloaded.cookies,[]);
    const raw=await p.browserStorage.get('initialCookies:a');
    for(const status of ['broken',['pending'],['applied'],null,1]) {
      await p.browserStorage.put({...raw,data:{...raw.data,status}});
      const corrupt=await p.browserStorage.get('initialCookies:a');
      await assert.rejects(r2.initialization.read('a'),/invalid/);
      assert.deepEqual(await p.browserStorage.get('initialCookies:a'),corrupt,'failed reads must preserve the exact corrupt record');
    }
    await p.browserStorage.put(raw);assert.equal((await r2.initialization.read('a')).status,'applied');
    await r1.deleteByProfile('owner');assert.equal(await r2.initialization.read('a'),undefined);assert.ok(await r2.readReference('b'));
  } finally {await rm(root,{recursive:true,force:true});}
`));

test("composed Profile input validates Cookie and quick Proxy inputs before allocating resources", () => run(`
  import assert from 'node:assert/strict';
  import {createMaskPilotApplication} from './src/automation-api/composition.ts';
  import {proxyFromConnectionUrl,toPublicProxyConfig} from './src/proxy-core/index.ts';
  const app=createMaskPilotApplication();
  const seed={profileId:'owner',profileName:'Owner',fingerprintId:'fp',browserStorageId:'bs',proxyId:'proxy',runtimeSettingsId:'rs'};
  for(const initialCookies of [null,{},[{name:'bad name',value:'private',domain:'example.test'}],[{name:'valid',value:'private',url:'https://example.test/',secure:true,partitionKeyOpaque:true}]]){
    await assert.rejects(app.seedProfileResources({...seed,initialCookies,quickProxy:{name:'Proxy',url:'http://127.0.0.1:8080'}}));
  }
  for(const quickProxy of [null,{name:'Proxy'},{name:'Proxy',url:'garbage'},{name:'Proxy',url:'ftp://example.test'},{name:'Proxy',url:'http://example.test/path'}]) await assert.rejects(app.seedProfileResources({...seed,initialCookies:[],quickProxy}));
  assert.deepEqual(await app.listProfiles(),[]);assert.deepEqual(await app.proxies.list(),[]);assert.deepEqual(await app.browserStorage.listReferences(),[]);assert.deepEqual(await app.fingerprints.list(),[]);assert.deepEqual(await app.runtimeSettings.list(),[]);
  const saved=await app.seedProfileResources({...seed,initialCookies:[],quickProxy:{name:'Named',url:'socks5://user:private@example.test',country:'US',city:'City'}});
  assert.notEqual(saved.profile.references.proxyId,seed.proxyId);
  const proxy=(await app.proxies.list())[0];assert.equal(proxy.name,'Named');assert.equal(proxy.port,1080);assert.equal(proxy.username,'user');assert.equal(proxy.hasPassword,true);assert.ok(!JSON.stringify(proxy).includes('private'));
  assert.deepEqual(await app.browserStorage.initialization.describe(saved.browserStorage),{status:'pending',cookieCount:0});
  await assert.rejects(app.updateProfile('owner',{name:'Must not save',initialCookies:[{name:'bad name',value:'x',domain:'example.test'}]}));
  assert.equal((await app.profiles.read('owner')).name,'Owner');
  const originalProfile=await app.profiles.read('owner'),originalInitialization=await app.browserStorage.initialization.describe(saved.browserStorage);
  await assert.rejects(app.updateProfile('owner',{name:'Must not save',initialCookies:[{name:'valid',value:'private',url:'https://example.test/',secure:true,futureSecurityPolicy:true}]}),/unsupported attributes/);
  assert.deepEqual(await app.profiles.read('owner'),originalProfile);assert.deepEqual(await app.browserStorage.initialization.describe(saved.browserStorage),originalInitialization);
  const proxiesBeforeInvalidUpdate=await app.proxies.list();
  await assert.rejects(app.updateProfile('owner',{name:'',quickProxy:{name:'Must not persist',url:'http://127.0.0.1:1'}}));
  await assert.rejects(app.updateProfile('missing',{quickProxy:{name:'Must not persist',url:'http://127.0.0.1:1'}}));
  assert.deepEqual(await app.proxies.list(),proxiesBeforeInvalidUpdate);
  for(const [url,port] of [['http://example.test',80],['https://example.test',443],['socks5://example.test',1080]]) assert.equal(proxyFromConnectionUrl({name:'P',url},'id').port,port);
`));
