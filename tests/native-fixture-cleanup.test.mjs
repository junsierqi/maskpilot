import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { cleanupNativeFixture } from "./helpers/native-fixture-cleanup.mjs";

test("native fixture cleanup attempts every release, retains uncertain data and preserves the original failure", async () => {
  const prefix = "maskpilot-cleanup-fixture-", root = await mkdtemp(join(tmpdir(), prefix));
  const file = join(root, "browser-data"), failure = new Error("Original assertion"), releaseError = new Error("Stop unavailable");
  await writeFile(file, "preserved"); const observed = [];
  try {
    await assert.rejects(cleanupNativeFixture({ root, prefix, failure, operations: [
      () => { observed.push("stop"); throw releaseError; }, () => { observed.push("sidecar"); }, () => { observed.push("server"); }
    ] }), error => error instanceof AggregateError && error.errors[0] === failure && error.errors[1] === releaseError);
    assert.deepEqual(observed, ["stop", "sidecar", "server"]); assert.equal(await readFile(file, "utf8"), "preserved");
    await cleanupNativeFixture({ root, prefix, operations: [], retainReason: "parser-acceptance-unconfirmed" });
    assert.equal(await readFile(file, "utf8"), "preserved");
    await assert.rejects(cleanupNativeFixture({ root, prefix: "maskpilot-other-fixture-", operations: [] }));
    assert.equal(await readFile(file, "utf8"), "preserved");
    await cleanupNativeFixture({ root, prefix, operations: [() => { observed.push("confirmed"); }] });
    await assert.rejects(readFile(file), error => error.code === "ENOENT");
  } finally { await rm(root, { recursive: true, force: true }); }
});
