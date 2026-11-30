import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("media boolean input and stored missing policy normalize inside Fingerprint Core without losing explicit choices", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import * as core from "./src/fingerprint-core/index.ts";
    const create=media=>core.createFingerprint({id:"media-migration",name:"Media migration",schema:{media,mediaMetadata:{deviceLabels:{audioinput:"Native microphone alias"}}}});
    assert.equal(create({mediaDevicesEnabled:false}).schema.media.mediaDevices,"empty","Boolean false must reach the canonical device policy");
    assert.equal(create({mediaDevicesEnabled:true}).schema.media.mediaDevices,"real");
    assert.equal(create({}).schema.media.mediaDevices,"real");
    for(const mediaDevices of ["real","empty","metadata"])for(const mediaDevicesEnabled of [true,false]) {
      const input=Object.freeze({mediaDevices,mediaDevicesEnabled});
      assert.equal(create(input).schema.media.mediaDevices,mediaDevices);
      for(const entry of core.availableDeviceProfileCatalogEntries()) {
        const fingerprint=core.generateFingerprintFromDeviceProfile({id:"generated",name:"Generated",profileId:"profile",catalogEntryId:entry.id,schema:{media:input,mediaMetadata:{deviceLabels:{audioinput:"Native microphone alias"}}}});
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


test("all media boolean configuration uses shared canonical normalization and explicit stored values survive", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";import * as core from "./src/fingerprint-core/index.ts";
    const mappings=[["pluginsEnabled","plugins","hidden"],["pdfViewerEnabled","pdfViewer","hidden"],["mediaDevicesEnabled","mediaDevices","empty"]];
    const create=media=>core.createFingerprint({id:"boolean-media",name:"Boolean media",schema:{media}});
    for(const [enabled,key,disabled] of mappings) {
      assert.equal(create({[enabled]:false}).schema.media[key],disabled,key+" must honor false input");
      assert.equal(create({[enabled]:true}).schema.media[key],"real");
      for(const policy of ["real",disabled])for(const value of [true,false])assert.equal(create({[enabled]:value,[key]:policy}).schema.media[key],policy);
      for(const entry of core.availableDeviceProfileCatalogEntries())assert.equal(core.generateFingerprintFromDeviceProfile({id:"generated",name:"Generated",profileId:"profile",catalogEntryId:entry.id,schema:{media:{[enabled]:false}}}).schema.media[key],disabled);
      const initial=create({[key]:disabled}),snapshot=structuredClone(initial);
      assert.equal(core.updateFingerprint(initial,{schema:{media:{[enabled]:true}}}).schema.media[key],"real");
      assert.equal(core.updateFingerprint(initial,{name:"Renamed"}).schema.media[key],disabled);
      for(const invalid of [null,"false",0,1,[],{}]) {
        const check=error=>error instanceof core.FingerprintValidationError&&error.issues.some(issue=>issue.path==="schema.media."+enabled);
        assert.throws(()=>create({[enabled]:invalid}),check);assert.throws(()=>core.updateFingerprint(initial,{schema:{media:{[enabled]:invalid}}}),check);
      }
      assert.deepEqual(initial,snapshot);
      for(const value of [false,true,undefined]) {
        const record=structuredClone(initial);delete record.schema.media[key];if(value===undefined)delete record.schema.media[enabled];else record.schema.media[enabled]=value;
        const original=structuredClone(record),restored=core.restoreFingerprint(record);
        assert.equal(restored.schema.media[key],value===false?disabled:"real");assert.deepEqual(record,original);
        assert.equal(restored.createdAt,record.createdAt);assert.equal(restored.updatedAt,record.updatedAt);
        assert.deepEqual(core.restoreFingerprint(restored),restored);
      }
      const explicit=create({[enabled]:false,[key]:"real"});assert.equal(core.restoreFingerprint(explicit).schema.media[key],"real");
      for(const invalid of [null,undefined,"INVALID",false,[]])assert.throws(()=>create({[enabled]:false,[key]:invalid}),core.FingerprintValidationError);
    }
    const combined=create({pluginsEnabled:false,pdfViewerEnabled:false,mediaDevicesEnabled:false});
    assert.equal(combined.schema.media.plugins,"hidden");assert.equal(combined.schema.media.pdfViewer,"hidden");assert.equal(combined.schema.media.mediaDevices,"empty");
    assert.equal(combined.schema.media.speechVoices,"real");assert.equal(combined.schema.media.highSignalApis,"real");
    for(const key of ["media.plugins","media.pdfViewer","media.mediaDevices"])assert.ok(core.fingerprintFieldDefinitions.some(field=>field.key===key&&field.migrationStrategy&&field.coherenceRules.length));
  `], {encoding:"utf8",windowsHide:true,timeout:20000});
});
