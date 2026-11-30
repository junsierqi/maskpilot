import "../scripts/artifacts/environment.mjs";
﻿import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

test("actual Profile metadata and startup updates preserve owner defaults and independent concurrent changes", { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-profile-fields-"));
  let first, second;
  try {
    first = await startLocalApi(root);second = await startLocalApi(root);
    const profile = async id => (await first.request("/v1/profiles")).body.profiles.find(row => row.id === (id ?? "profile-1"));
    const settings = async id => (await first.request("/v1/runtime-settings")).body.runtimeSettings.find(row => row.id === (id ?? "runtime-settings-1"));
    const patch = (body, api = first) => api.request("/v1/profiles/profile-1", { method: "PATCH", body: { profile: body } });
    const before = await profile();
    const originalSettings = await settings();
    const annotations = { groupLabel:"Research", platformLabel:"Marketplace", loginUsername:"operator@example.test", notes:"Line one\nLine two" };
    const saved = await patch({ annotations, startupUrl:" HTTPS://Example.test/first " });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.deepEqual((await profile()).annotations, annotations);assert.equal((await profile()).startupUrl,"https://example.test/first");
    assert.deepEqual((await profile()).references, before.references);
    assert.equal((await settings()).createdAt,originalSettings.createdAt);assert.equal((await settings()).profileId,"profile-1");
    await Promise.all([patch({annotations:{groupLabel:"Concurrent group"}},first),patch({annotations:{notes:"Concurrent notes"}},second)]).then(results=>results.forEach(result=>assert.equal(result.status,200,JSON.stringify(result.body))));
    assert.deepEqual((await profile()).annotations,{...annotations,groupLabel:"Concurrent group",notes:"Concurrent notes"});
    const resourceFiles=["profiles","fingerprints","browserStorage","proxies","runtimeSettings"];
    const bytes=async()=>Promise.all(resourceFiles.map(name=>readFile(join(root,"persistence",name+".json")).catch(error=>{if(error.code!=="ENOENT")throw error;return null;})));
    for(const bad of [{annotations:null},{annotations:{notes:3}},{annotations:{unknown:"text"}},{annotations:{groupLabel:"x".repeat(129)}},{startupUrl:null},{startupUrl:"javascript:alert(1)"},{startupUrl:"https://user:private@example.test"}]){
      const original=await bytes();const result=await patch({...bad,name:"Must not save"});
      assert.equal(result.status,400,JSON.stringify(result.body));assert.deepEqual(await bytes(),original);
      assert.ok(result.body.error.details?.field,"owner validation must identify the failed field");assert.ok(!JSON.stringify(result.body).includes("private@"));
    }
    await Promise.all([
      first.request("/v1/runtime-settings/runtime-settings-1",{method:"PATCH",body:{runtimeSettings:{startupUrl:"https://example.test/atomic"}}}),
      second.request("/v1/runtime-settings/runtime-settings-1",{method:"PATCH",body:{runtimeSettings:{certificateErrorPolicy:"ignore"}}})
    ]).then(results=>results.forEach(result=>assert.equal(result.status,200,JSON.stringify(result.body))));
    assert.equal((await settings()).startupUrl,"https://example.test/atomic");assert.equal((await settings()).certificateErrorPolicy,"ignore");
    assert.equal((await patch({annotations:{groupLabel:""},startupUrl:""})).status,200);
    assert.equal((await profile()).annotations.groupLabel,undefined);assert.equal((await profile()).annotations.notes,"Concurrent notes");assert.equal((await settings()).startupUrl,"");
    // Fixture setup creates an unowned Settings default through its owner repository.
    execFileSync(process.execPath,["--import","tsx","--input-type=module","-e",`
      import {join} from "node:path";
      import {createRuntimeSettings} from "./src/runtime-settings/index.ts";
      import {createPersistenceRepositories} from "./src/persistence/index.ts";
      import {createPersistentRuntimeSettingsRepository} from "./src/automation-api/composition/repositories.ts";
      const repo=createPersistentRuntimeSettingsRepository(createPersistenceRepositories({backend:"file-store",fileStoreRoot:join(process.argv[1],"persistence")}).runtimeSettings);
      const current=await repo.read("runtime-settings-1");
      await repo.save(createRuntimeSettings({...current,id:"shared-startup-default",profileId:undefined,startupUrl:"https://example.test/shared",now:new Date("2026-01-01")}));
    `,root],{stdio:"pipe",timeout:20000,windowsHide:true});
    const shared = await settings("shared-startup-default");
    const seed=id=>({id,name:id,fingerprintId:"fingerprint-1",proxyId:"proxy-1",browserStorageId:id+"-storage",runtimeSettingsId:"shared-startup-default"});
    const owned = await first.request("/v1/profiles",{method:"POST",body:{profile:{...seed("owned-startup"),startupUrl:"https://example.test/owned",annotations:{notes:"Owned notes"}}}});
    assert.equal(owned.status,201,JSON.stringify(owned.body));
    const ownedId=owned.body.profile.references.runtimeSettingsId;assert.notEqual(ownedId,"shared-startup-default");
    assert.equal((await settings(ownedId)).profileId,"owned-startup");assert.equal((await settings(ownedId)).startupUrl,"https://example.test/owned");assert.deepEqual(await settings("shared-startup-default"),shared);
    const reused=await first.request("/v1/profiles",{method:"POST",body:{profile:seed("reused-startup")}});
    assert.equal(reused.status,201,JSON.stringify(reused.body));assert.equal(reused.body.profile.references.runtimeSettingsId,"shared-startup-default");assert.equal(reused.body.profile.startupUrl,"https://example.test/shared");
    const cleared=await first.request("/v1/profiles/reused-startup",{method:"PATCH",body:{profile:{startupUrl:""}}});assert.equal(cleared.status,200,JSON.stringify(cleared.body));
    assert.notEqual(cleared.body.profile.references.runtimeSettingsId,"shared-startup-default");assert.equal((await profile("reused-startup")).startupUrl,"");assert.deepEqual(await settings("shared-startup-default"),shared);
    await second.stop();second=undefined;await first.stop();first=await startLocalApi(root);
    assert.equal((await profile()).annotations.notes,"Concurrent notes");assert.equal((await profile()).startupUrl,"");assert.equal((await profile("owned-startup")).startupUrl,"https://example.test/owned");assert.equal((await profile("owned-startup")).annotations.notes,"Owned notes");assert.deepEqual(await settings("shared-startup-default"),shared);
    const storedProfiles=JSON.parse(await readFile(join(root,"persistence","profiles.json"),"utf8"));
    assert.ok(storedProfiles.every(row=>!Object.hasOwn(row.data,"startupUrl")),"startup URL belongs only to Runtime Settings, never Profile records");
  } finally { await second?.stop();await first?.stop();await rm(root,{recursive:true,force:true}); }
});
