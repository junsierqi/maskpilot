import { execFileSync } from "node:child_process";
import test from "node:test";

test("media boolean input and stored missing policy normalize inside Fingerprint Core without losing explicit choices", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import * as core from "./src/fingerprint-core/index.ts";
    const create=media=>core.createFingerprint({id:"media-migration",name:"Media migration",schema:{media}});
    assert.equal(create({mediaDevicesEnabled:false}).schema.media.mediaDevices,"empty","Boolean false must reach the canonical device policy");
    assert.equal(create({mediaDevicesEnabled:true}).schema.media.mediaDevices,"real");
    assert.equal(create({}).schema.media.mediaDevices,"real");
    for(const mediaDevices of ["real","empty","metadata"])for(const mediaDevicesEnabled of [true,false]) {
      const input=Object.freeze({mediaDevices,mediaDevicesEnabled});
      assert.equal(create(input).schema.media.mediaDevices,mediaDevices);
      for(const entry of core.availableDeviceProfileCatalogEntries()) {
        const fingerprint=core.generateFingerprintFromDeviceProfile({id:"generated",name:"Generated",profileId:"profile",catalogEntryId:entry.id,schema:{media:input}});
        assert.equal(fingerprint.schema.media.mediaDevices,mediaDevices);
      }
    }
    for(const entry of core.availableDeviceProfileCatalogEntries()) {
      const fingerprint=core.generateFingerprintFromDeviceProfile({id:"generated",name:"Generated",profileId:"profile",catalogEntryId:entry.id,schema:{media:{mediaDevicesEnabled:false}}});
      assert.equal(fingerprint.schema.media.mediaDevices,"empty");
    }
    const original=create({mediaDevices:"empty"}),snapshot=structuredClone(original);
    assert.equal(core.updateFingerprint(original,{name:"Renamed"}).schema.media.mediaDevices,"empty");
    assert.equal(core.updateFingerprint(original,{schema:{media:{mediaDevicesEnabled:true}}}).schema.media.mediaDevices,"real");
    assert.equal(core.updateFingerprint(original,{schema:{media:{mediaDevicesEnabled:true,mediaDevices:"empty"}}}).schema.media.mediaDevices,"empty");
    for(const mediaDevicesEnabled of [null,"false",0,1,[],{}]) {
      const check=error=>error instanceof core.FingerprintValidationError&&error.issues.some(issue=>issue.path==="schema.media.mediaDevicesEnabled");
      assert.throws(()=>create({mediaDevicesEnabled}),check);
      assert.throws(()=>core.updateFingerprint(original,{schema:{media:{mediaDevicesEnabled}}}),check);
      assert.deepEqual(original,snapshot);
    }
    for(const mediaDevices of [undefined,null,"EMPTY",false,[]])assert.throws(()=>create({mediaDevicesEnabled:false,mediaDevices}),core.FingerprintValidationError);
    for(const mediaDevicesEnabled of [false,true,undefined]) {
      const record=structuredClone(original);delete record.schema.media.mediaDevices;
      if(mediaDevicesEnabled===undefined)delete record.schema.media.mediaDevicesEnabled;else record.schema.media.mediaDevicesEnabled=mediaDevicesEnabled;
      record.schema.media.auditMarker="preserved";const untouched=structuredClone(record);
      const restored=core.restoreFingerprint(record);assert.equal(restored.schema.media.mediaDevices,mediaDevicesEnabled===false?"empty":"real");
      assert.deepEqual(record,untouched);assert.equal(restored.schema.media.auditMarker,"preserved");
      for(const key of ["id","name","status","templateId","schemaVersion"])assert.equal(restored[key],record[key]);
      assert.equal(restored.createdAt,record.createdAt);assert.equal(restored.updatedAt,record.updatedAt);
      assert.deepEqual(core.updateFingerprint(record,{name:"Restored edit"}).schema.media,restored.schema.media);
      assert.deepEqual(core.restoreFingerprint(restored),restored);
    }
    const conflicting=create({mediaDevicesEnabled:false,mediaDevices:"real"});assert.equal(core.restoreFingerprint(conflicting).schema.media.mediaDevices,"real");
    const corrupt=structuredClone(original);delete corrupt.schema.media.mediaDevices;corrupt.schema.media.mediaDevicesEnabled="false";
    assert.deepEqual(core.restoreFingerprint(corrupt),corrupt,"Invalid stored boolean must not be coerced");
    corrupt.schema.media.mediaDevices="invalid";assert.equal(core.restoreFingerprint(corrupt).schema.media.mediaDevices,"invalid");
  `], {encoding:"utf8",windowsHide:true,timeout:20000});
});
