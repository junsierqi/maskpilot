import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { DESKTOP_MANIFEST, desktopFileInventory, isWithinDirectory, parseDesktopManifest, prepareDesktopChromiumDirectory, resolveDesktopCandidateOutput, verifyDesktopDistribution } from "../apps/desktop/src/distribution.js";

async function fixture(t) {
  const parent = resolve(artifactDirectory("tests"), "mp-093/distribution-unit");
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(join(parent, "owned-"));
  t.after(async () => { assert.equal(dirname(root), parent); await rm(root, { recursive: true, force: true }); });
  const paths = ["MaskPilot.exe", "resources/app/package.json", "resources/app/apps/desktop/src/electron-main.js",
    "resources/app/apps/desktop/src/electron-preload.cjs", "resources/app/apps/desktop/src/content-policy.js", "resources/app/renderer/index.html",
    "resources/app/runtime/scripts/local-api/start-local-api.js", "resources/app/runtime/node_modules/acorn/package.json",
    "resources/app/runtime/node_modules/undici/package.json", "resources/chromium/chrome.exe", "resources/chromium/maskpilot-runtime.json",
    "resources/app/runtime/src/persistence/windows-host.js", "resources/app/runtime/src/persistence/windows-assembly.js",
    "resources/app/runtime/src/persistence/native/file-lease.cs", "resources/app/runtime/src/persistence/native/host.json",
    `resources/app/runtime/src/persistence/native/p-${"a".repeat(24)}.dll`];
  for (const path of paths) { await mkdir(dirname(join(root, path)), { recursive: true }); await writeFile(join(root, path), "fixture:" + path); }
  const manifest = { schemaVersion: 1, product: "MaskPilot Desktop", target: "win32-x64", version: "0.1.0",
    electronVersion: "42.11.18", engineProduct: "Chrome/149.0.7827.115", executable: "MaskPilot.exe", files: await desktopFileInventory(root) };
  await writeFile(join(root, DESKTOP_MANIFEST), JSON.stringify(manifest));
  return { root, manifest };
}

test("Desktop fixture inventory verifies exact bytes and rejects same-size tampering, omissions and additions", async t => {
  const { root } = await fixture(t);
  assert.equal((await verifyDesktopDistribution(root)).version, "0.1.0");
  const executable = join(root, "MaskPilot.exe"), original = await readFile(executable);
  const changed = Buffer.from(original); changed[0] ^= 1; await writeFile(executable, changed);
  await assert.rejects(verifyDesktopDistribution(root), /integrity/);
  await writeFile(executable, original);
  await writeFile(join(root, "unexpected.js"), "extra executable content");
  await assert.rejects(verifyDesktopDistribution(root), /unexpected/);
  await rm(join(root, "unexpected.js"));
  await rm(executable);
  await assert.rejects(verifyDesktopDistribution(root), /missing/);
});

test("Desktop manifest rejects traversal, case aliases, wrong identity and malformed metadata before file reads", async t => {
  const { manifest } = await fixture(t);
  for (const path of ["../outside", "/absolute", "C:/outside", "a\\b", "a//b", "a/./b", "a/../b", "a/ending.", "maskpilot.exe", DESKTOP_MANIFEST]) {
    const changed = structuredClone(manifest);
    changed.files[path] = { size: 0, sha256: "0".repeat(64) };
    assert.throws(() => parseDesktopManifest(changed), /file entry/);
  }
  for (const change of [{ schemaVersion: 2 }, { version: {} }, { version: "" }, { target: "other" }, { executable: "other.exe" }, { electronVersion: false }, { engineProduct: "unobserved" }, { files: [] }]) {
    assert.throws(() => parseDesktopManifest({ ...manifest, ...change }), /Invalid/);
  }
  const incomplete = structuredClone(manifest); delete incomplete.files["resources/app/runtime/node_modules/undici/package.json"];
  assert.throws(() => parseDesktopManifest(incomplete), /required/);
  const invalidHash = structuredClone(manifest); invalidHash.files["MaskPilot.exe"].sha256 = "x".repeat(64);
  assert.throws(() => parseDesktopManifest(invalidHash), /file entry/);
});

test("Desktop manifest cannot omit or ambiguously select the owned persistence dependency", async t => {
  const { manifest } = await fixture(t);
  const prefix = "resources/app/runtime/src/persistence/";
  for (const path of Object.keys(manifest.files).filter(path => path.startsWith(prefix))) {
    const missing = structuredClone(manifest);
    delete missing.files[path];
    assert.throws(() => parseDesktopManifest(missing), /required|exactly one/);
  }
  const duplicate = structuredClone(manifest);
  duplicate.files[`${prefix}native/p-${"b".repeat(24)}.dll`] = { size: 0, sha256: "0".repeat(64) };
  assert.throws(() => parseDesktopManifest(duplicate), /exactly one/);
  const unsafe = structuredClone(manifest);
  const assembly = Object.keys(unsafe.files).find(path => path.endsWith(".dll"));
  unsafe.files[`${prefix}native/unbound.dll`] = unsafe.files[assembly];
  delete unsafe.files[assembly];
  assert.throws(() => parseDesktopManifest(unsafe), /exactly one/);
});

