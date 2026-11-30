import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, rmdir, symlink, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve } from "node:path";
import test from "node:test";
import { selectRuntimeDependencies } from "../scripts/chromium/copy-runtime-dependencies.mjs";
import { assertPackageRoots } from "../scripts/chromium/assert-package-roots.mjs";

const repo = process.cwd(), script = resolve("scripts/chromium/package-chromium.ps1");
const capabilities = [
  "S-1-15-3-1024-3424233489-972189580-2057154623-747635277-1604371224-316187997-3786583170-1043257646",
  "S-1-15-3-1024-2302894289-466761758-1166120688-1039016420-2430351297-4240214049-4028510897-3317428798"
];
const options = { skip: process.platform !== "win32", timeout: 120000 };
const powerShell = (code, env = {}) => spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(code, "utf16le").toString("base64")], {
  encoding: "utf8", windowsHide: true, timeout: 20000, env: { ...process.env, ...env }
});
async function fixture() {
  const parent = resolve(artifactDirectory("tests")); await mkdir(parent, { recursive: true });
  const root = await mkdtemp(join(parent, "chromium-packaging-"));
  assert.equal(dirname(root), parent); assert.ok(basename(root).startsWith("chromium-packaging-"));
  const build = join(root, "build files"), dist = join(root, "dist files"), elsewhere = join(root, "elsewhere"), config = join(root, "config.json");
  await Promise.all([build, elsewhere].map(path => mkdir(path)));
  const value = { sourceDir: join(root, "source"), buildDir: relative(repo, build), distDir: relative(repo, dist), targetOs: "win" };
  const save = update => writeFile(config, JSON.stringify({ ...value, ...update })); await save({});
  const run = (probe = false, environment = {}) => spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", script, "-ConfigPath", config, ...(probe ? [] : ["-SkipRuntimeProbe"])], { cwd: elsewhere, encoding: "utf8", windowsHide: true, timeout: 30000,
    env: { ...Object.fromEntries(Object.entries(process.env).filter(([key]) => !Object.keys(environment).some(override => override.toLowerCase() === key.toLowerCase()))), ...environment } });
  return { root, build, dist, config, value, save, run, close: () => rm(root, { recursive: true, force: true }) };
}
const succeeded = result => assert.equal(result.status, 0, result.stdout + result.stderr);
const rejected = (result, pattern) => { assert.notEqual(result.status, 0); assert.match(result.stdout + result.stderr, pattern); };

