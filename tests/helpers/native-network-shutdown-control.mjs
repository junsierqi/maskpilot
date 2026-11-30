import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { tsImport } from "tsx/esm/api";

let compiled, persistence;
const source = fileURLToPath(new URL("./native-network-shutdown-control.cs", import.meta.url));
const sha = bytes => createHash("sha256").update(bytes).digest("hex");

async function tool() {
  compiled ??= (async () => {
    assert.equal(process.platform, "win32", "The controlled thread pause requires actual Windows");
    persistence ??= tsImport("../../src/persistence/index.ts", import.meta.url);
    const root = await mkdtemp(join(tmpdir(), "maskpilot-network-shutdown-tool-"));
    await (await persistence).protectWindowsDirectory(root, "data", false);
    const executable = join(root, "network-shutdown-control.exe"), sourceSHA = sha(await readFile(source));
    const windowsRoot = process.env.SystemRoot ?? process.env.WINDIR;
    assert.ok(windowsRoot, "The Windows compiler dependency is unavailable");
    await promisify(execFile)(join(windowsRoot, "Microsoft.NET", "Framework64", "v4.0.30319", "csc.exe"),
      ["/nologo", "/platform:x64", "/r:System.Management.dll", `/out:${executable}`, source], { windowsHide: true, timeout: 20000, maxBuffer: 65536 });
    return { executable, sourceSHA, executableSHA: sha(await readFile(executable)) };
  })();
  const result = await compiled;
  assert.equal(sha(await readFile(source)), result.sourceSHA, "Controlled fixture source changed after compilation");
  assert.equal(sha(await readFile(result.executable)), result.executableSHA, "Controlled fixture executable changed");
  return result;
}

export async function prepareNetworkShutdownControl() { return tool(); }

/** Fixture-only intervention: never changes product shutdown timers or kill methods. */
export async function createNetworkShutdownPause({ mainPid, networkPid, executablePath, profileId, root, holdMs = 6000 }) {
  const build = await tool();
  const child = spawn(build.executable, [String(mainPid), String(networkPid), executablePath, profileId, root, String(holdMs)],
    { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  child.stderr.resume();
  const events = [];
  let text = "", activate, invalid;
  const activation = new Promise(resolve => { activate = resolve; });
  child.stdout.on("data", bytes => {
    text += String(bytes);
    if (text.length > 65536) { invalid = true; return; }
    let at;
    while ((at = text.indexOf("\n")) >= 0) {
      const line = text.slice(0, at).trim(); text = text.slice(at + 1);
      if (!line) continue;
      try { const event = JSON.parse(line); events.push(event); if (event.phase === "paused") activate(event); }
      catch { invalid = true; }
    }
  });
  const completed = new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("close", (code, signal) => resolve({ code, signal, events, invalid: invalid ?? false }));
  });
  const activated = Promise.race([activation, completed.then(result => {
    throw Object.assign(new Error("The exact owned Network Service pause did not activate: " + JSON.stringify(result)), { result });
  })]);
  // Callers may inspect completion after failed setup; activation still rejects when awaited.
  activated.catch(() => {});
  return { activated, completed, build };
}
