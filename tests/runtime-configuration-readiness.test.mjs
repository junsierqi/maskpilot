import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("every mode requires an accepted native root and matching mode before configured navigation", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {toNamespacedPath,join} from 'node:path';
    import {assertChromiumRuntimeConfigurationReady} from './src/runtime-adapter/chromium-runtime-config.ts';
    import {RuntimeNativeConfigurationError,buildChromiumLaunchArgs} from './src/runtime-adapter/index.ts';
    const connection=(contracts,state)=>({send:async method=>{
      if(method==='Browser.getMaskPilotCapabilities')return {contracts};
      assert.equal(method,'Browser.getMaskPilotMobileState');return state;
    }});
    const support=['runtime-config-ownership/v1'];
    await assertChromiumRuntimeConfigurationReady(connection(support,{valid:true,configured:false}),false);
    await assertChromiumRuntimeConfigurationReady(connection(support,{valid:true,configured:true}),true);
    for(const [contracts,state,expected,code] of [
      [[],{valid:true,configured:false},false,'MP_RUNTIME_CONFIGURATION_UNSUPPORTED'],
      [support,{valid:false,configured:false},false,'MP_RUNTIME_CONFIGURATION_UNAVAILABLE'],
      [support,{valid:false,configured:true},true,'MP_RUNTIME_CONFIGURATION_UNAVAILABLE'],
      [support,{valid:true,configured:true},false,'MP_RUNTIME_CONFIGURATION_MISMATCH'],
      [support,{valid:true,configured:false},true,'MP_RUNTIME_CONFIGURATION_MISMATCH'],
      [support,{configured:false},false,'MP_RUNTIME_CONFIGURATION_UNAVAILABLE'],
      [support,{valid:true,configured:'false'},false,'MP_RUNTIME_CONFIGURATION_UNAVAILABLE']
    ]) await assert.rejects(assertChromiumRuntimeConfigurationReady(connection(contracts,state),expected),error=>error instanceof RuntimeNativeConfigurationError&&error.code===code);
    await assert.rejects(assertChromiumRuntimeConfigurationReady({send:async()=>{throw Error('unavailable');}},false),error=>error.code==='MP_RUNTIME_CONFIGURATION_UNAVAILABLE');
    if(process.platform==='win32') {
      const root=join('C:/owned',...Array.from({length:4},()=> 'x'.repeat(80)));
      const fields={userDataDir:join(root,'profile'),runtimeConfigPath:join(root,'config.json'),proxyAuthenticationPath:join(root,'auth.json')};
      const args=buildChromiumLaunchArgs({...fields,profileId:'owner',cdpPort:1234,startupUrl:'about:blank'});
      for(const [name,field] of [['user-data-dir','userDataDir'],['maskpilot-runtime-config','runtimeConfigPath'],['maskpilot-proxy-auth-config','proxyAuthenticationPath']]) {
        assert.ok(fields[field].length>260);assert.ok(args.includes('--'+name+'='+toNamespacedPath(fields[field])));
      }
    }
    console.log(JSON.stringify({validationType:'mock-only readiness failures and fixture-only native argument mapping',nativeRootOrFileIOProven:false}));
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});

test("composition retains safe native configuration and startup-exit reasons in operational evidence", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createMaskPilotApplication} from './src/automation-api/composition.ts';
    import {RuntimeNativeConfigurationError,RuntimeProcessExitError} from './src/runtime-adapter/index.ts';
    for(const failure of [...['unsupported','mismatch','unavailable'].map(reason=>new RuntimeNativeConfigurationError(reason,'runtime.configuration')),new RuntimeProcessExitError()]) {
      failure.cause=new Error('synthetic-private-internal-detail');
      const app=createMaskPilotApplication({runtimeAdapter:{kind:'chromium',launch:async()=>{throw failure;},status:async()=>undefined,
        shutdown:async()=>{throw Error('No process started');}}});
      await app.seedProfileResources({profileId:'profile',profileName:'Profile',fingerprintId:'fp',browserStorageId:'bs',proxyId:'proxy',runtimeSettingsId:'settings'});
      const result=await app.profiles.launch('profile');assert.equal(result.status,'failed');
      const evidence=JSON.stringify(await app.operationalEvidence.launchLogs('profile'));
      assert.ok(evidence.includes(failure.code));
      assert.match(evidence,/compatible MaskPilot|does not match|Profile data|abnormal/);
      assert.equal(evidence.includes('synthetic-private-internal-detail'),false);
    }
    console.log(JSON.stringify({validationType:'mock-only composition failure projection',nativeReadinessProven:false}));
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});
