import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import {execFileSync,spawnSync} from "node:child_process";
import {register} from "tsx/esm/api";
import {createArtifactAttempt} from "../scripts/artifacts/paths.mjs";
import {inventoryTree} from "../scripts/artifacts/tree-inventory.mjs";
register();
const {consolidate,validateRelocation,copyArtifactTree}=await import("../scripts/artifacts/consolidate.mjs");

test("migration plans reject repeated or overlapping roots before moving any original", {timeout:30000}, async t => {
  const cases = ["same-target", "nested-target", "same-source", ...(process.platform === "win32" ? ["case-alias-target"] : [])];
  for (const kind of cases) {
    const root = createArtifactAttempt("tests", "migration-plan-refusal");
    t.after(() => fs.rmSync(root, {recursive:true,force:true,maxRetries:5,retryDelay:100}));
    const native = path.join(root, "src/persistence/native"), target = path.join(root, "artifacts/archive/output");
    fs.mkdirSync(native, {recursive:true});
    const first = path.join(native, "host.json"), second = path.join(native, "p-000000000000000000000000.dll");
    fs.writeFileSync(first, "first-original"); fs.writeFileSync(second, "second-original");
    const entries = [
      {source:first,destination:target,kind:"generated-dependency"},
      {source:kind === "same-source" ? first : second,
        destination:kind === "nested-target" ? path.join(target, "child") : kind === "same-source" ? target + "-other" : kind === "case-alias-target" ? target.toUpperCase() : target,
        kind:"generated-dependency"}
    ];
    await assert.rejects(consolidate(entries, {repository:root}), /overlap|repeat/u, kind);
    assert.equal(fs.readFileSync(first, "utf8"), "first-original", kind);
    assert.equal(fs.readFileSync(second, "utf8"), "second-original", kind);
    assert.equal(fs.existsSync(path.join(root, "artifacts")), false, "Plan refusal must precede journal or target creation");
  }
});

test("Windows artifact copies preserve sandbox access rules and exact historical bytes",{skip:process.platform!=="win32",timeout:30000},async()=>{
  const {protectWindowsDirectory}=await import("../src/persistence/index.ts");
  const root=createArtifactAttempt("tests","artifact-permissions"),source=path.join(root,"source"),target=path.join(root,"copy"),journal=path.join(root,"journal");
  for(const directory of[source,target,journal])fs.mkdirSync(directory);
  fs.writeFileSync(path.join(source,"native.bin"),Buffer.from([0,1,2,3]));
  fs.mkdirSync(path.join(source,"empty"));
  const acl=file=>{
    const value=JSON.parse(execFileSync("powershell.exe",["-NoProfile","-NonInteractive","-Command","$a=Get-Acl -LiteralPath $env:MP_COPY_ACL;$s=[Security.Principal.SecurityIdentifier];@{owner=$a.GetOwner($s).Value;group=$a.GetGroup($s).Value;protected=$a.AreAccessRulesProtected;rules=@($a.GetAccessRules($true,$true,$s)|ForEach-Object{@{sid=$_.IdentityReference.Value;rights=[int]$_.FileSystemRights;type=[int]$_.AccessControlType;inherited=$_.IsInherited;inheritance=[int]$_.InheritanceFlags;propagation=[int]$_.PropagationFlags}})}|ConvertTo-Json -Depth 4 -Compress"],{env:{...process.env,MP_COPY_ACL:file},encoding:"utf8",windowsHide:true,timeout:10000}));
    // Windows may reorder equal-priority Allow entries while propagating inheritance.
    value.rules.sort((a,b)=>a.sid.localeCompare(b.sid)||a.type-b.type||a.rights-b.rights);
    return value;
  };
  try{
    await protectWindowsDirectory(source,"installation");
    await protectWindowsDirectory(target,"data",false);
    assert.equal(fs.existsSync(path.join(target,".maskpilot-private-directory-v1")),false);
    const before=await inventoryTree(source,{contents:true});
    await copyArtifactTree(source,target,journal);
    assert.deepEqual(await inventoryTree(target,{contents:true}),before);
    assert.deepEqual(acl(target),acl(source));
    assert.deepEqual(acl(path.join(target,"native.bin")),acl(path.join(source,"native.bin")));
    assert.ok(acl(target).rules.some(rule=>rule.sid.startsWith("S-1-15-3-1024")));
  }finally{fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100})}
});

