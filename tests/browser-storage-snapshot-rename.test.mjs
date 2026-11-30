import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

test("Browser Storage owns metadata-only Rename, Unicode bounds and safe unavailable capabilities", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createInMemoryBrowserStorageRepository,createBrowserStorageService,createBrowserStorageReference,createCookieSnapshot,renameCookieSnapshot,parseCookieSnapshotName,BrowserStorageError,BrowserStorageUnavailableError} from './src/browser-storage/index.ts';
    const repo=createInMemoryBrowserStorageRepository(),service=createBrowserStorageService({repository:repo});
    const ref=createBrowserStorageReference({id:'s',profileId:'one'}),other=createBrowserStorageReference({id:'other',profileId:'one'});
    await service.saveReference(ref);await service.saveReference(other);
    const original=await service.saveSnapshot(createCookieSnapshot({id:'snapshot',browserStorageId:ref.id,profileId:ref.profileId,name:'Before',cookies:[{name:'session',value:'unchanged',domain:'example.test',httpOnly:true}],now:new Date('2026-01-01')}));
    const date=new Date('2026-01-02'),changed=await service.renameSnapshot({snapshotId:original.id,reference:ref,name:' After ',requestedAt:date});
    assert.equal(changed.name,'After');assert.deepEqual(changed.cookies,original.cookies);assert.deepEqual(changed.createdAt,original.createdAt);assert.deepEqual(changed.updatedAt,date);assert.equal(changed.id,original.id);
    const same=await service.renameSnapshot({snapshotId:original.id,reference:ref,name:'After',requestedAt:new Date('2026-02-01')});assert.deepEqual(same.updatedAt,date);
    const emoji=String.fromCodePoint(0x1f680);assert.equal(Array.from(parseCookieSnapshotName(emoji.repeat(256))).length,256);
    for(const name of ['', ' ',null,{},5,emoji.repeat(257),'bad'+String.fromCharCode(0),String.fromCharCode(0xd800)])await assert.rejects(service.renameSnapshot({snapshotId:original.id,reference:ref,name}),error=>error instanceof BrowserStorageError&&error.field==='snapshot.name');
    await assert.rejects(service.renameSnapshot({snapshotId:original.id,reference:other,name:'Foreign'}),BrowserStorageError);
    await assert.rejects(service.renameSnapshot({snapshotId:'missing',reference:ref,name:'Missing'}),BrowserStorageError);
    assert.throws(()=>renameCookieSnapshot(original,'different-id',ref,'Changed',date),BrowserStorageError);
    assert.equal(renameCookieSnapshot({...original,name:'x'.repeat(257)},original.id,ref,'Explicit repair',date).name,'Explicit repair');
    const unsupported=createBrowserStorageService({repository:{...repo,renameCookieSnapshot:undefined}});
    await assert.rejects(unsupported.renameSnapshot({snapshotId:original.id,reference:ref,name:'Unsupported'}),BrowserStorageUnavailableError);
    const unavailable=createBrowserStorageService({repository:{...repo,readReference:async()=>{throw Error('private-store-path');}}});
    await assert.rejects(unavailable.renameSnapshot({snapshotId:original.id,reference:ref,name:'Unavailable'}),error=>error instanceof BrowserStorageUnavailableError&&!error.message.includes('private-store-path'));
    assert.equal((await service.listSnapshots('one',{includeSecrets:true}))[0].name,'After');
  `], { stdio: "pipe", timeout: 20000, windowsHide: true });
});

test("API composition adapts storage problems without public owner coupling or capability fabrication", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createLocalAutomationService} from './src/automation-api/index.ts';
    import {adaptBrowserStorageApiPort} from './src/automation-api/composition.ts';
    import {BrowserStorageError,BrowserStorageUnavailableError} from './src/browser-storage/index.ts';
    let writes=0,unavailable=false;
    const port={prefix:'bound',async read(id){return {id,prefix:this.prefix};},async importCookies(){},async exportCookies(){},async clear(){},async renameSnapshot(){writes++;if(unavailable)throw new BrowserStorageUnavailableError('Metadata unavailable.');throw new BrowserStorageError('Name invalid.',['snapshot.name'],'snapshot.name',{maxLength:256});}};
    const adapted=adaptBrowserStorageApiPort(port);assert.equal((await adapted.read('s')).prefix,'bound');assert.equal(adapted.saveSnapshot,undefined);
    const options={browserStoragePort:adapted,tokenScopes:{reader:['management:read'],writer:['management:write']}};
    const service=createLocalAutomationService(options),path='/v1/browser-storage/s/snapshots/one';
    const request=token=>service.handle({method:'PATCH',path,headers:{'x-maskpilot-token':token},body:{snapshot:{name:'X'}}});
    assert.equal((await request('reader')).status,403);assert.equal(writes,0);
    const invalid=await request('writer');assert.equal(invalid.status,400);assert.equal(invalid.body.error.details.field,'snapshot.name');assert.equal(invalid.body.error.details.maxLength,256);
    unavailable=true;assert.equal((await request('writer')).status,503);
    const missing=createLocalAutomationService({...options,browserStoragePort:adaptBrowserStorageApiPort({...port,renameSnapshot:undefined})});
    assert.equal((await missing.handle({method:'PATCH',path,headers:{'x-maskpilot-token':'writer'},body:{snapshot:{name:'X'}}})).status,503);
  `], { stdio: "pipe", timeout: 20000, windowsHide: true });
});

