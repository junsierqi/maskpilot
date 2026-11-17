import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
const heartbeat = process.argv.find(value => value.startsWith("--heartbeat=")).slice("--heartbeat=".length);
const child = spawn(process.execPath, [fileURLToPath(new URL("./native-network-shutdown-worker.mjs", import.meta.url)),
  "--type=utility", "--utility-sub-type=network.mojom.NetworkService", "--heartbeat=" + heartbeat], { windowsHide: true, stdio: "ignore" });
await once(child, "spawn");
console.log(JSON.stringify({ mainPid: process.pid, childPid: child.pid }));
await new Promise(done => process.stdin.once("data", done));
if (child.exitCode === null && child.signalCode === null) { const exit = once(child, "exit"); child.kill(); await exit; }
process.stdin.destroy();
