import "../../scripts/artifacts/environment.mjs";
import childProcess from "node:child_process";
import { randomUUID } from "node:crypto";
import { realpathSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, resolve } from "node:path";

// Passive fixture diagnostics: preserve spawn arguments, environment and kill methods.
const executable = resolve(process.env.MASKPILOT_CHROMIUM_PATH ?? "").toLowerCase();
const temporary = realpathSync.native(tmpdir()).toLowerCase();
function ordinaryPath(value) {
  if (value.startsWith("\\\\?\\UNC\\")) return "\\\\" + value.slice(8);
  return value.startsWith("\\\\?\\") ? value.slice(4) : value;
}
const prefixes = ["maskpilot-native-observations-", "maskpilot-permissions-product-",
  "maskpilot-permission-startup-", "maskpilot-permission-rejection-", "maskpilot-permission-state-", "maskpilot-port-product-", "maskpilot-speech-parser-", "maskpilot-cookie-health-"];
const original = childProcess.spawn;
childProcess.spawn = function (file, args, options) {
  let root;
  if (resolve(String(file)).toLowerCase() === executable && executable.endsWith("chrome.exe")) {
    const directory = args?.find(value => typeof value === "string" && value.startsWith("--user-data-dir="));
    if (directory) {
      let candidate = realpathSync.native(ordinaryPath(directory.slice("--user-data-dir=".length)));
      for (let depth = 0; depth < 6 && dirname(candidate) !== candidate; depth++, candidate = dirname(candidate)) {
        if (dirname(candidate).toLowerCase() === temporary && prefixes.some(prefix => basename(candidate).startsWith(prefix))) {
          const actual = realpathSync.native(candidate);
          if (ordinaryPath(actual).toLowerCase() === ordinaryPath(candidate).toLowerCase()) root = actual;
          break;
        }
      }
    }
  }
  const child = original.call(this, file, args, options);
  if (root) {
    const id = randomUUID();
    let stderr = "";
    const errors = [];
    child.stderr?.on("data", chunk => { stderr = (stderr + String(chunk)).slice(-16384); });
    child.on("error", error => { if (errors.length < 8) errors.push(typeof error.code === "string" ? error.code : "UNKNOWN"); });
    child.once("close", (code, signal) => writeFileSync(resolve(root, `native-exit-observation-${id}.json`), JSON.stringify({
      validationType: "passive fixture observation of actual native process",
      pid: child.pid, executable: String(file), code, signal, errors, stderr,
      argumentsOrEnvironmentModified: false, killMethodModified: false
    }), { flag: "wx" }));
  }
  return child;
};
syncBuiltinESMExports();
