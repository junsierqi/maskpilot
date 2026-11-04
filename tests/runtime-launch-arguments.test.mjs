import { execFileSync } from "node:child_process";
import test from "node:test";

test("native switch parsing preserves platform case prefixes whitespace and exact names", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { chromiumSwitchName as name } from "./src/runtime-adapter/chromium-launch-arguments.ts";
    for (const key of ["user-data-dir", "maskpilot-profile-id", "maskpilot-runtime-config", "force-device-scale-factor"]) {
      for (const platform of ["win32", "linux", "darwin"]) {
        for (const prefix of ["--", "-"]) {
          assert.equal(name(prefix+key+"=value=with=equals", platform), key);
          assert.equal(name(" "+prefix+key+" ", platform), key);
        }
      }
      assert.equal(name(String.fromCharCode(0x85)+"/"+key.toUpperCase()+"=x"+String.fromCharCode(0x85), "win32"), key);
      assert.equal(name("--"+key.toUpperCase()+"=x", "linux"), key.toUpperCase());
      assert.equal(name("/"+key+"=x", "darwin"), undefined);
      assert.notEqual(name("--"+key+"-suffix=x", "win32"), key);
      assert.notEqual(name("--"+key+" =x", "win32"), key);
      assert.equal(name("--unrelated=--"+key+"=x", "win32"), "unrelated");
    }
    assert.equal(name("https://example.test/", "win32"), undefined);
  `], { stdio: "pipe" });
});

test("launch bindings reject native overrides without blocking supported extra arguments", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { buildChromiumLaunchArgs } from "./src/runtime-adapter/index.ts";
    const input = {profileId:"owned", userDataDir:"owned-directory", runtimeConfigPath:"owned-config.json", cdpPort:1, startupUrl:"about:blank"};
    for (const key of ["user-data-dir", "maskpilot-profile-id", "maskpilot-runtime-config"]) {
      const variants = ["--"+key+"=other", "-"+key+"=other", " --"+key+" "];
      if (process.platform === "win32") variants.push("/"+key.toUpperCase()+"=other", String.fromCharCode(0x85)+"--"+key.toUpperCase()+"=other"+String.fromCharCode(0x85));
      for (const flag of variants) {
        assert.throws(()=>buildChromiumLaunchArgs({...input, extraArgs:[flag,"separate-value"]}), error=>error.name === "RuntimeAdapterError" && error.issues.includes(key+" is assigned by Runtime Adapter"));
      }
    }
    const args=buildChromiumLaunchArgs({...input,extraArgs:["--disable-features=TestFeature","--user-data-dir-suffix=lookalike"]});
    assert.ok(args.includes("--user-data-dir=owned-directory"));
    assert.ok(args.includes("--maskpilot-runtime-config=owned-config.json"));
    assert.ok(args.includes("--disable-features=TestFeature"));
    assert.ok(args.includes("--user-data-dir-suffix=lookalike"));
  `], { stdio: "pipe" });
});
