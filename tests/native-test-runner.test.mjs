import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { mkdtemp,rm,access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join,basename,dirname,resolve } from "node:path";

test("native test runner preserves child failure and rejects invalid dependencies before child execution",async()=>{
  const root=await mkdtemp(join(tmpdir(),"maskpilot-native-runner-"));const marker=join(root,"child-ran");
  assert.equal(dirname(resolve(root)),resolve(tmpdir()));assert.ok(basename(root).startsWith("maskpilot-native-runner-"));
  try{
    const env={...process.env};delete env.MASKPILOT_TEST_STUN_WSL_DISTRIBUTION;
    const failed=spawnSync(process.execPath,["scripts/chromium/run-native-tests.mjs","-e","process.exitCode=7"],{env,encoding:"utf8",windowsHide:true,timeout:10000});assert.equal(failed.status,7,failed.stderr);
    env.MASKPILOT_TEST_STUN_WSL_DISTRIBUTION="";
    const invalid=spawnSync(process.execPath,["scripts/chromium/run-native-tests.mjs","-e",`require('node:fs').writeFileSync(${JSON.stringify(marker)},'ran')`],{env,encoding:"utf8",windowsHide:true,timeout:10000});assert.equal(invalid.status,1);await assert.rejects(access(marker));
    assert.equal(invalid.stderr.includes("AssertionError"),true);
  }finally{await rm(root,{recursive:true,force:true});}
});
