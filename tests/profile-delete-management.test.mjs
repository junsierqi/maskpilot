import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

test("authenticated Profile Delete preserves all resources, archived Cookies and browser data across restart", { timeout: 30000 }, async () => {
  const root = resolve(artifactDirectory("tests"), "mp-077-ui", "profile-delete-api", randomUUID());
  await mkdir(root, { recursive: true }); let api;
  try {
    api = await startLocalApi(root, { ipc: true });
    const request = (...args) => api.request(...args);
    const profile = (await request("/v1/profiles")).body.profiles[0];
    assert.equal(profile.configurationActions.delete, true);
    const marker = join(root, "profiles", profile.id, "retained-test-marker.txt");
    await mkdir(join(root, "profiles", profile.id), { recursive: true }); await writeFile(marker, "retained browser fixture");
    const snapshot = { id: "delete-retained-snapshot", name: "Retained archive", cookies: [] };
    assert.equal((await request(`/v1/browser-storage/${profile.references.browserStorageId}/snapshots`, { method: "POST", body: { snapshot } })).status, 200);
    const paths = ["/v1/fingerprints", "/v1/proxies", "/v1/browser-storage", "/v1/runtime-settings", `/v1/browser-storage/${profile.references.browserStorageId}`];
    const before = await Promise.all(paths.map(async path => (await request(path)).body));
    const denied = await request(`/v1/profiles/${profile.id}`, { method: "DELETE", token: null });
    assert.equal(denied.status, 401); assert.equal((await request("/v1/profiles")).body.profiles.length, 1);
    const response = await request(`/v1/profiles/${profile.id}`, { method: "DELETE" });
    assert.equal(response.status, 200); assert.deepEqual(response.body.result, { id: profile.id, status: "deleted" });
    assert.equal((await request("/v1/profiles")).body.profiles.length, 0);
    for (let i = 0; i < paths.length; i++) assert.deepEqual((await request(paths[i])).body, before[i], paths[i]);
    assert.equal(await readFile(marker, "utf8"), "retained browser fixture");
    const audit = (await request("/v1/audit-events")).body.items;
    assert.ok(audit.some(row => row.action === "delete" && row.profileId === profile.id));
    assert.ok(!(await request("/v1/launch-logs")).body.items.some(row => row.operation === "delete"));
    assert.equal((await request(`/v1/profiles/${profile.id}`, { method: "DELETE" })).status, 200, "repeated absence is idempotent");
    await api.shutdown(); api = await startLocalApi(root, { ipc: true });
    assert.equal((await request("/v1/profiles")).body.profiles.length, 0);
    for (let i = 0; i < paths.length; i++) assert.deepEqual((await request(paths[i])).body, before[i], paths[i]);
    assert.equal(await readFile(marker, "utf8"), "retained browser fixture");
    const uncertainId = "删除 / uncertain";
    assert.equal((await request("/v1/profiles", { method: "POST", body: { profile: { id: uncertainId, name: "Uncertain deletion",
      fingerprintId: profile.references.fingerprintId, proxyId: profile.references.proxyId,
      browserStorageId: "uncertain-storage", runtimeSettingsId: "uncertain-settings" } } })).status, 201);
    const auditPath = join(root, "persistence", "auditEvents.json"), auditBytes = await readFile(auditPath);
    try {
      await writeFile(auditPath, "{invalid isolated audit dependency");
      const uncertain = await request(`/v1/profiles/${encodeURIComponent(uncertainId)}`, { method: "DELETE" });
      assert.equal(uncertain.status, 503); assert.equal(uncertain.body.error.details.outcome, "uncertain");
    } finally { await writeFile(auditPath, auditBytes); }
    assert.ok(!(await request("/v1/profiles")).body.profiles.some(row => row.id === uncertainId), "unavailable post-write evidence must not imply rollback");
    assert.equal((await request("/v1/browser-storage/uncertain-storage")).status, 200);
  } finally { await api?.shutdown(); }
});

