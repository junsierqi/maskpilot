import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("native directory keys preserve opaque IDs and concurrent root-contained ownership", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {mkdtemp,rm,readFile,realpath} from "node:fs/promises";
    import {tmpdir} from "node:os";
    import {join,dirname,basename,resolve,relative} from "node:path";
    import {resolveRuntimeProfileDirectory as directory,profileDirectoryKey as key} from "./src/runtime-adapter/profile-directory.ts";
    const root=await mkdtemp(join(tmpdir(),"maskpilot-directory-functional-"));
    assert.equal(dirname(resolve(root)),resolve(tmpdir()));assert.ok(basename(root).startsWith("maskpilot-directory-functional-"));
    try {
      const ids=["Case-Owner","case-owner","../outside","a/../Case-Owner","CON","name.","name",String.fromCharCode(0xd800),String.fromCharCode(0xd801),".maskpilot-native-v1"];
      assert.equal(new Set(ids.map(key)).size,ids.length);
      const paths=await Promise.all(ids.map(profileId=>directory({profileId,userDataRoot:root})));
      assert.equal(new Set(paths.map(value=>value.path)).size,ids.length);
      for(let index=0;index<ids.length;index++) {
        const value=paths[index];
        assert.ok(!relative(await realpath(root),value.path).startsWith(".."));
        assert.equal(JSON.parse(await readFile(join(value.path,".maskpilot-owner.json"),"utf8")).profileId,ids[index]);
        assert.equal((await directory({profileId:ids[index],userDataRoot:root})).path,value.path);
      }
      assert.match(paths[2].notice,/Existing directory was not adopted/);
    } finally { await rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:100}); }
  `], { stdio: "pipe" });
});

test("existing ownership preserves unique data and rejects aliases links corruption and unavailable roots", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {mkdtemp,rm,mkdir,writeFile,readFile,readdir,symlink,realpath} from "node:fs/promises";
    import {tmpdir} from "node:os";
    import {join,dirname,basename,resolve} from "node:path";
    import {resolveRuntimeProfileDirectory as directory,profileDirectoryKey as key} from "./src/runtime-adapter/profile-directory.ts";
    const root=await mkdtemp(join(tmpdir(),"maskpilot-directory-existing-"));
    assert.equal(dirname(resolve(root)),resolve(tmpdir()));assert.ok(basename(root).startsWith("maskpilot-directory-existing-"));
    const conflict=error=>error.code==="MP_RUNTIME_PROFILE_DIRECTORY";
    try {
      const owned=join(root,"owned");await mkdir(owned);await writeFile(join(owned,"native-state"),"preserve");
      assert.equal((await directory({profileId:"owned",userDataRoot:root,bindings:[{profileId:"owned",userDataRoot:root}]})).path,await realpath(owned));
      assert.equal(await readFile(join(owned,"native-state"),"utf8"),"preserve");
      const collision=join(root,"Alias");await mkdir(collision);await writeFile(join(collision,"native-state"),"unchanged");
      const alias=process.platform==="win32"?"alias":"nested/../Alias";
      const bindings=[{profileId:"Alias",userDataRoot:root},{profileId:alias,userDataRoot:root}];
      await assert.rejects(directory({profileId:"Alias",userDataRoot:root,bindings}),conflict);
      assert.equal(await readFile(join(collision,"native-state"),"utf8"),"unchanged");
      assert.deepEqual(await readdir(collision),["native-state"]);
      const cross=join(root,"cross-owner");await mkdir(cross);await writeFile(join(cross,"data"),"keep");
      const crossBindings=[{profileId:"cross-owner",userDataRoot:root},{profileId:"../cross-owner",userDataRoot:join(root,"missing-child-root")}];
      await assert.rejects(directory({profileId:"cross-owner",userDataRoot:root,bindings:crossBindings}),conflict);
      assert.deepEqual(await readdir(cross),["data"]);
      const other=await directory({profileId:process.platform==="win32"?"OWNED":"nested/../owned",userDataRoot:root});
      assert.notEqual(other.path,await realpath(owned));
      const unavailable=join(root,"not-a-root");await writeFile(unavailable,"file");
      await assert.rejects(directory({profileId:"x",userDataRoot:unavailable}),conflict);
      const unclaimed=join(root,"unclaimed");await mkdir(unclaimed);await writeFile(join(unclaimed,"data"),"keep");
      await assert.rejects(directory({profileId:"unclaimed",userDataRoot:root}),conflict);
      assert.deepEqual(await readdir(unclaimed),["data"]);
      for(const linkedPath of [join(root,"existing-link"),join(root,".maskpilot-native-v1",key("target-link"))]) {
        await symlink(owned,linkedPath,process.platform==="win32"?"junction":"dir");
      }
      await assert.rejects(directory({profileId:"existing-link",userDataRoot:root,bindings:[{profileId:"existing-link",userDataRoot:root}]}),conflict);
      await assert.rejects(directory({profileId:"target-link",userDataRoot:root}),conflict);
      const linked=join(root,"linked-root");await mkdir(linked);await symlink(owned,join(linked,".maskpilot-native-v1"),process.platform==="win32"?"junction":"dir");
      await assert.rejects(directory({profileId:"x",userDataRoot:linked}),conflict);
      await rm(join(linked,".maskpilot-native-v1"));
      const child=await directory({profileId:"corrupt",userDataRoot:root});await writeFile(join(child.path,".maskpilot-owner.json"),"broken");
      await assert.rejects(directory({profileId:"corrupt",userDataRoot:root}),conflict);
      await writeFile(join(child.path,".maskpilot-owner.json"),JSON.stringify({schemaVersion:1,profileId:"other-owner"}));
      await assert.rejects(directory({profileId:"corrupt",userDataRoot:root}),conflict);
      const unowned=join(root,".maskpilot-native-v1",key("unowned"));await mkdir(unowned);await writeFile(join(unowned,"data"),"keep");
      await assert.rejects(directory({profileId:"unowned",userDataRoot:root}),conflict);
      assert.equal(await readFile(join(unowned,"data"),"utf8"),"keep");
      const unknownLayout=join(root,"unknown-layout");await mkdir(join(unknownLayout,".maskpilot-native-v1"),{recursive:true});
      await writeFile(join(unknownLayout,".maskpilot-native-v1","unrelated"),"keep");
      await assert.rejects(directory({profileId:"x",userDataRoot:unknownLayout}),conflict);
      assert.equal(await readFile(join(unknownLayout,".maskpilot-native-v1","unrelated"),"utf8"),"keep");
    } finally { await rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:100}); }
  `], { stdio: "pipe" });
});


