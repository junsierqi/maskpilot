import childProcess from "node:child_process";
import { realpathSync, readFileSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename, resolve, sep, toNamespacedPath } from "node:path";
import { fileURLToPath } from "node:url";

// An opt-in fixture intervention immediately before the unchanged actual spawn.
const root = realpathSync.native(process.env.MASKPILOT_PROXY_INPUT_FIXTURE_ROOT ?? "");
const executable = resolve(process.env.MASKPILOT_CHROMIUM_PATH ?? "").toLowerCase();
if (!basename(root).startsWith("maskpilot-proxy-protection-") || !executable.endsWith("chrome.exe")) throw new Error("Private-input fault fixture is not scoped.");
const spawn = childProcess.spawn;
childProcess.spawn = function (file, args, options) {
  let launchedMode;
  if (resolve(String(file)).toLowerCase() === executable) {
    let stage = "paths";
    try {
      const path = args.find(value => value.startsWith("--maskpilot-proxy-auth-config="))?.slice("--maskpilot-proxy-auth-config=".length);
      const configuration = args.find(value => value.startsWith("--maskpilot-runtime-config="))?.slice("--maskpilot-runtime-config=".length);
      const contained = value => value && toNamespacedPath(realpathSync.native(value)).toLowerCase().startsWith(toNamespacedPath(root).toLowerCase() + sep);
      stage = "authentication-path";
      if (!contained(path)) throw new Error("Unscoped private-input path.");
      stage = "configuration-path";
      if (!contained(configuration)) throw new Error("Unscoped configuration path.");
      stage = "case";
      const { mode } = JSON.parse(readFileSync(resolve(root, "private-input-case.json"), "utf8"));
      launchedMode = mode;
      stage = "transform";
      childProcess.execFileSync(process.execPath, ["--import", "tsx", fileURLToPath(new URL("./proxy-input-fault-transform.mjs", import.meta.url))], {
        input: JSON.stringify({ root, path, configuration, mode }), encoding: "utf8", windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"], timeout: 20000, maxBuffer: 64 * 1024
      });
    } catch (error) {
      writeFileSync(resolve(root, "private-input-activation-failure.json"), JSON.stringify({stage, code: typeof error.code === "string" ? error.code : "CONTROL_FAILED", syscall: error.syscall,
        privatePaths: args.filter(value => value.startsWith("--maskpilot-proxy-auth-config=") || value.startsWith("--maskpilot-runtime-config="))}));
      throw new Error("Controlled native private-input fault was not established.");
    }
  }
  const child = spawn.call(this, file, args, options);
  if (launchedMode) {
    let stderr = "";
    child.stderr?.on("data", data => { stderr = (stderr + data).slice(-16384); });
    child.once("exit", (code, signal) => writeFileSync(resolve(root, `native-input-exit-${launchedMode}.json`), JSON.stringify({
      validationType: "independent fixture observation of actual native exit", mode: launchedMode, pid: child.pid, code, signal, stderr
    }), { flag: "wx" }));
    child.once("error", error => writeFileSync(resolve(root, "private-input-spawn-failure.json"), JSON.stringify({ code: error.code }), { flag: "wx" }));
  }
  return child;
};
syncBuiltinESMExports();
