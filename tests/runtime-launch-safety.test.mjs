import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("editable argument lists cannot disable isolation, expose debugging or replace a declared Proxy route", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createRuntimeSettings,parseRuntimeSettingsUpdate,inspectRuntimeSettings,serializeRuntimeSettings,toRuntimeSettingsBridgeInput,filterRuntimeArgs,assertRuntimeLaunchArgumentsSafe} from './src/runtime-settings/index.ts';
    import {buildChromiumLaunchArgs} from './src/runtime-adapter/index.ts';
    const paths={userDataRoot:'owned/profiles',downloadRoot:'owned/downloads'};
    const switches=['no-sandbox','disable-setuid-sandbox','disable-gpu-sandbox','no-zygote-sandbox','disable-web-security','single-process','in-process-gpu','disable-site-isolation-trials','disable-site-isolation-for-policy','remote-debugging-address','remote-allow-origins','remote-debugging-pipe','ignore-certificate-errors','ignore-certificate-errors-spki-list','allow-insecure-localhost','allow-running-insecure-content','unsafely-treat-insecure-origin-as-secure'];
    const unsafe=switches.flatMap(name=>['--'+name,'-'+name+'=0',' /'+name.toUpperCase()+'=unsafe ']);
    unsafe.push('https://unrequested.invalid/','--','positional-value','--disable-features=Other,NetworkServiceSandbox','/DISABLE-FEATURES= *StrictOriginIsolation<Trial','--disable-features=RendererAppContainer:parameter/value','--enable-features=Other,NetworkServiceInProcess2','/ENABLE-FEATURES=*NetworkServiceInProcess2<Trial');
    for(const feature of ['WinSboxNoFakeGdiInit','EnableCsrssLockdown','WinSboxRestrictCoreSharingOnRenderer','WinSboxModuleTamperingProtection']) {
      unsafe.push('--disable-features=Other,'+feature,'/DISABLE-FEATURES=*'+feature+'<Trial');
    }
    const launch={profileId:'owner',userDataDir:'owned',cdpPort:1234,startupUrl:'about:blank',validateLaunchArguments:assertRuntimeLaunchArgumentsSafe};
    assert.throws(()=>buildChromiumLaunchArgs({...launch,validateLaunchArguments:undefined,extraArgs:['--lang=en-US']}),/Unsafe runtime launch arguments/);
    for(const policy of ['default','ignore']) {
      const plan={requirements:[{id:'runtime.launch',expectedValue:{certificateErrorPolicy:policy}}]};
      const generated=buildChromiumLaunchArgs({...launch,plan});
      assert.equal(generated.includes('--ignore-certificate-errors'),policy==='ignore');
    }
    for(const arg of unsafe) {
      const launchArgs={allowlist:['*'],denylist:[],extraArgs:[arg]};
      assert.throws(()=>createRuntimeSettings({id:'unsafe',paths,launchArgs}),e=>e.field==='launchArgs.extraArgs[0]',arg);
      assert.throws(()=>parseRuntimeSettingsUpdate({launchArgs}),undefined,arg);
      assert.throws(()=>buildChromiumLaunchArgs({...launch,extraArgs:[arg]}),/Unsafe runtime launch arguments/,arg);
    }
    const legitimate=['--enable-features=First,Second','--disable-features=CalculateNativeWinOcclusion','--log-net-log=owned path/file with spaces.json',' --lang=zh-CN '];
    const valid=createRuntimeSettings({id:'valid',paths,launchArgs:{allowlist:['*'],denylist:[],extraArgs:legitimate}});
    assert.deepEqual(toRuntimeSettingsBridgeInput(valid).filteredArgs,legitimate);
    const historical=serializeRuntimeSettings(valid);historical.launchArgs.extraArgs=['/NO-SANDBOX'];
    const before=JSON.stringify(historical), inspection=inspectRuntimeSettings(historical,'valid');
    assert.equal(inspection.canRepair,true);assert.notEqual(inspection.status,'valid');
    assert.equal(JSON.stringify(historical),before);assert.throws(()=>toRuntimeSettingsBridgeInput(historical));
    assert.equal(filterRuntimeArgs(historical)[0].decision,'blocked');
    for(const mode of ['none','http','https','socks5']) {
      const plan={id:'route',profileId:'owner',requirements:[{id:'network.proxy',kind:mode==='none'?'args':'proxy',expectedValue:{mode,endpoint:mode==='none'?undefined:'http://proxy.invalid:8080'}}]};
      for(const arg of ['--no-proxy-server','--proxy-server=http://other.invalid:8080','--proxy-pac-url=http://other.invalid/route','--proxy-auto-detect','--proxy-bypass-list=*',' /PROXY-BYPASS-LIST=example.invalid ']) {
        assert.throws(()=>buildChromiumLaunchArgs({...launch,plan,extraArgs:[arg]}),/proxy route cannot be replaced/,arg);
      }
      assert.doesNotThrow(()=>buildChromiumLaunchArgs({...launch,plan,extraArgs:['--proxy-bypass-list=<-loopback>']}));
    }
    assert.doesNotThrow(()=>buildChromiumLaunchArgs({...launch,extraArgs:['--proxy-server=http://development.invalid:8080']}),'An unspecified lower adapter remains distinct from an owned route');
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});
