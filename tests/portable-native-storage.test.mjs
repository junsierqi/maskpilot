import "../scripts/artifacts/environment.mjs";
import test from "node:test";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { register } from "tsx/esm/api";
register();
const { decodeNativeStorageString: decode, encodeNativeStorageString: encode, portableInspectionSnapshot, capturePortableProfileStorage, restorePortableProfileStorage, describeProfileStorageRuntime } = await import("../src/runtime-adapter/portable-profile-storage.ts");
const { createProfileStorageInspectionPlan } = await import("../src/browser-bridge/index.ts");

test("logical capture refuses an older Native contract before touching source storage", async () => {
  const { mkdtemp, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os"), { join } = await import("node:path");
  const root = await mkdtemp(join(tmpdir(), "maskpilot-cookie-encoding-capability-"));
  try {
    const executable = join(root, "chrome.exe"), bytes = Buffer.from("non-executable contract fixture");
    await writeFile(executable, bytes);
    const manifest = { schemaVersion: 1, product: "MaskPilot", executable: "chrome.exe", engineProduct: "Chrome/149.0.7827.115",
      contracts: ["cookie-store-state/v1", "managed-session-cookies/v1", "portable-local-storage/v1"], files: { "chrome.exe": createHash("sha256").update(bytes).digest("hex") } };
    await writeFile(join(root, "maskpilot-runtime.json"), JSON.stringify(manifest));
    assert.equal((await describeProfileStorageRuntime(executable)).portableStorage, false);
    const parent = { id: "source-plan", profileId: "source", requirements: [], storageTransfer: { direction: "export", browserStorageId: "bs", fingerprintId: "fp" } };
    await assert.rejects(capturePortableProfileStorage({ plan: parent, inspectionPlan: createProfileStorageInspectionPlan(parent, "b22f0000-0000-4000-8000-000000000009"), executablePath: executable,
      userDataRoot: join(root, "unused"), protection: { secureDirectory: async () => assert.fail("No source/private storage mutation before missing-contract refusal") } }, {}), error => error.code === "MP_RUNTIME_ARTIFACT_UNVERIFIED");
    manifest.contracts.push("cookie-encoding-validation/v1");
    await writeFile(join(root, "maskpilot-runtime.json"), JSON.stringify(manifest));
    assert.equal((await describeProfileStorageRuntime(executable)).portableStorage, true);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("native LocalStorage tagged strings preserve exact code units independently of either browser database version", () => {
  for (const value of ["", "ASCII", "\u0080\u00ff", "\u4e2d\ud83d\ude80", "\u0000\ud800\udfff"]) assert.equal(decode(encode(value)), value);
  assert.equal(decode(Buffer.from([1, 0, 128, 255]).toString("base64")), "\u0000\u0080\u00ff");
  for (const value of [null, "", "!!!!", Buffer.from([2, 1]).toString("base64"), Buffer.from([0, 1]).toString("base64")]) assert.throws(() => decode(value));
});

test("storage inspection clones only inert stores while the complete original snapshot retains all files", () => {
  const contents = {
    "Local State": JSON.stringify({ os_crypt: { encrypted_key: Buffer.from("DPAPI-fixture-key").toString("base64") } }),
    "Last Version": "149.0.7827.115", "Default/Network/Cookies": "fixture database",
    "DEFAULT/Local Storage/leveldb/CURRENT": "fixture leveldb", "Default/Service Worker/ScriptCache/script.js": "must not enter inspection",
    "Default/Extensions/extension/script.js": "must not enter inspection", "Default/Preferences": "must not enter inspection"
  };
  const names = ["Default", "Default/Network", "Default/Local Storage", "Default/Local Storage/leveldb", "Default/Service Worker", "Default/Service Worker/ScriptCache", "Default/Extensions", "Default/Extensions/extension"];
  const files = Object.entries(contents).map(([path, text]) => { const b = Buffer.from(text); return { path, bytes: b.length, content: b.toString("base64"), sha256: createHash("sha256").update(b).digest("hex"), modifiedAt: 1 }; });
  const original = { format: "maskpilot.native-profile/v1", platform: "win32", engineProduct: "Chrome/149.0.7827.115", masterKey: Buffer.alloc(32).toString("base64"), rawBytes: files.reduce((n, f) => n + f.bytes, 0), files, directories: names.map(path => ({ path, modifiedAt: 1 })), operationalExclusions: [] };
  const clone = portableInspectionSnapshot(original);
  assert.equal(original.files.length, 7); assert.equal(clone.files.length, 4);
  assert.ok(clone.files.some(f => f.path === "DEFAULT/Local Storage/leveldb/CURRENT"));
  assert.ok(clone.directories.some(f => f.path === "Default/Local Storage/leveldb"));
  assert.ok(!clone.files.some(f => /Service Worker|Extensions|Preferences/.test(f.path)));
  assert.equal(clone.rawBytes, clone.files.reduce((n, f) => n + f.bytes, 0));
});

test("Bridge transient storage jobs keep their parent ownership and enforce a fresh offline import identity", () => {
  const parent = { id: "parent-plan", profileId: "source", requirements: [], target: "chromium", createdAt: new Date(), storageTransfer: { direction: "export", browserStorageId: "source-storage", fingerprintId: "source-fp" } };
  const token = "b22f0000-0000-4000-8000-000000000001", plan = createProfileStorageInspectionPlan(parent, token);
  assert.equal(plan.storageTransfer.parentProfileId, parent.profileId); assert.equal(plan.storageTransfer.offlineInspection, true);
  assert.equal(plan.storageTransfer.fingerprintId, "source-fp"); assert.equal(plan.storageTransfer.direction, "import");
  assert.notEqual(plan.profileId, parent.profileId); assert.equal(parent.storageTransfer.direction, "export");
  assert.throws(() => createProfileStorageInspectionPlan(parent, "invalid"));
});

test("portable helper shares the normal native shutdown allowance without extending its bounded job", async () => {
  const source = await readFile("src/runtime-adapter/portable-profile-storage.ts", "utf8");
  assert.match(source, /waitForChromiumExit\(child!, CHROMIUM_NORMAL_SHUTDOWN_GRACE_MS\)/u);
  assert.match(source, /setTimeout\(\(\) => reject\(new NativeProfileTransferError\("unavailable"\)\), 120000\)/u);
});

test("Adapter rejects absent or mismatched Bridge-owned inspection and offline import plans before dependencies", async () => {
  const parent = { id: "parent-plan", profileId: "source", requirements: [], target: "chromium", createdAt: new Date(), storageTransfer: { direction: "export", browserStorageId: "source-storage", fingerprintId: "source-fp" } };
  const request = { plan: parent, executablePath: "unused.exe", userDataRoot: "unused", protection: { secureDirectory: async () => assert.fail("No filesystem mutation before plan validation") } };
  await assert.rejects(capturePortableProfileStorage(request, {}), error => error.reason === "invalid");
  const inspectionPlan = createProfileStorageInspectionPlan(parent, "b22f0000-0000-4000-8000-000000000001");
  for (const change of [{ parentProfileId: "foreign" }, { browserStorageId: "foreign" }, { fingerprintId: "foreign" }, { offlineInspection: undefined }]) await assert.rejects(capturePortableProfileStorage({ ...request, inspectionPlan: { ...inspectionPlan, storageTransfer: { ...inspectionPlan.storageTransfer, ...change } } }, {}), error => error.reason === "invalid");
  await assert.rejects(restorePortableProfileStorage({ ...request, plan: { ...parent, storageTransfer: { ...parent.storageTransfer, direction: "import", transactionId: "b22f0000-0000-4000-8000-000000000001" } } }, {}), error => error.reason === "invalid");
});

test("Native LocalStorage canonical encoding selects the same backend key bytes as both renderers", () => {
  for (const [value, expected] of [["", [1]], ["A", [1, 65]], ["\u0000\u0080\u00ff", [1, 0, 128, 255]], ["\u4e2d", [0, 0x2d, 0x4e]], ["\ud800", [0, 0, 0xd8]]]) assert.deepEqual([...Buffer.from(encode(value), "base64")], expected);
});
