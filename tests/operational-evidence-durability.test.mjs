import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { assertSafeProfileAcquisitionRefusal } from "./helpers/profile-acquisition-refusal.mjs";

test("Diagnostics operational facts have strict safe encoding and share one log/audit source", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createOperationalAudit,serializeOperationalAudit,parseOperationalAudit,operationalAuditProjection,operationalLaunchLogProjection} from './src/diagnostics-center/index.ts';
    const date=new Date('2026-01-01T00:00:00.000Z');
    const event=createOperationalAudit({id:'one',kind:'profile-operation',profileId:'profile '+String.fromCodePoint(0x3b1),action:'launch',status:'running',occurredAt:date,message:'secret-url',password:'secret-password',cookies:['secret-cookie']});
    const data=serializeOperationalAudit(event);assert.equal(JSON.stringify(data).includes('secret-'),false);
    assert.equal(operationalAuditProjection(event).status,'running');assert.equal(operationalLaunchLogProjection(event).status,'running');assert.equal(operationalLaunchLogProjection(event).id,'launch-one');
    for(const patch of [{schemaVersion:2},{kind:'unknown'},{kind:{toString:()=> 'profile-operation'}},{action:{toString:()=> 'launch'}},{status:{toString:()=> 'running'}},{id:''},{profileId:undefined},{proxyId:'foreign'},{action:'arbitrary'},{status:'invented'},{occurredAt:'bad-date'},{occurredAt:'2026-01-01'},{errorCode:'private error text'}])assert.throws(()=>parseOperationalAudit({...data,...patch}));
    const proxy=createOperationalAudit({id:'two',kind:'proxy-operation',proxyId:'proxy',action:'proxy.check',status:'failed',occurredAt:date,publicProxy:{password:'secret'}});
    assert.equal(operationalLaunchLogProjection(proxy),undefined);assert.equal(operationalAuditProjection(proxy).scope,'proxy:proxy');
    const binding=createOperationalAudit({...event,id:'binding',action:'failure',status:'failed',errorCode:'MP_RUNTIME_OWNED_ARGUMENT',context:{binding:'maskpilot-runtime-config'}});
    assert.match(operationalLaunchLogProjection(binding).detail,/Runtime-owned Profile binding --maskpilot-runtime-config cannot be replaced/);
    for(const context of [{binding:'secret-value'},{binding:{toString:()=> 'maskpilot-runtime-config'}},{binding:'maskpilot-runtime-config',password:'secret'}])assert.throws(()=>createOperationalAudit({...binding,context}));
    const notice=createOperationalAudit({...event,id:'notice',context:{notice:'existing-directory-not-adopted'}});assert.match(operationalLaunchLogProjection(notice).detail,/Existing directory was not adopted/);
    const directory=createOperationalAudit({...binding,errorCode:'MP_RUNTIME_PROFILE_DIRECTORY',context:{reason:'ownership'}});assert.match(operationalLaunchLogProjection(directory).detail,/ownership is conflicting or unknown/);
    for(const [code,pattern] of [['UNSUPPORTED',/does not support the configured timezone/],['MISMATCH',/timezone was not applied/],['UNAVAILABLE',/timezone readiness could not be verified/]]) {
      const timezone=createOperationalAudit({...event,id:'timezone-'+code,status:'failed',errorCode:'MP_RUNTIME_TIMEZONE_'+code,message:'secret-timezone-input'});
      const projected=operationalLaunchLogProjection(timezone);assert.match(projected.detail,pattern);assert.equal(JSON.stringify(projected).includes('secret-'),false);
      assert.equal(JSON.stringify(serializeOperationalAudit(timezone)).includes('secret-'),false);
    }
    assert.throws(()=>createOperationalAudit({...proxy,context:{notice:'existing-directory-not-adopted'}}));
    assert.throws(()=>createOperationalAudit({...proxy,proxyId:undefined}));assert.throws(()=>createOperationalAudit({...proxy,action:'profile.launch'}));
    console.log(JSON.stringify({validationType:'fixture-only',safeAllowlist:true,invalidShapesRejected:true,singleFactTwoProjections:true}));
  `], { windowsHide: true, stdio: "pipe", timeout: 20000 });
});

test("Core intent evidence failure preserves state and runtime; terminal failure preserves actual effects", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createProfileApplicationService} from './src/profile-core/index.ts';
    const rows=new Map(),repository={async create(p){rows.set(p.id,p);},async read(id){return rows.get(id);},async update(p){rows.set(p.id,p);},async delete(id){rows.delete(id);}};
    let live,launches=0,stops=0,fail;
    const core=createProfileApplicationService({profiles:repository,runtime:{async status(){return live;},async launch(){launches++;live='running';return {status:'running'};},async stop(){stops++;live='stopped';return {status:'stopped'};}},operations:{async record(event){if(event.status===fail)throw Error('evidence-unavailable');}}});
    await core.create({id:'one',name:'One',status:'ready',references:{fingerprintId:'f',browserStorageId:'s',proxyId:'p',runtimeSettingsId:'r'}});
    let before=JSON.stringify(await core.read('one'));fail='starting';await assert.rejects(core.launch('one'));assert.equal(JSON.stringify(await core.read('one')),before);assert.equal(launches,0);
    fail='running';await assert.rejects(core.launch('one'));assert.equal((await core.read('one')).status,'running');assert.equal(live,'running');assert.equal(launches,1);
    before=JSON.stringify(await core.read('one'));fail='stopping';await assert.rejects(core.stop('one'));assert.equal(JSON.stringify(await core.read('one')),before);assert.equal(stops,0);
    fail='stopped';await assert.rejects(core.stop('one'));assert.equal((await core.read('one')).status,'stopped');assert.equal(live,'stopped');assert.equal(stops,1);
    console.log(JSON.stringify({validationType:'mock-only',intentNoMutation:true,terminalFailureDoesNotFakeRollback:true}));
  `], { windowsHide: true, stdio: "pipe", timeout: 20000 });
});

