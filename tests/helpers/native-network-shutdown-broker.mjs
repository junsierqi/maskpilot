import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import { resolveEngineeringOutput } from "../../scripts/artifacts/paths.mjs";
const heartbeat = process.argv.find(value => value.startsWith("--heartbeat=")).slice("--heartbeat=".length);
const exitReceipt = resolveEngineeringOutput(heartbeat + ".worker-exit.json");
const child = spawn(process.execPath, [fileURLToPath(new URL("./native-network-shutdown-worker.mjs", import.meta.url)),
  "--type=utility", "--utility-sub-type=network.mojom.NetworkService", "--heartbeat=" + heartbeat], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
let stderr = "", stopRequested = false;
child.stderr.on("data", bytes => { stderr = (stderr + String(bytes)).slice(-16384); });
const closed = new Promise(resolve => child.once("close", (code, signal) => {
  writeFileSync(exitReceipt, JSON.stringify({ mainPid: process.pid, childPid: child.pid, code, signal, stopRequested, stderr }), { flag: "wx" });
  resolve();
}));
await once(child, "spawn");
console.log(JSON.stringify({ mainPid: process.pid, childPid: child.pid }));
await new Promise(done => process.stdin.once("data", done));
if (child.exitCode === null && child.signalCode === null) stopRequested = child.kill();
await closed;
process.stdin.destroy();