test("artifact consolidation preserves actual objects and publishes original-location provenance",{skip:process.platform!=="win32",timeout:30000},async()=>{
  const root=createArtifactAttempt("tests","artifact-management"),source=path.join(root,"runtime","historical"),target=path.join(root,"artifacts/archive/historical");
  fs.mkdirSync(source,{recursive:true});fs.mkdirSync(path.join(source,"empty"));fs.writeFileSync(path.join(source,"failed.json"),'{"outcome":"retained-failure"}');
  const before=await inventoryTree(source,{contents:true});
  try{
    const rows=await consolidate([{source,destination:target,kind:"project-history"}],{repository:root});
    assert.equal(fs.existsSync(source),false);assert.deepEqual(await inventoryTree(target,{contents:true}),before);
    assert.equal(rows.length,1);assert.equal(rows[0].original,source);assert.equal(rows[0].managed,"artifacts/archive/historical");
    const catalogs=fs.readdirSync(path.join(root,"artifacts/archive/catalog")).filter(name=>name.endsWith(".json"));
    assert.equal(catalogs.length,1);assert.equal(JSON.parse(fs.readFileSync(path.join(root,"artifacts/archive/catalog",catalogs[0]),"utf8")).entries[0].original,source);
    assert.equal(fs.existsSync(path.join(root,"artifacts/archive/catalog/.migration.lock")),false);
  }finally{fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100})}
});

test("artifact migration rejects product data, output escape, existing targets and linked roots",()=>{
  const root=createArtifactAttempt("tests","artifact-migration-refusals"),source=path.join(root,"runtime","case"),desktop=path.join(root,"runtime/desktop"),target=path.join(root,"artifacts/archive/existing");
  fs.mkdirSync(source,{recursive:true});fs.mkdirSync(desktop);fs.mkdirSync(target,{recursive:true});fs.writeFileSync(path.join(desktop,"retained"),"owned state");
  try{
    assert.throws(()=>validateRelocation({source:desktop,destination:path.join(root,"artifacts/archive/desktop"),kind:"project-history"},root),/classified engineering roots/);
    assert.throws(()=>validateRelocation({source,destination:path.join(root,"outside"),kind:"project-history"},root),/Engineering output/);
    assert.throws(()=>validateRelocation({source,destination:target,kind:"project-history"},root),/already exists/);
    const link=path.join(root,"runtime/alias");fs.symlinkSync(source,link,process.platform==="win32"?"junction":"dir");
    assert.throws(()=>validateRelocation({source:link,destination:path.join(root,"artifacts/archive/alias"),kind:"project-history"},root),/Linked migration/);
    assert.equal(fs.readFileSync(path.join(desktop,"retained"),"utf8"),"owned state");assert.equal(fs.existsSync(path.join(root,"outside")),false);
  }finally{fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100})}
});

test("consolidation without a qualified process-ownership provider refuses and preserves its source", {timeout:15000}, () => {
  const root=createArtifactAttempt("tests","artifact-provider-refusal"),source=path.join(root,"runtime","historical"),target=path.join(root,"artifacts/archive/historical");
  fs.mkdirSync(source,{recursive:true});fs.writeFileSync(path.join(source,"retained.json"),'{"retained":true}');
  const helper=new URL("../scripts/artifacts/consolidate.mjs",import.meta.url).href;
  const script=[
    "import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import {consolidate} from "+JSON.stringify(helper)+";",
    "const root=process.env.MP_MIGRATION_FIXTURE,source=path.join(root,'runtime/historical'),target=path.join(root,'artifacts/archive/historical');",
    "Object.defineProperty(process,'platform',{value:'linux'});",
    "await assert.rejects(consolidate([{source,destination:target,kind:'project-history'}],{repository:root}),/requires a qualified live-process ownership provider/);",
    "assert.equal(fs.readFileSync(path.join(source,'retained.json'),'utf8'),'{\"retained\":true}');assert.equal(fs.existsSync(target),false);",
    "const journal=path.join(root,'artifacts/archive/catalog');assert.equal(fs.existsSync(path.join(journal,'.migration.lock')),false);",
    "const files=fs.readdirSync(journal);assert.equal(files.filter(n=>n.endsWith('.json')).length,0);const receipts=files.filter(n=>n.endsWith('.receipt'));assert.equal(receipts.length,1);assert.equal(JSON.parse(fs.readFileSync(path.join(journal,receipts[0]))).accepted,false);",
    "console.log('unsupported-provider-refused-original-retained');"
  ].join("\n");
  try{
    const result=spawnSync(process.execPath,["--input-type=module","-e",script],{env:{...process.env,MP_MIGRATION_FIXTURE:root},encoding:"utf8",windowsHide:true,timeout:10000});
    assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/unsupported-provider-refused-original-retained/);assert.equal(fs.existsSync(source),true);assert.equal(fs.existsSync(target),false);
  }finally{fs.rmSync(root,{recursive:true,force:true,maxRetries:5,retryDelay:100})}
});