test("Windows packages preserve native assets, exclude build traces and install read/execute sandbox capabilities", options, async () => {
  const f = await fixture();
  try {
    for (const name of ["chrome.exe", "chrome.dll", "resources.pak", "snapshot_blob.bin", "icudtl.dat", "149.manifest", "vk_swiftshader_icd.json", "siso_trace.json", "siso_metrics.json", "package.json", "v8_build_config.json", "chrome", "native.so"]) await writeFile(join(f.build, name), name);
    await mkdir(join(f.build, "locales")); await writeFile(join(f.build, "locales/en-US.pak"), "locale");
    await mkdir(join(f.build, "resources")); await writeFile(join(f.build, "resources/manifest.json"), "runtime nested metadata");
    const target = join(f.dist, "win64-dev"); await mkdir(target, { recursive: true }); await writeFile(join(target, "stale.txt"), "old package");
    const sourceAcl = powerShell("(Get-Acl -LiteralPath $env:MP_PACKAGE_ACL_PATH).Sddl", { MP_PACKAGE_ACL_PATH: join(f.build, "chrome.exe") }); succeeded(sourceAcl);
    const restricted = f.run(false, { PATHEXT: ".CPL" }); succeeded(restricted);
    assert.match(restricted.stdout + restricted.stderr, /Fixture-only package/);
    assert.equal(await readFile(join(target, "chrome.exe"), "utf8"), "chrome.exe");
    for (const name of ["chrome.dll", "resources.pak", "snapshot_blob.bin", "icudtl.dat", "149.manifest", "vk_swiftshader_icd.json", "resources/manifest.json", "locales/en-US.pak"]) assert.equal(existsSync(join(target, name)), true, name);
    for (const name of ["stale.txt", "siso_trace.json", "siso_metrics.json", "package.json", "v8_build_config.json", "chrome", "native.so"]) assert.equal(existsSync(join(target, name)), false, name);
    const acl = powerShell("$rows=@((Get-Acl -LiteralPath $env:MP_PACKAGE_ACL_PATH).GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier]) | Where-Object {$_.IdentityReference.Value -in ($env:MP_PACKAGE_CAPABILITIES -split ',')} | ForEach-Object {@{sid=$_.IdentityReference.Value;rights=[int]$_.FileSystemRights;inherited=$_.IsInherited;type=$_.AccessControlType.ToString()}});ConvertTo-Json -InputObject $rows -Compress", { MP_PACKAGE_ACL_PATH: join(target, "chrome.exe"), MP_PACKAGE_CAPABILITIES: capabilities.join(",") }); succeeded(acl);
    const rows = JSON.parse(acl.stdout.replace(/^\uFEFF/u, "")); assert.deepEqual(rows.map(row => row.sid).sort(), [...capabilities].sort());
    for (const row of rows) { assert.equal(row.type, "Allow"); assert.equal(row.inherited, true); assert.equal(row.rights & 131241, 131241); assert.equal(row.rights & (278 | 65536 | 262144 | 524288), 0); }
    const after = powerShell("(Get-Acl -LiteralPath $env:MP_PACKAGE_ACL_PATH).Sddl", { MP_PACKAGE_ACL_PATH: join(f.build, "chrome.exe") }); succeeded(after); assert.equal(after.stdout, sourceAcl.stdout);
    assert.deepEqual(await readdir(f.dist), ["win64-dev"]);
    const bash = process.env.MASKPILOT_TEST_BASH ?? join(process.env.ProgramFiles ?? "", "Git/bin/bash.exe");
    if (existsSync(bash)) succeeded(spawnSync(bash, ["scripts/chromium/package-chromium.sh", relative(repo, f.config), "--fixture-only-skip-runtime-probe"], { cwd: repo, encoding: "utf8", windowsHide: true, timeout: 30000 }));
    await f.save({ targetOs: "linux" }); succeeded(f.run()); assert.equal(await readFile(join(f.dist, "linux-dev/chrome"), "utf8"), "chrome"); assert.equal(existsSync(join(f.dist, "linux-dev/siso_trace.json")), false);
    await mkdir(join(f.build, "Chromium.app/Contents/MacOS"), { recursive: true }); await writeFile(join(f.build, "Chromium.app/Contents/MacOS/Chromium"), "bundle");
    await f.save({ targetOs: "mac" }); succeeded(f.run()); assert.equal(await readFile(join(f.dist, "macos-dev/Chromium.app/Contents/MacOS/Chromium"), "utf8"), "bundle");
  } finally { await f.close(); }
});

test("completed package tools remain readable while a redirected log writer is still open", options, async () => {
  const f = await fixture();
  try {
    await writeFile(join(f.build, "chrome.exe"), "shared-log-package");
    const result = powerShell(String.raw`
$global:mpHeldLogs = [Collections.Generic.List[object]]::new()
function Start-Process {
  param([string]$FilePath,[string]$ArgumentList,[string]$WindowStyle,[switch]$Wait,[switch]$PassThru,[string]$RedirectStandardOutput,[string]$RedirectStandardError)
  $result = Microsoft.PowerShell.Management\Start-Process @PSBoundParameters
  foreach ($path in @($RedirectStandardOutput,$RedirectStandardError)) {
    $stream = [IO.File]::Open($path,'Open','Write','ReadWrite')
    $global:mpHeldLogs.Add([pscustomobject]@{Path=$path;Stream=$stream})
    try { [IO.File]::ReadAllText($path) | Out-Null; throw 'Control failed to reproduce sharing conflict' }
    catch [IO.IOException] { }
  }
  return $result
}
try { & $env:MP_PACKAGE_TEST_SCRIPT -ConfigPath $env:MP_PACKAGE_TEST_CONFIG -SkipRuntimeProbe }
finally { foreach ($entry in $global:mpHeldLogs) { $entry.Stream.Dispose(); [IO.File]::Delete($entry.Path) } }
`, { MP_PACKAGE_TEST_SCRIPT: script, MP_PACKAGE_TEST_CONFIG: f.config });
    succeeded(result);
    assert.match(result.stdout + result.stderr, /Fixture-only package/);
    assert.equal(await readFile(join(f.dist, "win64-dev/chrome.exe"), "utf8"), "shared-log-package");
  } finally { await f.close(); }
});

