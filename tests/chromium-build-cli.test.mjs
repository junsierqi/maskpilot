import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import test from "node:test";

const subprocessTimeoutMs = 10000;
// Nine sequential subprocess scenarios retain their individual bounds; allow setup and cleanup too.
const fixtureTimeoutMs = 9 * subprocessTimeoutMs + 30000;

test("Windows Chromium build CLI propagates native failures and preserves stage ordering", { skip: process.platform !== "win32", timeout: fixtureTimeoutMs }, async () => {
  const parent = resolve(artifactDirectory("tests"));
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(join(parent, "build-cli-"));
  assert.equal(dirname(root), parent);
  assert.ok(basename(root).startsWith("build-cli-"));
  const source = join(root, "source files"), depot = join(root, "depot tools"), build = join(root, "build output");
  const config = join(root, "config.json"), trace = join(root, "commands.txt");
  await Promise.all([source, depot, build].map(path => mkdir(path)));
  const paths = { sourceDir: source, buildDir: build, depotToolsDir: depot, gnArgs: "is_debug=false" };
  await writeFile(config, JSON.stringify(paths));
  await writeFile(join(depot, "autoninja.bat"), '@echo off\r\necho consumer-pathext=%PATHEXT% >> "%MASKPILOT_TOOL_TRACE%"\r\necho build %* >> "%MASKPILOT_TOOL_TRACE%"\r\necho routine build stderr 1>&2\r\nexit /b %MASKPILOT_BUILD_EXIT%\r\n');
  await writeFile(join(depot, "gn.bat"), '@echo off\r\necho gn %* >> "%MASKPILOT_TOOL_TRACE%"\r\nexit /b %MASKPILOT_GN_EXIT%\r\n');
  const toolEnvironment = (gnExit, buildExit) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toLowerCase() !== "pathext")), PATHEXT: ".CPL", MASKPILOT_TOOL_TRACE: trace,
    MASKPILOT_GN_EXIT: String(gnExit), MASKPILOT_BUILD_EXIT: String(buildExit) });
  const run = async (gnExit, buildExit, ...args) => {
    await writeFile(trace, "");
    const result = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", "scripts/chromium/build-chromium.ps1", "-ConfigPath", relative(process.cwd(), config), ...args], {
      encoding: "utf8", windowsHide: true, timeout: subprocessTimeoutMs,
      env: toolEnvironment(gnExit, buildExit)
    });
    return { ...result, trace: await readFile(trace, "utf8") };
  };
  try {
    let result = await run(0, 23);
    assert.notEqual(result.status, 0, "A failed native build must not return success");
    assert.match(result.stdout + result.stderr, /build|autoninja/i);
    assert.match(result.stdout + result.stderr, /exit code 23/);
    assert.match(result.trace, /^consumer-pathext=\.CPL[ \t]*\r?$/m, "The actual batch consumer must acknowledge the restricted executable-extension environment");
    assert.match(result.trace, /build -C .*build output.* chrome/, result.stdout + result.stderr);
    assert.doesNotMatch(result.trace, /gn /);
    await rm(build, { recursive: true });
    result = await run(17, 0);
    assert.notEqual(result.status, 0, "A failed GN generation must stop before build");
    assert.match(result.stdout + result.stderr, /GN|generation/i);
    assert.match(result.trace, /gn gen .*build output.*--args=is_debug=false/);
    assert.doesNotMatch(result.trace, /^build /m);
    result = await run(0, 0);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stderr, /routine build stderr/, "Nonfailure stderr is forwarded without cancelling the build");
    assert.match(result.trace, /gn gen [\s\S]*build -C /);
    assert.doesNotMatch(result.trace, /--offline/);
    result = await run(0, 0, "-Offline");
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.trace, /^build --offline -C /m);
    const quote = value => "'" + value.replaceAll("'", "''") + "'";
    const probe = join(root, "caller-state.ps1");
    await writeFile(probe, `function autoninja { throw 'Unexpected bare launcher resolution' }
$global:mpBuildHeldLogs = [Collections.Generic.List[object]]::new()
function Start-Process {
  param([string]$FilePath,[string]$ArgumentList,[string]$WindowStyle,[switch]$Wait,[switch]$PassThru,[string]$RedirectStandardOutput,[string]$RedirectStandardError)
  $result = Microsoft.PowerShell.Management\\Start-Process @PSBoundParameters
  foreach ($path in @($RedirectStandardOutput,$RedirectStandardError)) {
    $stream = [IO.File]::Open($path,'Open','Write','ReadWrite')
    $global:mpBuildHeldLogs.Add([pscustomobject]@{Path=$path;Stream=$stream})
    try { [IO.File]::ReadAllText($path) | Out-Null; throw 'Control failed to reproduce sharing conflict' }
    catch [IO.IOException] { }
  }
  return $result
}
$beforePath = $env:PATH
$beforeLocation = (Get-Location).Path
$beforeExecutableExtensions = $env:PATHEXT
$env:DEPOT_TOOLS_WIN_TOOLCHAIN = 'caller-value'
$failed = $false
try { & ${quote(resolve("scripts/chromium/build-chromium.ps1"))} -ConfigPath ${quote(relative(process.cwd(), config))} -Offline }
catch { $failed = $true }
finally { foreach ($entry in $global:mpBuildHeldLogs) { $entry.Stream.Dispose(); [IO.File]::Delete($entry.Path) } }
if ($env:PATH -cne $beforePath -or (Get-Location).Path -cne $beforeLocation -or $env:DEPOT_TOOLS_WIN_TOOLCHAIN -cne 'caller-value' -or $env:PATHEXT -cne $beforeExecutableExtensions) { throw 'Caller state was changed' }
if ($failed -ne ($env:MASKPILOT_BUILD_EXIT -ne '0')) { throw 'Unexpected build outcome' }
`);
    for (const code of [0, 23]) {
      const state = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", probe], {
        encoding: "utf8", windowsHide: true, timeout: subprocessTimeoutMs, env: toolEnvironment(0, code)
      });
      assert.equal(state.status, 0, state.stdout + state.stderr);
    }
    await rm(join(depot, "autoninja.bat"));
    result = await run(0, 0);
    assert.notEqual(result.status, 0, "Missing Windows launcher is rejected before invoking GN or an ambiguous command");
    assert.equal(result.trace, "");
    await writeFile(config, JSON.stringify({ ...paths, sourceDir: join(root, "missing source") }));
    result = await run(0, 0);
    assert.notEqual(result.status, 0);
    assert.equal(result.trace, "");
    await writeFile(config, JSON.stringify({ ...paths, depotToolsDir: join(root, "missing depot") }));
    result = await run(0, 0);
    assert.notEqual(result.status, 0);
    assert.equal(result.trace, "");
  } finally {
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
