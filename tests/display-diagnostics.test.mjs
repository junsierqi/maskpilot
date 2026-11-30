import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { displayContextSnapshot, displaySnapshotIssues } from "../scripts/chromium/display-observation.mjs";

test("display evidence distinguishes absent Window APIs early layout and screen or media mismatches", () => {
  assert.ok(displaySnapshotIssues(runInNewContext(`(${displayContextSnapshot.toString()})()`), {}).length);
  const expected = { width: 1280, height: 720, deviceScaleFactor: 2 };
  const native = { available: true, screen: { width: 1280, height: 720, availWidth: 1280, availHeight: 680, colorDepth: 24, pixelDepth: 24 },
    deviceScaleFactor: 2, orientation: { type: "landscape-primary", angle: 0 }, viewport: { width: 600, height: 400, outerWidth: 620, outerHeight: 480 }, media: { width: true, height: true, aspectRatio: true, resolution: true } };
  assert.deepEqual(displaySnapshotIssues(native, expected), []);
  for (const change of [{ deviceScaleFactor: 1 }, { screen: { ...native.screen, width: 1200 } },
    { screen: { ...native.screen, availHeight: 721 } }, { screen: { ...native.screen, pixelDepth: 32 } },
    { media: { ...native.media, width: false } }, { orientation: { type: "portrait-primary", angle: 0 } }, { viewport: { ...native.viewport, width: 0 } }]) {
    assert.ok(displaySnapshotIssues({ ...native, ...change }, expected).length);
  }
  assert.deepEqual(displaySnapshotIssues({ ...native, viewport: { width: 0 } }, expected, false), [], "Early screen evidence is separate from settled viewport evidence");
});

test("display intent keeps native carrier policy numeric bounds and launch-scale ownership", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import {createFingerprint} from "./src/fingerprint-core/index.ts";
    import {createExecutionPlan} from "./src/browser-bridge/index.ts";
    import {buildChromiumRuntimeConfiguration,chromiumDisplayConfiguration} from "./src/browser-carriers/chromium-runtime-config.ts";
    import {buildChromiumLaunchArgs} from "./src/runtime-adapter/index.ts";
    import {createDefaultCarrierExecutorRegistry} from "./src/browser-carriers/index.ts";
    const display={width:1512,height:982,deviceScaleFactor:2};
    const fingerprint=createFingerprint({id:"fp",name:"Display",schema:{display}});
    const plan=createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium",headless:true}});
    const screen=plan.requirements.find(r=>r.id==="display.screen"),viewport=plan.requirements.find(r=>r.id==="display.viewport");
    assert.equal(screen.kind,"patch");assert.equal(viewport.kind,"args");assert.deepEqual(screen.expectedValue,display);
    assert.deepEqual(buildChromiumRuntimeConfiguration(plan).fingerprint.display,display);
    assert.equal((await createDefaultCarrierExecutorRegistry().get("patch").execute(screen,{profileId:"profile",planId:plan.id,target:"chromium"})).status,"prepared");
    const args={profileId:"profile",plan,userDataDir:"fixture-profile",cdpPort:1,startupUrl:"about:blank"};
    const flags=buildChromiumLaunchArgs(args);assert.ok(flags.includes("--window-size=1512,982"));assert.ok(flags.includes("--force-device-scale-factor=2"));
    assert.throws(()=>buildChromiumLaunchArgs({...args,extraArgs:["--force-device-scale-factor=1"]}));
    const aliases=["-force-device-scale-factor=3"," "+String.fromCharCode(9)+"--force-device-scale-factor=3 "+String.fromCharCode(9)," --force-device-scale-factor "];
    if(process.platform==="win32") aliases.push("--FORCE-DEVICE-SCALE-FACTOR=3","/FORCE-DEVICE-SCALE-FACTOR=3",String.fromCharCode(0x85)+"/force-device-scale-factor=3"+String.fromCharCode(0x85));
    for(const flag of aliases) assert.throws(()=>buildChromiumLaunchArgs({...args,extraArgs:[flag]}));
    assert.throws(()=>createExecutionPlan({profileId:"profile",fingerprint,runtimeSettings:{id:"settings",target:"chromium",headless:true,allowedCarriers:["args"]}}));
    assert.equal(chromiumDisplayConfiguration({...plan,requirements:[]}),undefined);
    for(const value of [{},null,[],{...display,width:0},{...display,width:2147483648},{...display,height:1.5},{...display,deviceScaleFactor:0},{...display,deviceScaleFactor:Infinity},{...display,deviceScaleFactor:1e-100},{...display,deviceScaleFactor:1e100},{...display,width:2147483647,deviceScaleFactor:2}]) {
      assert.throws(()=>chromiumDisplayConfiguration({...plan,requirements:[{...screen,expectedValue:value}]}));
    }
  `], { encoding: "utf8", windowsHide: true, timeout: 30000 });
});