test("invalid package sources and overlapping or linked targets preserve existing data", options, async () => {
  const f = await fixture();
  try {
    const target = join(f.dist, "win64-dev"); await mkdir(target, { recursive: true }); await writeFile(join(target, "preserved.txt"), "accepted");
    rejected(f.run(), /chrome.exe not found/); assert.equal(await readFile(join(target, "preserved.txt"), "utf8"), "accepted");
    await mkdir(join(f.build, "chrome.exe")); rejected(f.run(), /chrome.exe not found/); await rmdir(join(f.build, "chrome.exe"));
    await writeFile(join(f.build, "chrome.exe"), "source");
    await f.save({ sourceDir: target }); rejected(f.run(), /protected Chromium source or build root/); assert.equal(await readFile(join(target, "preserved.txt"), "utf8"), "accepted");
    await f.save({ targetOs: "unknown" }); rejected(f.run(), /Unsupported targetOs/); await f.save({});
    const outside = join(f.root, "outside"); await mkdir(outside); await writeFile(join(outside, "untouched.txt"), "outside");
    const link = join(target, "linked"); await symlink(outside, link, "junction");
    try { rejected(f.run(), /reparse point/); assert.equal(await readFile(join(outside, "untouched.txt"), "utf8"), "outside"); }
    finally { await unlink(link); }
    const linkedDist = join(f.root, "linked-dist"); await symlink(outside, linkedDist, "junction");
    try { await f.save({ distDir: linkedDist }); rejected(f.run(), /reparse point/); assert.deepEqual(await readdir(outside), ["untouched.txt"]); }
    finally { await unlink(linkedDist); }
    assert.deepEqual(await readdir(f.dist), ["win64-dev"]);
  } finally { await f.close(); }
});

test("failed runtime asset copy leaves the prior package intact and releases staging", options, async () => {
  const f = await fixture(); let holder, exited;
  try {
    await writeFile(join(f.build, "chrome.exe"), "new"); await writeFile(join(f.build, "locked.dll"), "locked");
    const target = join(f.dist, "win64-dev"); await mkdir(target, { recursive: true }); await writeFile(join(target, "chrome.exe"), "accepted");
    const code = "$stream=[IO.File]::Open($env:MP_PACKAGE_LOCK_PATH,'Open','Read','None');try{[Console]::WriteLine('LOCK_READY');[Console]::In.ReadLine()|Out-Null}finally{$stream.Dispose()}";
    holder = spawn("powershell.exe", ["-NoProfile", "-EncodedCommand", Buffer.from(code, "utf16le").toString("base64")], { stdio: ["pipe", "pipe", "pipe"], windowsHide: true, env: { ...process.env, MP_PACKAGE_LOCK_PATH: join(f.build, "locked.dll") } });
    exited = new Promise(resolveExit => holder.once("exit", resolveExit));
    await new Promise((complete, reject) => { const timer = setTimeout(() => reject(Error("Controlled file lock was not ready.")), 15000); let text = ""; holder.stdout.on("data", chunk => { text += chunk; if (text.includes("LOCK_READY")) { clearTimeout(timer); complete(); } }); holder.once("error", error => { clearTimeout(timer); reject(error); }); holder.once("exit", () => { clearTimeout(timer); reject(Error("Controlled file lock exited before readiness.")); }); });
    rejected(f.run(), /locked.dll/); assert.equal(await readFile(join(target, "chrome.exe"), "utf8"), "accepted"); assert.deepEqual(await readdir(f.dist), ["win64-dev"]);
    holder.stdin.end("\n"); await exited; holder = undefined;
    const publication = powerShell("function Move-Item {param([string]$LiteralPath,[string]$Destination) if($LiteralPath -like '*.stage-*' -and $Destination -eq $env:MP_PACKAGE_TEST_TARGET){throw 'Controlled publication failure'} Microsoft.PowerShell.Management\\Move-Item -LiteralPath $LiteralPath -Destination $Destination }; & $env:MP_PACKAGE_TEST_SCRIPT -ConfigPath $env:MP_PACKAGE_TEST_CONFIG -SkipRuntimeProbe", { MP_PACKAGE_TEST_TARGET: target, MP_PACKAGE_TEST_SCRIPT: script, MP_PACKAGE_TEST_CONFIG: f.config });
    rejected(publication, /Controlled publication failure/); assert.equal(await readFile(join(target, "chrome.exe"), "utf8"), "accepted"); assert.deepEqual(await readdir(f.dist), ["win64-dev"]);
  } finally { if (holder) { holder.stdin.end("\n"); await exited; } await f.close(); }
});