test("unconfirmed helper release retains staged ownership and recovery checks each exact directory", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {mkdtemp,rm,writeFile,readFile,readdir,access} from "node:fs/promises";
    import {tmpdir} from "node:os";
    import {join,basename} from "node:path";
    import {publishRuntimeProfileDirectory as publish,discardRuntimeProfileTransfer as discard,RuntimeProfileStorageReleaseUnconfirmedError as Unconfirmed} from "./src/runtime-adapter/profile-directory.ts";
    const root=await mkdtemp(join(tmpdir(),"maskpilot-stage-retention-"));
    const token="b22f0000-0000-4000-8000-000000000001", foreign="b22f0000-0000-4000-8000-000000000002";
    let stage, other;
    try {
      await assert.rejects(publish({profileId:"ordinary",userDataRoot:root,prepare:async directory=>{await writeFile(join(directory,"state"),"ordinary");throw Error("ordinary");}}),/ordinary/);
      const container=join(root,".maskpilot-native-v1");
      assert.deepEqual(await readdir(container),[".layout.json"]);
      await assert.rejects(publish({profileId:"retained",userDataRoot:root,transferToken:token,prepare:async directory=>{stage=directory;await writeFile(join(directory,"state"),"retain");throw new Unconfirmed();}}),e=>e.code==="MP_RUNTIME_STORAGE_RELEASE_UNCONFIRMED");
      await assert.rejects(publish({profileId:"foreign",userDataRoot:root,transferToken:foreign,prepare:async directory=>{other=directory;throw new Unconfirmed();}}),e=>e instanceof Unconfirmed);
      assert.equal(await readFile(join(stage,"state"),"utf8"),"retain");
      assert.equal(JSON.parse(await readFile(join(stage,".maskpilot-owner.json"),"utf8")).transferToken,token);
      let checked=[];
      await assert.rejects(discard({profileId:"retained",userDataRoot:root,transferToken:token,confirmInactive:async directory=>{checked.push(directory);throw Error("live");}}),/live/);
      assert.deepEqual(checked,[stage]);await access(other);await access(stage);
      await discard({profileId:"retained",userDataRoot:root,transferToken:token,confirmInactive:async directory=>{assert.equal(directory,stage);}});
      await assert.rejects(access(stage));await access(other);
      const published=await publish({profileId:"canonical",userDataRoot:root,transferToken:token,prepare:async directory=>writeFile(join(directory,"state"),"done")});
      await discard({profileId:"canonical",userDataRoot:root,transferToken:token,confirmInactive:async directory=>assert.equal(directory,published.path)});
      await assert.rejects(access(published.path));await access(other);
    } finally {assert.ok(basename(root).startsWith("maskpilot-stage-retention-"));await rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
  `], {stdio:"pipe"});
});


test("stage-specific inspection shares strict native identity checks without confusing independent Profiles", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {mkdtemp,mkdir,rm} from "node:fs/promises";
    import {tmpdir} from "node:os";import {join} from "node:path";
    import {inspectChromiumProfileAtDirectory as inspect} from "./src/runtime-adapter/profile-inspection.ts";
    const root=await mkdtemp(join(tmpdir(),"maskpilot-stage-inspection-"));
    const directory=join(root,"stage"),other=join(root,"other");await mkdir(directory);await mkdir(other);
    const input={profileId:"target",executablePath:process.execPath,directory};
    const row=(id,path,type)=>({pid:123,executablePath:process.execPath,arguments:[process.execPath,"--maskpilot-profile-id="+id,"--user-data-dir="+path,...(type?["--type="+type]:[])]});
    const check=async(rows)=>inspect(input,{platform:"win32",readProcesses:async()=>rows});
    try {
      assert.equal((await check([])).state,"absent");
      assert.equal((await check([row("independent",other)])).state,"absent");
      assert.equal((await check([row("target",directory),row("independent",other)])).state,"active");
      assert.equal((await check([row("target",other)])).reason,"ambiguous-binding");
      assert.equal((await check([row("foreign",directory)])).reason,"ambiguous-binding");
      assert.equal((await check([row("target",directory,"renderer")])).state,"absent");
      assert.equal((await check([{pid:123,executablePath:null,arguments:[]}])).reason,"process-unavailable");
      assert.equal((await inspect(input,{platform:"win32",readProcesses:async()=>{throw Error("unavailable");}})).reason,"process-unavailable");
      assert.equal((await inspect(input,{platform:"linux",readProcesses:async()=>{throw Error("not-called");}})).reason,"unsupported-platform");
    } finally {await rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
  `], {stdio:"pipe"});
});


