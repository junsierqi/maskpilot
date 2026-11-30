import { artifactDirectory } from "../artifacts/paths.mjs";
import "../artifacts/environment.mjs";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { startLocalApi } from "../../tests/helpers/local-api-process.mjs";

assert.equal(process.platform, "win32");
const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
await mkdir(join(artifactDirectory("tests")), { recursive: true });
const root = await mkdtemp(join(artifactDirectory("tests"), "desktop-startup-failure-"));
const appData = join(root, "app-data");
const seed = await startLocalApi(appData);
await seed.stop();
const profilePath = join(appData, "persistence", "profiles.json");
const corrupt = "controlled invalid Profile store for startup failure acceptance";
await writeFile(profilePath, corrupt);
const readyFile = join(root, "ready.json"), phaseFile = join(root, "phase.json");
const env = { ...process.env, MASKPILOT_APP_DATA: appData, MASKPILOT_ELECTRON_USER_DATA: join(root, "electron-data"),
  MASKPILOT_DESKTOP_READY_FILE: readyFile, MASKPILOT_DESKTOP_PHASE_FILE: phaseFile, MASKPILOT_LOCAL_API_PORT: "0" };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", "start-maskpilot.bat"], {
  cwd: repoRoot, env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"]
});
let output = "";
child.stdout.on("data", chunk => { output += chunk; });
child.stderr.on("data", chunk => { output += chunk; });
// Satisfy the launcher's intentional failure pause without changing the launch path.
child.stdin.on("error", () => {});
child.stdin.end("\r\n");
let timer;
try {
  const code = await Promise.race([
    new Promise((complete, reject) => { child.once("exit", complete); child.once("error", reject); }),
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Root BAT failure did not finish within 60 seconds.")), 60000); })
  ]);
  await writeFile(join(root, "launcher.log"), output);
  const phase = JSON.parse(await readFile(phaseFile, "utf8"));
  assert.equal(code, 1, output);
  assert.equal(phase.phase, "startup-failed");
  await assert.rejects(readFile(readyFile), { code: "ENOENT" });
  assert.equal(output.includes("MASKPILOT_DESKTOP_READY"), false);
  assert.equal(await readFile(profilePath, "utf8"), corrupt);
  const evidence = { validationType: "real product-path", entry: "root start-maskpilot.bat -> default Electron -> actual unavailable Profile store",
    exitCode: code, phase: phase.phase, noReadyMarker: true, storedBytesUnchanged: true, forcedCleanupUsed: false };
  await writeFile(join(root, "evidence.json"), JSON.stringify(evidence, null, 2));
  console.log(JSON.stringify({ ...evidence, artifacts: root }));
} finally {
  clearTimeout(timer);
  if (child.exitCode === null) {
    // Failed-run cleanup is never evidence for graceful or user-initiated shutdown.
    const cleanup = spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], { windowsHide: true, stdio: "ignore" });
    await new Promise(resolve => { cleanup.once("exit", resolve); cleanup.once("error", resolve); });
  }
}