test("packaging refuses an active target executable without terminating or replacing it", options, async () => {
  const f = await fixture(); let child, exited;
  try {
    await writeFile(join(f.build, "chrome.exe"), "new"); const target = join(f.dist, "win64-dev"); await mkdir(target, { recursive: true });
    await copyFile(process.execPath, join(target, "chrome.exe"));
    child = spawn(join(target, "chrome.exe"), ["-e", "setInterval(()=>{},1000)"], { windowsHide: true, stdio: "ignore" });
    exited = new Promise(resolveExit => child.once("exit", resolveExit));
    await new Promise((complete, reject) => { child.once("spawn", complete); child.once("error", reject); });
    rejected(f.run(), /Packaged Chromium is running/); assert.equal(child.exitCode, null); assert.equal(child.signalCode, null); assert.deepEqual(await readdir(f.dist), ["win64-dev"]);
    assert.equal((await readFile(join(target, "chrome.exe"))).equals(await readFile(process.execPath)), true);
  } finally { if (child) { child.kill(); await exited; } await f.close(); }
});


test("default native capability probe rejects invalid binaries without publishing or replacing an existing package", options, async () => {
  const f = await fixture();
  try {
    await writeFile(join(f.build, "chrome.exe"), "invalid-native-binary");
    const target = join(f.dist, "win64-dev"); await mkdir(target, { recursive: true });
    await writeFile(join(target, "preserved.txt"), "accepted");
    const missingGn = f.run(true);
    rejected(missingGn, /Owned Chromium GN executable not found/);
    assert.equal(await readFile(join(target, "preserved.txt"), "utf8"), "accepted");
    // Only GN's dependency response is synthetic. Actual Node copying and the
    // production native probe must run even with restricted executable extensions.
    const gnRoot = join(f.root, "source/buildtools/win"); await mkdir(gnRoot, { recursive: true });
    const gnCode = 'public class Gn { public static void Main() { var trace = System.Environment.GetEnvironmentVariable("MP_PACKAGE_TOOLCHAIN_TRACE"); if (trace != null) System.IO.File.WriteAllText(trace, System.Environment.GetEnvironmentVariable("DEPOT_TOOLS_WIN_TOOLCHAIN") ?? "absent"); System.Console.Write("{\\\"//chrome:chrome\\\":{\\\"runtime_deps\\\":[\\\"chrome.exe\\\"]}}"); } }';
    succeeded(powerShell("Add-Type -TypeDefinition $env:MP_PACKAGE_GN_SOURCE -OutputAssembly $env:MP_PACKAGE_GN_EXE -OutputType ConsoleApplication", { MP_PACKAGE_GN_SOURCE: gnCode, MP_PACKAGE_GN_EXE: join(gnRoot, "gn.exe") }));
    const toolchainTrace = join(f.root, "consumer-toolchain.txt");
    const result = f.run(true, { PATHEXT: ".CPL", DEPOT_TOOLS_WIN_TOOLCHAIN: "caller-toolchain", MP_PACKAGE_TOOLCHAIN_TRACE: toolchainTrace });
    assert.equal(await readFile(toolchainTrace, "utf8"), "0", "The actual GN consumer uses the installed Windows build toolchain");
    rejected(result, /Native runtime contract probe failed/);
    assert.match(result.stdout + result.stderr, /Native package probe failed; temporary evidence retained/);
    assert.doesNotMatch(result.stdout + result.stderr, /ERR_UNSUPPORTED_ESM_URL_SCHEME|tsx must be loaded/);
    assert.equal(await readFile(join(target, "preserved.txt"), "utf8"), "accepted");
    assert.deepEqual(await readdir(f.dist), ["win64-dev"]);
    const absentOutput = powerShell(String.raw`
function Start-Process {
  param([string]$FilePath,[string]$ArgumentList,[string]$WindowStyle,[switch]$Wait,[switch]$PassThru,[string]$RedirectStandardOutput,[string]$RedirectStandardError)
  if ($ArgumentList -like '*verify-package-runtime.ts*') {
    [IO.File]::WriteAllText($RedirectStandardOutput, 'CONTROLLED_PROBE_ZERO_WITHOUT_OUTPUT')
    [IO.File]::WriteAllText($RedirectStandardError, '')
    return [pscustomobject]@{ExitCode=0}
  }
  Microsoft.PowerShell.Management\Start-Process @PSBoundParameters
}
$env:DEPOT_TOOLS_WIN_TOOLCHAIN = 'caller-toolchain'
try { & $env:MP_PACKAGE_TEST_SCRIPT -ConfigPath $env:MP_PACKAGE_TEST_CONFIG }
finally { if ($env:DEPOT_TOOLS_WIN_TOOLCHAIN -cne 'caller-toolchain') { throw 'Caller toolchain environment changed' } }
`, { MP_PACKAGE_TEST_SCRIPT: script, MP_PACKAGE_TEST_CONFIG: f.config });
    rejected(absentOutput, /did not produce its required artifact manifest/);
    assert.match(absentOutput.stdout, /CONTROLLED_PROBE_ZERO_WITHOUT_OUTPUT/);
    assert.equal(await readFile(join(target, "preserved.txt"), "utf8"), "accepted");
    assert.deepEqual(await readdir(f.dist), ["win64-dev"]);
    succeeded(f.run());
    assert.equal(existsSync(join(target, "maskpilot-runtime.json")), false);
  } finally { await f.close(); }
});

