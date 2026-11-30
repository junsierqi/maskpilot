import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import test from "node:test";

test("patch verification simulates ordered worktree queues without changing user files or index", { skip: process.platform !== "win32", timeout: 60000 }, async () => {
  const parent = resolve(artifactDirectory("tests"));
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(join(parent, "patch-verification-"));
  assert.equal(dirname(root), parent);
  assert.ok(basename(root).startsWith("patch-verification-"));
  const source = join(root, "source"), patches = join(root, "patches"), temporary = join(root, "temporary");
  await Promise.all([source, patches, temporary].map(path => mkdir(path)));
  const config = join(root, "config.json");
  const callerIndex = join(root, "caller-index");
  const git = (...args) => {
    const result = spawnSync("git", args, { cwd: source, encoding: "utf8", windowsHide: true });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  const verify = (...args) => spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "scripts/chromium/verify-patches.ps1",
    "-ConfigPath", relative(process.cwd(), config), "-PatchDir", relative(process.cwd(), patches), ...args], {
    encoding: "utf8", windowsHide: true, timeout: 15000,
    env: { ...process.env, TEMP: temporary, TMP: temporary, GIT_INDEX_FILE: callerIndex }
  });
  const snapshot = async () => {
    const result = { index: (await readFile(join(source, ".git", "index"))).toString("base64"),
      callerIndex: (await readFile(callerIndex)).toString("base64"), files: {} };
    for (const name of await readdir(source)) if (name !== ".git") result.files[name] = (await readFile(join(source, name))).toString("base64");
    return result;
  };
  const unchanged = async before => {
    assert.deepEqual(await snapshot(), before, "Verification must preserve the real index and every worktree file");
    assert.deepEqual(await readdir(temporary), [], "Temporary indexes and locks must be removed");
  };
  try {
    git("init", "--quiet");
    git("config", "user.email", "fixture@example.invalid"); git("config", "user.name", "MaskPilot fixture");
    git("config", "core.autocrlf", "false");
    await writeFile(join(source, ".gitignore"), "ignored file.txt\n");
    await writeFile(join(source, "shared file.txt"), "before\n");
    await writeFile(join(source, "removed file.txt"), "remove this\n");
    await writeFile(join(source, "rename from.txt"), "rename content\n");
    git("add", "."); git("commit", "--quiet", "-m", "baseline");
    const baseline = git("rev-parse", "HEAD").trim();
    await writeFile(join(source, "shared file.txt"), "first\n");
    await writeFile(join(source, "added file.txt"), "first added\n");
    await rm(join(source, "removed file.txt"));
    await rename(join(source, "rename from.txt"), join(source, "rename to.txt"));
    git("add", "-A");
    await writeFile(join(patches, "one.patch"), git("diff", "--cached", "--binary"));
    git("commit", "--quiet", "-m", "first");
    await writeFile(join(source, "shared file.txt"), "second\n");
    await writeFile(join(source, "added file.txt"), "second added\n");
    await writeFile(join(source, "ignored file.txt"), "native ignored addition\n");
    git("add", "-A"); git("add", "-f", "ignored file.txt");
    await writeFile(join(patches, "two.patch"), git("diff", "--cached", "--binary"));
    git("commit", "--quiet", "-m", "second");
    git("reset", "--hard", baseline);
    await writeFile(join(source, "user index.txt"), "unrelated staged data\n"); git("add", "user index.txt");
    await writeFile(join(source, "untracked.txt"), "unrelated untracked data\n");
    await writeFile(join(config), JSON.stringify({ sourceDir: source, patchDir: relative(process.cwd(), patches) }));
    await writeFile(join(patches, "series"), "one.patch\ntwo.patch\n");
    await writeFile(callerIndex, await readFile(join(source, ".git", "index")));
    let before = await snapshot();
    const selected = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "scripts/chromium/verify-patches.ps1",
      "-ConfigPath", relative(process.cwd(), config), "-Reverse"], {
      encoding: "utf8", windowsHide: true, timeout: 15000,
      env: { ...process.env, TEMP: temporary, TMP: temporary, GIT_INDEX_FILE: callerIndex }
    });
    assert.equal(selected.status, 0, selected.stdout + selected.stderr);
    await unchanged(before);
    for (const args of [[], ["-Reverse"], ["-Worktree"]]) {
      const result = verify(...args);
      assert.equal(result.status, 0, result.stdout + result.stderr);
      await unchanged(before);
    }
    git("apply", join(patches, "one.patch")); git("apply", join(patches, "two.patch"));
    before = await snapshot();
    const reverse = verify("-Worktree", "-Reverse");
    assert.equal(reverse.status, 0, reverse.stdout + reverse.stderr);
    await unchanged(before);
    await writeFile(join(source, "shared file.txt"), "conflicting local edit\n");
    before = await snapshot();
    const conflict = verify("-Worktree", "-Reverse");
    assert.notEqual(conflict.status, 0);
    assert.match(conflict.stdout + conflict.stderr, /two\.patch/);
    await unchanged(before);
    await writeFile(join(patches, "series"), "missing.patch\n");
    const missing = verify("-Worktree");
    assert.notEqual(missing.status, 0);
    assert.match(missing.stdout + missing.stderr, /missing\.patch/);
    await unchanged(before);
    await writeFile(join(patches, "invalid.patch"), "invalid patch content\n");
    await writeFile(join(patches, "series"), "invalid.patch\n");
    const invalid = verify("-Worktree");
    assert.notEqual(invalid.status, 0);
    await unchanged(before);
    for (const contents of ["trailing source whitespace   \n", "native content\n\n"]) {
      await writeFile(join(source, "whitespace.txt"), contents);
      git("add", "-N", "whitespace.txt");
      await writeFile(join(patches, "whitespace.patch"), git("diff", "--", "whitespace.txt"));
      await writeFile(join(patches, "series"), "whitespace.patch\n");
      before = await snapshot();
      const whitespace = verify();
      assert.notEqual(whitespace.status, 0);
      assert.match(whitespace.stdout + whitespace.stderr, /trailing whitespace|new blank line at EOF|adds whitespace errors/iu);
      await unchanged(before);
    }
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