test("transfer recovery refuses an owner changed during asynchronous absence inspection", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";import {mkdtemp,rm,writeFile,readFile} from "node:fs/promises";
    import {tmpdir} from "node:os";import {join} from "node:path";
    import {publishRuntimeProfileDirectory as publish,discardRuntimeProfileTransfer as discard,RuntimeProfileStorageReleaseUnconfirmedError as Unconfirmed} from "./src/runtime-adapter/profile-directory.ts";
    const root=await mkdtemp(join(tmpdir(),"maskpilot-recovery-owner-race-"));
    const token="b22f0000-0000-4000-8000-000000000001",foreign="b22f0000-0000-4000-8000-000000000002";let stage;
    try {
      await assert.rejects(publish({profileId:"owner",userDataRoot:root,transferToken:token,prepare:async directory=>{stage=directory;await writeFile(join(stage,"state"),"protected");throw new Unconfirmed();}}));
      const changed=JSON.stringify({schemaVersion:1,profileId:"owner",transferToken:foreign});
      await assert.rejects(discard({profileId:"owner",userDataRoot:root,transferToken:token,confirmInactive:async directory=>{assert.equal(directory,stage);await writeFile(join(stage,".maskpilot-owner.json"),changed);}}),error=>error.code==="MP_RUNTIME_PROFILE_DIRECTORY");
      assert.equal(await readFile(join(stage,".maskpilot-owner.json"),"utf8"),changed);
      assert.equal(await readFile(join(stage,"state"),"utf8"),"protected");
    } finally {await rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
  `],{stdio:"pipe"});
});
