import "../scripts/artifacts/environment.mjs";
import { readModuleSource } from "./helpers/module-sources.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { execFileSync } from "node:child_process";

const source = readModuleSource("fingerprint-core");

test("generated catalog identities separate reduced UA from detailed platform metadata and preserve overrides", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {generateFingerprintFromDeviceProfile,resolveClientHints} from './src/fingerprint-core/index.ts';
    const generate=(catalogEntryId,schema)=>generateFingerprintFromDeviceProfile({id:'catalog-fp',name:'Catalog',profileId:'catalog-profile',catalogEntryId,schema});
    const mac=generate('desktop_macos_chrome_us');
    assert.match(mac.schema.browser.userAgent,/Mac OS X 10_15_7/);
    assert.equal(mac.schema.hardware.platform,'MacIntel');
    assert.equal(mac.schema.hardware.deviceMemory,8);
    assert.match(mac.schema.graphics.webglRenderer,/Apple M2/);
    const hints=resolveClientHints(mac.schema);
    assert.equal(hints.platformVersion,'14.5.0');assert.equal(hints.architecture,'arm');assert.equal(hints.bitness,'64');assert.equal(hints.mobile,false);
    const android=generate('future_android_chrome');
    assert.match(android.schema.browser.userAgent,/Android 10; K/);
    assert.equal(resolveClientHints(android.schema).platformVersion,'14.0.0');
    assert.equal(resolveClientHints(android.schema).mobile,true);
    const before=JSON.stringify(mac);
    const custom=generate('desktop_macos_chrome_us',{browser:{userAgent:mac.schema.browser.userAgent.replace('10_15_7','14_5_0'),clientHintsArchitecture:'x86'},hardware:{deviceMemory:16}});
    assert.match(custom.schema.browser.userAgent,/14_5_0/);assert.equal(resolveClientHints(custom.schema).architecture,'x86');assert.equal(custom.schema.hardware.deviceMemory,16);
    assert.equal(JSON.stringify(mac),before);assert.equal(generate('desktop_macos_chrome_us').schema.hardware.deviceMemory,8);
    const linux=generate('desktop_linux_chrome_us');
    assert.equal(linux.schema.hardware.platform,'Linux x86_64');
    assert.equal(resolveClientHints(linux.schema).platform,'Linux');
    assert.equal(resolveClientHints(linux.schema).architecture,'x86');
    assert.equal(resolveClientHints(linux.schema).mobile,false);
    assert.deepEqual(linux.schema.fontText.expectedFamilies,['Arial','Times New Roman']);
    const linuxBefore=JSON.stringify(linux);
    const explicitLinux=generate('desktop_linux_chrome_us',{fontText:{expectedFamilies:['DejaVu Sans','Custom Linux Family']}});
    assert.deepEqual(explicitLinux.schema.fontText.expectedFamilies,['DejaVu Sans','Custom Linux Family']);
    assert.equal(JSON.stringify(linux),linuxBefore);
    for(const major of [122,149]) {
      const versioned=generate('desktop_linux_chrome_us',{browser:{majorVersion:major,userAgent:linux.schema.browser.userAgent.replace('Chrome/126.','Chrome/'+major+'.')}});
      assert.equal(versioned.schema.browser.majorVersion,major);
      assert.match(versioned.schema.browser.userAgent,new RegExp('Chrome/'+major+'\\\\.'));
      assert.equal(resolveClientHints(versioned.schema).platform,'Linux');
    }
    for(const id of ['missing','future_ios_webkit'])assert.throws(()=>generate(id),error=>error.name==='FingerprintValidationError');
  `], {encoding:"utf8",windowsHide:true,timeout:20000});
});

test("fingerprint device catalog includes available desktop entries", () => {
  const requiredEntries = ["desktop_windows_chrome_us", "desktop_macos_chrome_us", "desktop_linux_chrome_us"];

  for (const entry of requiredEntries) {
    assert.equal(source.includes(`"${entry}"`), true, `Device catalog must include ${entry}`);
  }
});

test("fingerprint device catalog scopes Android simulation and keeps WebKit gated", () => {
  assert.equal(source.includes('"future_android_chrome"'), true);
  assert.equal(source.includes('"future_ios_webkit"'), true);
  assert.equal(source.includes('"future"'), true);
  assert.equal(source.includes("Android Chrome desktop simulation"), true);
  assert.equal(source.includes("webkit runtime design"), true);
});

test("fingerprint template generation is stable and override-capable", () => {
  assert.equal(source.includes("generateFingerprintFromDeviceProfile"), true);
  assert.equal(source.includes("stableCatalogSchema"), true);
  assert.equal(source.includes("profileId"), true);
  assert.equal(source.includes("input.schema"), true);
});
