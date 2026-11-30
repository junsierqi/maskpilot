import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, relative, resolve } from "node:path";
import { publishAcceptanceJson } from "../scripts/testing/archive-remote-network.mjs";

test("acceptance export resolves relative output from the repository even from another cwd", async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-evidence-relative-"));
  const moduleUrl = new URL("../scripts/testing/archive-remote-network.mjs", import.meta.url).href;
  const target = join(root, "attempt.json"), output = relative(process.cwd(), target);
  try {
    const script = `import { publishAcceptanceJson } from ${JSON.stringify(moduleUrl)};
      console.log(await publishAcceptanceJson(process.argv[1], { marker: 'relative-child' }, process.argv[2]));`;
    const run = () => spawnSync(process.execPath, ["--input-type=module", "-e", script, output, root], {
      cwd: root, encoding: "utf8", windowsHide: true, timeout: 10000
    });
    const first = run();
    assert.equal(first.status, 0, first.stdout + first.stderr);
    assert.equal(first.stdout.trim(), target);
    assert.deepEqual(JSON.parse(await readFile(target, "utf8")), { marker: "relative-child" });
    const repeated = run();
    assert.notEqual(repeated.status, 0);
    assert.match(repeated.stderr, /EEXIST/u);
    assert.deepEqual(JSON.parse(await readFile(target, "utf8")), { marker: "relative-child" });
  } finally { await rm(root, { recursive: true, force: true }); }
});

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