test("Profile Delete authorizes both scopes and fails closed when its management port is unavailable", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createLocalAutomationService} from './src/automation-api/index.ts';
    let calls=0;
    const scopes={none:[],management:['management:write'],profile:['profile:write'],both:['management:write','profile:write']};
    const service=createLocalAutomationService({tokenScopes:scopes,profilePort:{async listProfiles(){return[];},async createProfile(){throw Error('unused');},async deleteProfile(id){assert.equal(id,'手机 / target');calls++;}}});
    const request=token=>({method:'DELETE',path:'/v1/profiles/'+encodeURIComponent('手机 / target'),headers:{'x-maskpilot-token':token}});
    for(const token of ['none','management','profile']) assert.equal((await service.handle(request(token))).status,403);
    assert.equal(calls,0); assert.equal((await service.handle(request('both'))).status,200); assert.equal(calls,1);
    const unavailable=createLocalAutomationService({tokenScopes:scopes});
    assert.equal((await unavailable.handle(request('both'))).status,503);
  `], { stdio: "pipe", timeout: 10000, windowsHide: true });
});

test("Core Delete excludes active, unknown and unavailable runtimes and concurrent launch, retaining owner records", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createProfileApplicationService} from './src/profile-core/index.ts';
    const rows=new Map(),events=[],removed=[];
    const repository={async list(){return [...rows.values()];},async create(p){rows.set(p.id,p);},async read(id){return rows.get(id);},async update(p){rows.set(p.id,p);},async delete(id){rows.delete(id);}};
    let runtimeStatus, unavailable=false, entered, release;
    const runtime={async status(){if(unavailable)throw Error('unavailable');return runtimeStatus;},async launch(){entered();await new Promise(done=>release=done);runtimeStatus='running';return{status:'running'};},async stop(){runtimeStatus='stopped';return{status:'stopped'};}};
    const core=createProfileApplicationService({profiles:repository,runtime,operations:{async record(event){events.push(event);}},resources:{async validate(){},async removed(profile){removed.push(profile.id);}}});
    const refs={fingerprintId:'f',browserStorageId:'s',proxyId:'p',runtimeSettingsId:'r'};
    for(const status of ['created','ready','stopped','failed','crashed','archived']){
      await core.create({id:status,name:status,status,references:refs});runtimeStatus=undefined;
      assert.equal(core.configurationActions(await core.read(status)).delete,true); await core.delete(status);assert.equal(await core.read(status),undefined);
    }
    for(const status of ['starting','running','stopping']){
      await core.create({id:status,name:status,status,references:refs});
      assert.equal(core.configurationActions(await core.read(status)).delete,false);
      await assert.rejects(core.delete(status));assert.ok(await core.read(status));
    }
    await core.create({id:'guarded',name:'Guarded',status:'ready',references:refs});
    for(const value of ['running','starting','stopping','unknown']){runtimeStatus=value;await assert.rejects(core.delete('guarded'));assert.ok(await core.read('guarded'));}
    unavailable=true;await assert.rejects(core.delete('guarded'));assert.ok(await core.read('guarded'));unavailable=false;runtimeStatus=undefined;
    const missing=createProfileApplicationService({profiles:repository});await assert.rejects(missing.delete('guarded'));assert.ok(await core.read('guarded'));
    const started=new Promise(done=>entered=done), launching=core.launch('guarded'); await started;
    assert.equal(core.configurationActions(await core.read('guarded')).delete,false);await assert.rejects(core.delete('guarded'));release();await launching;
    await core.stop('guarded');await core.delete('guarded');assert.equal(await core.read('guarded'),undefined);
    assert.equal(events.filter(event=>event.kind==='delete').length,7);assert.equal(removed.length,7);
  `], { stdio: "pipe", timeout: 15000, windowsHide: true });
});
