import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import test from "node:test";

async function fixture(action) {
  const parent = resolve(artifactDirectory("tests")); await mkdir(parent, { recursive: true });
  const root = await mkdtemp(join(parent, "toolchain-cli-"));
  assert.equal(dirname(root), parent); assert.ok(basename(root).startsWith("toolchain-cli-"));
  const source = join(root, "source files"), depot = join(root, "depot tools"), patches = join(root, "patch files"), output = join(root, "export files");
  await Promise.all([source, depot, patches, output].map(path => mkdir(path)));
  const paths = { sourceRoot: root, sourceDir: source, depotToolsDir: depot, patchDir: patches };
  const config = join(root, "config.json"); await writeFile(config, JSON.stringify(paths));
  const run = (script, args = [], env = {}) => spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
    `scripts/chromium/${script}.ps1`, "-ConfigPath", relative(process.cwd(), config), ...args], {
    encoding: "utf8", windowsHide: true, timeout: 10000, env: { ...process.env, ...env }
  });
  const git = (...args) => {
    const result = spawnSync("git", args, { cwd: source, encoding: "utf8", windowsHide: true });
    assert.equal(result.status, 0, result.stderr); return result.stdout;
  };
  const init = async () => {
    git("init", "--quiet"); git("config", "user.name", "MaskPilot fixture"); git("config", "user.email", "fixture@example.invalid"); git("config", "core.autocrlf", "false");
    await writeFile(join(source, "text.txt"), "before\n"); await writeFile(join(source, "binary.bin"), Buffer.from([0, 1, 2, 3]));
    git("add", "."); git("commit", "--quiet", "-m", "baseline");
  };
  try { await action({ root, source, depot, patches, output, config, paths, run, git, init }); }
  finally { await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }); }
}

test("fetch and sync wrappers propagate native failure", { skip: process.platform !== "win32", timeout: 30000 }, async t => {
  for (const [script, command] of [["fetch-chromium", "fetch"], ["sync-chromium", "gclient"]]) {
    await t.test(script, () => fixture(async ({ root, config, depot, run }) => {
      await writeFile(join(depot, command + ".cmd"), "@echo off\r\nexit /b %MASKPILOT_TOOL_EXIT%\r\n");
      const result = run(script, [], { MASKPILOT_TOOL_EXIT: "29" });
      assert.notEqual(result.status, 0, `${script} must propagate exit 29`);
      assert.match(result.stdout + result.stderr, /failed|exit code/i);
      const successful = run(script, [], { MASKPILOT_TOOL_EXIT: "0" });
      assert.equal(successful.status, 0, successful.stdout + successful.stderr);
      const quote = value => "'" + value.replaceAll("'", "''") + "'";
      const probe = join(root, "caller-state.ps1");
      await writeFile(probe, `$beforePath = $env:PATH
$beforeLocation = (Get-Location).Path
$env:DEPOT_TOOLS_WIN_TOOLCHAIN = 'caller-value'
$failed = $false
try { & ${quote(resolve("scripts/chromium/" + script + ".ps1"))} -ConfigPath ${quote(relative(process.cwd(), config))} }
catch { $failed = $true }
if ($env:PATH -cne $beforePath -or (Get-Location).Path -cne $beforeLocation -or $env:DEPOT_TOOLS_WIN_TOOLCHAIN -cne 'caller-value') { throw 'Caller state was changed' }
if ($failed -ne ($env:MASKPILOT_TOOL_EXIT -ne '0')) { throw 'Unexpected tool outcome' }
`);
      for (const code of ["0", "29"]) {
        const state = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", probe], {
          encoding: "utf8", windowsHide: true, timeout: 10000, env: { ...process.env, MASKPILOT_TOOL_EXIT: code }
        });
        assert.equal(state.status, 0, state.stdout + state.stderr);
      }
    }));
  }
});

test("patch apply stops before later patches when Git rejects input", { skip: process.platform !== "win32", timeout: 15000 }, () => fixture(async ({ source, patches, run, git, init }) => {
  await init();
  await writeFile(join(source, "text.txt"), "after\n");
  await writeFile(join(patches, "two.patch"), git("diff", "--binary"));
  await writeFile(join(source, "text.txt"), "before\n");
  git("update-index", "--refresh");
  await writeFile(join(patches, "one.patch"), "invalid patch\n");
  const index = await readFile(join(source, ".git", "index"));
  const result = run("apply-patches");
  assert.notEqual(result.status, 0);
  assert.match(result.stdout + result.stderr, /one\.patch/);
  assert.equal(await readFile(join(source, "text.txt"), "utf8"), "before\n");
  assert.deepEqual(await readFile(join(source, ".git", "index")), index);
  await rm(join(patches, "one.patch"));
  const successful = run("apply-patches");
  assert.equal(successful.status, 0, successful.stdout + successful.stderr);
  assert.equal(await readFile(join(source, "text.txt"), "utf8"), "after\n");
  assert.equal(git("diff", "--cached", "--name-only").trim(), "text.txt");
}));

test("Windows patch export preserves Unicode and binary bytes in an applicable Git patch", { skip: process.platform !== "win32", timeout: 15000 }, () => fixture(async ({ source, output, run, git, init }) => {
  await init();
  const text = "中文 café\n", binary = Buffer.from([0, 255, 12, 0, 89]);
  await writeFile(join(source, "text.txt"), text); await writeFile(join(source, "binary.bin"), binary);
  const result = run("export-patches", ["-OutputDir", output]);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const files = await readdir(output); assert.equal(files.length, 1);
  const patch = join(output, files[0]), bytes = await readFile(patch);
  assert.notEqual(bytes.subarray(0, 2).toString("hex"), "fffe", "PowerShell UTF-16 redirection is not Git patch encoding");
  const repeated = run("export-patches", ["-OutputDir", relative(process.cwd(), output)]);
  assert.equal(repeated.status, 0, repeated.stdout + repeated.stderr);
  const repeatedFiles = await readdir(output); assert.equal(repeatedFiles.length, 2, "Repeated export preserves earlier artifacts");
  for (const name of repeatedFiles) assert.deepEqual(await readFile(join(output, name)), bytes);
  git("checkout", "--", "text.txt", "binary.bin");
  git("apply", "--index", patch);
  assert.equal(await readFile(join(source, "text.txt"), "utf8"), text);
  assert.deepEqual(await readFile(join(source, "binary.bin")), binary);
  const empty = run("export-patches", ["-OutputDir", output]);
  assert.equal(empty.status, 0, empty.stdout + empty.stderr);
  const emptyFile = (await readdir(output)).find(name => !repeatedFiles.includes(name));
  assert.ok(emptyFile); assert.equal((await readFile(join(output, emptyFile))).length, 0);
}));

test("patch export fails without reporting a successful artifact when Git fails", { skip: process.platform !== "win32", timeout: 15000 }, () => fixture(async ({ depot, output, run }) => {
  await writeFile(join(output, "existing.patch"), "preserved artifact");
  await writeFile(join(depot, "git.cmd"), '@echo off\r\nset "out=%~3"\r\nset "out=%out:~9%"\r\necho partial > "%out%"\r\nexit /b 31\r\n');
  const result = run("export-patches", ["-OutputDir", output], { PATH: depot + ";" + process.env.PATH });
  assert.notEqual(result.status, 0);
  assert.doesNotMatch(result.stdout, /Exported patch/);
  assert.deepEqual(await readdir(output), ["existing.patch"]);
  assert.equal(await readFile(join(output, "existing.patch"), "utf8"), "preserved artifact");
}));
