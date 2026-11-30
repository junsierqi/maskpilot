import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createArtifactAttempt } from "../scripts/artifacts/paths.mjs";
import { readNativeHeartbeat } from "./helpers/native-heartbeat.mjs";

test("heartbeat observations require complete contiguous bounded records", () => {
  assert.equal(readNativeHeartbeat(""), undefined);
  assert.equal(readNativeHeartbeat("1"), undefined);
  assert.equal(readNativeHeartbeat("1\n2"), 1);
  assert.equal(readNativeHeartbeat("1\n2\n"), 2);
  for (const input of ["\n", "0\n", "1\n1\n", "1\n3\n", "1\nNaN\n", "1\n2.0\n", "1\n9007199254740992\n", "x".repeat(65537)])
    assert.throws(() => readNativeHeartbeat(input), /Owned heartbeat journal/);
});

async function withReader(context, share, operation) {
  const root = createArtifactAttempt("tests", "heartbeat-sharing"), heartbeat = path.join(root, "heartbeat");
  fs.writeFileSync(heartbeat, "");
  const script = "$ErrorActionPreference='Stop';$ProgressPreference='SilentlyContinue';$share=[IO.FileShare]([Enum]::Parse([IO.FileShare],$env:MP_HEARTBEAT_SHARE));$f=[IO.File]::Open($env:MP_HEARTBEAT_FILE,[IO.FileMode]::Open,[IO.FileAccess]::Read,$share);try{[Console]::Out.WriteLine('reader-ready');[Console]::Out.Flush();[void][Console]::In.ReadLine()}finally{$f.Dispose()}";
  const reader = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
    { env: { ...process.env, MP_HEARTBEAT_FILE: heartbeat, MP_HEARTBEAT_SHARE: share }, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  const readerClosed = once(reader, "close");
  context.after(async () => {
    if (reader.exitCode === null && reader.signalCode === null) reader.kill();
    await readerClosed;
  });
  let stderr = "";
  let originalError;
  reader.stderr.on("data", bytes => { stderr = (stderr + String(bytes)).slice(-8192); });
  try {
    await new Promise((resolve, reject) => {
      let output = "";
      const timeout = setTimeout(() => reject(new Error("Controlled reader readiness is unavailable.")), 5000);
      reader.once("error", error => { clearTimeout(timeout); reject(error); });
      reader.once("exit", () => { clearTimeout(timeout); reject(new Error("Controlled reader exited: " + stderr)); });
      reader.stdout.on("data", bytes => {
        output += bytes;
        if (output.includes("reader-ready")) { clearTimeout(timeout); resolve(); }
      });
    });
    await operation(heartbeat, root);
    assert.equal(reader.exitCode, null, "The controlled sharing handle must remain owned through observation.");
    assert.equal(reader.signalCode, null);
  } catch (error) {
    originalError = error;
    throw error;
  } finally {
    let releaseError;
    try {
      if (reader.exitCode === null && reader.signalCode === null) reader.stdin.end("release\n");
      await readerClosed;
      assert.equal(reader.exitCode, 0, stderr);
    } catch (error) { releaseError = error; }
    if (originalError || releaseError) {
      console.error(JSON.stringify({ retainedFixtureRoot: root, originalError: originalError?.message, cleanupError: releaseError?.message }));
      if (releaseError) throw new AggregateError([originalError, releaseError].filter(Boolean), "Heartbeat sharing observation or release failed.", { cause: originalError });
    } else fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
}

function worker(context, heartbeat) {
  const child = spawn(process.execPath, [fileURLToPath(new URL("./helpers/native-network-shutdown-worker.mjs", import.meta.url)), "--heartbeat=" + heartbeat],
    { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  const closed = once(child, "close");
  context.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill();
    await closed;
  });
  let stderr = "";
  child.stderr.on("data", bytes => { stderr = (stderr + String(bytes)).slice(-8192); });
  return { child, closed, stderr: () => stderr };
}

test("owned heartbeat advances under a reader that denies replacement but permits writes", { skip: process.platform !== "win32", timeout: 15000 }, async context => {
  await withReader(context, "ReadWrite", async (heartbeat, root) => {
    const pending = path.join(root, "pending"); fs.writeFileSync(pending, "blocked replacement");
    assert.throws(() => fs.renameSync(pending, heartbeat), error => ["EPERM", "EACCES"].includes(error.code));
    const owned = worker(context, heartbeat);
    try {
      const deadline = performance.now() + 1000;
      let observed;
      while (performance.now() < deadline) {
        observed = readNativeHeartbeat(fs.readFileSync(heartbeat, "utf8"));
        if (observed >= 3) break;
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      assert.ok(observed >= 3, "The actual worker must publish completed observations under the held reader.");
      assert.equal(owned.child.exitCode, null); assert.equal(owned.stderr(), "");
    } finally {
      if (owned.child.exitCode === null && owned.child.signalCode === null) owned.child.kill();
      await owned.closed;
    }
  });
});

test("owned heartbeat preserves a real write denial as a nonzero worker failure", { skip: process.platform !== "win32", timeout: 15000 }, async context => {
  await withReader(context, "Read", async heartbeat => {
    const owned = worker(context, heartbeat);
    try {
      const [code, signal] = await owned.closed;
      assert.equal(code, 1); assert.equal(signal, null); assert.match(owned.stderr(), /EACCES|EPERM|EBUSY/);
      assert.equal(fs.readFileSync(heartbeat, "utf8"), "");
    } finally {
      if (owned.child.exitCode === null && owned.child.signalCode === null) { owned.child.kill(); await owned.closed; }
    }
  });
});
