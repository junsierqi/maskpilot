import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("protected proxy carrier binds secrets to its declared plan and preserves native argument ownership", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {mkdtemp,readdir,readFile,rm} from "node:fs/promises";
    import {tmpdir} from "node:os";
    import {basename,dirname,join,resolve} from "node:path";
    import {serializeChromiumProxyAuthentication,ChromiumProxyAuthenticationError,chromiumProxyAuthenticationBinding,chromiumProxyAuthenticationEntropy} from "./src/browser-carriers/chromium-proxy-auth.ts";
    import {writeChromiumProxyAuthentication} from "./src/runtime-adapter/chromium-proxy-auth.ts";
    import {protectWindowsData} from "./src/persistence/index.ts";
    import {transformWindowsProtectedData} from "./src/persistence/windows-host.ts";
    import {buildChromiumLaunchArgs,proxyLaunchArgs} from "./src/runtime-adapter/index.ts";
    import {createProxyConfig,toProxyBridgeInput} from "./src/proxy-core/index.ts";
    const endpoint="http://proxy.example:1088", secret="protected-password";
    const expected={proxyId:"proxy",mode:"http",endpoint,authentication:"native-http-basic"};
    const plan={id:"plan",profileId:"profile",requirements:[{id:"network.proxy",kind:"proxy",expectedValue:expected}]};
    const credentials={planId:"plan",profileId:"profile",proxyId:"proxy",endpoint,username:"user",password:secret};
    for(const input of [undefined,{}, {username:" "}]) {
      const proxy=createProxyConfig({id:"empty",type:"http",host:"proxy.example",port:1088,credentials:input});
      assert.equal(toProxyBridgeInput(proxy).requiresAuthentication,false);
    }
    assert.equal(JSON.parse(serializeChromiumProxyAuthentication(plan,credentials)).password,secret);
    assert.equal(JSON.stringify(plan).includes(secret),false);
    for(const [endpoint,normalized] of [["http://proxy.example:80","http://proxy.example"],["https://proxy.example:443","https://proxy.example"],["http://proxy.example:1088","http://proxy.example:1088"]]) {
      assert.deepEqual(proxyLaunchArgs({...plan,requirements:[{...plan.requirements[0],expectedValue:{endpoint}}]}),["--proxy-server="+normalized]);
    }
    for(const change of [{planId:"other"},{profileId:"other"},{proxyId:"other"},{endpoint:"http://other:1088"},{username:"ambiguous:user"},{password:"x".repeat(65536)},{username:1}]) {
      assert.throws(()=>serializeChromiumProxyAuthentication(plan,{...credentials,...change}),ChromiumProxyAuthenticationError);
    }
    assert.throws(()=>serializeChromiumProxyAuthentication(plan,undefined),ChromiumProxyAuthenticationError);
    const direct={...plan,requirements:[]};
    assert.equal(serializeChromiumProxyAuthentication(direct,undefined),undefined);
    assert.throws(()=>serializeChromiumProxyAuthentication(direct,credentials),ChromiumProxyAuthenticationError);
    assert.throws(()=>serializeChromiumProxyAuthentication({...plan,requirements:[{...plan.requirements[0],expectedValue:{...expected,authentication:"unsupported"}}]},credentials),ChromiumProxyAuthenticationError);
    for(const pair of [{username:"user"},{password:secret}]) {
      const serialized=JSON.parse(serializeChromiumProxyAuthentication(plan,{planId:"plan",profileId:"profile",proxyId:"proxy",endpoint,...pair}));
      assert.equal(serialized.username,pair.username??"");assert.equal(serialized.password,pair.password??"");
    }
    const args={plan,profileId:"profile",userDataDir:"owned",cdpPort:1234,startupUrl:"about:blank",proxyAuthenticationPath:"protected-file"};
    assert.equal(buildChromiumLaunchArgs(args).some(value=>value.includes(secret)),false);
    assert.ok(buildChromiumLaunchArgs(args).includes("--maskpilot-proxy-auth-config=protected-file"));
    for(const name of ["maskpilot-proxy-auth-config","proxy-server","proxy-pac-url","proxy-auto-detect","no-proxy-server","proxy-bypass-list"]) {
      assert.throws(()=>buildChromiumLaunchArgs({...args,extraArgs:["--"+name+"=untrusted"]}));
    }
    const root=await mkdtemp(join(tmpdir(),"maskpilot-proxy-auth-contract-"));
    assert.equal(dirname(resolve(root)),resolve(tmpdir()));assert.ok(basename(root).startsWith("maskpilot-proxy-auth-contract-"));
    try {
      await assert.rejects(writeChromiumProxyAuthentication(plan,{...credentials,proxyId:"other"},root));
      assert.deepEqual(await readdir(root),[]);
      assert.equal(await writeChromiumProxyAuthentication(direct,undefined,root),undefined);
      assert.deepEqual(await readdir(root),[]);
      await assert.rejects(writeChromiumProxyAuthentication(plan,credentials,root),ChromiumProxyAuthenticationError);
      assert.deepEqual(await readdir(root),[]);
      await assert.rejects(writeChromiumProxyAuthentication(plan,credentials,root,{protect:async()=>{throw Error(secret);}}),error=>error instanceof ChromiumProxyAuthenticationError&&!String(error).includes(secret));
      assert.deepEqual(await readdir(root),[]);
      if(process.platform==='win32') {
        const binding=chromiumProxyAuthenticationBinding(plan), entropy=chromiumProxyAuthenticationEntropy(binding);
        const path=await writeChromiumProxyAuthentication(plan,credentials,root,{protect:protectWindowsData});assert.ok(path.startsWith(root));
        assert.equal((await readdir(root)).length,1);
        const bytes=await readFile(path,'utf8'), envelope=JSON.parse(bytes);
        assert.equal(bytes.includes(secret),false);assert.equal(bytes.includes('proxy.example'),false);
        assert.equal(envelope.schemaVersion,2);assert.equal(envelope.scheme,'windows-dpapi-current-user');
        const plaintext=await transformWindowsProtectedData('unprotect',Buffer.from(envelope.ciphertext,'base64'),entropy);
        assert.equal(JSON.parse(plaintext.toString('utf8')).password,secret);plaintext.fill(0);
        for(const changed of [{...plan,id:'other'},{...plan,profileId:'other'},{...plan,requirements:[{...plan.requirements[0],expectedValue:{...expected,proxyId:'other'}}]},{...plan,requirements:[{...plan.requirements[0],expectedValue:{...expected,endpoint:'http://other:1088'}}]}]) {
          const otherBinding=chromiumProxyAuthenticationBinding(changed);assert.notEqual(otherBinding,binding);
          await assert.rejects(transformWindowsProtectedData('unprotect',Buffer.from(envelope.ciphertext,'base64'),chromiumProxyAuthenticationEntropy(otherBinding)));
        }
        const normalized={...plan,requirements:[{...plan.requirements[0],expectedValue:{...expected,endpoint:'http://proxy.example:1088/path?ignored'}}]};
        assert.equal(chromiumProxyAuthenticationBinding(normalized),binding);
      }
    } finally {await rm(root,{recursive:true,force:true,maxRetries:10,retryDelay:100});}
  `], { encoding: "utf8", windowsHide: true, timeout: 20000 });
});


test("explicit direct Proxy intent bypasses inherited routing while unspecified native plans remain unchanged", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", String.raw`
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan,validateExecutionPlan} from "./src/browser-bridge/index.ts";
    import {createProxyConfig,toProxyBridgeInput} from "./src/proxy-core/index.ts";
    import {buildChromiumLaunchArgs,proxyLaunchArgs} from "./src/runtime-adapter/index.ts";
    const fingerprint=createFingerprint({id:"proxy-routing",name:"Proxy routing"});
    const planFor=proxy=>createExecutionPlan({profileId:"profile",fingerprint,proxy:toProxyBridgeInput(proxy),runtimeSettings:{id:"settings",target:"chromium",headless:true}});
    const direct=planFor(createProxyConfig({id:"direct",type:"direct",host:"",port:0}));
    const directRequirement=direct.requirements.find(row=>row.id==="network.proxy");
    assert.ok(directRequirement,"Explicit direct resource must remain an executable Bridge requirement");
    assert.equal(directRequirement.expectedValue.mode,"none");assert.equal(directRequirement.kind,"args");
    const directInput={profileId:"profile",fingerprint,proxy:toProxyBridgeInput(createProxyConfig({id:"direct",type:"direct",host:"",port:0})),runtimeSettings:{id:"settings",target:"chromium",headless:true}};
    assert.deepEqual(validateExecutionPlan(directInput,direct),[]);
    assert.ok(validateExecutionPlan({...directInput,proxy:undefined},direct).some(issue=>issue.path.includes("network.proxy")));
    for(const change of [{proxyId:"other"},{mode:"http"},{endpoint:"http://proxy.example:8080"},{authentication:"native-http-basic"}]){
      const invalid={...direct,requirements:direct.requirements.map(row=>row.id==="network.proxy"?{...row,expectedValue:{...row.expectedValue,...change}}:row)};
      assert.ok(validateExecutionPlan(directInput,invalid).some(issue=>issue.path.includes("network.proxy")));
    }
    const wrongOwner={...direct,requirements:direct.requirements.map(row=>row.id==="network.proxy"?{...row,owner:"Fingerprint Core"}:row)};
    assert.ok(validateExecutionPlan(directInput,wrongOwner).some(issue=>issue.path.includes("network.proxy")));
    assert.deepEqual(proxyLaunchArgs(direct),["--no-proxy-server"]);
    assert.ok(buildChromiumLaunchArgs({plan:direct,profileId:"profile",userDataDir:"owned",cdpPort:1234,startupUrl:"about:blank"}).includes("--no-proxy-server"));
    assert.deepEqual(proxyLaunchArgs(undefined),[]);
    assert.deepEqual(proxyLaunchArgs({...direct,requirements:direct.requirements.filter(row=>row.id!=="network.proxy")}),[]);
    for(const [type,port] of [["http",8080],["https",443],["socks5",1080]]){
      const explicit=planFor(createProxyConfig({id:type,type,host:"proxy.example",port}));
      assert.equal(proxyLaunchArgs(explicit).length,1);assert.ok(proxyLaunchArgs(explicit)[0].startsWith("--proxy-server="));
      assert.equal(proxyLaunchArgs(explicit).includes("--no-proxy-server"),false);
    }
    assert.throws(()=>createProxyConfig({id:"invalid",type:"http",host:"",port:8080}));
  `], {encoding:"utf8",windowsHide:true,timeout:20000});
});

test("proxy authentication requires a compiled contract and affirmative native readiness", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {assertChromiumProxyAuthenticationReady} from './src/runtime-adapter/chromium-proxy-auth.ts';
    import {ChromiumProxyAuthenticationError} from './src/browser-carriers/chromium-proxy-auth.ts';
    const receipt={contracts:['proxy-credentials-dpapi/v1'],proxyAuthenticationState:'configured'};
    await assertChromiumProxyAuthenticationReady({send:async()=>receipt});
    for(const change of [{contracts:[]},{contracts:'proxy-credentials-dpapi/v1'},{proxyAuthenticationState:'invalid'},
        {proxyAuthenticationState:'uninitialized'},{proxyAuthenticationState:'not-requested'},{proxyAuthenticationState:true}]) {
      await assert.rejects(assertChromiumProxyAuthenticationReady({send:async()=>({...receipt,...change})}),ChromiumProxyAuthenticationError);
    }
    await assert.rejects(assertChromiumProxyAuthenticationReady({send:async()=>{throw Error('unavailable');}}),ChromiumProxyAuthenticationError);
  `], {encoding:'utf8',windowsHide:true,timeout:20000});
});