test("package root preflight rejects inverse containment and aliases without changing protected data", async () => {
  const f = await fixture();
  try {
    const source = join(f.root, "source");
    await mkdir(source); await mkdir(join(f.build, "locales"));
    await writeFile(join(f.build, "chrome.exe"), "protected build"); await writeFile(join(source, "retained.cc"), "protected source");
    const buildAlias = join(f.root, "build-alias"), sourceAlias = join(f.root, "source-alias");
    await symlink(f.build, buildAlias, process.platform === "win32" ? "junction" : "dir");
    await symlink(source, sourceAlias, process.platform === "win32" ? "junction" : "dir");
    const original = (await readdir(f.root)).sort();
    const rejectedTargets = [f.build, f.root, source, join(f.build, "locales", "new", "win64-dev"), join(source, "new", "win64-dev")];
    for (const target of rejectedTargets) assert.throws(() => assertPackageRoots(target, [f.build, source]), /protected Chromium source or build root/);
    assert.throws(() => assertPackageRoots(join(f.build, "locales", "new", "win64-dev"), [buildAlias, sourceAlias]), /protected Chromium source or build root/);
    assert.doesNotThrow(() => assertPackageRoots(join(f.dist, "not-created", "win64-dev"), [buildAlias, sourceAlias]));
    assert.doesNotThrow(() => assertPackageRoots(join(f.root, "build files-sibling", "win64-dev"), [f.build, source]));
    assert.throws(() => assertPackageRoots("", [f.build]), /nonempty/);
    assert.throws(() => assertPackageRoots(f.dist, []), /nonempty/);
    assert.deepEqual((await readdir(f.root)).sort(), original);
    assert.equal(await readFile(join(f.build, "chrome.exe"), "utf8"), "protected build");
    assert.equal(await readFile(join(source, "retained.cc"), "utf8"), "protected source");
    assert.equal(existsSync(f.dist), false);
  } finally { await f.close(); }
});

