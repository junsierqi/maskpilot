import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { mkdtemp,rm,access,readFile,mkdir,writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join,basename,dirname,resolve } from "node:path";

test("native test runner preserves child failure and rejects invalid dependencies before child execution",async()=>{
  const root=await mkdtemp(join(tmpdir(),"maskpilot-native-runner-"));const marker=join(root,"child-ran");
  const runner=resolve("scripts/chromium/run-native-tests.mjs");
  assert.equal(dirname(resolve(root)),resolve(tmpdir()));assert.ok(basename(root).startsWith("maskpilot-native-runner-"));
  try{
    const env={...process.env};delete env.MASKPILOT_TEST_STUN_WSL_DISTRIBUTION;
    await mkdir(join(root,"runtime"));
    const artifact=join(root,"runtime/product-runner.json");
    await writeFile(artifact,"before child");
    const failed=spawnSync(process.execPath,[runner,"-e",`require('node:fs').writeFileSync(${JSON.stringify(artifact)},'after child');process.exitCode=7`],{cwd:root,env,encoding:"utf8",windowsHide:true,timeout:10000});assert.equal(failed.status,7,failed.stderr);
    const attempt=JSON.parse(failed.stdout.split(/\r?\n/u).find(line=>line.includes('"nativeEvidenceAttempt"'))).nativeEvidenceAttempt;
    const evidence=JSON.parse(await readFile(join(attempt,"result.json"),"utf8"));
    assert.equal(evidence.childOutcome.code,7);assert.equal(evidence.before.files,1);assert.equal(evidence.after.files,1);
    assert.equal(await readFile(join(evidence.before.directory,"files/product-runner.json"),"utf8"),"before child");
    assert.equal(await readFile(join(evidence.after.directory,"files/product-runner.json"),"utf8"),"after child");
    env.MASKPILOT_TEST_STUN_WSL_DISTRIBUTION="";
    const invalid=spawnSync(process.execPath,[runner,"-e",`require('node:fs').writeFileSync(${JSON.stringify(marker)},'ran')`],{cwd:root,env,encoding:"utf8",windowsHide:true,timeout:10000});assert.equal(invalid.status,1);await assert.rejects(access(marker));
    assert.equal(invalid.stderr.includes("AssertionError"),true);
  }finally{await rm(root,{recursive:true,force:true});}
});
