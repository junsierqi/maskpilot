import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rename, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

test("Core rejects raw metadata without coercion and classifies retained data separately from executable fields", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint,updateFingerprint,validateFingerprint,FingerprintValidationError,fingerprintSchemaMetadataFields,serializeFingerprint,deserializeFingerprint,FingerprintRecordError} from "./src/fingerprint-core/index.ts";
    const base=createFingerprint({id:"contract",name:"Contract"});
    for(const key of ["id","name","templateId"]) for(const value of [null,false,3,{},[],...(key==="templateId"?[]:[""])]) {
      const invalid=error=>error instanceof FingerprintValidationError&&error.issues.some(issue=>issue.path===key);
      assert.throws(()=>createFingerprint({id:"new",name:"New",[key]:value}),invalid);
      if(key!=="id")assert.throws(()=>updateFingerprint(base,{[key]:value}),invalid);
    }
    assert.throws(()=>createFingerprint({id:"missing"}),FingerprintValidationError);
    assert.equal(createFingerprint({id:"empty-template",name:"Empty template",templateId:""}).templateId,"");
    assert.equal(deserializeFingerprint(serializeFingerprint(updateFingerprint(base,{templateId:""}))).templateId,"");
    for(const schemaVersion of [undefined,null,0,2,99,"1"])assert.ok(validateFingerprint({...base,schemaVersion}).some(issue=>issue.path==="schemaVersion"));
    const encoded=serializeFingerprint(base);assert.deepEqual(deserializeFingerprint(encoded,base.id),base);
    for(const [field,value]of [["id",{}],["name",{}],["templateId",false],["status","unknown"],["schemaVersion",99],["createdAt",42],["updatedAt","invalid"]]) {
      assert.throws(()=>deserializeFingerprint({...encoded,[field]:value}),error=>error instanceof FingerprintRecordError&&error.field===field);
    }
    assert.throws(()=>deserializeFingerprint(encoded,"different-record"),error=>error instanceof FingerprintRecordError&&error.field==="id");
    assert.equal(Object.hasOwn(serializeFingerprint({...base,schemaMetadataFields:["schema.media.extra"]}),"schemaMetadataFields"),false);
    const schema={browser:{clientHintsPlatformVersion:"",clientHintsArchitecture:"",clientHintsBitness:"",clientHintsMobile:false,clientHintsBrands:[{brand:"Chromium",version:"126",audit:"kept"}]},
      graphics:{canvasNoiseSeed:"",unexecutedGpu:{value:42}},media:{auditMarker:"kept"},capabilities:{permissions:[{name:"geolocation",state:"default",audit:"kept"}]}};
    const configured=createFingerprint({id:"extensions",name:"Extensions",schema});
    assert.deepEqual([...fingerprintSchemaMetadataFields(configured.schema)].sort(),["schema.browser.clientHintsBrands[0].audit","schema.capabilities.permissions[0].audit","schema.graphics.unexecutedGpu","schema.media.auditMarker"].sort());
    assert.deepEqual(fingerprintSchemaMetadataFields(base.schema),[]);
    assert.equal(configured.schema.graphics.canvasNoiseSeed,"");assert.equal(configured.schema.media.auditMarker,"kept");
    assert.deepEqual(updateFingerprint(configured,{schema:{display:{width:1500}}}).schema.media,configured.schema.media);
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});