test("Windows packaging refuses nested native roots before any copy or staging writes", options, async () => {
  const f = await fixture();
  try {
    const source = join(f.root, "source"), alias = join(f.root, "build-alias");
    await mkdir(source); await mkdir(join(f.build, "locales"));
    await writeFile(join(f.build, "chrome.exe"), "protected build"); await writeFile(join(source, "retained.cc"), "protected source");
    await symlink(f.build, alias, "junction");
    for (const [name, distDir, buildDir] of [
      ["build", join(f.build, "locales", "output"), f.build],
      ["source", join(source, "output"), f.build],
      ["canonical-build-alias", join(f.build, "locales", "alias-output"), alias]
    ]) {
      const target = join(distDir, "win64-dev"); await mkdir(target, { recursive: true }); await writeFile(join(target, "preserved.txt"), "accepted");
      await f.save({ distDir, buildDir });
      const trace = join(f.root, name + "-copy.txt");
      const result = powerShell("function Copy-Item {param([string]$LiteralPath,[string]$Destination,[switch]$Force,[switch]$Recurse) 'unexpected copy' | Set-Content -LiteralPath $env:MP_NESTED_COPY_TRACE; throw 'MP_UNEXPECTED_COPY_AFTER_PREFLIGHT' }; & $env:MP_PACKAGE_TEST_SCRIPT -ConfigPath $env:MP_PACKAGE_TEST_CONFIG -SkipRuntimeProbe",
        { MP_PACKAGE_TEST_SCRIPT: script, MP_PACKAGE_TEST_CONFIG: f.config, MP_NESTED_COPY_TRACE: trace });
      rejected(result, /protected Chromium source or build root/); assert.doesNotMatch(result.stdout + result.stderr, /MP_UNEXPECTED_COPY_AFTER_PREFLIGHT/);
      assert.equal(existsSync(trace), false); assert.deepEqual(await readdir(distDir), ["win64-dev"]);
      assert.equal(await readFile(join(target, "preserved.txt"), "utf8"), "accepted");
      assert.equal(await readFile(join(f.build, "chrome.exe"), "utf8"), "protected build");
      assert.equal(await readFile(join(source, "retained.cc"), "utf8"), "protected source");
    }
  } finally { await f.close(); }
});


test("target runtime inventory retains declared helper and generated assets and rejects unsafe or incomplete inputs", async () => {
  const f = await fixture();
  try {
    const names = ["chrome.exe", "chrome.dll", "chrome_proxy.exe", "gen/devtools/module.js", "locales/en-US.pak", "initialexe/chrome.exe", "chrome.dll.pdb", "components_tests_resources.pak", "mock_translate_kit_lib.dll"];
    for (const name of names) { await mkdir(dirname(join(f.build, name)), { recursive: true }); await writeFile(join(f.build, name), name); }
    const document = values => ({ "//chrome:chrome": { runtime_deps: values } });
    const dependencies = names.slice(0, 7);
    assert.deepEqual(selectRuntimeDependencies(document([...dependencies, "./chrome.exe"]), f.build, "chrome.exe"), names.slice(0, 5).sort());
    await unlink(join(f.build, "initialexe/chrome.exe")); await unlink(join(f.build, "chrome.dll.pdb"));
    assert.deepEqual(selectRuntimeDependencies(document(dependencies), f.build, "chrome.exe"), names.slice(0, 5).sort(), "Excluded linker intermediates and symbols are not runtime inputs");
    for (const value of ["../outside.pdb", "initialexe/../../outside.pdb"]) assert.throws(() => selectRuntimeDependencies(document(["chrome.exe", value]), f.build, "chrome.exe"), /escaped the build root/);
    assert.throws(() => selectRuntimeDependencies({}, f.build, "chrome.exe"), /dependencies are missing/);
    assert.throws(() => selectRuntimeDependencies(document(["chrome.dll"]), f.build, "chrome.exe"), /omit the final executable/);
    for (const value of [null, "", "../outside", "/absolute", "C:/absolute", "locales\\en-US.pak"]) assert.throws(() => selectRuntimeDependencies(document(["chrome.exe", value]), f.build, "chrome.exe"));
    assert.throws(() => selectRuntimeDependencies(document(["chrome.exe", "missing.pak"]), f.build, "chrome.exe"), /ENOENT/);
    assert.throws(() => selectRuntimeDependencies(document(["chrome.exe", "locales"]), f.build, "chrome.exe"), /not a regular file/);
    const outside = join(f.root, "outside"); await mkdir(outside); await writeFile(join(outside, "asset.pak"), "outside");
    const alias = join(f.build, "linked"); await symlink(outside, alias, process.platform === "win32" ? "junction" : "dir");
    assert.throws(() => selectRuntimeDependencies(document(["chrome.exe", "linked/asset.pak"]), f.build, "chrome.exe"), /escaped the build root/);
    assert.equal(existsSync(f.dist), false); assert.equal(await readFile(join(outside, "asset.pak"), "utf8"), "outside");
  } finally { await f.close(); }
});
