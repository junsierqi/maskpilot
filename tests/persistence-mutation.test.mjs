import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("atomic record mutation detaches values preserves identity and rolls back rejected changes", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {mkdtemp,rm,readFile,readdir} from "node:fs/promises";
    import {tmpdir} from "node:os";
    import {join,resolve,dirname,basename} from "node:path";
    import {createInMemoryPersistenceRepository,createFileStorePersistenceRepository} from "./src/persistence/index.ts";
    const root=await mkdtemp(join(tmpdir(),"maskpilot-record-mutation-"));
    assert.equal(dirname(resolve(root)),resolve(tmpdir()));assert.ok(basename(root).startsWith("maskpilot-record-mutation-"));
    const now=new Date("2026-01-01T00:00:00Z");
    try {
      for(const repository of [createInMemoryPersistenceRepository("profiles"),createFileStorePersistenceRepository("profiles",root)]) {
        const value={dataset:"profiles",id:"record",version:1,data:{nested:{value:1}},createdAt:now,updatedAt:now};
        await repository.mutate(value.id,()=>value);
        await assert.rejects(repository.mutate(value.id,current=>{current.data.nested.value=99;current.createdAt.setTime(0);throw new Error("rejected callback");}),/rejected callback/);
        assert.equal((await repository.get(value.id)).data.nested.value,1);
        assert.equal((await repository.get(value.id)).createdAt.toISOString(),now.toISOString());
        for(const invalid of [{...value,id:"other"},{...value,dataset:"proxies"},null]) {
          await assert.rejects(repository.mutate(value.id,()=>invalid),/dataset or identifier/);
          assert.equal((await repository.get(value.id)).data.nested.value,1);
        }
        let captured;
        const saved=await repository.mutate(value.id,current=>{captured={...current,data:{nested:{value:2}}};return captured;});
        captured.data.nested.value=98;saved.data.nested.value=97;
        assert.equal((await repository.get(value.id)).data.nested.value,2);
        await repository.mutate(value.id,()=>undefined);
        assert.equal(await repository.get(value.id),undefined);
      }
      assert.deepEqual((await readdir(root)).filter(name=>name.endsWith(".lock")||name.endsWith(".tmp")),[]);
      assert.deepEqual(JSON.parse(await readFile(join(root,"profiles.json"),"utf8")),[]);
    } finally {await rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
  `], { stdio: "pipe" });
});

test("atomic file mutations serialize independent processes and preserve corrupt input", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {spawn} from "node:child_process";
    import {mkdtemp,rm,readFile,writeFile,mkdir,rmdir} from "node:fs/promises";
    import {tmpdir} from "node:os";
    import {join,resolve,dirname,basename} from "node:path";
    import {createFileStorePersistenceRepository} from "./src/persistence/index.ts";
    const root=await mkdtemp(join(tmpdir(),"maskpilot-record-processes-"));
    assert.equal(dirname(resolve(root)),resolve(tmpdir()));assert.ok(basename(root).startsWith("maskpilot-record-processes-"));
    try {
      const repository=createFileStorePersistenceRepository("profiles",root),now=new Date();
      await repository.put({dataset:"profiles",id:"counter",version:1,data:{count:0},createdAt:now,updatedAt:now});
      const program='import {createFileStorePersistenceRepository} from "./src/persistence/index.ts";'
        +'const repository=createFileStorePersistenceRepository("profiles",'+JSON.stringify(root)+');'
        +'await Promise.all(Array.from({length:12},()=>repository.mutate("counter",current=>({...current,data:{count:current.data.count+1},updatedAt:new Date()}))));';
      const results=await Promise.allSettled(Array.from({length:3},()=>new Promise((complete,reject)=>{
        const child=spawn(process.execPath,["--import","tsx","--input-type=module","-e",program],{stdio:["ignore","pipe","pipe"],windowsHide:true});
        let stderr="";child.stderr.on("data",chunk=>{stderr+=chunk;});child.on("error",reject);child.on("exit",code=>code===0?complete():reject(new Error(stderr)));
      })));
      for(const result of results)assert.equal(result.status,"fulfilled",result.reason?.message);
      assert.equal((await repository.get("counter")).data.count,36);
      const beforeLock=await readFile(join(root,"profiles.json"),"utf8");
      await mkdir(join(root,"profiles.json.lock"));
      let called=false;
      try {
        await assert.rejects(repository.mutate("counter",current=>{called=true;return current;}),/Timed out waiting for the persistence write lock/);
        assert.equal(called,false);
        assert.equal(await readFile(join(root,"profiles.json"),"utf8"),beforeLock);
      } finally {await rmdir(join(root,"profiles.json.lock"));}
      await writeFile(join(root,"profiles.json"),"{corrupt");
      await assert.rejects(repository.mutate("counter",()=>undefined));
      assert.equal(await readFile(join(root,"profiles.json"),"utf8"),"{corrupt");
    } finally {await rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
  `], { stdio: "pipe" });
});