test("acquisition retry observations reject unknown and uncertain outcomes before reading data", async () => {
  let reads = 0;
  const error = { code: "MP_AUTOMATION_UNAVAILABLE", message: "Profile management is busy or unavailable.", requestId: "test-request" };
  const api = { async request() { reads++; throw new Error("Unexpected read"); } };
  for (const response of [null, { status: 500 }, { status: 503, body: {} },
    ...[{ code: "UNKNOWN" }, { message: "Profile changes may have been saved; refresh before retrying." }, { requestId: null }]
      .map(patch => ({ status: 503, body: { error: { ...error, ...patch } } })),
    { status: 503, body: { error }, headers: { get: () => "different-request" } }]) {
    await assert.rejects(assertSafeProfileAcquisitionRefusal({ response, api, root: "unused", profileId: "unused" }));
  }
  assert.equal(reads, 0);
});

test("actual independent APIs persist acknowledged facts before viewing, preserve concurrency and report corrupt storage", async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-operational-evidence-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir()));
  let first, second, reopened, failure;
  try {
    first = await startLocalApi(root); second = await startLocalApi(root);
    const ids = Array.from({ length: 12 }, (_, index) => `evidence-profile-${index}`);
    const created = await Promise.all(ids.map((id, index) => (index % 2 ? first : second).request("/v1/profiles", { method: "POST", body: { profile: { id, name: id, fingerprintId: "fingerprint-1", proxyId: "proxy-1", browserStorageId: `${id}-storage`, runtimeSettingsId: `${id}-settings` } } })));
    let refused = 0;
    for (const [index, response] of created.entries()) {
      if (response.status === 201) continue;
      const id = ids[index];
      await assertSafeProfileAcquisitionRefusal({ response, api: first, root, profileId: id });
      // The concurrent batch has settled; require one explicit acknowledged retry.
      const retried = await (index % 2 ? second : first).request("/v1/profiles", { method: "POST", body: { profile: { id, name: id, fingerprintId: "fingerprint-1", proxyId: "proxy-1", browserStorageId: `${id}-storage`, runtimeSettingsId: `${id}-settings` } } });
      assert.equal(retried.status, 201, JSON.stringify(retried.body));
      refused++;
    }
    assert.equal((await first.request("/v1/proxies", { method: "POST", body: { proxy: { id: "secret-proxy", name: "Private proxy", type: "http", host: "127.0.0.1", port: 18081, credentials: { username: "private-user", password: "private-password" } } } })).status, 201);
    // No audit/log API has been read. The owning action has already acknowledged the durable writes.
    const file = join(root, "persistence", "auditEvents.json"), durable = await readFile(file), records = JSON.parse(durable.toString("utf8"));
    const creates = records.filter(record => record.data.kind === "profile-operation" && record.data.action === "create" && ids.includes(record.data.profileId));
    assert.deepEqual(creates.map(record => record.data.profileId).sort(), [...ids].sort(), "Every acknowledged create has exactly one durable fact");
    assert.equal(new Set(records.map(record => record.id)).size, records.length);
    for (const secret of ["private-user", "private-password", "credentials", "publicProxy", "runtimePaths"]) assert.equal(durable.includes(secret), false, secret);
    await first.stop(); first = undefined; await second.stop(); second = undefined;
    reopened = await startLocalApi(root);
    const audit = await reopened.request("/v1/audit-events"); assert.equal(audit.status, 200);
    assert.deepEqual(audit.body.items.map(record => record.id).sort(), records.map(record => record.id).sort());
    for (const id of ids) {
      const own = await reopened.request(`/v1/profiles/${id}/audit-events`); assert.equal(own.status, 200);
      assert.equal(own.body.auditEvents.every(record => record.profileId === id), true); assert.ok(own.body.auditEvents.some(record => record.action === "create"));
    }
    assert.equal((await reopened.request("/v1/profiles/absent/audit-events")).body.auditEvents.length, 0);
    assert.equal((await reopened.request("/v1/audit-events", { token: null })).status, 401);
    assert.equal((await reopened.request("/v1/launch-logs")).body.items.length, 0);
    await writeFile(file, "{controlled-corrupt-evidence");
    try {
      const broken = await reopened.request("/v1/audit-events"); assert.equal(broken.status, 503); assert.equal(broken.headers.get("x-maskpilot-request-id"), broken.body.error.requestId);
      assert.equal((await reopened.request("/v1/launch-logs")).status, 503);
      const uncertain = await reopened.request("/v1/proxies/secret-proxy", { method: "PATCH", body: { proxy: { name: "Saved despite evidence error" } } });
      assert.equal(uncertain.status, 503); assert.match(uncertain.body.error.message, /may have completed/u); assert.equal(uncertain.body.error.details.outcome, "uncertain");
      assert.equal((await reopened.request("/v1/proxies")).body.proxies.find(record => record.id === "secret-proxy").name, "Saved despite evidence error");
      assert.equal(await readFile(file, "utf8"), "{controlled-corrupt-evidence");
      assert.equal((await reopened.request("/v1/capabilities")).status, 200);
    } finally { await writeFile(file, durable); }
    const unknown = JSON.parse(durable.toString("utf8")); unknown[0].data.kind = "unsupported-evidence-kind";
    await writeFile(file, JSON.stringify(unknown)); assert.equal((await reopened.request("/v1/audit-events")).status, 503); await writeFile(file, durable);
    const extra = JSON.parse(durable.toString("utf8")); Object.assign(extra[0].data, {message:"injected-secret-url",credentials:{password:"injected-secret-password"},cookies:["injected-secret-cookie"]});
    await writeFile(file, JSON.stringify(extra)); const allowlisted = await reopened.request("/v1/audit-events"); assert.equal(allowlisted.status,200); assert.equal(JSON.stringify(allowlisted.body).includes("injected-secret-"),false); await writeFile(file,durable);
    assert.equal((await reopened.request("/v1/audit-events")).body.items.length, records.length);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "independent authenticated Local API -> Profile/Proxy Core -> Diagnostics Center -> file persistence", concurrentProfiles: ids.length, safelyRefusedThenExplicitlyAcknowledged: refused, noViewBeforeRestart: true, safeStableFacts: true, corruptStore503AndUncertainSavedResult: true, nativeLaunchProven: false, formalDesktopLogsProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    const cleanup = await Promise.allSettled([first?.stop(), second?.stop(), reopened?.stop()]);
    const errors = cleanup.filter(result => result.status === "rejected").map(result => result.reason);
    if (failure || errors.length) console.log(JSON.stringify({ operationalFixture: "temporary-data-retained", root,
      reason: errors.length ? "cleanup-unconfirmed" : "acceptance-failed" }));
    else await rm(root, { recursive: true, force: true });
    if (errors.length) throw new AggregateError([...(failure ? [failure] : []), ...errors], "Operational fixture cleanup failed; evidence retained.");
  }
});
