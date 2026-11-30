import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import test from "node:test";

test("shared carrier validation accepts actual versioned records and rejects unsupported input owners without mutation", () => {
  const paths = [122, 149].map(major => join(process.cwd(), "browser/chromium/patchsets", `chromium-${major}`, "patch-carriers.json"));
  const expectedCount = paths.reduce((count, path) => count + JSON.parse(readFileSync(path, "utf8")).records.length, 0);
  const moduleUrl = pathToFileURL(join(process.cwd(), "src/browser-carriers/index.ts")).href;
  const result = spawnSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {readFileSync} from 'node:fs';
    import {validateChromiumPatchCarrierRecord} from ${JSON.stringify(moduleUrl)};
    const paths=${JSON.stringify(paths)};
    let checked=0,base;
    for(const path of paths){
      const records=JSON.parse(readFileSync(path,'utf8')).records;
      for(const record of records){
        const before=JSON.stringify(record);
        assert.deepEqual(validateChromiumPatchCarrierRecord(record),[],record.id);
        assert.equal(JSON.stringify(record),before,record.id);
        checked++;base??=record;
      }
    }
    const unsupported=[undefined,null,'','Profile Core','Browser Bridge','Fingerprint core','__proto__'];
    for(const inputOwner of unsupported){
      const record={...base,inputOwner},before=JSON.stringify(record);
      assert.ok(validateChromiumPatchCarrierRecord(record).some(issue=>issue.startsWith('inputOwner ')),String(inputOwner));
      assert.equal(JSON.stringify(record),before);
    }
    process.stdout.write(JSON.stringify({checked,unsupported:unsupported.length}));
  `], { encoding: "utf8", windowsHide: true, timeout: 15000, maxBuffer: 256 * 1024 });
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(result.signal, null);
  assert.deepEqual(JSON.parse(result.stdout), { checked: expectedCount, unsupported: 7 });
});
