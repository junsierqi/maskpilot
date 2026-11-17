import childProcess from "node:child_process";
import { WebSocket } from "undici";
import { randomUUID } from "node:crypto";
import { realpathSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { basename, join, resolve, sep, toNamespacedPath } from "node:path";

const root = realpathSync.native(process.env.MASKPILOT_EXIT_FIXTURE_ROOT ?? "");
const executable = resolve(process.env.MASKPILOT_CHROMIUM_PATH ?? "").toLowerCase();
if (!basename(root).startsWith("maskpilot-runtime-failure-") || !executable.endsWith("chrome.exe")) throw new Error("Runtime exit fixture is not scoped.");
const mode = () => {
  const value = JSON.parse(readFileSync(join(root, "runtime-exit-case.json"), "utf8")).mode;
  if (!["normal", "crash", "blocked-close", "recovered", "root-missing", "root-malformed", "root-version", "root-foreign-profile", "root-missing-profile", "root-fingerprint-type", "root-foreign-mobile"].includes(value)) throw new Error("Unknown runtime exit control.");
  return value;
};
const spawn = childProcess.spawn;
childProcess.spawn = function (file, args, options) {
  const owned = resolve(String(file)).toLowerCase() === executable;
  const launchedMode = owned ? mode() : undefined;
  const environmentProjection = owned ? {
    managerVariablesAbsent: !Object.keys(options.env ?? {}).some(key => key.toUpperCase().startsWith("MASKPILOT_")),
    loaderAndKeyLogAbsent: ["NODE_OPTIONS", "LD_PRELOAD", "DYLD_INSERT_LIBRARIES", "SSLKEYLOGFILE", "ELECTRON_RUN_AS_NODE"].every(key => options.env?.[key] === undefined)
  } : undefined;
  if (launchedMode?.startsWith("root-")) {
    let stage = "paths";
    try {
    const configuration = args.find(value => value.startsWith("--maskpilot-runtime-config="))?.slice("--maskpilot-runtime-config=".length);
    if (!configuration || !toNamespacedPath(realpathSync.native(configuration)).toLowerCase().startsWith(toNamespacedPath(root).toLowerCase() + sep)) throw new Error("Unscoped runtime root fault.");
    stage = "producer";
    const config = JSON.parse(readFileSync(configuration, "utf8"));
    if (config.schemaVersion !== 1 || !config.profileId || !config.fingerprint) throw new Error("Valid producer configuration was not established.");
    stage = "intervention";
    if (launchedMode === "root-missing") unlinkSync(configuration);
    else if (launchedMode === "root-malformed") writeFileSync(configuration, "{");
    else {
      if (launchedMode === "root-version") config.schemaVersion = 2;
      if (launchedMode === "root-foreign-profile") config.profileId += ":foreign";
      if (launchedMode === "root-missing-profile") delete config.profileId;
      if (launchedMode === "root-fingerprint-type") config.fingerprint = [];
      if (launchedMode === "root-foreign-mobile") {
        const fp = config.fingerprint;
        fp.mobile = { mode: "android", model: "Foreign mode", orientation: "portrait", maxTouchPoints: 5 };
        fp.display = { width: 390, height: 844, deviceScaleFactor: 2.625 };
        fp.clientHints = { ...fp.clientHints, platform: "Android", mobile: true };
        fp.hardware = { ...fp.hardware, platform: "Linux armv8l" };
        fp.userAgent = "Mozilla/5.0 (Linux; Android 14; K) Chrome/126.0.0.0 Mobile Safari/537.36";
      }
      writeFileSync(configuration, JSON.stringify(config));
    }
    writeFileSync(join(root, `configuration-fault-${launchedMode}.json`), JSON.stringify({ mode: launchedMode, actualProducerValid: true, interventionApplied: true }), { flag: "wx" });
    } catch (error) {
      writeFileSync(join(root, "configuration-activation-failure.json"), JSON.stringify({stage, code: typeof error.code === "string" ? error.code : "CONTROL_FAILED"}));
      throw new Error("Controlled native configuration fault was not established.");
    }
  }
  const child = spawn.call(this, file, args, options);
  if (owned) child.once("exit", (code, signal) => writeFileSync(join(root, `native-exit-${randomUUID()}.json`), JSON.stringify({
    validationType: "independent fixture observation of actual native child exit", mode: launchedMode,
    pid: child.pid, executable: String(file), code, signal, environmentProjection
  }), { flag: "wx" }));
  return child;
};
syncBuiltinESMExports();

const send = WebSocket.prototype.send;
WebSocket.prototype.send = function (data) {
  let message;
  try { message = JSON.parse(data); } catch { /* Preserve unrelated native data. */ }
  if (message?.method === "Browser.close" && mode() === "blocked-close") {
    writeFileSync(join(root, "close-transport-fault.json"), JSON.stringify({ mode: "blocked-close", actualMethod: message.method, sent: false }));
    throw new Error("Controlled browser close transport failure.");
  }
  return send.call(this, data);
};
