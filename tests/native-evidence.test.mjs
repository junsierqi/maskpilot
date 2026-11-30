import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, truncate, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, join, relative, resolve } from "node:path";
import test from "node:test";
import { snapshotNativeEvidence } from "../scripts/testing/native-evidence.mjs";

async function fixture(t) {
  const parent = resolve(artifactDirectory("tests"), "native-evidence-fixtures"); await mkdir(parent, { recursive: true });
  const root = await mkdtemp(join(parent, "owned-"));
  t.after(async () => { assert.equal(dirname(root), parent); await rm(root, { recursive: true, force: true }); });
  await mkdir(join(root, "attempts"));
  return root;
}

test("native snapshot resolves a repository-relative destination from another cwd", async t => {
  const root = await fixture(t), target = join(root, "attempts/relative");
  await writeFile(join(root, "product-relative.json"), "original observation");
  const moduleUrl = new URL("../scripts/testing/native-evidence.mjs", import.meta.url).href;
  const script = `import { snapshotNativeEvidence } from ${JSON.stringify(moduleUrl)};
    console.log(JSON.stringify(await snapshotNativeEvidence(process.argv[1], process.argv[2])));`;
  const run = () => spawnSync(process.execPath, ["--input-type=module", "-e", script, relative(process.cwd(), target), root], {
    cwd: root, encoding: "utf8", windowsHide: true, timeout: 10000
  });
  const result = run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(JSON.parse(result.stdout).directory, target);
  assert.equal(await readFile(join(target, "files/product-relative.json"), "utf8"), "original observation");
  const repeated = run();
  assert.notEqual(repeated.status, 0);
  assert.match(repeated.stderr, /EEXIST/u);
});

test("native evidence snapshots preserve overwritten bytes and hashes without touching unrelated files", async t => {
  const root = await fixture(t), path = join(root, "product-graphics-observations.json");
  await writeFile(path, "first native attempt");
  await writeFile(join(root, "unrelated.json"), "unrelated");
  await writeFile(join(root, "mp-078-native.exe"), "not a data artifact");
  const nested = join(root, "mp-078-do-not-track"); await mkdir(nested);
  await writeFile(join(nested, "parser-1.json"), "first parser attempt");
  await writeFile(join(root, "catalog-native-1.json"), "catalog observation");
  await writeFile(join(root, "network-flush-1.json"), "flush observation");
  await mkdir(join(root, "capacity-observations"));
  await writeFile(join(root, "capacity-observations/phase-1.json"), "capacity observation");
  const first = await snapshotNativeEvidence(join(root, "attempts/before"), root);
  assert.equal(first.files, 5);
  await writeFile(path, "second native attempt");
  const second = await snapshotNativeEvidence(join(root, "attempts/after"), root);
  assert.equal(second.files, 5);
  for (const [name, expected] of [["catalog-native-1.json", "catalog observation"], ["network-flush-1.json", "flush observation"], ["capacity-observations/phase-1.json", "capacity observation"]]) assert.equal(await readFile(join(first.directory, "files", name), "utf8"), expected);
  assert.equal(await readFile(join(first.directory, "files/product-graphics-observations.json"), "utf8"), "first native attempt");
  assert.equal(await readFile(join(second.directory, "files/product-graphics-observations.json"), "utf8"), "second native attempt");
  const manifest = JSON.parse(await readFile(join(first.directory, "snapshot.json"), "utf8"));
  const record = manifest.files.find(row => row.path === "product-graphics-observations.json");
  assert.equal(record.sha256, createHash("sha256").update("first native attempt").digest("hex"));
  assert.equal(await readFile(join(root, "unrelated.json"), "utf8"), "unrelated");
  await assert.rejects(snapshotNativeEvidence(first.directory, root), { code: "EEXIST" });
});

test("native evidence snapshots reject output overlap, linked artifacts and escaped parents", async t => {
  const root = await fixture(t), nested = join(root, "mp-078-do-not-track"); await mkdir(nested);
  await assert.rejects(snapshotNativeEvidence(join(nested, "snapshot"), root), /separate owned/);
  const external = join(dirname(root), "external-" + root.split(/[\\/]/u).at(-1)); await mkdir(external);
  t.after(async () => { assert.equal(dirname(resolve(external)), resolve(artifactDirectory("tests"), "native-evidence-fixtures")); await rm(external, { recursive: true, force: true }); });
  await symlink(external, join(root, "attempts/alias"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(snapshotNativeEvidence(join(root, "attempts/alias/snapshot"), root), /separate owned/);
  await assert.rejects(snapshotNativeEvidence(join(external, "snapshot"), root), /separate owned/);
  await writeFile(join(external, "source.json"), "outside");
  if (process.platform !== "win32") {
    await symlink(join(external, "source.json"), join(root, "product-linked.json"));
    await assert.rejects(snapshotNativeEvidence(join(root, "attempts/linked"), root), /linked artifact/);
  }
  await mkdir(join(external, "android-native-parser"));
  await writeFile(join(external, "android-native-parser/outside.json"), "outside parser artifact");
  await symlink(external, join(root, "mp-078-fingerprint"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(snapshotNativeEvidence(join(root, "attempts/linked-parent"), root), /linked evidence directory/);
  await rm(join(root, "mp-078-fingerprint"));
  await symlink(external, join(root, "mp-078-media-metadata"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(snapshotNativeEvidence(join(root, "attempts/linked-directory"), root), /regular directory/);
});

test("native evidence refuses oversized artifacts before copying or replacing outputs", async t => {
  const root = await fixture(t), path = join(root, "product-large.json");
  await writeFile(path, ""); await truncate(path, 64 * 1024 * 1024 + 1);
  await assert.rejects(snapshotNativeEvidence(join(root, "attempts/oversized"), root), /byte bounds/);
  await assert.rejects(readFile(join(root, "attempts/oversized/snapshot.json")), { code: "ENOENT" });
});
