import "../scripts/artifacts/environment.mjs";
﻿import { execFileSync } from "node:child_process";
import test from "node:test";

test("Profile annotations own bounded partial updates and validate before resource preparation", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createProfile,updateProfile,createProfileApplicationService,ProfileValidationError,PROFILE_ANNOTATION_LIMITS} from "./src/profile-core/index.ts";
    const references={fingerprintId:"f",browserStorageId:"s",proxyId:"p",runtimeSettingsId:"r"};
    const old=createProfile({id:"old",name:"Old",references});assert.equal(Object.hasOwn(old,"annotations"),false);
    const notes="First line"+String.fromCharCode(10)+"Second line";
    const profile=createProfile({id:"one",name:"One",references,annotations:{groupLabel:" Research ",platformLabel:String.fromCodePoint(0x4e2d,0x6587),loginUsername:" operator ",notes}});
    assert.deepEqual(profile.annotations,{groupLabel:"Research",platformLabel:String.fromCodePoint(0x4e2d,0x6587),loginUsername:"operator",notes});
    const changed=updateProfile(profile,{annotations:{groupLabel:"",notes:"Updated"}});
    assert.deepEqual(changed.annotations,{platformLabel:profile.annotations.platformLabel,loginUsername:"operator",notes:"Updated"});
    assert.deepEqual(updateProfile(changed,{name:"Rename"}).annotations,changed.annotations);
    assert.equal(updateProfile(changed,{annotations:{platformLabel:"",loginUsername:"",notes:""}}).annotations,undefined);
    const emoji=String.fromCodePoint(0x1f680);
    assert.equal(createProfile({id:"unicode",name:"Unicode",references,annotations:{groupLabel:emoji.repeat(PROFILE_ANNOTATION_LIMITS.groupLabel)}}).annotations.groupLabel,emoji.repeat(PROFILE_ANNOTATION_LIMITS.groupLabel));
    assert.throws(()=>createProfile({id:"unicode-bad",name:"Unicode",references,annotations:{notes:String.fromCharCode(0xd800)}}),ProfileValidationError);
    const rows=new Map(),service=createProfileApplicationService({profiles:{async create(p){rows.set(p.id,p);},async read(id){return rows.get(id);},async update(p){rows.set(p.id,p);},async delete(id){rows.delete(id);}}});
    let writes=0;
    for(const annotations of [null,[],"text",new Date(),{unexpected:"value"},{notes:5},{groupLabel:"x".repeat(PROFILE_ANNOTATION_LIMITS.groupLabel+1)},{loginUsername:"a"+String.fromCharCode(0)+"b"}]){
      await assert.rejects(service.create({id:"invalid",name:"Invalid",references,annotations},{async apply(){writes++;}}),ProfileValidationError);
      assert.equal(rows.has("invalid"),false);
    }
    assert.equal(writes,0);
    await service.create({id:"plan",name:"Plan",references,status:"running"});
    await assert.rejects(service.update("plan",{}, {async resolveReferences(){return {proxyId:"next"};},async apply(){writes++;}}),ProfileValidationError);
    assert.equal(writes,0,"resolved reference changes must be guarded before writes");
    assert.equal((await service.read("plan")).references.proxyId,"p");
  `], { stdio: "pipe", timeout: 20000, windowsHide: true });
});

test("Runtime Settings own startup parsing and atomic partial updates without changing unrelated settings", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {mkdtemp,rm,readFile} from "node:fs/promises";
    import {tmpdir} from "node:os";import {join} from "node:path";
    import {createRuntimeSettings,parseStartupUrl,RuntimeSettingsValidationError} from "./src/runtime-settings/index.ts";
    import {createPersistenceRepositories} from "./src/persistence/index.ts";
    import {createPersistentRuntimeSettingsRepository} from "./src/automation-api/composition/repositories.ts";
    assert.equal(parseStartupUrl(" HTTPS://Example.test "),"https://example.test/");assert.equal(parseStartupUrl(""),undefined);
    for(const value of [null,{},3,"javascript:alert(1)","file:///tmp/test","//example.test","https://user:secret@example.test","https://example.test/"+String.fromCharCode(10),"https://example.test:65536","x".repeat(8193)])assert.throws(()=>parseStartupUrl(value),RuntimeSettingsValidationError);
    const root=await mkdtemp(join(tmpdir(),"maskpilot-settings-partial-"));
    try{
      const make=()=>createPersistentRuntimeSettingsRepository(createPersistenceRepositories({backend:"file-store",fileStoreRoot:root}).runtimeSettings);
      const first=make(),second=make();
      const settings=createRuntimeSettings({id:"r",profileId:"one",paths:{userDataRoot:"runtime/profiles",downloadRoot:"runtime/downloads"},now:new Date("2026-01-01")});await first.save(settings);
      await Promise.all([first.update("r",{startupUrl:"https://example.test/first"},new Date()),second.update("r",{certificateErrorPolicy:"ignore"},new Date())]);
      const changed=await first.read("r");assert.equal(changed.startupUrl,"https://example.test/first");assert.equal(changed.certificateErrorPolicy,"ignore");assert.equal(changed.profileId,"one");assert.deepEqual(changed.createdAt,settings.createdAt);assert.deepEqual(changed.paths,settings.paths);
      const file=join(root,"runtimeSettings.json"),before=await readFile(file);
      await assert.rejects(first.update("r",{startupUrl:"data:text/plain,test"},new Date()),RuntimeSettingsValidationError);assert.deepEqual(await readFile(file),before);
      await first.update("r",{startupUrl:""},new Date());assert.equal((await first.read("r")).startupUrl,undefined);assert.equal((await first.read("r")).certificateErrorPolicy,"ignore");
    }finally{await rm(root,{recursive:true,force:true});}
  `], { stdio: "pipe", timeout: 20000, windowsHide: true });
});

