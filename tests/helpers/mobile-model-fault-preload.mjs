import "../../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import childProcess from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";

const root = realpathSync.native(process.env.MASKPILOT_MOBILE_FIXTURE_ROOT ?? "");
const executable = realpathSync.native(process.env.MASKPILOT_CHROMIUM_PATH ?? "").toLowerCase();
assert.equal(dirname(root).toLowerCase(), realpathSync.native(tmpdir()).toLowerCase());
assert.ok(basename(root).startsWith("maskpilot-mobile-product-") && executable.endsWith("chrome.exe"));
const statePath = join(root, "mobile-model-fault.json"), activation = join(root, "mobile-model-fault-activation.json");
const original = childProcess.spawn;
childProcess.spawn = function (file, args, options) {
  if (resolve(String(file)).toLowerCase() !== executable) return original.call(this, file, args, options);
  let state;
  try { state = JSON.parse(readFileSync(statePath, "utf8")); } catch (error) { if (error.code !== "ENOENT") throw error; }
  if (state?.active === true) {
    assert.ok(typeof state.profileId === "string" && args.includes("--maskpilot-profile-id=" + state.profileId));
    const value = args.find(value => value.startsWith("--maskpilot-runtime-config=")); assert.ok(value);
    const path = realpathSync.native(value.slice("--maskpilot-runtime-config=".length));
    assert.ok(path.toLowerCase().startsWith(root.toLowerCase() + sep));
    const info = lstatSync(path); assert.ok(info.isFile() && !info.isSymbolicLink() && info.nlink === 1 && info.size <= 1024 * 1024);
    const before = readFileSync(path), source = JSON.parse(before.toString("utf8"));
    assert.equal(source.schemaVersion, 1); assert.equal(source.profileId, state.profileId); assert.equal(source.fingerprint?.mobile?.mode, "android");
    const changed = structuredClone(source); changed.fingerprint.mobile.model = "Injected native model mismatch";
    const restored = structuredClone(changed); restored.fingerprint.mobile.model = source.fingerprint.mobile.model; assert.deepEqual(restored, source);
    const after = Buffer.from(JSON.stringify(changed)); writeFileSync(path, after);
    writeFileSync(statePath, JSON.stringify({ active: false }));
    writeFileSync(activation, JSON.stringify({ changedOnlyMobileModel: true,
      beforeHash: createHash("sha256").update(before).digest("hex"), afterHash: createHash("sha256").update(after).digest("hex"),
      validationType: "fixture-only generated native model intervention before actual owned spawn" }), { flag: "wx" });
  }
  return original.call(this, file, args, options);
};
syncBuiltinESMExports();
