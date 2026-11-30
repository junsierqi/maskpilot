import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

test("Profile projection separates known command results from safe optional read failures and strict list reads", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createProfile} from './src/profile-core/index.ts';
    import {createRuntimeSettings} from './src/runtime-settings/index.ts';
    import {createProfileProjectionReader} from './src/automation-api/composition.ts';
    import {AutomationProfileProjectionUnavailableError,AutomationRouteUnavailableError} from './src/automation-api/index.ts';
    const make=()=>createProfile({id:'profile',name:'Known',references:{fingerprintId:'fp',proxyId:'proxy',runtimeSettingsId:'settings',browserStorageId:'storage'},now:new Date('2026-01-01T00:00:00.000Z')});
    const settings=createRuntimeSettings({id:'settings',paths:{userDataRoot:'owned',downloadRoot:'downloads'},startupUrl:'https://example.test/'});
    function dependencies(profile,field,mode='reject') {
      const fail=()=>{if(mode==='async')return Promise.reject(new Error('private-storage-path-and-secret'));throw new Error('private-storage-path-and-secret')};
      const proxy={id:'proxy',name:'Known proxy',type:'direct'};
      return {listProfiles:async()=>[profile],profiles:{reconcileStatus:async()=>profile,runtimeActions:()=>['launch'],runtimeAvailability:()=> 'inactive',configurationActions:()=>({edit:true,bindResources:true,initializeCookies:true})},
        proxies:{read:field==='proxy'?fail:async()=>proxy,list:field==='proxy'?fail:async()=>[proxy]},runtimeSettings:{read:field==='runtimeSettings'?fail:async()=>settings,list:field==='runtimeSettings'?fail:async()=>[settings]},
        diagnosticSummaries:field==='diagnostics'?fail:async()=>new Map(mode==='missing'?[]:[[profile.id,{status:'unverified'}]])};
    }
    const valid=make(),reader=createProfileProjectionReader(dependencies(valid));const normal=await reader.command(valid);assert.equal(normal.diagnostics.status,'unverified');assert.equal(normal.startupUrl,'https://example.test/');assert.equal(normal.proxyName,'Known proxy');assert.deepEqual(await reader.list(),[normal]);
    let latest=make();const recovery=dependencies(latest);recovery.listProfiles=async()=>[latest];recovery.profiles.reconcileStatus=async()=>{latest={...latest,status:'crashed'};return latest};assert.equal((await createProfileProjectionReader(recovery).list())[0].status,'crashed','List must project the owner result after awaited reconciliation rather than its earlier snapshot');
    for(const mode of ['sync','async'])for(const field of ['proxy','runtimeSettings','diagnostics']) {
      const profile=make(),current=createProfileProjectionReader(dependencies(profile,field,mode));
      await assert.rejects(()=>current.command(profile),error=>{assert.ok(error instanceof AutomationProfileProjectionUnavailableError);assert.equal(error.profile.id,profile.id);assert.equal(error.profile.status,profile.status);assert.deepEqual(error.profile.references,profile.references);assert.equal(error.details.commandResult,'known');assert.deepEqual(error.details.unavailableFields,[field]);assert.equal(JSON.stringify(error).includes('private-storage'),false);if(field==='diagnostics')assert.equal(error.profile.diagnostics,undefined);if(field==='runtimeSettings')assert.equal(error.profile.startupUrl,undefined);if(field==='proxy')assert.equal(error.profile.proxyName,undefined);const time=error.profile.createdAt.getTime();profile.createdAt.setTime(0);assert.equal(error.profile.createdAt.getTime(),time);return true;});
      await assert.rejects(()=>current.list(),error=>{assert.ok(error instanceof AutomationRouteUnavailableError);assert.equal(error instanceof AutomationProfileProjectionUnavailableError,false);assert.deepEqual(error.details.unavailableFields,[field]);return true;});
    }
    const missing=createProfileProjectionReader(dependencies(make(),undefined,'missing'));await assert.rejects(()=>missing.command(make()),AutomationProfileProjectionUnavailableError);await assert.rejects(()=>missing.list(),AutomationRouteUnavailableError);
    console.log(JSON.stringify({validationType:'mock-only',knownCommandSnapshotDetached:true,optionalReadFailuresNeverInventData:true,strictListsRejectUnavailable:true,synchronousAndAsyncBoundariesCovered:true}));
  `], { windowsHide: true, stdio: "pipe", timeout: 20000 });
});

test("actual Profile command HTTP errors preserve committed create/update results while corrupt summary reads remain unavailable", { timeout: 60000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-command-projection-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-command-projection-"));
  let api;
  const id = "projection-known", payload = { profile: { id, name: "Known created", fingerprintId: "projection-fp", proxyId: "projection-proxy", browserStorageId: "projection-storage", runtimeSettingsId: "projection-settings" } };
  try {
    api = await startLocalApi(root);
    const file = join(root, "persistence", "diagnosticReports.json");
    const before = await readFile(file).catch(error => { if (error.code !== "ENOENT") throw error; });
    const broken = "{controlled-command-summary-unavailable"; await writeFile(file, broken);
    const denied = await api.request("/v1/profiles", { method: "POST", token: null, body: payload }); assert.equal(denied.status, 401); assert.equal(denied.body.profile, undefined);
    let result = await api.request("/v1/profiles", { method: "POST", body: payload }); assertKnown(result, "ready");
    const created = result.body.profile; assert.equal(created.name, "Known created"); assert.equal(created.diagnostics, undefined);
    const afterCreate = await readFile(join(root, "persistence", "profiles.json"));
    assert.equal((await api.request("/v1/profiles")).status, 503);
    assert.deepEqual(await readFile(join(root, "persistence", "profiles.json")), afterCreate);
    result = await api.request(`/v1/profiles/${id}`, { method: "PATCH", body: { profile: { name: "Known updated" } } }); assertKnown(result, "ready");
    assert.equal(result.body.profile.name, "Known updated"); assert.equal(result.body.profile.createdAt, created.createdAt); assert.deepEqual(result.body.profile.references, created.references);
    assert.equal(await readFile(file, "utf8"), broken);
    if (before) await writeFile(file, before); else await rm(file);
    const restored = await api.request("/v1/profiles"); assert.equal(restored.status, 200);
    const saved = restored.body.profiles.find(profile => profile.id === id); assert.equal(saved.name, "Known updated"); assert.equal(saved.createdAt, created.createdAt); assert.deepEqual(saved.references, created.references); assert.deepEqual(saved.diagnostics, { status: "unverified" });
    for (const [dataset, field] of [["proxies", "proxy"], ["runtimeSettings", "runtimeSettings"]]) {
      const path = join(root, "persistence", `${dataset}.json`), bytes = await readFile(path), profiles = await readFile(join(root, "persistence", "profiles.json"));
      try {
        await writeFile(path, "{private-dataset-fragment"); const unavailable = await api.request("/v1/profiles");
        assert.equal(unavailable.status, 503); assert.deepEqual(unavailable.body.error.details.unavailableFields, [field]); assert.equal(unavailable.body.profile, undefined);
        assert.equal(JSON.stringify(unavailable.body).includes("private-dataset-fragment"), false); assert.deepEqual(await readFile(join(root, "persistence", "profiles.json")), profiles);
      } finally { await writeFile(path, bytes); }
    }
    await api.stop(); api = await startLocalApi(root);
    assert.deepEqual((await api.request("/v1/profiles")).body.profiles.find(profile => profile.id === id), saved);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "authenticated Profile create/update -> Core -> optional summary read -> safe503 known result", unauthorizedDoesNotExposeResult: true, committedIdentityMetadataAndReferencesPreserved: true, strictListUnavailableUntilRestored: true, corruptBytesPreserved: true, independentRestart: true, nativeRuntimeProven: false }));
  } finally { await api?.stop(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); }
  function assertKnown(response, status) {
    assert.equal(response.status, 503, JSON.stringify(response.body)); assert.equal(response.body.profileId, id); assert.equal(response.body.profile.id, id); assert.equal(response.body.profile.status, status); assert.equal(response.body.status, status);
    assert.equal(response.body.error.details.commandResult, "known"); assert.deepEqual(response.body.error.details.unavailableFields, ["diagnostics"]); assert.ok(response.headers.get("x-maskpilot-request-id")); assert.equal(response.body.error.requestId, response.headers.get("x-maskpilot-request-id")); assert.equal(JSON.stringify(response.body).includes(root), false);
  }
});
