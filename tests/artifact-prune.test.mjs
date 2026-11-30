import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import test from "node:test";
import { createArtifactAttempt } from "../scripts/artifacts/paths.mjs";
import { protectedArtifactInputs, retireArtifacts, validateArtifactRetirement } from "../scripts/artifacts/prune.mjs";

function fixture() {
  const root = createArtifactAttempt("tests", "artifact-prune"), repository = path.join(root, "project \u7a7a\u95f4");
  for (const directory of ["config/chromium", "artifacts/builds/current", "artifacts/packages/current", "artifacts/archive/old", "artifacts/tests/old", "artifacts/scratch/old"])
    fs.mkdirSync(path.join(repository, directory), { recursive: true });
  fs.writeFileSync(path.join(repository, "config/chromium/chromium-paths.local.json"), JSON.stringify({ buildDir: "artifacts/builds/current", distDir: "artifacts/packages/current" }));
  return { root, repository, options: { repository }, cleanup: () => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) };
}

test("retirement refuses outside,root,current inputs,overlap and linked ancestor without mutation", () => {
  const f = fixture();
  try {
    const sentinel = path.join(f.root, "outside"); fs.mkdirSync(sentinel); fs.writeFileSync(path.join(sentinel, "retained"), "outside");
    const compiler = path.join(f.repository, "artifacts/builds/unconfigured-compiler");
    fs.mkdirSync(compiler); fs.writeFileSync(path.join(compiler, "retained.obj"), "compiler output");
    for (const targets of [[sentinel], ["artifacts"], ["artifacts/builds"], ["artifacts/packages"], ["artifacts/builds/current"], [compiler], ["artifacts/packages/current"], ["artifacts/builds/persistence"], ["artifacts/archive", "artifacts/archive/old"], ["artifacts/tests/old", "artifacts/tests/old"], ["artifacts/tests/../archive"]])
      assert.throws(() => validateArtifactRetirement(targets, f.options));
    assert.equal(fs.readFileSync(path.join(compiler, "retained.obj"), "utf8"), "compiler output");
    const link = path.join(f.repository, "artifacts/tests/alias"); fs.symlinkSync(sentinel, link, process.platform === "win32" ? "junction" : "dir");
    assert.throws(() => validateArtifactRetirement([link], f.options), /symbolic link|junction|escapes/);
    assert.equal(fs.readFileSync(path.join(sentinel, "retained"), "utf8"), "outside");
    assert.ok(fs.existsSync(path.join(f.repository, "artifacts/archive/old")));
  } finally { f.cleanup(); }
});

test("retirement protects explicit per-kernel local configuration and fails closed without config", () => {
  const f = fixture();
  try {
    const file = path.join(f.repository, "artifacts/builds/chromium-paths-122.local.json");
    fs.writeFileSync(file, JSON.stringify({ buildDir: "artifacts/builds/122", distDir: "artifacts/packages/122" }));
    assert.ok(protectedArtifactInputs(f.repository).includes(file));
    for (const target of [file, "artifacts/builds/122", "artifacts/packages/122"])
      assert.throws(() => validateArtifactRetirement([target], f.options), /current configured/);
    fs.unlinkSync(file); fs.unlinkSync(path.join(f.repository, "config/chromium/chromium-paths.local.json"));
    assert.throws(() => validateArtifactRetirement(["artifacts/archive"], f.options), /existing current local build configuration/);
  } finally { f.cleanup(); }
});

test("actual Windows retirement removes owned history without following a child junction", { skip: process.platform !== "win32", timeout: 30000 }, async () => {
  const f = fixture();
  try {
    const outside = path.join(f.root, "retained"); fs.mkdirSync(outside); fs.writeFileSync(path.join(outside, "sentinel"), "unchanged");
    const history = path.join(f.repository, "artifacts/archive/old"); fs.writeFileSync(path.join(history, "old.json"), "historical");
    fs.symlinkSync(outside, path.join(history, "child-junction"), "junction");
    const receipts = await retireArtifacts(["artifacts/archive/old", "artifacts/scratch/old"], f.options);
    assert.equal(receipts.length, 2); assert.ok(receipts.every(row => row.removed));
    assert.equal(fs.existsSync(history), false); assert.equal(fs.readFileSync(path.join(outside, "sentinel"), "utf8"), "unchanged");
    assert.ok(fs.existsSync(path.join(f.repository, "artifacts/builds/current")));
    assert.equal((await retireArtifacts(["artifacts/archive/old"], f.options))[0].alreadyAbsent, true);
  } finally { f.cleanup(); }
});

test("retirement refuses a live owned-target process and keeps original files", { skip: process.platform !== "win32", timeout: 30000 }, async () => {
  const f = fixture(), target = path.join(f.repository, "artifacts/tests/old");
  const child = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)", path.join(target, "live-descendant")], { windowsHide: true, stdio: "ignore" });
  const exited = once(child, "exit");
  try {
    await once(child, "spawn");
    await assert.rejects(retireArtifacts([target], f.options), /live-process ownership/);
    assert.equal(fs.existsSync(target), true);
  } finally { child.kill(); await exited; f.cleanup(); }
});

test("retirement distinguishes an inactive root from a live sibling with the same prefix", { skip: process.platform !== "win32", timeout: 30000 }, async () => {
  const f = fixture(), target = path.join(f.repository, "artifacts/tests/old"), sibling = target + "-current";
  fs.mkdirSync(sibling); fs.writeFileSync(path.join(sibling, "retained"), "live sibling");
  const child = spawn(process.execPath, ["-e", "setInterval(()=>{},1000)", sibling], { windowsHide: true, stdio: "ignore" });
  const exited = once(child, "exit");
  try {
    await once(child, "spawn");
    assert.equal((await retireArtifacts([target], f.options))[0].removed, true);
    assert.equal(child.exitCode, null);
    assert.equal(fs.readFileSync(path.join(sibling, "retained"), "utf8"), "live sibling");
    await assert.rejects(retireArtifacts([sibling], f.options), /live-process ownership/);
  } finally { child.kill(); await exited; f.cleanup(); }
});
