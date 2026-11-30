import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm, symlink, link } from "node:fs/promises";
import { join, resolve, relative } from "node:path";
import { tmpdir } from "node:os";
import { createHash } from "node:crypto";
import { tsImport } from "tsx/esm/api";

const native = await tsImport("../src/runtime-adapter/profile-transfer.ts", import.meta.url);
const directories = await tsImport("../src/runtime-adapter/profile-directory.ts", import.meta.url);
const engineProduct = "Chrome/149.0.7827.115", key = Buffer.alloc(32, 37);
const deps = { platform: "win32", inspect: async () => ({ state: "absent", source: "native-process-list" }), engine: async () => engineProduct };
const plan = (id, direction) => ({ id: "fixture-plan", profileId: id, target: "chromium", createdAt: new Date(), requirements: [], storageTransfer: { direction, browserStorageId: id + "-bs", fingerprintId: "stable-fixture-fp" } });

async function fixture(run) {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-native-transfer-fixture-"));
  assert.ok(relative(resolve(tmpdir()), root).startsWith("maskpilot-native-transfer-fixture-"));
  try {
    const sourceRoot = join(root, "source"), targetRoot = join(root, "target");
    const { path: source } = await directories.resolveRuntimeProfileDirectory({ profileId: "source", userDataRoot: sourceRoot });
    const data = new Map([
      ["Local State", Buffer.from(JSON.stringify({ os_crypt: { encrypted_key: Buffer.concat([Buffer.from("DPAPI"), Buffer.from("source-wrapped-key")]).toString("base64"), audit_enabled: true } }))],
      ["Last Version", Buffer.from("149.0.7827.115")],
      ["Default/Network/Cookies", Buffer.from("fixture all-origin cookie database")],
      ["Default/Local Storage/leveldb/000003.log", Buffer.from("fixture origin a and b storage")],
      ["Default/IndexedDB/https_b.example_0.indexeddb.leveldb/000003.log", Buffer.from("fixture indexed state")],
      ["Default/Service Worker/Database/000003.log", Buffer.from("fixture worker state")],
      ["Default/Cache/Cache_Data/data_0", Buffer.from("fixture cache state")],
      ["Default/Session Storage/000003.log", Buffer.from("fixture session state")]
    ]);
    for (const [path, bytes] of data) { const parts = path.split("/"); parts.pop(); await mkdir(join(source, ...parts), { recursive: true }); await writeFile(join(source, ...path.split("/")), bytes); }
    await mkdir(join(source, "Default", "empty-directory"));
    await writeFile(join(source, "DevToolsActivePort"), "private fixture endpoint");
    const protection = { protect: async value => { assert.deepEqual(value, key); return Buffer.from("target-wrapped-key"); }, unprotect: async value => { assert.equal(value.toString(), "source-wrapped-key"); return Buffer.from(key); }, secureDirectory: async () => {} };
    const request = { plan: plan("source", "export"), executablePath: join(root, "fixture.exe"), userDataRoot: sourceRoot, protection };
    await run({ root, source, sourceRoot, targetRoot, data, protection, request });
  } finally { await rm(root, { recursive: true, force: true }); }
}

test("whole native fixture retains all origin databases and empty directories while rebinding ownership and key", () => fixture(async f => {
  const snapshot = await native.captureNativeProfile(f.request, deps);
  assert.equal(snapshot.files.length, f.data.size);
  assert.deepEqual(new Set(snapshot.files.map(x => x.path)), new Set(f.data.keys()));
  assert.ok(snapshot.directories.some(x => x.path === "Default/empty-directory"));
  assert.deepEqual(new Set(snapshot.operationalExclusions), new Set([".maskpilot-owner.json", "DevToolsActivePort"]));
  const restored = await native.restoreNativeProfile({ ...f.request, plan: plan("target", "import"), userDataRoot: f.targetRoot }, snapshot, deps);
  assert.equal(restored.fileCount, f.data.size);
  for (const [path, bytes] of f.data) {
    const actual = await readFile(join(restored.directory, ...path.split("/")));
    if (path !== "Local State") assert.deepEqual(actual, bytes);
    else { const state = JSON.parse(actual); assert.equal(Buffer.from(state.os_crypt.encrypted_key, "base64").toString(), "DPAPItarget-wrapped-key"); assert.equal(state.os_crypt.audit_enabled, false); }
    assert.deepEqual(await readFile(join(f.source, ...path.split("/"))), bytes, "source stays byte-identical");
  }
  assert.equal(JSON.parse(await readFile(join(restored.directory, ".maskpilot-owner.json"))).profileId, "target");
  assert.deepEqual(await readdir(join(restored.directory, "Default/empty-directory")), []);
  await assert.rejects(readFile(join(restored.directory, "DevToolsActivePort")));
  await assert.rejects(native.restoreNativeProfile({ ...f.request, plan: plan("target", "import"), userDataRoot: f.targetRoot }, snapshot, deps), native.NativeProfileTransferError);
  assert.deepEqual(await readFile(join(restored.directory, "Default/Network/Cookies")), f.data.get("Default/Network/Cookies"));
}));