test("Desktop inventory counts inherited-property filenames and rejects added or altered bytes", async t => {
  const { root, manifest } = await fixture(t);
  for (const path of ["__proto__", "constructor", "toString"]) {
    await writeFile(join(root, path), "included file");
    await assert.rejects(verifyDesktopDistribution(root), /unexpected/);
    manifest.files = await desktopFileInventory(root);
    assert.equal(Object.hasOwn(manifest.files, path), true);
    assert.equal(manifest.files[path].size, Buffer.byteLength("included file"));
    await writeFile(join(root, DESKTOP_MANIFEST), JSON.stringify(manifest));
    assert.equal(Object.hasOwn((await verifyDesktopDistribution(root)).files, path), true);
    await writeFile(join(root, path), "altered bytes");
    await assert.rejects(verifyDesktopDistribution(root), /integrity/);
    await writeFile(join(root, path), "included file");
  }
});

test("Desktop inventory refuses linked directories and has explicit path containment boundaries", async t => {
  const { root } = await fixture(t);
  const target = join(root, "resources/chromium");
  await symlink(target, join(root, "linked-runtime"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(desktopFileInventory(root), /symbolic links/);
  assert.equal(isWithinDirectory(root, root), true);
  assert.equal(isWithinDirectory(root, join(root, "child")), true);
  assert.equal(isWithinDirectory(root, root + "-sibling"), false);
  assert.equal(isWithinDirectory(root, dirname(root)), false);
});

test("Desktop Chromium staging grants inherited native sandbox read/execute without write access", { skip: process.platform !== "win32" }, async t => {
  const { root } = await fixture(t);
  const stage = join(root, "native stage");
  await mkdir(stage);
  const { register } = await import("tsx/esm/api"); register();
  const { protectWindowsDirectory } = await import("../src/persistence/index.ts");
  await prepareDesktopChromiumDirectory(stage, protectWindowsDirectory);
  await prepareDesktopChromiumDirectory(stage, protectWindowsDirectory);
  await writeFile(join(stage, "probe.dll"), "native asset fixture");
  const { stdout } = await promisify(execFile)("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `
$ErrorActionPreference = 'Stop'
$paths = @($env:MASKPILOT_DESKTOP_ACL_TEST, (Join-Path $env:MASKPILOT_DESKTOP_ACL_TEST 'probe.dll'))
@($paths | ForEach-Object {
  (Get-Acl -LiteralPath $_).Access | ForEach-Object {
    $id = $_.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value
    if ($id.StartsWith('S-1-15-3-1024-')) {
      @{id=$id;rights=[int]$_.FileSystemRights;inherited=$_.IsInherited;type=[int]$_.AccessControlType}
    }
  }
}) | ConvertTo-Json -Compress
`], { env: { ...process.env, MASKPILOT_DESKTOP_ACL_TEST: stage }, windowsHide: true });
  const rules = JSON.parse(stdout.replace(/^\uFEFF/u, ""));
  const identities = [
    "S-1-15-3-1024-3424233489-972189580-2057154623-747635277-1604371224-316187997-3786583170-1043257646",
    "S-1-15-3-1024-2302894289-466761758-1166120688-1039016420-2430351297-4240214049-4028510897-3317428798"
  ];
  assert.equal(rules.length, 4, "Exactly two root entries and two inherited file entries");
  for (const identity of identities) {
    const selected = rules.filter(rule => rule.id === identity);
    assert.equal(selected.length, 2);
    assert.deepEqual(selected.map(rule => rule.inherited).sort(), [false, true]);
    for (const rule of selected) {
      assert.equal(rule.type, 0, "Allow only");
      assert.equal(rule.rights & 0x200A9, 0x200A9, "Read and execute");
      assert.equal(rule.rights & 0xD0116, 0, "No write, delete, ownership or ACL modification");
    }
  }
  await assert.rejects(prepareDesktopChromiumDirectory(stage), /provider is unavailable/);
  await assert.rejects(prepareDesktopChromiumDirectory(join(stage, "missing"), protectWindowsDirectory), /ENOENT/);
  await assert.rejects(prepareDesktopChromiumDirectory(join(stage, "probe.dll"), protectWindowsDirectory), /directory/);
});

test("Desktop output preflight rejects source overlap and junction aliases before creating parents", async t => {
  const { root } = await fixture(t);
  const repository = join(root, "repository"), source = join(repository, "src");
  await mkdir(source, { recursive: true });
  const nestedParent = join(source, "new-parent");
  await assert.rejects(resolveDesktopCandidateOutput(join(nestedParent, "candidate"), repository, [source]), /overlap/);
  await assert.rejects(lstat(nestedParent), /ENOENT/, "Rejected output must create no source directory");
  await assert.rejects(resolveDesktopCandidateOutput(repository, repository, [source]), /already exists/);
  await assert.rejects(resolveDesktopCandidateOutput(root, repository, [source]), /already exists/);
  const alias = join(root, "source-alias");
  await symlink(source, alias, process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(resolveDesktopCandidateOutput(join(alias, "new-parent", "candidate"), repository, [source]), /overlap/);
  await assert.rejects(lstat(nestedParent), /ENOENT/);
  const allowed = join(repository, "runtime", "new candidate");
  assert.equal(await resolveDesktopCandidateOutput(allowed, repository, [source]), allowed);
  await assert.rejects(lstat(dirname(allowed)), /ENOENT/, "Successful preflight also remains read-only");
  const existing = join(root, "prior candidate");
  await mkdir(existing); await writeFile(join(existing, "retained.txt"), "prior accepted output");
  await assert.rejects(resolveDesktopCandidateOutput(existing, repository, [source]), /already exists/);
  assert.equal(await readFile(join(existing, "retained.txt"), "utf8"), "prior accepted output");
  const sibling = join(root, "repository-copy", "candidate");
  assert.equal(await resolveDesktopCandidateOutput(sibling, repository, [source]), sibling);
});