test("startup Bridge plans retain their owning source and reject mismatched control purposes", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createRuntimeSettings,toRuntimeSettingsBridgeInput} from "./src/runtime-settings/index.ts";
    import {createExecutionPlan,createStartupNavigationExecutionPlan,createBrowserControlExecutionPlan,assertBrowserControlExecutionPlan} from "./src/browser-bridge/index.ts";
    const f=createFingerprint({id:"f",name:"Fingerprint",status:"ready"});
    const settings=createRuntimeSettings({id:"r",profileId:"one",startupUrl:"https://example.test/first",paths:{userDataRoot:"runtime/profiles",downloadRoot:"runtime/downloads"}});
    const configuration={profileId:"one",fingerprint:{id:f.id,schemaVersion:f.schemaVersion,schema:f.schema},runtimeSettings:toRuntimeSettingsBridgeInput(settings)};
    const launch=createExecutionPlan(configuration),input={configuration,actionId:"startup",sessionId:"session",launchPlanId:launch.id};
    const startup=createStartupNavigationExecutionPlan(input);assert.equal(startup.control.action.url,settings.startupUrl);assert.equal(startup.control.purpose,"startup");assert.equal(startup.requirements[0].owner,"Runtime Settings");assert.equal(startup.requirements[0].sourcePath,"runtimeSettings.startupUrl");assertBrowserControlExecutionPlan(startup);
    assert.equal(createStartupNavigationExecutionPlan({...input,configuration:{...configuration,runtimeSettings:{...configuration.runtimeSettings,startupUrl:undefined}}}),undefined);
    const ordinary=createBrowserControlExecutionPlan({...input,intent:{profileId:"one",requestedAt:new Date(),action:{action:"pageState"}}});assert.equal(ordinary.requirements[0].owner,"Profile Core");assert.equal(ordinary.control.purpose,undefined);
    for(const altered of [ {...startup,requirements:[{...startup.requirements[0],owner:"Profile Core"}]}, {...startup,control:{...startup.control,purpose:undefined}}, {...ordinary,control:{...ordinary.control,purpose:"startup"}} ])assert.throws(()=>assertBrowserControlExecutionPlan(altered));
    assert.throws(()=>createBrowserControlExecutionPlan({...input,purpose:"startup",intent:{profileId:"one",requestedAt:new Date(),action:{action:"navigate",url:"https://example.test/other"}}}));
    assert.throws(()=>createStartupNavigationExecutionPlan({...input,configuration:{...configuration,runtimeSettings:{...configuration.runtimeSettings,allowedCarriers:["args"]}}}));
  `], { stdio: "pipe", timeout: 20000, windowsHide: true });
});

test("staged Cookie initialization retains pending input until its matching acknowledgement", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createBrowserStorageService,createInMemoryBrowserStorageRepository,createBrowserStorageReference} from "./src/browser-storage/index.ts";
    const repository=createInMemoryBrowserStorageRepository();let imports=0,fail=false;
    const storage=createBrowserStorageService({repository,runtime:{async importCookies(){imports++;if(fail)throw Error("Unavailable import");},async exportCookies(){return [];},async clear(plan){return {...plan,status:"completed"};}}});
    const reference=createBrowserStorageReference({id:"s",profileId:"one"});await storage.saveReference(reference);
    const cookies=[{name:"initial",value:"controlled",domain:"example.test"}];
    await storage.initialization.schedule(reference,cookies,"first");
    const first=await storage.initialization.prepare(reference);assert.equal(imports,1);assert.equal((await storage.initialization.describe(reference)).status,"pending");
    await assert.rejects(storage.initialization.acknowledge(reference,{...first,profileId:"other"}));assert.equal((await storage.initialization.describe(reference)).status,"pending");
    await storage.initialization.schedule(reference,cookies,"second");await storage.initialization.acknowledge(reference,first);assert.equal((await storage.initialization.describe(reference)).status,"pending");
    fail=true;await assert.rejects(storage.initialization.prepare(reference));assert.equal((await storage.initialization.describe(reference)).status,"pending");
    fail=false;const second=await storage.initialization.prepare(reference);await storage.initialization.acknowledge(reference,second);assert.equal((await storage.initialization.describe(reference)).status,"applied");assert.deepEqual((await repository.initialization.read(reference.id)).cookies,[]);
    const count=imports;await storage.initialization.apply(reference);assert.equal(imports,count);
  `], { stdio: "pipe", timeout: 20000, windowsHide: true });
});


test("Runtime Adapter navigation outcomes distinguish native error pages from unavailable control", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {runtimeNavigationOutcome} from "./src/runtime-adapter/index.ts";
    const error={sessionId:"s",profileId:"one",action:"navigate",status:"failed",code:"MP_BROWSER_NAVIGATION_FAILED",data:{navigation:{url:"https://example.test/",status:"error-page",errorCode:"net::ERR_CONNECTION_REFUSED"}}};
    assert.equal(runtimeNavigationOutcome(error).status,"error-page");
    for(const changed of [{...error,action:"click"},{...error,code:"MP_BROWSER_RUNTIME_UNAVAILABLE"},{...error,status:"completed"},{...error,data:{navigation:{...error.data.navigation,errorCode:"arbitrary message"}}}])assert.equal(runtimeNavigationOutcome(changed),undefined);
    assert.equal(runtimeNavigationOutcome({...error,status:"completed",data:{navigation:{url:"https://example.test/file",status:"download"}}}).status,"download");
  `], { stdio: "pipe", timeout: 20000, windowsHide: true });
});
