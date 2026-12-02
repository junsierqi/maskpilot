import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, mkdir, readFile, writeFile, rm, symlink, link, unlink, copyFile, open } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, toNamespacedPath } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { register } from "tsx/esm/api";
register();
const { protectWindowsDirectory } = await import("../src/persistence/index.ts");

if (process.argv[2] === "provider-unavailable") {
  const target = process.argv[3];
  process.env.SystemRoot = join(target, "missing-system-dependency");
  await assert.rejects(protectWindowsDirectory(target), /unavailable/);
  console.log(JSON.stringify({ unavailableRejected: true }));
  process.exit(0);
}

async function security(path, action = "read") {
  const script = String.raw`
$ErrorActionPreference='Stop'
[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$r=[Console]::In.ReadToEnd()|ConvertFrom-Json
$path=[string]$r.path
$directory=[IO.Directory]::Exists($path)
$acl=if($directory){[IO.Directory]::GetAccessControl($path)}else{[IO.File]::GetAccessControl($path)}
if($r.action -eq 'broaden'){
  $acl.SetAccessRuleProtection($true,$true)
  $inherit=if($directory){[Security.AccessControl.InheritanceFlags]3}else{[Security.AccessControl.InheritanceFlags]0}
  $rule=[Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-5-11'),[Security.AccessControl.FileSystemRights]::Modify,$inherit,[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow)
  $acl.AddAccessRule($rule)
  if($directory){[IO.Directory]::SetAccessControl($path,$acl)}else{[IO.File]::SetAccessControl($path,$acl)}
}
$rules=@($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])|ForEach-Object{@{sid=$_.IdentityReference.Value;rights=[int]$_.FileSystemRights;inherited=$_.IsInherited}})
@{protected=$acl.AreAccessRulesProtected;sddl=$acl.GetSecurityDescriptorSddlForm([Security.AccessControl.AccessControlSections]::All);rules=$rules;user=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value}|ConvertTo-Json -Compress -Depth 5
`;
  const child = execFile(join(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe"),
    ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
    { windowsHide: true, encoding: "utf8", timeout: 10000, maxBuffer: 65536 });
  child.stdin.end(JSON.stringify({ path: toNamespacedPath(path), action }));
  const { stdout } = await new Promise((resolve, reject) => {
    let stdout = "", stderr = "";
    child.stdout.on("data", data => { stdout += data; }); child.stderr.on("data", data => { stderr += data; });
    child.once("error", reject); child.once("close", code => code === 0 ? resolve({ stdout }) : reject(new Error(`ACL inspection failed (${code}): ${stderr}`)));
  });
  return JSON.parse(stdout.replace(/^\uFEFF/u, "").trim());
}

function assertPrivate(result, installation = false, inherited = false) {
  assert.equal(result.protected, !inherited);
  const full = new Set([result.user, "S-1-5-18", "S-1-5-32-544"]);
  const capabilities = new Set([
    "S-1-15-3-1024-3424233489-972189580-2057154623-747635277-1604371224-316187997-3786583170-1043257646",
    "S-1-15-3-1024-2302894289-466761758-1166120688-1039016420-2430351297-4240214049-4028510897-3317428798"
  ]);
  assert.equal(result.rules.length, full.size + (installation ? capabilities.size : 0));
  for (const rule of result.rules) {
    assert.equal(rule.inherited, inherited);
    if (full.has(rule.sid)) { assert.equal(rule.rights, 0x1f01ff); full.delete(rule.sid); }
    else { assert.equal(installation, true); assert.equal(capabilities.delete(rule.sid), true); assert.equal(rule.rights, 0x1200a9); }
  }
  assert.equal(full.size, 0);
  if (installation) assert.equal(capabilities.size, 0);
}

test("actual Windows directory protection removes broad and protected descendant grants without changing data", { skip: process.platform !== "win32", timeout: 45000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-private-directory-"));
  try {
    const nested = join(root, "explicit"), data = join(nested, "data.bin");
    await mkdir(nested); await writeFile(data, "retained synthetic browser state");
    await security(root, "broaden"); await security(nested, "broaden");
    await protectWindowsDirectory(root);
    for (const path of [root, nested, data]) assertPrivate(await security(path), false, path !== root);
    const bytes = await readFile(data), marker = await readFile(join(root, ".maskpilot-private-directory-v1"));
    await protectWindowsDirectory(root);
    assert.deepEqual(await readFile(data), bytes); assert.deepEqual(await readFile(join(root, ".maskpilot-private-directory-v1")), marker);
    assert.ok(marker.toString("utf8").startsWith("maskpilot.private-directory/v2:"));
    await writeFile(join(root, ".maskpilot-private-directory-v1"), marker.toString("utf8").replace("maskpilot.private-directory/v2:", "maskpilot.private-directory/v1:"));
    await security(nested, "broaden");
    await protectWindowsDirectory(root); assertPrivate(await security(nested), false, true); assertPrivate(await security(data), false, true);
    const copy = await mkdtemp(join(tmpdir(), "maskpilot-private-directory-copy-"));
    try {
      await copyFile(join(root, ".maskpilot-private-directory-v1"), join(copy, ".maskpilot-private-directory-v1"));
      await protectWindowsDirectory(copy); assertPrivate(await security(copy));
      assert.notDeepEqual(await readFile(join(copy, ".maskpilot-private-directory-v1")), marker);
    } finally { await rm(copy, { recursive: true, force: true }); }
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("actual Windows directory protection rejects links and invalid roots without touching foreign objects", { skip: process.platform !== "win32", timeout: 45000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-private-directory-"));
  const outside = await mkdtemp(join(tmpdir(), "maskpilot-private-directory-outside-"));
  try {
    const foreign = join(outside, "foreign.bin"); await writeFile(foreign, "foreign retained data");
    const beforeDirectory = await security(outside), beforeFile = await security(foreign), bytes = await readFile(foreign);
    const junction = join(root, "junction"); await symlink(outside, junction, "junction");
    await assert.rejects(protectWindowsDirectory(root)); await unlink(junction);
    const hardlink = join(root, "hardlink"); await link(foreign, hardlink);
    await assert.rejects(protectWindowsDirectory(root)); await unlink(hardlink);
    await assert.rejects(protectWindowsDirectory(foreign)); await assert.rejects(protectWindowsDirectory(join(root, "missing")));
    assert.deepEqual(await security(outside), beforeDirectory); assert.deepEqual(await security(foreign), beforeFile); assert.deepEqual(await readFile(foreign), bytes);
  } finally { await rm(root, { recursive: true, force: true }); await rm(outside, { recursive: true, force: true }); }
});

test("actual Windows installation protection grants only native sandbox read capabilities", { skip: process.platform !== "win32", timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-private-directory-"));
  try {
    const data = join(root, "payload.bin"); await writeFile(data, "immutable synthetic build input");
    await security(root, "broaden"); await protectWindowsDirectory(root, "installation");
    assertPrivate(await security(root), true); assertPrivate(await security(data), true, true);
    assert.equal(await readFile(data, "utf8"), "immutable synthetic build input");
    await assert.rejects(readFile(join(root, ".maskpilot-private-directory-v1")), { code: "ENOENT" });
    const configuration = join(root, "configuration-inputs"); await mkdir(configuration);
    await writeFile(join(configuration, "input.json"), "{}");
    await protectWindowsDirectory(configuration, "data", false); assertPrivate(await security(configuration));
    await assert.rejects(readFile(join(configuration, ".maskpilot-private-directory-v1")), { code: "ENOENT" });
    assert.equal(await readFile(join(configuration, "input.json"), "utf8"), "{}");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("actual Windows protection handles long Unicode roots and refuses busy migration without changing descendant ACLs", { skip: process.platform !== "win32", timeout: 45000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-private-directory-"));
  try {
    const long = join(root, "Unicode-中🚀-" + "a".repeat(110), "retained-" + "b".repeat(100));
    assert.ok(long.length > 260); await mkdir(long, { recursive: true });
    const data = join(long, "state.bin"); await writeFile(data, "retained Unicode state");
    await protectWindowsDirectory(long); assertPrivate(await security(long)); assertPrivate(await security(data), false, true);
    await security(root, "broaden");
    const busy = join(root, "busy"); await mkdir(busy); const busyFile = join(busy, "state.bin"); await writeFile(busyFile, "busy retained state");
    const held = await open(busyFile, "r");
    const before = await security(busyFile), beforeDirectory = await security(busy);
    try { await assert.rejects(protectWindowsDirectory(busy), error => error.code === "EBUSY"); assert.deepEqual(await security(busyFile), before); assert.deepEqual(await security(busy), beforeDirectory); }
    finally { await held.close(); }
    assert.equal(await readFile(busyFile, "utf8"), "busy retained state");
    await protectWindowsDirectory(busy); assertPrivate(await security(busyFile), false, true);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("unavailable Windows directory provider preserves existing ACL and data and permits later recovery", { skip: process.platform !== "win32", timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-private-directory-"));
  try {
    const data = join(root, "existing.bin"); await writeFile(data, "existing synthetic data");
    const before = await security(root), beforeFile = await security(data);
    const { stdout } = await promisify(execFile)(process.execPath,
      ["--import", "tsx", fileURLToPath(import.meta.url), "provider-unavailable", root],
      { windowsHide: true, encoding: "utf8", timeout: 20000, maxBuffer: 65536 });
    assert.deepEqual(JSON.parse(stdout.trim()), { unavailableRejected: true });
    assert.deepEqual(await security(root), before); assert.deepEqual(await security(data), beforeFile);
    assert.equal(await readFile(data, "utf8"), "existing synthetic data");
    await protectWindowsDirectory(root); assertPrivate(await security(root));
    assert.equal(await readFile(data, "utf8"), "existing synthetic data");
  } finally { await rm(root, { recursive: true, force: true }); }
});
