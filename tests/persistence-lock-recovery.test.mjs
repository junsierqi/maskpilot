import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";

for (const [mode, name] of [
  ["owner-death", "Windows file store preserves active old/current owners and recovers after their actual termination"],
  ["fenced-publication", "Windows file store prevents a lost lock host from publishing over a new owner"],
  ["foreign-lock", "Windows file store preserves unrecognized lock contents and existing acknowledged data"]
]) test(name, { skip: process.platform !== "win32" }, async () => {
  const result = await promisify(execFile)(process.execPath, ["--import", "tsx", "tests/helpers/persistence-lock-controls.mjs", mode], {
    encoding: "utf8", windowsHide: true, timeout: 45000, maxBuffer: 1024 * 1024
  });
  const record = JSON.parse(result.stdout.trim());
  assert.equal(record.mode, mode); assert.equal(record.passed, true); assert.equal(record.forcedTerminationIsNegativeFaultOnly, true);
});
