import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("relay-only routing follows the Bridge requirement and rejects native switch overrides", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {chromiumWebRtcLaunchArgs} from "./src/browser-carriers/chromium-network.ts";
    import {buildChromiumLaunchArgs} from "./src/runtime-adapter/index.ts";
    import {assertRuntimeLaunchArgumentsSafe} from "./src/runtime-settings/index.ts";
    const make = policy => createExecutionPlan({profileId:"profile",fingerprint:createFingerprint({id:"fp",name:"Routing",schema:{network:{webRtc:policy}}}),
      proxy:{id:"proxy",mode:"http",endpoint:"http://127.0.0.1:12345"},runtimeSettings:{id:"runtime",target:"chromium",headless:true}});
    const input = {validateLaunchArguments:assertRuntimeLaunchArgumentsSafe,profileId:"profile",userDataDir:"owned",cdpPort:1,startupUrl:"about:blank"};
    const relay = make("relay-only"), before = JSON.stringify(relay);
    const managed = "--webrtc-ip-handling-policy=disable_non_proxied_udp";
    assert.deepEqual(chromiumWebRtcLaunchArgs(relay), [managed]);
    assert.deepEqual(chromiumWebRtcLaunchArgs(undefined), []);
    const args = buildChromiumLaunchArgs({...input,plan:relay});
    assert.equal(args.filter(arg=>arg===managed).length, 1);
    assert.ok(args.includes("--proxy-server=http://127.0.0.1:12345"));
    for (const policy of ["default","block"]) {
      const plan=make(policy);
      assert.deepEqual(chromiumWebRtcLaunchArgs(plan), []);
      assert.ok(!buildChromiumLaunchArgs({...input,plan}).includes(managed));
      assert.ok(buildChromiumLaunchArgs({...input,plan,extraArgs:["--webrtc-ip-handling-policy=default"]}).includes("--webrtc-ip-handling-policy=default"));
    }
    const requirement=relay.requirements.find(item=>item.id==="network.webRtc");
    for (const change of [{kind:"diagnostic-only"},{id:"network.proxy"},{expectedValue:"default"}]) {
      assert.deepEqual(chromiumWebRtcLaunchArgs({...relay,requirements:[{...requirement,...change}]}), []);
    }
    for (const name of ["webrtc-ip-handling-policy","force-webrtc-ip-handling-policy"]) {
      const variants=["--"+name+"=default","-"+name+"=default"," --"+name+" ","--"+name+"=disable_non_proxied_udp"];
      if(process.platform==="win32") variants.push("/"+name.toUpperCase()+"=default",String.fromCharCode(0x85)+"--"+name.toUpperCase()+"=default"+String.fromCharCode(0x85));
      for(const arg of variants) assert.throws(()=>buildChromiumLaunchArgs({...input,plan:relay,extraArgs:[arg,"default"]}),error=>error.name==="RuntimeAdapterError" && error.code==="MP_RUNTIME_OWNED_ARGUMENT" && error.issues.includes(name+" is assigned by Runtime Adapter"));
      assert.ok(buildChromiumLaunchArgs({...input,plan:relay,extraArgs:["--"+name+"-suffix=default"]}).includes(managed));
    }
    assert.equal(JSON.stringify(relay),before);
    assert.throws(()=>createExecutionPlan({profileId:"profile",fingerprint:createFingerprint({id:"fp",name:"No proxy",schema:{network:{webRtc:"relay-only"}}}),runtimeSettings:{id:"runtime",target:"chromium",headless:true}}));
  `], { stdio: "pipe" });
});
