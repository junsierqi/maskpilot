import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import test from "node:test";

for (const [mode, title] of [
  ["roundtrip", "Windows secret records use actual OS protection and survive authorized process restart"],
  ["migration", "explicit secret migration is compatible, nonmutating on reads and idempotent"],
  ["tamper", "secret record tampering and identity swaps fail closed without corrupt-data reset or secret errors"],
  ["provider-failure", "unavailable native protection preserves old bytes and permits recovery without plaintext fallback"]
]) test(title, { skip: process.platform !== "win32", timeout: 45000 }, async () => {
  const result = await promisify(execFile)(process.execPath, ["--import", "tsx", "tests/helpers/persistence-protection-controls.mjs", mode], { windowsHide: true, encoding: "utf8", timeout: 40000, maxBuffer: 1024 * 1024 });
  const receipt = JSON.parse(result.stdout.trim()); assert.equal(receipt.passed, true); assert.equal(receipt.mode, mode);
});
