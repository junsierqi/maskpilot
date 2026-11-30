import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp,rm,access,readFile,mkdir,writeFile,realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join,basename,dirname,resolve } from "node:path";

test("native test runner preserves child failure and rejects invalid dependencies before child execution",async()=>{
  const root=await mkdtemp(join(tmpdir(),"maskpilot-native-runner-"));const marker=join(root,"child-ran");
  const runner=resolve("scripts/chromium/run-native-tests.mjs");
  assert.equal(dirname(resolve(root)),resolve(tmpdir()));assert.ok(basename(root).startsWith("maskpilot-native-runner-"));
  try{
    const env={...process.env,MASKPILOT_NATIVE_EVIDENCE_SOURCE:join(root,"runtime")};delete env.MASKPILOT_TEST_STUN_WSL_DISTRIBUTION;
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
    delete env.MASKPILOT_TEST_STUN_WSL_DISTRIBUTION;
    const selected=join(root,"selected.mjs");
    const source=`import test from 'node:test';import {writeFileSync} from 'node:fs';test('explicit native fixture selection',()=>writeFileSync(${JSON.stringify(marker)},'ran'));`;
    await writeFile(selected,source);
    for(const selection of [[selected,join(root,"missing.mjs")],[join(root,"*.mjs")],[selected,join(root,".","selected.mjs")]]) {
      const rejected=spawnSync(process.execPath,[runner,"--test",...selection],{cwd:root,env,encoding:"utf8",windowsHide:true,timeout:10000});
      assert.equal(rejected.status,1,rejected.stderr);await assert.rejects(access(marker));
      assert.equal(rejected.stdout.includes('"nativeEvidenceAttempt"'),false,"Selection must fail before dependencies, evidence snapshots or test execution");
    }
    const passed=spawnSync(process.execPath,[runner,"--test",selected],{cwd:root,env,encoding:"utf8",windowsHide:true,timeout:10000});
    assert.equal(passed.status,0,passed.stderr);assert.equal(await readFile(marker,"utf8"),"ran");await rm(marker);
    const selectedAttempt=JSON.parse(passed.stdout.split(/\r?\n/u).find(line=>line.includes('"nativeEvidenceAttempt"'))).nativeEvidenceAttempt;
    const selectedEvidence=JSON.parse(await readFile(join(selectedAttempt,"result.json"),"utf8"));
    assert.equal(selectedEvidence.selectedTests.length,1);assert.equal(await realpath(selectedEvidence.selectedTests[0].path),await realpath(selected));
    assert.equal(selectedEvidence.selectedTests[0].sha256,createHash("sha256").update(source).digest("hex"));assert.equal(selectedEvidence.selectionError,undefined);
    const changing=join(root,"changing.mjs");
    await writeFile(changing,`import {writeFileSync} from 'node:fs';writeFileSync(${JSON.stringify(changing)},'// changed selected input');`);
    const changed=spawnSync(process.execPath,[runner,"--test",changing],{cwd:root,env,encoding:"utf8",windowsHide:true,timeout:10000});
    assert.equal(changed.status,1);assert.match(changed.stderr,/Selected native test inputs changed/);
    const changedAttempt=JSON.parse(changed.stdout.split(/\r?\n/u).find(line=>line.includes('"nativeEvidenceAttempt"'))).nativeEvidenceAttempt;
    const changedEvidence=JSON.parse(await readFile(join(changedAttempt,"result.json"),"utf8"));
    assert.equal(changedEvidence.childOutcome.code,0);assert.ok(changedEvidence.selectionError);
  }finally{await rm(root,{recursive:true,force:true});}
});
