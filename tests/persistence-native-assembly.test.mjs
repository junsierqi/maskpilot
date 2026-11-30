import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { register } from "tsx/esm/api";
import { createArtifactAttempt } from "../scripts/artifacts/paths.mjs";

test("source persistence reads managed dependencies and refuses an obsolete source-side bundle", { skip: process.platform !== "win32" }, async () => {
  register();
  const { windowsPersistenceHostFiles } = await import("../src/persistence/index.ts");
  const actual = windowsPersistenceHostFiles();
  const root = createArtifactAttempt("tests", "source-persistence-layout");
  const directory = path.join(root, "src/persistence"), native = path.join(directory, "native");
  try {
    fs.mkdirSync(native, { recursive: true });
    fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ type: "module" }));
    fs.copyFileSync("src/persistence/windows-assembly.ts", path.join(directory, "windows-assembly.ts"));
    for (const file of Object.values(actual)) fs.copyFileSync(file, path.join(native, path.basename(file)));
    const inspect = (await import(pathToFileURL(path.join(directory, "windows-assembly.ts")).href)).windowsPersistenceHostFiles;
    assert.throws(inspect, /missing, corrupt or incompatible/);
    const managed = path.join(root, "artifacts/builds/persistence");
    fs.mkdirSync(managed, { recursive: true });
    for (const file of [actual.manifest, actual.assembly]) fs.copyFileSync(file, path.join(managed, path.basename(file)));
    assert.equal(inspect().assembly, path.join(managed, path.basename(actual.assembly)));
    assert.equal(inspect().source, path.join(native, "file-lease.cs"));
    fs.writeFileSync(path.join(managed, "host.json"), "{corrupt");
    assert.throws(inspect, /missing, corrupt or incompatible/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test("native persistence dependencies reject missing or altered code before ownership without runtime compilation", { skip: process.platform !== "win32", timeout: 45000 }, async () => {
  const script = `
    import assert from 'node:assert/strict';import {mkdtemp,mkdir,readFile,writeFile,copyFile,rm,readdir,realpath} from 'node:fs/promises';
    import {tmpdir} from 'node:os';import {join,dirname,basename,resolve} from 'node:path';import {pathToFileURL} from 'node:url';
    import {windowsPersistenceHostFiles} from './src/persistence/index.ts';
    const source=windowsPersistenceHostFiles(),parent=await realpath(tmpdir()),root=await mkdtemp(join(parent,'maskpilot-native-host-control-'));
    let checks=0;
    try {
      for(const mode of ['missing-dll','changed-dll','changed-source','unsafe-name','malformed-manifest','unsupported-manifest']) {
        const area=join(root,mode),native=join(area,'native');await mkdir(native,{recursive:true});
        await writeFile(join(area,'package.json'),JSON.stringify({type:'module'}));
        for(const name of ['windows-assembly.ts','windows-host.ts'])await copyFile(join(resolve('src/persistence'),name),join(area,name));
        for(const file of Object.values(source))await copyFile(file,join(native,basename(file)));
        const inspect=(await import(pathToFileURL(join(area,'windows-assembly.ts')).href)).windowsPersistenceHostFiles;
        assert.equal(inspect().assembly,join(native,basename(source.assembly)));
        const dll=join(native,basename(source.assembly)),metadata=join(native,'host.json');
        if(mode==='missing-dll')await rm(dll);
        if(mode==='changed-dll')await writeFile(dll,'invalid assembly');
        if(mode==='changed-source')await writeFile(join(native,'file-lease.cs'),'changed source');
        if(mode==='unsafe-name'||mode==='unsupported-manifest') {const data=JSON.parse(await readFile(metadata,'utf8'));if(mode==='unsafe-name')data.fileName='../outside.dll';else data.schemaVersion=2;await writeFile(metadata,JSON.stringify(data));}
        if(mode==='malformed-manifest')await writeFile(metadata,'{corrupt');
        assert.throws(inspect,/missing, corrupt or incompatible/);
        const before=await readdir(native);const target=join(area,'records.json');await writeFile(target,'acknowledged-data');
        const host=await import(pathToFileURL(join(area,'windows-host.ts')).href);let entered=false;
        await assert.rejects(host.withWindowsFileStoreLock(target,async()=>{entered=true;}),error=>error.code==='MP_PERSISTENCE_HOST_UNAVAILABLE'&&error.phase==='native-dependency');
        assert.equal(entered,false);assert.equal(await readFile(target,'utf8'),'acknowledged-data');assert.deepEqual(await readdir(native),before);
        assert.equal((await readdir(area)).some(name=>name.endsWith('.lock')||name.endsWith('.tmp')),false);checks++;
      }
      console.log(JSON.stringify({validationType:'fixture-only actual dependency files and provider entry',checks,noRuntimeCompilerOrRepair:true,priorDataRetained:true}));
    }finally {const actual=await realpath(root);assert.equal(dirname(actual),parent);assert.ok(basename(actual).startsWith('maskpilot-native-host-control-'));await rm(actual,{recursive:true,force:true});}
  `;
  const result = await promisify(execFile)(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], { windowsHide: true, encoding: "utf8", timeout: 40000, maxBuffer: 1024 * 1024 });
  assert.equal(JSON.parse(result.stdout.trim()).checks, 6);
});
