import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { writeSync } from "node:fs";
import { mkdtemp, readFile, writeFile, open, rm, realpath, readdir, utimes, link } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, basename, join, resolve } from "node:path";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { createFileStorePersistenceRepository, createPersistenceRecord } from "../../src/persistence/index.ts";
import { withWindowsFileStoreLock } from "../../src/persistence/windows-host.ts";

const mode = process.argv[2];
const pause = milliseconds => new Promise(done => setTimeout(done, milliseconds));
const fixtureParent = await realpath(tmpdir());
if (mode === "hold-v1" || mode === "hold-current") {
  const root = await realpath(process.argv[3]);
  assert.equal(dirname(root), fixtureParent); assert.ok(basename(root).startsWith("maskpilot-lock-acceptance-"));
  const wait = () => { writeSync(1, "OWNED\n"); Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0); };
  if (mode === "hold-v1") { const handle = await open(join(root, "profiles.json.lock"), "wx", 0o600); wait(); await handle.close(); }
  else await createFileStorePersistenceRepository("profiles", root).mutate("seed", record => { wait(); return record; });
  process.exit(0);
}

const root = await mkdtemp(join(fixtureParent, "maskpilot-lock-acceptance-"));
const file = join(root, "profiles.json"), lock = file + ".lock";
const repository = createFileStorePersistenceRepository("profiles", root);
const record = value => createPersistenceRecord({ dataset: "profiles", id: "seed", data: { value } });
async function heldOwner(kind) {
  const child = spawn(process.execPath, ["--import", "tsx", resolve("tests/helpers/persistence-lock-controls.mjs"), kind, root], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "", stdout = ""; child.stderr.on("data", bytes => { stderr += bytes; });
  const exited = new Promise(done => child.once("exit", (code, signal) => done({ code, signal })));
  try {
    await new Promise((done, reject) => {
      const timer = setTimeout(() => reject(new Error("Controlled writer did not acquire its lock: " + stderr)), 15000);
      child.once("error", reject); void exited.then(outcome => { clearTimeout(timer); reject(new Error("Controlled writer exited before fault injection: " + JSON.stringify(outcome) + stderr)); });
      child.stdout.on("data", bytes => { stdout += bytes; if (stdout.includes("OWNED\n")) { clearTimeout(timer); done(); } });
    });
    return { child, exited };
  } catch (error) { child.kill(); await exited; throw error; }
}

try {
  await repository.put(record("original"));
  if (mode === "owner-death") {
    for (const kind of ["hold-v1", "hold-current"]) {
      const owner = await heldOwner(kind);
      try {
        if (kind === "hold-v1") await utimes(lock, new Date(0), new Date(0));
        const before = await readFile(file), start = Date.now();
        await assert.rejects(repository.put(record("must-not-overwrite-live-owner")), /Timed out waiting for the persistence write lock/u);
        assert.ok(Date.now() - start >= 4900); assert.equal(owner.child.exitCode, null); assert.deepEqual(await readFile(file), before);
      } finally { owner.child.kill(); await owner.exited; }
      await repository.put(record("recovered-" + kind));
      assert.equal((await repository.get("seed")).data.value, "recovered-" + kind);
      assert.deepEqual(await readdir(root), ["profiles.json"]);
    }
    await writeFile(lock, "", { flag: "wx" }); await repository.put(record("empty-orphan-recovered"));
    assert.equal((await repository.get("seed")).data.value, "empty-orphan-recovered");
  } else if (mode === "fenced-publication") {
    const temporary = file + "." + randomUUID() + ".tmp";
    await writeFile(temporary, "[]\n", { flag: "wx" });
    await assert.rejects(withWindowsFileStoreLock(file, async publish => {
      const script = "$ErrorActionPreference='Stop'; @(Get-CimInstance Win32_Process -Filter ('ParentProcessId='+$env:MASKPILOT_LOCK_FIXTURE_PID+\" AND Name='powershell.exe'\") | Where-Object {$_.CommandLine -match '\\s-EncodedCommand\\s+[A-Za-z0-9+/=]+\\s*$'} | Select-Object ProcessId,ParentProcessId,Name,CommandLine) | ConvertTo-Json -Compress";
      const result = await promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], { env: { ...process.env, MASKPILOT_LOCK_FIXTURE_PID: String(process.pid) }, encoding: "utf8", windowsHide: true, timeout: 10000 });
      const parsed = JSON.parse(result.stdout.trim()), rows = Array.isArray(parsed) ? parsed : [parsed];
      assert.equal(rows.length, 1); assert.equal(rows[0].ParentProcessId, process.pid); assert.equal(rows[0].Name.toLowerCase(), "powershell.exe");
      assert.match(rows[0].CommandLine, /\s-EncodedCommand\s+[A-Za-z0-9+/=]+\s*$/iu);
      process.kill(rows[0].ProcessId); await pause(100);
      await repository.put(record("new-owner"));
      await publish(temporary);
    }), /could not be confirmed|unavailable/u);
    assert.equal((await repository.get("seed")).data.value, "new-owner");
    await rm(temporary);
  } else if (mode === "foreign-lock") {
    const before = await readFile(file); await writeFile(lock, "foreign user file", { flag: "wx" });
    await assert.rejects(repository.put(record("rejected")), /unavailable/u);
    assert.equal(await readFile(lock, "utf8"), "foreign user file"); assert.deepEqual(await readFile(file), before); await rm(lock);
    await link(file, lock);
    await assert.rejects(repository.put(record("rejected-linked-lock")), /unavailable/u);
    assert.deepEqual(await readFile(file), before); assert.deepEqual(await readFile(lock), before); await rm(lock);
    await repository.put(record("after-foreign-lock")); assert.equal((await repository.get("seed")).data.value, "after-foreign-lock");
  } else throw new Error("Unknown controlled case.");
  console.log(JSON.stringify({ validationType: "fixture-only actual Windows file ownership and subprocess fault controls; not formal Desktop lifecycle", mode, passed: true, normalAssertionsUnchanged: true, forcedTerminationIsNegativeFaultOnly: true }));
} finally {
  const actual = await realpath(root); assert.equal(dirname(actual), fixtureParent); assert.ok(basename(actual).startsWith("maskpilot-lock-acceptance-"));
  await rm(actual, { recursive: true, force: true });
}
