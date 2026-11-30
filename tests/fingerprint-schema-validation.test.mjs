import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("Fingerprint Core rejects malformed schema shapes without coercion mutation or unsafe leaf operations", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint,updateFingerprint,validateFingerprint,FingerprintValidationError} from "./src/fingerprint-core/index.ts";
    import {invalidFingerprintSchemaInputs} from "./tests/helpers/fingerprint-schema-inputs.mjs";
    const freeze=value=>{if(value&&typeof value==="object"){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
    const base=freeze(createFingerprint({id:"schema",name:"Schema"})),before=JSON.stringify(base);
    for(const {tag,schema}of invalidFingerprintSchemaInputs) {
      freeze(schema);const snapshot=JSON.stringify(schema);
      const typed=error=>error instanceof FingerprintValidationError&&error.issues.some(issue=>issue.path.startsWith("schema"));
      assert.throws(()=>createFingerprint({id:tag,name:"Schema",schema}),typed,tag+" create");
      assert.throws(()=>updateFingerprint(base,{schema}),typed,tag+" update");
      assert.equal(JSON.stringify(schema),snapshot);assert.equal(JSON.stringify(base),before);
    }
    for(const schema of [null,[],false,3,"invalid",{...base.schema,locale:null},{...base.schema,locale:{...base.schema.locale,languages:null}},
      {...base.schema,capabilities:{permissions:[null]}},{...base.schema,network:{...base.schema.network,portAllowlist:{}}}]) {
      const issues=validateFingerprint({...base,schema});assert.ok(issues.length>0);assert.ok(issues.every(issue=>typeof issue.path==="string"&&typeof issue.message==="string"));
    }
    const valid=updateFingerprint(base,{schema:{locale:{locale:"fr-FR",languages:["fr-FR","en-US"]},network:{portAllowlist:[]},capabilities:{permissions:[]},media:{auditMarker:"kept"}}});
    assert.equal(valid.schema.locale.locale,"fr-FR");assert.equal(valid.schema.locale.timezone,base.schema.locale.timezone);
    assert.deepEqual(valid.schema.locale.languages,["fr-FR","en-US"]);assert.equal(valid.schema.media.auditMarker,"kept");
    const partial=updateFingerprint(valid,{schema:{locale:{timezone:"Asia/Tokyo"},media:{mediaDevicesEnabled:false}}});
    assert.deepEqual(partial.schema.locale.languages,valid.schema.locale.languages);assert.equal(partial.schema.media.mediaDevices,"empty");assert.equal(partial.schema.media.auditMarker,"kept");
    assert.deepEqual(createFingerprint({id:"default",name:"Default",schema:{}}).schema,base.schema);
    assert.deepEqual(updateFingerprint(base,{}).schema,base.schema);assert.deepEqual(updateFingerprint(base,{schema:{locale:{},media:{}}}).schema,base.schema);
    assert.equal(JSON.stringify(base),before);
    for (const timezone of ["UTC", "Etc/UTC", "America/New_York", "Asia/Tokyo"]) {
      assert.equal(updateFingerprint(base, { schema: { locale: { timezone } } }).schema.locale.timezone, timezone);
    }
  `], { stdio: "pipe" });
});
