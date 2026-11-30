import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

test("authenticated Fingerprint Delete rejects bound templates and persists unused deletion without cascades", {timeout:30000}, async () => {
  const root = resolve(artifactDirectory("tests"), "mp-077-ui/fingerprint-delete-api", randomUUID());
  await mkdir(root, {recursive:true}); let api;
  try {
    api = await startLocalApi(root, {ipc:true});
    const request = (...args) => api.request(...args);
    const fingerprints = (await request("/v1/fingerprints")).body.fingerprints;
    const bound = fingerprints[0];
    const paths = ["/v1/profiles", "/v1/proxies", "/v1/browser-storage", "/v1/runtime-settings"];
    const before = await Promise.all(paths.map(async path => (await request(path)).body));
    assert.equal((await request(`/v1/fingerprints/${encodeURIComponent(bound.id)}`, {method:"DELETE",token:null})).status,401);
    const denied = await request(`/v1/fingerprints/${encodeURIComponent(bound.id)}`, {method:"DELETE"});
    assert.equal(denied.status,400); assert.equal(denied.body.error.details.reason,"resource-in-use");
    const id = "unused / mobile 模板";
    const created = await request("/v1/fingerprints", {method:"POST",body:{fingerprint:{id,name:"Disposable template",schema:bound.schema}}});
    assert.equal(created.status,201, JSON.stringify(created.body));
    const profilePath = join(root,"persistence","profiles.json"), profileBytes = await readFile(profilePath);
    try {
      await writeFile(profilePath,"{invalid isolated binding inventory");
      assert.equal((await request(`/v1/fingerprints/${encodeURIComponent(id)}`,{method:"DELETE"})).status,503);
    } finally { await writeFile(profilePath,profileBytes); }
    assert.ok((await request("/v1/fingerprints")).body.fingerprints.some(row=>row.id===id));
    const removed = await request(`/v1/fingerprints/${encodeURIComponent(id)}`,{method:"DELETE"});
    assert.equal(removed.status,200); assert.deepEqual(removed.body.result,{id,status:"deleted"});
    assert.equal((await request(`/v1/fingerprints/${encodeURIComponent(id)}`,{method:"DELETE"})).status,200);
    await api.shutdown(); api = await startLocalApi(root,{ipc:true});
    assert.deepEqual((await request("/v1/fingerprints")).body.fingerprints,fingerprints);
    for(let i=0;i<paths.length;i++) assert.deepEqual((await request(paths[i])).body,before[i],paths[i]);
  } finally { await api?.shutdown(); }
});

test("Fingerprint Delete requires both write scopes and fails closed for missing owner port", () => {
  execFileSync(process.execPath,["--import","tsx","--input-type=module","-e",`
    import assert from 'node:assert/strict';
    import {createLocalAutomationService} from './src/automation-api/index.ts';
    let calls=0;
    const scopes={none:[],management:['management:write'],fingerprint:['fingerprint:write'],both:['management:write','fingerprint:write']};
    const port={async list(){return[];},async update(){},async delete(id){assert.equal(id,'模板 / target');calls++;return{id,status:'deleted'};}};
    const service=createLocalAutomationService({tokenScopes:scopes,fingerprintPort:port});
    const request=token=>({method:'DELETE',path:'/v1/fingerprints/'+encodeURIComponent('模板 / target'),headers:{'x-maskpilot-token':token}});
    for(const token of ['none','management','fingerprint']) assert.equal((await service.handle(request(token))).status,403);
    assert.equal(calls,0); assert.equal((await service.handle(request('both'))).status,200); assert.equal(calls,1);
    for(const fingerprintPort of [undefined,{async list(){return[];},async update(){}}]){
      const unavailable=createLocalAutomationService({tokenScopes:scopes,fingerprintPort});
      assert.equal((await unavailable.handle(request('both'))).status,503);
    }
  `],{stdio:"pipe",timeout:10000,windowsHide:true});
});

test("independent API processes serialize Fingerprint deletion against canonical Profile rebinding", {timeout:30000}, async () => {
  const root=resolve(artifactDirectory("tests"), "mp-077-ui/fingerprint-delete-race", randomUUID());
  await mkdir(root,{recursive:true}); let first,second;
  try {
    first=await startLocalApi(root,{ipc:true}); second=await startLocalApi(root,{ipc:true});
    const readProfile=async ()=>(await first.request("/v1/profiles")).body.profiles[0];
    const original=await readProfile();
    const schema=(await first.request("/v1/fingerprints")).body.fingerprints[0].schema;
    const patch=id=>first.request("/v1/profiles/profile-1",{method:"PATCH",body:{profile:{fingerprintId:id}}});
    for(let i=0;i<3;i++) {
      const id=`race-fingerprint-${i}`;
      assert.equal((await first.request("/v1/fingerprints",{method:"POST",body:{fingerprint:{id,name:id,schema}}})).status,201);
      const [bind,remove]=await Promise.all([patch(id),second.request(`/v1/fingerprints/${id}`,{method:"DELETE"})]);
      const profile=await readProfile(), exists=(await first.request("/v1/fingerprints")).body.fingerprints.some(row=>row.id===id);
      if(bind.status===200) {
        assert.equal(remove.status,400); assert.equal(profile.references.fingerprintId,id); assert.equal(exists,true);
        assert.equal((await patch(original.references.fingerprintId)).status,200);
        assert.equal((await second.request(`/v1/fingerprints/${id}`,{method:"DELETE"})).status,200);
      } else {
        assert.equal(bind.status,400); assert.equal(remove.status,200); assert.equal(exists,false);
        assert.equal(profile.references.fingerprintId,original.references.fingerprintId);
      }
    }
  } finally {await second?.shutdown(); await first?.shutdown();}
});
