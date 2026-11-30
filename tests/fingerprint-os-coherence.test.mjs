import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("known OS identity declarations agree without rewriting custom fields or historical records", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createFingerprint,updateFingerprint,restoreFingerprint,validateFingerprint} from './src/fingerprint-core/index.ts';
    const cases=[
      {userAgent:'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0.0.0',clientHintsPlatform:'Windows',platform:'Win32'},
      {userAgent:'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5_0) Chrome/126.0.0.0',clientHintsPlatform:'macOS',platform:'MacIntel'},
      {userAgent:'Mozilla/5.0 (X11; Linux x86_64) Chrome/126.0.0.0',clientHintsPlatform:'Linux',platform:'Linux x86_64'},
      {userAgent:'Mozilla/5.0 (Linux; Android 14; K) Chrome/126.0.0.0 Mobile Safari/537.36',clientHintsPlatform:'Android',platform:'Linux armv8l'}
    ];
    const make=entry=>createFingerprint({id:'coherent',name:'OS coherence',schema:{browser:{userAgent:entry.userAgent,clientHintsPlatform:entry.clientHintsPlatform},hardware:{platform:entry.platform}}});
    for(const entry of cases) {
      const fp=make(entry), before=JSON.stringify(fp);
      assert.deepEqual(validateFingerprint(fp),[]);assert.equal(fp.schema.browser.userAgent,entry.userAgent);
      assert.equal(fp.schema.hardware.platform,entry.platform);
      for(const other of cases.filter(other=>other!==entry)) {
        assert.throws(()=>make({...entry,clientHintsPlatform:other.clientHintsPlatform}),e=>e.issues.some(i=>i.path==='schema.browser.clientHintsPlatform'));
        assert.throws(()=>updateFingerprint(fp,{schema:{browser:{clientHintsPlatform:other.clientHintsPlatform}}}));
        if(!entry.platform.startsWith('Linux')||!other.platform.startsWith('Linux')) {
          assert.throws(()=>make({...entry,platform:other.platform}),e=>e.issues.some(i=>i.path==='schema.hardware.platform'));
        }
      }
      assert.equal(JSON.stringify(fp),before,'Rejected sparse edits must not mutate the source');
      const custom=make({...entry,platform:'Configured 平台 🚀'});assert.equal(custom.schema.hardware.platform,'Configured 平台 🚀');
      assert.doesNotThrow(()=>make({...entry,userAgent:'Custom agent',clientHintsPlatform:'Custom OS',platform:'Custom platform'}));
      for(const clientHintsPlatform of ['constructor','__proto__','CONSTRUCTOR','__PROTO__']) {
        const opaque=make({...entry,clientHintsPlatform});
        assert.equal(opaque.schema.browser.clientHintsPlatform,clientHintsPlatform);
        assert.deepEqual(validateFingerprint(opaque),[]);
      }
    }
    const windows=make(cases[0]);
    for(const userAgent of ['Windows NT 10.0; Macintosh','Windows NT 10.0; Linux','Macintosh; Android 14']) {
      assert.throws(()=>make({...cases[0],userAgent}),e=>e.issues.some(i=>i.path==='schema.browser.userAgent'));
    }
    const historical=structuredClone(windows);historical.schema.browser.clientHintsPlatform='macOS';
    const original=JSON.stringify(historical);const restored=restoreFingerprint(historical);
    assert.ok(validateFingerprint(restored).some(i=>i.path==='schema.browser.clientHintsPlatform'));
    assert.equal(JSON.stringify(historical),original);assert.equal(JSON.stringify(restored),original);
    assert.throws(()=>updateFingerprint(restored,{name:'Unrelated edit'}));
    const repaired=updateFingerprint(restored,{schema:{browser:{clientHintsPlatform:'Windows'}}});
    assert.deepEqual(validateFingerprint(repaired),[]);assert.equal(JSON.stringify(historical),original);
    const mac=updateFingerprint(windows,{schema:{browser:{userAgent:cases[1].userAgent,clientHintsPlatform:'macOS'},hardware:{platform:'MacIntel'}}});
    assert.equal(mac.schema.hardware.platform,'MacIntel');assert.equal(windows.schema.hardware.platform,'Win32');
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});
