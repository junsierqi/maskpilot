import "../scripts/artifacts/environment.mjs";
import test from "node:test";
import { execFileSync } from "node:child_process";

test("selected Chromium package never falls back to an older available binary", { timeout: 30000 }, () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {mkdir,mkdtemp,writeFile,rm} from "node:fs/promises";
    import {join,resolve,dirname,basename} from "node:path";
    import {resolveProductExecutablePath} from "./scripts/local-api/product-runtime-path.ts";
    import {artifactDirectory} from "./scripts/artifacts/paths.mjs";
    const parent=artifactDirectory("tests");await mkdir(parent,{recursive:true});const root=await mkdtemp(join(parent,"runtime-selection-"));
    assert.equal(dirname(root),parent);assert.ok(basename(root).startsWith("runtime-selection-"));
    const config=join(root,"config/chromium/chromium-paths.local.json");
    const options={repoRoot:root,explicitPath:"",targetOs:"win"};
    try {
      const old=join(root,"browser/chromium/dist/win64-dev/chrome.exe");await mkdir(dirname(old),{recursive:true});await writeFile(old,"fixture only");
      assert.equal(await resolveProductExecutablePath(options),old);
      await mkdir(dirname(config),{recursive:true});
      await writeFile(config,JSON.stringify({distDir:"selected-kernel",targetOs:"win"}));
      const selected=join(root,"selected-kernel/win64-dev/chrome.exe");
      assert.equal(await resolveProductExecutablePath(options),selected);
      await mkdir(dirname(selected),{recursive:true});await writeFile(selected,"fixture only");
      assert.equal(await resolveProductExecutablePath(options),selected);
      assert.equal(await resolveProductExecutablePath({...options,explicitPath:"explicit/chrome.exe"}),join(root,"explicit/chrome.exe"));
      for(const [os,tail] of [["linux","linux-dev/chrome"],["mac","macos-dev/Chromium.app/Contents/MacOS/Chromium"]]){
        await writeFile(config,JSON.stringify({distDir:"other",targetOs:os}));
        assert.equal(await resolveProductExecutablePath(options),join(root,"other",tail));
      }
      for(const invalid of ["{", "null", "[]", JSON.stringify({distDir:null}),JSON.stringify({distDir:" "}),JSON.stringify({targetOs:"unknown"})]){
        await writeFile(config,invalid);await assert.rejects(resolveProductExecutablePath(options),/Local Chromium runtime configuration/);
      }
      await rm(config);await mkdir(config);
      await assert.rejects(resolveProductExecutablePath(options),/configuration is unreadable/);
    }finally{await rm(root,{recursive:true,force:true});}
  `], {encoding:"utf8",windowsHide:true,timeout:25000});
});