test("native payload validation refuses traversal reserved names collisions corruption and missing data", () => fixture(async f => {
  const snapshot = await native.captureNativeProfile(f.request, deps);
  for (const path of ["../escape", "/absolute", "C:/escape", "Default\\escape", "Default/CON", "Default/data:stream", "Default/file.", "Default/../escape"]) {
    const bad = structuredClone(snapshot); bad.files[0].path = path;
    assert.throws(() => native.parseNativeProfileSnapshot(bad), native.NativeProfileTransferError);
  }
  for (const change of [x => x.files.push(structuredClone(x.files[0])), x => { x.files[0].sha256 = "0".repeat(64); }, x => { x.masterKey = "invalid"; }, x => { x.rawBytes++; }, x => { x.files = x.files.filter(f => f.path !== "Local State"); }, x => { x.extra = true; }, x => { x.files[0].content += "!"; }]) {
    const bad = structuredClone(snapshot); change(bad); assert.throws(() => native.parseNativeProfileSnapshot(bad), native.NativeProfileTransferError);
  }
}));

test("Windows case variants still rewrap the native key and rebind local download preferences", () => fixture(async f => {
  const snapshot = structuredClone(await native.captureNativeProfile(f.request, deps));
  snapshot.files.find(x => x.path === "Local State").path = "LOCAL STATE";
  const bytes = Buffer.from(JSON.stringify({ download: { default_directory: "source-machine" }, savefile: { default_directory: "source-machine" }, selectfile: { last_directory: "source-machine" } }));
  snapshot.files.push({ path: "default/PREFERENCES", bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex"), content: bytes.toString("base64"), modifiedAt: 1 }); snapshot.rawBytes += bytes.length;
  const downloadDirectory = join(f.targetRoot, "local-downloads");
  const restored = await native.restoreNativeProfile({ ...f.request, plan: plan("case-target", "import"), userDataRoot: f.targetRoot, downloadDirectory }, snapshot, deps);
  const local = JSON.parse(await readFile(join(restored.directory, "LOCAL STATE")));
  assert.equal(Buffer.from(local.os_crypt.encrypted_key, "base64").toString(), "DPAPItarget-wrapped-key");
  const preferences = JSON.parse(await readFile(join(restored.directory, "default/PREFERENCES")));
  assert.equal(preferences.download.default_directory, resolve(downloadDirectory)); assert.equal(preferences.savefile.default_directory, resolve(downloadDirectory)); assert.equal(preferences.selectfile.last_directory, resolve(downloadDirectory));
}));

test("active sources changed inventories and unportable crypto fail without publishing a target", () => fixture(async f => {
  await assert.rejects(native.captureNativeProfile(f.request, { ...deps, inspect: async () => ({ state: "active" }) }), error => error.reason === "runtime-active");
  const mutate = { ...f.request, protection: { ...f.protection, unprotect: async value => { await writeFile(join(f.source, "Default/Network/Cookies"), "changed independently"); return f.protection.unprotect(value); } } };
  await assert.rejects(native.captureNativeProfile(mutate, deps), error => error.reason === "source-changed");
  const local = JSON.parse(await readFile(join(f.source, "Local State"))); local.os_crypt.app_bound_encrypted_key = "unportable"; await writeFile(join(f.source, "Local State"), JSON.stringify(local));
  await assert.rejects(native.captureNativeProfile(f.request, deps), error => error.reason === "unsupported-encryption");
}));

test("linked source entries and failed staged restoration cannot write outside the owned target", () => fixture(async f => {
  const snapshot = await native.captureNativeProfile(f.request, deps);
  await symlink(join(f.source, "Default"), join(f.source, "linked-directory"), process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(native.captureNativeProfile(f.request, deps), native.NativeProfileTransferError);
  await rm(join(f.source, "linked-directory"));
  await link(join(f.source, "Default/Network/Cookies"), join(f.source, "shared-database"));
  await assert.rejects(native.captureNativeProfile(f.request, deps), native.NativeProfileTransferError);
  const request = { ...f.request, plan: plan("new-owner", "import"), userDataRoot: f.targetRoot, protection: { ...f.protection, secureDirectory: async () => { throw new Error("fixture unavailable protection"); } } };
  await assert.rejects(native.restoreNativeProfile(request, snapshot, deps), native.NativeProfileTransferError);
  assert.deepEqual((await readdir(join(f.targetRoot, ".maskpilot-native-v1"))).filter(x => x !== ".layout.json"), []);
  await assert.rejects(native.restoreNativeProfile({ ...request, protection: f.protection }, snapshot, { ...deps, engine: async () => "Chrome/122.0.6261.112" }), error => error.reason === "incompatible");
}));
