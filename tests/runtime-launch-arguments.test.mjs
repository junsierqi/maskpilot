import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("native switch parsing preserves platform case prefixes whitespace and exact names", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { chromiumSwitchName as name } from "./src/runtime-adapter/chromium-launch-arguments.ts";
    for (const key of ["user-data-dir", "maskpilot-profile-id", "maskpilot-runtime-config", "maskpilot-renderer-config", "force-device-scale-factor"]) {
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
    import { assertRuntimeLaunchArgumentsSafe } from "./src/runtime-settings/index.ts";
    const input = {validateLaunchArguments:assertRuntimeLaunchArgumentsSafe,profileId:"owned", userDataDir:"owned-directory", runtimeConfigPath:"owned-config.json", cdpPort:1, startupUrl:"about:blank"};
    for (const key of ["user-data-dir", "maskpilot-profile-id", "maskpilot-runtime-config", "maskpilot-renderer-config"]) {
      const variants = ["--"+key+"=other", "-"+key+"=other", " --"+key+" "];
      if (process.platform === "win32") variants.push("/"+key.toUpperCase()+"=other", String.fromCharCode(0x85)+"--"+key.toUpperCase()+"=other"+String.fromCharCode(0x85));
      for (const flag of variants) {
        assert.throws(()=>buildChromiumLaunchArgs({...input, extraArgs:[flag,"separate-value"]}), error=>error.name === "RuntimeAdapterError" && error.issues.includes(key+" is assigned by Runtime Adapter"));
      }
    }
    const args=buildChromiumLaunchArgs({...input,extraArgs:["--disable-features=TestFeature","--user-data-dir-suffix=lookalike"]});
    assert.ok(args.includes("--user-data-dir=owned-directory"));
    assert.ok(args.includes("--maskpilot-runtime-config=owned-config.json"));
    assert.ok(args.includes("--disable-features=TestFeature" + (process.platform === "win32" ? ",CalculateNativeWinOcclusion" : "")));
    assert.ok(args.includes("--user-data-dir-suffix=lookalike"));
  `], { stdio: "pipe" });
});

test("headful Windows rendering remains available with native feature argument precedence", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { buildChromiumLaunchArgs } from "./src/runtime-adapter/index.ts";
    import { assertRuntimeLaunchArgumentsSafe } from "./src/runtime-settings/index.ts";
    const input = {validateLaunchArguments:assertRuntimeLaunchArgumentsSafe,profileId:"owned", userDataDir:"owned-directory", cdpPort:1, startupUrl:"about:blank"};
    const args = buildChromiumLaunchArgs(input);
    assert.equal(args.includes("--disable-features=CalculateNativeWinOcclusion"), process.platform === "win32");
    const { chromiumRenderingArgs: rendering } = await import("./src/runtime-adapter/chromium-launch-arguments.ts");
    const feature = "CalculateNativeWinOcclusion";
    for (const platform of ["win32", "linux", "darwin"]) {
      for (const headless of [false, true]) {
        const original = Object.freeze(["--disable-features=Other", "--lang=en-US"]);
        const expected = platform === "win32" && !headless
          ? ["--disable-features=Other,"+feature, "--lang=en-US"] : original;
        assert.deepEqual(rendering(original, headless, platform), expected);
        assert.deepEqual(original, ["--disable-features=Other", "--lang=en-US"]);
      }
    }
    assert.deepEqual(rendering([], false, "win32"), ["--disable-features="+feature]);
    assert.deepEqual(rendering(["--disable-features=Earlier", "--disable-features=Effective"], false, "win32"),
      ["--disable-features=Earlier", "--disable-features=Effective,"+feature]);
    for (const list of ["--enable-features=", "--disable-features="]) {
      for (const choice of [feature, "*"+feature, feature+"<Trial"]) {
        const original = Object.freeze([list+"Other, "+choice+" ", "--disable-features=Unrelated"]);
        const effective = list.startsWith("--disable") ? ["--disable-features=Unrelated,"+feature] : ["--disable-features=Unrelated"];
        assert.deepEqual(rendering(original, false, "win32"), [original[0], ...effective]);
        assert.deepEqual(rendering(["--disable-features=Unrelated", list+choice], false, "win32"),
          ["--disable-features=Unrelated", list+choice]);
      }
    }
    for (const choice of [feature+":param/value", feature+"<Trial:param/value"]) {
      const original = ["--disable-features=Other", "--enable-features="+choice];
      assert.deepEqual(rendering(original, false, "win32"), original);
    }
    for (const choice of [feature+"Suffix", feature.toLowerCase(), feature+":unparsed/disable-param"]) {
      assert.deepEqual(rendering(["--disable-features="+choice], false, "win32"),
        ["--disable-features="+choice+","+feature]);
    }
    assert.deepEqual(rendering(["--enable-features="+feature, "--enable-features=Other"], false, "win32"),
      ["--enable-features="+feature, "--enable-features=Other", "--disable-features="+feature]);
    assert.deepEqual(rendering([" /DISABLE-FEATURES=Other ", "--lang=en-US"], false, "win32"),
      ["--disable-features=Other,"+feature, "--lang=en-US"]);
    assert.deepEqual(rendering(["--disable-features", "separate-value"], false, "win32"),
      ["--disable-features="+feature, "separate-value"]);
    const headlessPlan = {requirements:[{id:"runtime.launch", expectedValue:{headless:true}}]};
    assert.ok(!buildChromiumLaunchArgs({...input, plan:headlessPlan}).some(arg=>arg.includes(feature)));
  `], { stdio: "pipe" });
});
