import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

test("Runtime Settings owns strict parsing, detached valid records and explicit metadata-preserving repair", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createRuntimeSettings,parseRuntimeSettingsUpdate,mergeRuntimeSettings,serializeRuntimeSettings,restoreRuntimeSettings,inspectRuntimeSettings,mergeStoredRuntimeSettings,RuntimeSettingsValidationError,RuntimeSettingsRecordError,RUNTIME_SETTING_ENUMS,RUNTIME_SETTINGS_LIMITS,toRuntimeSettingsBridgeInput} from './src/runtime-settings/index.ts';
    const paths={userDataRoot:'runtime/owner data',downloadRoot:'runtime/downloads',productExecutablePath:'runtime/product.exe'},now=new Date('2026-01-01T00:00:00.000Z');
    const original=createRuntimeSettings({id:'settings',profileId:'profile '+String.fromCharCode(0xd800),paths,now});paths.userDataRoot='changed';assert.equal(original.paths.userDataRoot,'runtime/owner data');
    for(const key of ['target','mode','certificateErrorPolicy','allowedCarriers','launchArgs','extensionPolicy'])assert.throws(()=>createRuntimeSettings({id:'bad',paths:original.paths,[key]:null}),RuntimeSettingsValidationError,key);
    const invalid=[null,[],new Date(),{mode:'HEADLESS'},{target:'other'},{certificateErrorPolicy:'other'},{mode:3},{browserMajorVersion:'143'},{browserMajorVersion:NaN},{browserMajorVersion:Infinity},{browserMajorVersion:0},{browserMajorVersion:1.5},{browserMajorVersion:2**53},{paths:null},{paths:{userDataRoot:''}},{paths:{downloadRoot:3}},{paths:{unexpected:'x'}},{launchArgs:{extraArgs:'--lang=en-US'}},{launchArgs:{extraArgs:[3]}},{launchArgs:{allowlist:['']}},{launchArgs:{extraArgs:['a'+String.fromCharCode(0)+'b']}},{extensionPolicy:{mode:'invalid'}},{extensionPolicy:{allowedExtensionPaths:[null]}},{allowedCarriers:['bad']},{allowedCarriers:['cdp','cdp']},{allowedCarriers:'cdp'},{browserUiLocale:'en_US'},{browserUiLocale:3},{id:'replacement'},{profileId:'replacement'},{schemaVersion:2},{createdAt:now.toISOString()},{unexpected:true}];
    for(const value of invalid)assert.throws(()=>parseRuntimeSettingsUpdate(value),RuntimeSettingsValidationError,JSON.stringify(value));
    assert.throws(()=>parseRuntimeSettingsUpdate({launchArgs:{extraArgs:Array.from({length:RUNTIME_SETTINGS_LIMITS.arrayLength+1},()=> '--lang=en-US')}}));
    assert.throws(()=>parseRuntimeSettingsUpdate({paths:{downloadRoot:'x'.repeat(RUNTIME_SETTINGS_LIMITS.textLength+1)}}));
    const flags=['--enable-features=First,Second',' --user-data-dir=untrusted'+String.fromCharCode(9),'--lang=en-US','--lang=zh-CN'];
    const saved=mergeRuntimeSettings(original,{mode:'headless',launchArgs:{extraArgs:flags},allowedCarriers:[],browserUiLocale:'zh-CN',startupUrl:'https://example.test/'},new Date('2026-01-02T00:00:00Z'));
    assert.deepEqual(saved.launchArgs.extraArgs,flags);assert.deepEqual(saved.allowedCarriers,[]);assert.deepEqual(toRuntimeSettingsBridgeInput(saved).allowedCarriers,[]);assert.equal(saved.createdAt.getTime(),now.getTime());
    const cleared=mergeRuntimeSettings(saved,{browserUiLocale:'',startupUrl:'',paths:{productExecutablePath:''}},new Date('2026-01-03T00:00:00Z'));assert.equal(cleared.browserUiLocale,undefined);assert.equal(cleared.startupUrl,undefined);assert.equal(cleared.paths.productExecutablePath,undefined);assert.deepEqual(cleared.launchArgs.extraArgs,flags);
    const data=serializeRuntimeSettings(original),legacy={...data,target:'invalid',mode:'invalid',certificateErrorPolicy:'invalid',allowedCarriers:['invalid']},bytes=JSON.stringify(legacy);
    assert.throws(()=>restoreRuntimeSettings(legacy),RuntimeSettingsRecordError);const inspection=inspectRuntimeSettings(legacy,'settings');assert.equal(inspection.canRepair,true);assert.equal(inspection.editable.mode,'invalid');assert.equal(JSON.stringify(legacy),bytes);
    assert.throws(()=>mergeStoredRuntimeSettings(legacy,{mode:'headless'},new Date(),original.id),RuntimeSettingsValidationError);assert.equal(JSON.stringify(legacy),bytes);
    const repaired=mergeStoredRuntimeSettings(legacy,{mode:'headless',target:'chromium',certificateErrorPolicy:'default',allowedCarriers:[...RUNTIME_SETTING_ENUMS.carrier]},new Date(),original.id);assert.equal(repaired.profileId,original.profileId);assert.equal(repaired.createdAt.getTime(),original.createdAt.getTime());assert.equal(repaired.id,original.id);
    for(const bad of [{...legacy,schemaVersion:2},{...legacy,id:'foreign'},{...legacy,createdAt:'bad-date'},{...legacy,unknown:{password:'private-secret'}}]){assert.equal(inspectRuntimeSettings(bad,'settings').canRepair,false);assert.throws(()=>mergeStoredRuntimeSettings(bad,{mode:'headful'},new Date(),'settings'),RuntimeSettingsRecordError);}
    const nested=inspectRuntimeSettings({...legacy,paths:{...data.paths,userDataRoot:{password:'private-secret'}}},'settings');assert.equal(JSON.stringify(nested.editable).includes('private-secret'),false);
    console.log(JSON.stringify({validationType:'fixture-only',strictNoCoercion:true,opaqueIdentityAndNativeWhitespace:true,completeRepairOnly:true,noSilentDefaultsOrDataReset:true}));
  `], { windowsHide: true, stdio: "pipe", timeout: 20000 });
});

test("actual Settings APIs reject invalid writes, preserve concurrent patches and explicitly repair prior invalid data", { timeout: 60000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-settings-validation-")); assert.equal(dirname(resolve(root)), resolve(tmpdir()));
  let first, second, reopened;
  try {
    first = await startLocalApi(root); second = await startLocalApi(root);
    const path = "/v1/runtime-settings/runtime-settings-1", file = join(root, "persistence", "runtimeSettings.json");
    const initial = (await first.request("/v1/runtime-settings")).body.items.find(row => row.id === "runtime-settings-1");
    assert.equal(initial.validation.status, "valid"); assert.equal(typeof initial.createdAt, "string");
    for (const options of [{ method: "PATCH" }, { method: "PATCH", body: {} }]) {
      const unchanged = await first.request(path, options); assert.equal(unchanged.status, 200);
      assert.equal(unchanged.body.runtimeSettings.mode, initial.mode); assert.equal(unchanged.body.runtimeSettings.createdAt, initial.createdAt);
    }
    const initialBytes = await readFile(file);
    for (const arg of ["--no-sandbox", "/NO-SANDBOX=0", "--disable-web-security", "--remote-debugging-address=0.0.0.0", "--remote-allow-origins=*", "https://unrequested.invalid/", "--disable-features=Other,NetworkServiceSandbox", "--ignore-certificate-errors", "/IGNORE-CERTIFICATE-ERRORS-SPKI-LIST=synthetic-pin", "--allow-insecure-localhost", "--allow-running-insecure-content", "--unsafely-treat-insecure-origin-as-secure=http://controlled.invalid"]) {
      const rejected = await first.request(path, { method: "PATCH", body: { runtimeSettings: { launchArgs: { allowlist: ["*"], denylist: [], extraArgs: [arg] } } } });
      assert.equal(rejected.status, 400, JSON.stringify(rejected.body));
      assert.equal(rejected.body.error.details?.field, "launchArgs.extraArgs[0]");
      assert.deepEqual(await readFile(file), initialBytes);
    }
    for (const body of [null, [], false, 42, "private-root-marker", { runtimeSettings: { mode: "invalid" } }, { runtimeSettings: { target: "other" } }, { runtimeSettings: { certificateErrorPolicy: "other" } }, { runtimeSettings: { allowedCarriers: ["other"] } }, { runtimeSettings: { extensionPolicy: { mode: "other" } } }, { runtimeSettings: { browserMajorVersion: "143" } }, { runtimeSettings: { paths: { userDataRoot: false } } }, { runtimeSettings: { launchArgs: { extraArgs: "--lang=en-US,--lang=zh-CN" } } }, { runtimeSettings: { launchArgs: { extraArgs: [3] } } }, { runtimeSettings: { id: "foreign" } }, { runtimeSettings: { profileId: "foreign" } }, { runtimeSettings: [] }, { runtimeSettings: { mode: "headless" }, unknown: true }]) {
      const rejected = await first.request(path, { method: "PATCH", body }); assert.equal(rejected.status, 400, JSON.stringify(rejected.body)); assert.ok(rejected.body.error.details?.field);
      assert.equal(JSON.stringify(rejected.body).includes("private-root-marker"), false);
      assert.deepEqual(await readFile(file), initialBytes);
    }
    assert.equal((await first.request(path, { method: "PATCH", token: null, body: { runtimeSettings: { mode: "headless" } } })).status, 401); assert.deepEqual(await readFile(file), initialBytes);
    const flags = ["--enable-features=First,Second", "--lang=en-US"];
    const concurrent = await Promise.all([first.request(path, { method: "PATCH", body: { runtimeSettings: { mode: "headless", launchArgs: { extraArgs: flags } } } }), second.request(path, { method: "PATCH", body: { runtimeSettings: { browserUiLocale: "zh-CN", certificateErrorPolicy: "ignore" } } })]);
    assert.equal(concurrent.every(response => response.status === 200), true);
    let current = (await first.request("/v1/runtime-settings")).body.items.find(row => row.id === "runtime-settings-1");
    assert.equal(current.mode, "headless"); assert.equal(current.browserUiLocale, "zh-CN"); assert.equal(current.certificateErrorPolicy, "ignore"); assert.deepEqual(current.launchArgs.extraArgs, flags); assert.equal(current.createdAt, initial.createdAt); assert.equal(current.profileId, initial.profileId);
    await first.stop(); first = undefined; await second.stop(); second = undefined; reopened = await startLocalApi(root);
    current = (await reopened.request("/v1/runtime-settings")).body.items.find(row => row.id === "runtime-settings-1"); assert.equal(current.mode, "headless"); assert.deepEqual(current.launchArgs.extraArgs, flags);
    const valid = await readFile(file), prior = JSON.parse(valid.toString("utf8")), row = prior.find(record => record.data.kind === "settings" && record.data.id === "runtime-settings-1");
    Object.assign(row.data, { target: "old-invalid-target", mode: "old-invalid-mode", certificateErrorPolicy: "old-invalid-policy", allowedCarriers: ["old-invalid-carrier"] });
    const invalid = JSON.stringify(prior); await writeFile(file, invalid);
    const managed = await reopened.request("/v1/runtime-settings"); assert.equal(managed.status, 200); const inspected = managed.body.items.find(value => value.id === "runtime-settings-1");
    assert.equal(inspected.validation.status, "invalid"); assert.equal(inspected.validation.canEdit, true); assert.equal(inspected.mode, undefined); assert.equal(inspected.repairDraft.mode, "old-invalid-mode"); assert.equal(await readFile(file, "utf8"), invalid);
    assert.equal((await reopened.request("/v1/profiles")).status, 503);
    assert.equal((await reopened.request(path, { method: "PATCH", body: { runtimeSettings: { mode: "headful" } } })).status, 400); assert.equal(await readFile(file, "utf8"), invalid);
    const repaired = await reopened.request(path, { method: "PATCH", body: { runtimeSettings: { mode: "headful", target: "chromium", certificateErrorPolicy: "default", allowedCarriers: initial.allowedCarriers } } });
    assert.equal(repaired.status, 200); assert.equal(repaired.body.runtimeSettings.createdAt, initial.createdAt); assert.equal(repaired.body.runtimeSettings.profileId, initial.profileId); assert.deepEqual(repaired.body.runtimeSettings.launchArgs.extraArgs, flags); assert.equal(repaired.body.runtimeSettings.browserUiLocale, "zh-CN");
    assert.equal((await reopened.request("/v1/profiles")).status, 200);
    assert.equal((await reopened.request(path, { method: "PATCH", body: { runtimeSettings: { browserUiLocale: "", startupUrl: "", paths: { executablePath: "" }, launchArgs: { extraArgs: [] } } } })).status, 200);
    const clean = await readFile(file), unsupported = JSON.parse(clean.toString("utf8")); unsupported.find(record => record.data.id === "runtime-settings-1").data.schemaVersion = 2; await writeFile(file, JSON.stringify(unsupported));
    const unavailable = (await reopened.request("/v1/runtime-settings")).body.items.find(value => value.id === "runtime-settings-1"); assert.equal(unavailable.validation.canEdit, false); assert.equal(unavailable.validation.status, "unavailable"); assert.equal(unavailable.repairDraft, undefined);
    assert.equal((await reopened.request(path, { method: "PATCH", body: { runtimeSettings: { mode: "headful" } } })).status, 503); await writeFile(file, clean);
    const lock = `${file}.lock`; await writeFile(lock, "settings-test-owned-lock");
    try { const failed = await reopened.request(path, { method: "PATCH", body: { runtimeSettings: { mode: "headless" } } }); assert.equal(failed.status, 503); assert.equal(failed.body.error.details.outcome, "uncertain"); assert.deepEqual(await readFile(file), clean); assert.equal(await readFile(lock, "utf8"), "settings-test-owned-lock"); assert.equal(JSON.stringify(failed.body).includes(root), false); }
    finally { await rm(lock, { force: true }); }
    assert.equal((await reopened.request("/v1/runtime-settings")).body.items.find(value => value.id === "runtime-settings-1").validation.status, "valid");
    console.log(JSON.stringify({ validationType: "real product-path", entry: "independent authenticated Settings API -> strict owner/atomic file record/inspection/explicit repair", invalidWritesUnchanged: true, concurrentPatchesAndRestart: true, supportedInvalidExplicitRepair: true, immutableVersionUnavailable: true, unavailableLockPreservesDataAndReportsUncertainty: true, nativeLaunchProven: false, formalSettingsEditorProven: false }));
  } finally { await first?.stop(); await second?.stop(); await reopened?.stop(); await rm(root, { recursive: true, force: true }); }
});
