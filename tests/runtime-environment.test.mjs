import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("native environment projection removes manager secrets and loader overrides from an actual child", () => {
  const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {execFileSync} from 'node:child_process';
    import {chromiumProcessEnvironment} from './src/runtime-adapter/chromium-environment.ts';
    const injected={...process.env,MASKPILOT_ACCESS_TOKEN:'synthetic-secret',OTHER_PRIVATE_SECRET:'synthetic-secret',
      NODE_OPTIONS:'--require nonexistent-loader',ELECTRON_RUN_AS_NODE:'1',SSLKEYLOGFILE:'private-key-log',
      LD_PRELOAD:'private-loader',DYLD_INSERT_LIBRARIES:'private-loader'};
    const projected=chromiumProcessEnvironment(injected);
    const report=JSON.parse(execFileSync(process.execPath,['-e',
      'console.log(JSON.stringify({secretAbsent:!Object.keys(process.env).some(k=>/MASKPILOT_|PRIVATE_SECRET|NODE_OPTIONS|ELECTRON_RUN_AS_NODE|SSLKEYLOGFILE|LD_PRELOAD|DYLD_INSERT_LIBRARIES/i.test(k)),hostPresent:process.platform==="win32"?Boolean(process.env.SystemRoot&&process.env.TEMP&&process.env.USERPROFILE):Boolean(process.env.PATH)}))'
    ],{env:projected,windowsHide:true,encoding:'utf8'}));
    assert.deepEqual(report,{secretAbsent:true,hostPresent:true});
    assert.deepEqual(chromiumProcessEnvironment({SYSTEMROOT:'C:/Windows',SystemRoot:'C:/Windows',path:'host-path',TEMP:'temp'},'win32'),
      {SystemRoot:'C:/Windows',PATH:'host-path',TEMP:'temp'});
    assert.throws(()=>chromiumProcessEnvironment({SYSTEMROOT:'first',SystemRoot:'second'},'win32'),/conflicting metadata aliases/);
    assert.deepEqual(chromiumProcessEnvironment({PATH:'host',DISPLAY:':1',HOME:'/home/test',LD_PRELOAD:'unsafe',MASKPILOT_TOKEN:'unsafe'},'linux'),
      {PATH:'host',DISPLAY:':1',HOME:'/home/test'});
    console.log(JSON.stringify(report));
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
  assert.deepEqual(JSON.parse(output), { secretAbsent: true, hostPresent: true });
});