test("actual snapshot Rename rejects invalid ownership, preserves concurrent content and survives restart", { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-snapshot-rename-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir()));
  assert.ok(basename(root).startsWith("maskpilot-snapshot-rename-"));
  let first, second;
  const storage = "/v1/browser-storage/browser-storage-1";
  const file = join(root, "persistence", "browserStorage.json");
  const cookies = value => [{ name: "session", value, domain: "example.test", path: "/", httpOnly: true }];
  const save = (api, value = "stored", name = "Before") => api.request(storage + "/snapshots", { method: "POST", body: { snapshot: { id: "rename-one", name, cookies: cookies(value) } } });
  const rename = (api, name, path = storage + "/snapshots/rename-one", token = api.connection.token) => api.request(path, { method: "PATCH", token, body: { snapshot: { name } } });
  const snapshot = async api => {
    const result = await api.request(storage);
    assert.equal(result.status, 200);
    return result.body.browserStorage.snapshots.find(row => row.id === "rename-one");
  };
  try {
    first = await startLocalApi(root);
    assert.equal((await save(first)).status, 200);
    const original = await snapshot(first);
    for (const name of [undefined, null, {}, 5, "", " ", "x".repeat(257), "invalid" + String.fromCharCode(10), String.fromCharCode(0xd800)]) {
      const before = await readFile(file);
      const result = await rename(first, name);
      assert.equal(result.status, 400);
      assert.equal(result.body.error.details.field, "snapshot.name");
      assert.equal(result.body.error.details.maxLength, 256);
      assert.deepEqual(await readFile(file), before);
    }
    assert.equal((await save(first, "must-not-save", 42)).status, 400);
    const beforeUnexpectedField = await readFile(file);
    assert.equal((await first.request(storage + "/snapshots/rename-one", { method: "PATCH", body: { snapshot: { name: "Unexpected", cookies: cookies("must-not-save") } } })).status, 400);
    assert.deepEqual(await readFile(file), beforeUnexpectedField);
    assert.equal((await rename(first, "Unauthorized", undefined, "invalid-token")).status, 401);
    assert.equal((await first.request("/v1/profiles", { method: "POST", body: { profile: { id: "other", name: "Other", fingerprintId: "fingerprint-1", proxyId: "proxy-1", browserStorageId: "other-storage", runtimeSettingsId: "other-settings" } } })).status, 201);
    const beforeForeign = await readFile(file);
    assert.equal((await rename(first, "Foreign", "/v1/browser-storage/other-storage/snapshots/rename-one")).status, 400);
    assert.equal((await rename(first, "Missing", storage + "/snapshots/missing")).status, 400);
    assert.deepEqual(await readFile(file), beforeForeign);
    const renamed = await rename(first, " Renamed ");
    assert.equal(renamed.status, 200);
    assert.equal(renamed.body.snapshot.name, "Renamed");
    assert.deepEqual(renamed.body.snapshot.cookies, original.cookies);
    assert.equal(renamed.body.snapshot.createdAt, original.createdAt);
    const same = await rename(first, "Renamed");
    assert.equal(same.body.snapshot.updatedAt, renamed.body.snapshot.updatedAt);
    second = await startLocalApi(root);
    for (let index = 0; index < 4; index++) {
      assert.equal((await save(first)).status, 200);
      const results = await Promise.all([rename(first, "Concurrent name"), save(second, `concurrent-${index}`, "Content-save name")]);
      assert.deepEqual(results.map(row => row.status), [200, 200]);
      const stored = await snapshot(first);
      assert.equal(stored.cookies[0].value, `concurrent-${index}`, "metadata Rename must never overwrite a concurrent content write");
      assert.equal(stored.createdAt, original.createdAt);
    }
    const beforeFault = await readFile(file);
    await writeFile(file, "{controlled-storage-fault");
    try {
      const unavailable = await rename(first, "Unavailable");
      assert.equal(unavailable.status, 503);
      assert.equal(JSON.stringify(unavailable.body).includes("controlled-storage-fault"), false);
      assert.equal(await readFile(file, "utf8"), "{controlled-storage-fault");
    } finally { await writeFile(file, beforeFault); }
    await second.stop(); second = undefined;
    await first.stop(); first = undefined;
    // Historical-record setup is a fixture; recovery is exercised through actual API commands.
    execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import {createFileStorePersistenceRepository} from './src/persistence/index.ts';
      const repository=createFileStorePersistenceRepository('browserStorage',process.env.MASKPILOT_SNAPSHOT_FIXTURE_ROOT);
      const row=(await repository.list()).records.find(row=>row.data.kind==='cookieSnapshot'&&row.data.id==='rename-one');
      if(!row)throw new Error('Controlled snapshot is absent.');
      await repository.mutate(row.id,current=>({...current,data:{...current.data,name:'x'.repeat(257)}}));
    `], { env: { ...process.env, MASKPILOT_SNAPSHOT_FIXTURE_ROOT: dirname(file) }, windowsHide: true, timeout: 15000 });
    first = await startLocalApi(root);
    assert.equal((await snapshot(first)).name.length, 257);
    assert.equal((await rename(first, "Explicitly repaired")).status, 200);
    await first.stop(); first = await startLocalApi(root);
    const restored = await snapshot(first);
    assert.equal(restored.name, "Explicitly repaired");
    assert.equal(restored.cookies[0].value, "concurrent-3");
    assert.equal(restored.createdAt, original.createdAt);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "authenticated Local API snapshot Rename", independentSidecars: 2, invalidAndUnauthorizedRejected: true, atomicMetadataPreservesConcurrentCookies: true, corruptStoreUnavailable: true, restartAndExplicitHistoricalRepair: true, nativeCookieMutationProven: false, formalDesktopWorkflowProven: false }));
  } finally { await second?.stop(); await first?.stop(); await rm(root, { recursive: true, force: true }); }
});
