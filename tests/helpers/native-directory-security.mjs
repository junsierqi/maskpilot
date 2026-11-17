import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep, toNamespacedPath } from "node:path";

/** Independent metadata observations/interventions confined to disposable Native fixtures. */
export async function directorySecurityFixture(root, paths, action = "read") {
  assert.ok(["read", "broaden"].includes(action));
  const actual = await realpath(root);
  assert.equal(dirname(actual).toLowerCase(), (await realpath(tmpdir())).toLowerCase());
  assert.ok(basename(actual).startsWith("maskpilot-directory-privacy-"));
  const scoped = [];
  for (const path of paths) {
    const info = await lstat(path); assert.ok(!info.isSymbolicLink() && info.nlink === 1);
    const target = await realpath(path), local = relative(actual, target);
    assert.ok(!isAbsolute(local) && local !== ".." && !local.startsWith(".." + sep));
    scoped.push(toNamespacedPath(target));
  }
  const script = String.raw`
$ErrorActionPreference='Stop'
$r=[Console]::In.ReadToEnd()|ConvertFrom-Json
$result=@($r.paths|ForEach-Object {
  $p=[string]$_;$directory=[IO.Directory]::Exists($p)
  $acl=if($directory){[IO.Directory]::GetAccessControl($p)}else{[IO.File]::GetAccessControl($p)}
  if($r.action -eq 'broaden'){
    $acl.SetAccessRuleProtection($true,$true)
    $inherit=if($directory){[Security.AccessControl.InheritanceFlags]3}else{[Security.AccessControl.InheritanceFlags]0}
    $acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.SecurityIdentifier]::new('S-1-5-11'),[Security.AccessControl.FileSystemRights]::Modify,$inherit,[Security.AccessControl.PropagationFlags]::None,[Security.AccessControl.AccessControlType]::Allow))
    if($directory){[IO.Directory]::SetAccessControl($p,$acl)}else{[IO.File]::SetAccessControl($p,$acl)}
  }
  @{protected=$acl.AreAccessRulesProtected;sddl=$acl.GetSecurityDescriptorSddlForm([Security.AccessControl.AccessControlSections]::Access);user=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value;rules=@($acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])|ForEach-Object{@{sid=$_.IdentityReference.Value;rights=[int]$_.FileSystemRights;inherited=$_.IsInherited}})}
})
ConvertTo-Json -InputObject $result -Depth 5 -Compress
`;
  return new Promise((complete, reject) => {
    const child = execFile(join(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe"),
      ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
      { windowsHide: true, encoding: "utf8", timeout: 10000, maxBuffer: 65536 }, (error, stdout) => {
        if (error) reject(error); else { try { complete(JSON.parse(stdout.replace(/^\uFEFF/u, "").trim())); } catch (error) { reject(error); } }
      });
    child.stdin.end(JSON.stringify({ paths: scoped, action }));
  });
}

/** Native bytes, not business parsing; explicitly omit only the provider's root cache metadata. */
export async function nativeDirectoryHashes(root) {
  const hashes = {}, actual = await realpath(resolve(root)); let count = 0, bytes = 0;
  async function visit(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name), info = await lstat(path);
      assert.ok(!info.isSymbolicLink() && info.nlink === 1);
      if (directory === actual && entry.name === ".maskpilot-private-directory-v1") continue;
      assert.ok(++count <= 5000);
      if (info.isDirectory()) await visit(path);
      else {
        assert.ok(info.isFile() && info.size <= 64 * 1024 * 1024); bytes += info.size; assert.ok(bytes <= 512 * 1024 * 1024);
        hashes[relative(actual, path).split(sep).join("/")] = createHash("sha256").update(await readFile(path)).digest("hex");
      }
    }
  }
  await visit(actual); return hashes;
}
