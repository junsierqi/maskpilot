import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { publishAcceptanceJson } from "../scripts/testing/archive-remote-network.mjs";

test("exclusive acceptance export preserves original bytes and rejects an escaped destination", async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-evidence-export-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir()));
  assert.ok(basename(root).startsWith("maskpilot-evidence-export-"));
  try {
    const path = join(root, "attempt-1.json");
    await publishAcceptanceJson(path, { attempt: 1, outcome: "retained-failure" }, root);
    const original = await readFile(path);
    await assert.rejects(publishAcceptanceJson(path, { attempt: 2, outcome: "later-pass" }, root), { code: "EEXIST" });
    assert.deepEqual(await readFile(path), original);
    await assert.rejects(publishAcceptanceJson(join(root, "../escape.json"), {}, root), /inside runtime/u);
    await assert.rejects(publishAcceptanceJson("", {}, root), /Explicit attempt-specific/u);
    assert.deepEqual(await readFile(path), original);
  } finally { await rm(root, { recursive: true, force: true }); }
});
