import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { spawn } from "node:child_process";
import test from "node:test";
import { waitForLocalApiConnection } from "../apps/desktop/src/sidecar-startup.js";

const connection = { url: "http://127.0.0.1:12345", token: "fixture-token" };
const marker = `MASKPILOT_LOCAL_API ${JSON.stringify(connection)}\r\n`;
function child() {
  return Object.assign(new EventEmitter(), { stdout: new PassThrough(), exitCode: null, signalCode: null });
}
function clean(value) {
  for (const event of ["exit", "error"]) assert.equal(value.listenerCount(event), 0, event);
  for (const event of ["data", "end", "error"]) assert.equal(value.stdout.listenerCount(event), 0, event);
}

test("startup observer waits for complete fragmented readiness and removes all listeners", async () => {
  const value = child(); let settled = false;
  const observed = waitForLocalApiConnection(value).then(result => { settled = true; return result; });
  value.stdout.write("unrelated startup log\n" + marker.slice(0, -2));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(settled, false, "partial marker must not be parsed");
  value.stdout.write("\r\n");
  assert.deepEqual(await observed, connection); clean(value);
});

test("startup observer rejects unavailable, invalid and oversized dependencies without killing the child", async () => {
  for (const failure of ["exit", "error", "end", "invalid", "remote", "token", "oversized", "already-exited"]) {
    const value = child();
    value.kill = () => assert.fail("observer cannot own process termination");
    if (failure === "already-exited") value.exitCode = 1;
    const observed = waitForLocalApiConnection(value, { maxOutputBytes: 200 });
    if (failure === "exit") value.emit("exit", 1);
    if (failure === "error") value.emit("error", new Error("private executable path"));
    if (failure === "end") value.stdout.end();
    if (failure === "invalid") value.stdout.write("MASKPILOT_LOCAL_API {\n");
    if (failure === "remote") value.stdout.write(marker.replace("127.0.0.1", "example.test"));
    if (failure === "token") value.stdout.write(marker.replace("fixture-token", ""));
    if (failure === "oversized") value.stdout.write("x".repeat(201));
    await assert.rejects(observed, error => !error.message.includes("private executable path"), failure);
    clean(value);
  }
  for (const options of [{ timeoutMs: 0 }, { timeoutMs: NaN }, { maxOutputBytes: 0 }]) {
    await assert.rejects(waitForLocalApiConnection(child(), options), /limits/);
  }
});

test("startup deadline is bounded and remains observation only", async () => {
  const value = child();
  value.kill = () => assert.fail("deadline cleanup belongs to Desktop");
  await assert.rejects(waitForLocalApiConnection(value, { timeoutMs: 30 }), /timed out/);
  clean(value);
});

test("actual child startup output supports split marker writes and spawn failure", async () => {
  const value = spawn(process.execPath, ["-e", `process.stdout.write(${JSON.stringify(marker.slice(0, 35))});setTimeout(()=>process.stdout.write(${JSON.stringify(marker.slice(35))}),30)`], { windowsHide: true });
  const exited = new Promise(resolve => value.once("exit", resolve));
  assert.deepEqual(await waitForLocalApiConnection(value), connection);
  await exited;
  const missing = spawn("maskpilot-nonexistent-node-executable-for-startup-test", [], { windowsHide: true });
  await assert.rejects(waitForLocalApiConnection(missing), /could not start/);
});
