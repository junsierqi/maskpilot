import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { register } from "tsx/esm/api";
register();
const { withChromiumConfigurationDirectory: scope, acquireChromiumConfigurationDirectory: acquire } = await import("../src/runtime-adapter/chromium-configuration-directory.ts");

test("managed configuration creation and exit removal cannot change a pinned maintenance inventory", async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-configuration-scope-"));
  try {
    await writeFile(join(root, "existing.json"), "owned");
    let entered, resume;
    const ready = new Promise(done => { entered = done; }), hold = new Promise(done => { resume = done; });
    const first = scope(root, async () => {
      const before = await readdir(root); entered(); await hold;
      assert.deepEqual(await readdir(root), before, "Directory membership must remain stable during native maintenance");
      await writeFile(join(root, "created.json"), "owned");
    });
    await ready;
    let removed = false;
    const second = scope(join(root, "."), async () => { await rm(join(root, "existing.json")); removed = true; });
    await new Promise(done => setImmediate(done)); assert.equal(removed, false);
    resume(); await Promise.all([first, second]); assert.deepEqual(await readdir(root), ["created.json"]);
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("failed maintenance preserves its error and releases only its own directory scope", async () => {
  let enter, release;
  const ready = new Promise(done => { enter = done; }), hold = new Promise(done => { release = done; });
  const original = new Error("owned protection rejected");
  const failure = scope("runtime/configuration-owner-a", async () => { enter(); await hold; throw original; });
  const asserted = assert.rejects(failure, error => error === original);
  await ready;
  assert.equal(await scope("runtime/configuration-owner-b", async () => "independent"), "independent");
  let successor = false;
  const next = scope("runtime/configuration-owner-a", async () => { successor = true; });
  await new Promise(done => setImmediate(done)); assert.equal(successor, false);
  release(); await asserted; await next; assert.equal(successor, true);
});
test("configuration consumption retains its scope until acknowledgement and duplicate release cannot unlock a successor", async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-configuration-consumer-"));
  let release;
  try {
    release = await acquire(root);
    await writeFile(join(root, "native.json"), "owned input");
    let maintenanceEntered = false, finishMaintenance;
    const held = new Promise(done => { finishMaintenance = done; });
    const maintenance = scope(root, async () => { maintenanceEntered = true; await held; });
    assert.equal(await readFile(join(root, "native.json"), "utf8"), "owned input");
    await new Promise(done => setImmediate(done)); assert.equal(maintenanceEntered, false);
    release(); await new Promise(done => setImmediate(done)); assert.equal(maintenanceEntered, true);
    release(); let successor = false;
    const next = scope(root, async () => { successor = true; });
    await new Promise(done => setImmediate(done)); assert.equal(successor, false);
    finishMaintenance(); await maintenance; await next; assert.equal(successor, true);
  } finally { release?.(); await rm(root, { recursive: true, force: true }); }
});
