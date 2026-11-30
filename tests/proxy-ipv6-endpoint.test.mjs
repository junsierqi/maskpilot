import "../scripts/artifacts/environment.mjs";
import test from "node:test";
import { execFileSync } from "node:child_process";

test("Proxy Core IPv6 endpoint formatting preserves owner data and existing native validation", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createProxyConfig,toProxyBridgeInput} from './src/proxy-core/index.ts';
    import {proxyLaunchArgs} from './src/runtime-adapter/index.ts';
    for(const type of ['http','https','socks5']) for(const host of ['::1','2001:db8::17','2001:0db8:0000:0000:0000:0000:0000:0017','::ffff:192.0.2.17','[2001:db8::17]','192.0.2.17','proxy.example']) {
      const proxy=createProxyConfig({id:'owner',type,host,port:1088,credentials:{username:'owner',password:'private-test-password'}});
      const before=structuredClone(proxy),input=toProxyBridgeInput(proxy);
      const expected=host.includes(':')&&!host.startsWith('[')?'['+host+']':host;
      assert.equal(input.endpoint,type+'://'+expected+':1088');
      const url=new URL(input.endpoint);assert.equal(url.port,'1088');assert.equal(url.username,'');assert.equal(url.password,'');
      assert.deepEqual(proxy,before);assert.equal(proxy.host,host);assert.equal(input.id,'owner');assert.equal(input.requiresAuthentication,true);
      assert.equal(JSON.stringify(input).includes('private-test-password'),false);
      const args=proxyLaunchArgs({requirements:[{id:'network.proxy',kind:'proxy',expectedValue:{endpoint:input.endpoint}}]});
      assert.equal(args.length,1);assert.equal(args[0],'--proxy-server='+url.toString().replace(/[/]$/u,''));
    }
    for(const host of ['bad:ipv6', '::1]/escape[', '::1]@evil[','host/path','user@host','host?x','host#x','host:80','[::1]:80','host\\\\path']) {
      assert.throws(()=>createProxyConfig({id:'bad',type:'http',host,port:1088}));
      const stored={id:'bad',type:'http',host,port:1088};
      assert.throws(()=>toProxyBridgeInput(stored));
    }
    for(const endpoint of [undefined,'','http://invalid:proxy:1088','http://[::1','file:///proxy','ftp://proxy:80'])
      assert.throws(()=>proxyLaunchArgs({requirements:[{id:'network.proxy',kind:'proxy',expectedValue:{endpoint}}]}));
    assert.deepEqual(proxyLaunchArgs(undefined),[]);
    assert.deepEqual(proxyLaunchArgs({requirements:[]}),[]);
    assert.deepEqual(toProxyBridgeInput(createProxyConfig({id:'direct',type:'direct',host:'',port:0})),{id:'direct',mode:'none',endpoint:'',hasPassword:false});
  `], { stdio: "pipe", windowsHide: true });
});
