import "../../scripts/artifacts/environment.mjs";
import childProcess from "node:child_process";
import { randomUUID } from "node:crypto";
import { realpathSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve, sep } from "node:path";

const root = realpathSync.native(process.env.MASKPILOT_SANDBOX_FIXTURE_ROOT ?? "");
const executable = realpathSync.native(process.env.MASKPILOT_CHROMIUM_PATH ?? "");
if (dirname(root).toLowerCase() !== realpathSync.native(tmpdir()).toLowerCase()
    || !basename(root).startsWith("maskpilot-native-safety-") || !executable.toLowerCase().endsWith("chrome.exe")) {
  throw new Error("Native sandbox control is not scoped.");
}
const original = childProcess.spawn;
childProcess.spawn = function (file, args, options) {
  if (resolve(String(file)).toLowerCase() !== executable.toLowerCase()) return original.call(this, file, args, options);
  const supplied = args.find(value => value.startsWith("--maskpilot-runtime-config="));
  if (!supplied || !realpathSync.native(supplied.slice("--maskpilot-runtime-config=".length)).toLowerCase().startsWith(root.toLowerCase() + sep)
      || !args.includes("--maskpilot-profile-id=profile-1")) throw new Error("Native sandbox intervention escaped its fixture.");
  const child = original.call(this, file, [...args, "--disable-features=NetworkServiceSandbox"], options);
  writeFileSync(join(root, "sandbox-control-activation.json"), JSON.stringify({
    validationType: "fixture-only deliberate native switch intervention", selectedExecutable: executable,
    pid: child.pid, appendedSwitch: "--disable-features=NetworkServiceSandbox", productionAdmissionBypassed: true
  }), { flag: "wx" });
  child.once("exit", (code, signal) => writeFileSync(join(root, `sandbox-control-exit-${randomUUID()}.json`),
    JSON.stringify({ pid: child.pid, code, signal }), { flag: "wx" }));
  return child;
};
syncBuiltinESMExports();