test("actual Fingerprint HTTP rejects malformed envelopes and preserves opaque metadata with explicit notices across failure and restart", { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-fingerprint-input-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-fingerprint-input-"));
  const path = join(root, "persistence", "fingerprints.json"), backup = path + ".owned-backup";
  let a, b, fault = false;
  try {
    a = await startLocalApi(root); b = await startLocalApi(root);
    const headers = { "idempotency-key": "omitted-null-boundary" };
    const omitted = await a.request("/v1/fingerprints", { method: "POST", headers }); assert.equal(omitted.status, 201);
    const replay = await a.request("/v1/fingerprints", { method: "POST", headers }); assert.equal(replay.status, 201);
    assert.equal(replay.body.fingerprint.id, omitted.body.fingerprint.id);
    const replayBytes = await readFile(path);
    assert.equal((await a.request("/v1/fingerprints", { method: "POST", headers, body: null })).status, 409);
    assert.equal((await a.request("/v1/fingerprints", { method: "POST", headers, body: {} })).status, 409);
    assert.deepEqual(await readFile(path), replayBytes);
    const malformed = [null, false, 3, "private-marker", [], { fingerprint: null }, { fingerprint: false }, { fingerprint: [] },
      { fingerprint: {}, extra: "private-marker" }, { unsupported: "private-marker" }, { fingerprint: { status: "ready" } }];
    for (const body of malformed) {
      const before = await readFile(path);
      for (const [endpoint, method] of [["/v1/fingerprints", "POST"], ["/v1/fingerprints/fingerprint-1", "PATCH"]]) {
        const response = await a.request(endpoint, { method, body });
        assert.equal(response.status, 400, JSON.stringify({ body, response: response.body }));
        assert.equal(response.body.error.code, "MP_AUTOMATION_VALIDATION_FAILED");
        assert.equal(JSON.stringify(response.body).includes("private-marker"), false);
        assert.deepEqual(await readFile(path), before);
      }
    }
    for (const key of ["id", "name", "templateId"]) for (const value of [null, false, 3, {}, [], ...(key === "templateId" ? [] : [""])]) {
      const before = await readFile(path);
      for (const [endpoint, method] of [["/v1/fingerprints", "POST"], ["/v1/fingerprints/fingerprint-1", "PATCH"]]) {
        const response = await a.request(endpoint, { method, body: { fingerprint: { [key]: value } } });
        assert.equal(response.status, 400, `${key}/${method}: ${JSON.stringify(response.body)}`);
        assert.deepEqual(await readFile(path), before);
      }
    }
    const beforeUnauthorized = await readFile(path);
    assert.equal((await a.request("/v1/fingerprints/fingerprint-1", { token: "invalid", method: "PATCH", body: { fingerprint: { name: "Denied" } } })).status, 401);
    assert.deepEqual(await readFile(path), beforeUnauthorized);
    const created = await a.request("/v1/fingerprints", { method: "POST", body: { fingerprint: { id: "opaque", name: "Opaque data", templateId: "", schema: {
      media: { auditMarker: "private-marker" }, browser: { clientHintsArchitecture: "", clientHintsBitness: "" }, graphics: { canvasNoiseSeed: "" }
    } } } });
    assert.equal(created.status, 201); assert.deepEqual(created.body.fingerprint.schemaMetadataFields, ["schema.media.auditMarker"]);
    const read = async api => (await api.request("/v1/fingerprints")).body.fingerprints.find(row => row.id === "opaque");
    const initial = await read(b); assert.equal(initial.schema.media.auditMarker, "private-marker");
    assert.equal(initial.templateId, "");
    assert.equal(initial.schema.browser.clientHintsArchitecture, ""); assert.equal(initial.schema.graphics.canvasNoiseSeed, "");
    assert.equal(JSON.parse(await readFile(path, "utf8")).some(row => Object.hasOwn(row.data, "schemaMetadataFields")), false, "Projection notices must not become persisted fingerprint data");
    const results = await Promise.all([
      a.request("/v1/fingerprints/opaque", { method: "PATCH", body: { fingerprint: { name: "Must roll back", schema: { graphics: { canvasNoiseSeed: {} } } } } }),
      b.request("/v1/fingerprints/opaque", { method: "PATCH", body: { fingerprint: { schema: { display: { width: 1440 } } } } })
    ]);
    assert.deepEqual(results.map(result => result.status), [400, 200]);
    const saved = await read(a); assert.equal(saved.name, initial.name); assert.equal(saved.schema.display.width, 1440);
    assert.deepEqual(saved.schemaMetadataFields, initial.schemaMetadataFields); assert.equal(saved.schema.media.auditMarker, "private-marker");
    const bytes = await readFile(path); assert.equal(dirname(resolve(path)), resolve(root, "persistence"));
    await rename(path, backup); fault = true; await mkdir(path);
    const unavailable = await a.request("/v1/fingerprints/opaque", { method: "PATCH", body: { fingerprint: { name: "Unavailable" } } });
    assert.equal(unavailable.status, 503, JSON.stringify(unavailable.body)); assert.equal(unavailable.body.error.code, "MP_AUTOMATION_UNAVAILABLE");
    assert.equal(JSON.stringify(unavailable.body).includes(root), false); assert.equal(JSON.stringify(unavailable.body).includes("EISDIR"), false);
    await rm(path, { recursive: true }); await rename(backup, path); fault = false;
    assert.deepEqual(await readFile(path), bytes); assert.deepEqual(await read(b), saved);
    await b.stop(); b = undefined; await a.stop(); a = await startLocalApi(root);
    assert.deepEqual(await read(a), saved);
    const supportedBytes = await readFile(path);
    for (const [field, value] of [["schemaVersion", 99], ["schemaVersion", "1"], ["name", { marker: "private-marker" }], ["templateId", false], ["id", "different-record"], ["status", "unknown"], ["createdAt", 42], ["updatedAt", "invalid"]]) {
      const records = JSON.parse(supportedBytes); records.find(row => row.id === "opaque").data[field] = value;
      const corrupted = Buffer.from(JSON.stringify(records)); await writeFile(path, corrupted);
      for (const [endpoint, method, body] of [["/v1/fingerprints", "GET", undefined], ["/v1/fingerprints/opaque", "PATCH", { fingerprint: { name: "Must not rewrite invalid stored data" } }]]) {
        const response = await a.request(endpoint, { method, body });
        assert.equal(response.status, 503, JSON.stringify(response.body)); assert.equal(response.body.error.details.reason, "fingerprint-record-invalid");
        assert.equal(response.body.error.details.field, field); assert.equal(JSON.stringify(response.body).includes("private-marker"), false);
        assert.deepEqual(await readFile(path), corrupted);
      }
      if (field === "schemaVersion" && value === 99) {
        b = await startLocalApi(root);
        assert.equal((await b.request("/v1/fingerprints")).status, 503); assert.deepEqual(await readFile(path), corrupted);
        await b.stop(); b = undefined;
      }
      await writeFile(path, supportedBytes);
    }
    assert.deepEqual(await read(a), saved);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API Fingerprint create/PATCH/list and independent sidecar restart",
      malformedEnvelopesAndMetadataRejected: true, exactBytesOnRejection: true, authorizationAndStorageFailure: true,
      opaqueMetadataPreservedAndExplicit: true, projectionNotPersisted: true, concurrentInvalidTransactionRollback: true,
      explicitEmptyAndRestart: true, omittedNullReplaySeparated: true, storedHeaderVersionDatesAndIdentityNotCoerced: true,
      corruptedHeadersPreservedAcrossRestart: true, nativeBrowserOrFormalDesktopProven: false }));
  } finally {
    await b?.stop(); await a?.stop();
    if (fault) { await rm(path, { recursive: true, force: true }); await rename(backup, path); }
    assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-fingerprint-input-"));
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});
