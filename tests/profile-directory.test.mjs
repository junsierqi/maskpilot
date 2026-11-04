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
