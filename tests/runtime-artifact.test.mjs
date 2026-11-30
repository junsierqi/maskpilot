import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, readFile, rm, mkdir, realpath, symlink, unlink, lstat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { register } from "tsx/esm/api";
register();
const { parseRuntimeArtifactManifest } = await import("../src/browser-carriers/index.ts");
const { verifyChromiumRuntimeArtifact, RuntimeArtifactVerificationError } = await import("../src/runtime-adapter/index.ts");
const hash = value => createHash("sha256").update(value).digest("hex");
const value = () => ({ schemaVersion: 1, product: "MaskPilot", contracts: ["cookie-store-state/v1"], executable: "chrome.exe", engineProduct: "Chrome/149.0.7827.115", files: { "chrome.exe": hash("native"), "chrome.dll": hash("library") } });

test("unverified required launch contracts reject before Profile directory or private input creation", async () => {
  const { createChromiumProcessRuntimeAdapter } = await import("../src/runtime-adapter/index.ts");
  const root = await mkdtemp(join(tmpdir(), "maskpilot-artifact-before-profile-"));
  try {
    const exe = join(root, "chrome.exe"), profileRoot = join(root, "profiles"), privateRoot = join(root, "private-inputs");
    await writeFile(exe, "native"); await writeFile(join(root, "chrome.dll"), "library");
    await writeFile(join(root, "maskpilot-runtime.json"), JSON.stringify(value()));
    const adapter = createChromiumProcessRuntimeAdapter({ defaultExecutablePath: exe, defaultUserDataRoot: profileRoot, defaultRuntimeConfigRoot: privateRoot });
    await assert.rejects(adapter.launch({ sessionId: "not-started", plan: { id: "plan", profileId: "owner", requirements: [] }, requestedAt: new Date() }), RuntimeArtifactVerificationError);
    for (const directory of [profileRoot, privateRoot]) await assert.rejects(lstat(directory), error => error.code === "ENOENT");
    if (process.platform === "win32") {
      const required = ["cookie-store-state/v1", "runtime-config-ownership/v1", "windows-storage-path/v1",
        "windows-profile-directory/v1", "windows-network-sandbox/v1", "private-debugger-capability/v1", "native-shutdown-ack/v2"];
      for (const missing of required) {
        await writeFile(join(root, "maskpilot-runtime.json"), JSON.stringify({ ...value(), contracts: required.filter(contract => contract !== missing) }));
        await assert.rejects(adapter.launch({ sessionId: "missing-" + missing, plan: { id: "plan", profileId: "owner", requirements: [] }, requestedAt: new Date() }), RuntimeArtifactVerificationError);
        for (const directory of [profileRoot, privateRoot]) await assert.rejects(lstat(directory), error => error.code === "ENOENT");
      }
      await writeFile(join(root, "maskpilot-runtime.json"), JSON.stringify({ ...value(), contracts: required }));
      await assert.rejects(adapter.launch({ sessionId: "missing-directory-provider", plan: { id: "plan", profileId: "owner", requirements: [] }, requestedAt: new Date() }), /directory protection is unavailable/);
      for (const directory of [profileRoot, privateRoot]) await assert.rejects(lstat(directory), error => error.code === "ENOENT");
      await writeFile(join(root, "maskpilot-runtime.json"), JSON.stringify(value()));
    }
    const existing = join(root, "existing"); await mkdir(existing);
    const sentinel = join(existing, "retained.json"), bytes = Buffer.from('{"retained":"before rejected launch"}'); await writeFile(sentinel, bytes);
    await assert.rejects(adapter.launch({ sessionId: "also-not-started", plan: { id: "plan", profileId: "owner", requirements: [] }, userDataDir: existing, requestedAt: new Date() }), RuntimeArtifactVerificationError);
    assert.deepEqual(await readFile(sentinel), bytes);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("coalesced and cached artifact verification enforces each caller's required contracts independently", async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-artifact-contract-"));
  const exe = join(root, "chrome.exe"), manifest = join(root, "maskpilot-runtime.json");
  const denied = result => { assert.equal(result.status, "rejected"); assert.ok(result.reason instanceof RuntimeArtifactVerificationError); };
  try {
    await writeFile(exe, "native"); await writeFile(join(root, "chrome.dll"), "library");
    await writeFile(manifest, JSON.stringify(value()));
    for (const requiredFirst of [false, true]) {
      const requests = requiredFirst ? [["media-metadata/v1"], []] : [[], ["media-metadata/v1"]];
      const results = await Promise.allSettled(requests.map(contracts => verifyChromiumRuntimeArtifact(exe, contracts)));
      assert.equal(results[requiredFirst ? 1 : 0].status, "fulfilled");
      denied(results[requiredFirst ? 0 : 1]);
    }
    await writeFile(manifest, JSON.stringify({ ...value(), contracts: [...value().contracts, "media-metadata/v1"] }));
    assert.equal(await verifyChromiumRuntimeArtifact(exe, ["media-metadata/v1"]), await realpath(exe));
    await writeFile(manifest, JSON.stringify(value()));
    await assert.rejects(verifyChromiumRuntimeArtifact(exe, ["media-metadata/v1"]), RuntimeArtifactVerificationError);
    assert.equal(await verifyChromiumRuntimeArtifact(exe), await realpath(exe));
  } finally { await rm(root, { recursive: true, force: true }); }
});
test("native artifact codec rejects unsupported contracts, unsafe paths and ambiguous file identities", () => {
  assert.ok(Object.isFrozen(parseRuntimeArtifactManifest(value()).files));
  for (const update of [ { schemaVersion: 2 }, { contracts: [] }, { executable: "../chrome.exe" }, { executable: "C:/chrome.exe" },
    { files: { "chrome.exe": "invalid" } }, { files: { "chrome.exe": hash("native"), "CHROME.EXE": hash("native") } },
    { engineProduct: "invented" }, { files: { "chrome.exe": hash("native"), "maskpilot-runtime.json": hash("manifest") } }, { extra: true } ]) {
    assert.throws(() => parseRuntimeArtifactManifest({ ...value(), ...update }));
  }
});
test("native package verification checks complete hashes, cache invalidation, missing evidence and escaping assets", async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-artifact-test-"));
  assert.equal(dirname(root), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-artifact-test-"));
  const packageRoot = join(root, "package"); await mkdir(packageRoot);
  const exe = join(packageRoot, "chrome.exe"), manifest = join(packageRoot, "maskpilot-runtime.json"), dll = join(packageRoot, "chrome.dll");
  const denied = () => assert.rejects(verifyChromiumRuntimeArtifact(exe), error => error instanceof RuntimeArtifactVerificationError && error.code === "MP_RUNTIME_ARTIFACT_UNVERIFIED");
  try {
    await writeFile(exe, "native"); await writeFile(dll, "library");
    await denied();
    await writeFile(manifest, JSON.stringify(value()));
    await Promise.all([verifyChromiumRuntimeArtifact(exe), verifyChromiumRuntimeArtifact(exe)]);
    assert.equal(await verifyChromiumRuntimeArtifact(exe), await realpath(exe));
    const alias = join(root, "package-alias");
    await symlink(packageRoot, alias, process.platform === "win32" ? "junction" : "dir");
    try { assert.equal(await verifyChromiumRuntimeArtifact(join(alias, "chrome.exe")), await realpath(exe)); }
    finally { await unlink(alias); }
    const large = Buffer.alloc(2 * 1024 * 1024 + 19, 149);
    await writeFile(dll, large);
    await writeFile(manifest, JSON.stringify({ ...value(), files: { ...value().files, "chrome.dll": hash(large) } }));
    await verifyChromiumRuntimeArtifact(exe);
    large[large.length - 1] = 122; await writeFile(dll, large); await denied();
    await writeFile(manifest, JSON.stringify(value()));
    await writeFile(dll, "changed"); await denied();
    await writeFile(dll, "library"); await verifyChromiumRuntimeArtifact(exe);
    await writeFile(manifest, JSON.stringify({ ...value(), executable: "other.exe" })); await denied();
    await writeFile(manifest, JSON.stringify(value()));
    await rm(dll); await denied();
    // A directory leaf is not a runtime file, even when its parent is valid.
    await mkdir(dll); await denied(); await rm(dll, { recursive: true });
    const outside = join(root, "outside"); await mkdir(outside); await writeFile(join(outside, "chrome.dll"), "library");
    const inside = join(packageRoot, "assets"); await mkdir(inside); await writeFile(join(inside, "chrome.dll"), "library");
    await symlink(inside, join(packageRoot, "linked"), process.platform === "win32" ? "junction" : "dir");
    await writeFile(manifest, JSON.stringify({ ...value(), files: { "chrome.exe": hash("native"), "linked/chrome.dll": hash("library") } }));
    await verifyChromiumRuntimeArtifact(exe);
    await unlink(join(packageRoot, "linked"));
    await symlink(outside, join(packageRoot, "linked"), process.platform === "win32" ? "junction" : "dir");
    await writeFile(manifest, JSON.stringify({ ...value(), files: { "chrome.exe": hash("native"), "linked/chrome.dll": hash("library") } }));
    await denied(); await unlink(join(packageRoot, "linked"));
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("artifact verification retains complete hashes across empty small-file and stream boundaries", async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-artifact-boundary-"));
  try {
    const files = Object.create(null); await mkdir(join(root, "generated"));
    const assets = [["chrome.exe", Buffer.from("native")], ...[0, 65535, 65536, 65537].map(size => [`generated/${size}.bin`, Buffer.alloc(size, size % 251)]),
      ...Array.from({ length: 96 }, (_, index) => [`generated/asset-${index}.js`, Buffer.from(`runtime-${index}`)])];
    for (const [name, bytes] of assets) { await writeFile(join(root, name), bytes); files[name] = hash(bytes); }
    await writeFile(join(root, "maskpilot-runtime.json"), JSON.stringify({ ...value(), files }));
    const exe = join(root, "chrome.exe"); await Promise.all([verifyChromiumRuntimeArtifact(exe), verifyChromiumRuntimeArtifact(exe)]);
    for (const [name, bytes] of assets.slice(1, 5)) {
      const changed = bytes.length ? Buffer.from(bytes) : Buffer.from([1]); if (bytes.length) changed[changed.length - 1] ^= 1;
      await writeFile(join(root, name), changed);
      await assert.rejects(verifyChromiumRuntimeArtifact(exe), RuntimeArtifactVerificationError);
      await writeFile(join(root, name), bytes); await verifyChromiumRuntimeArtifact(exe);
    }
    await writeFile(join(root, "generated/asset-95.js"), "modified");
    await assert.rejects(verifyChromiumRuntimeArtifact(exe), RuntimeArtifactVerificationError);
  } finally { await rm(root, { recursive: true, force: true }); }
});



test("mock adapter package failure retains an artifact-specific public error without private cause data", async () => {
  const { createMaskPilotApplication } = await import("../src/automation-api/composition.ts");
  const failure = new RuntimeArtifactVerificationError({ cause: new Error("private deployment path and native detail") });
  const app = createMaskPilotApplication({ runtimeAdapter: {
    kind: "chromium", launch: async () => { throw failure; }, status: async () => undefined,
    shutdown: async () => { throw new Error("No native process should have started."); },
    attachCdp: async () => { throw new Error("No native session."); }
  } });
  await app.seedProfileResources({ profileId: "profile", profileName: "Profile", fingerprintId: "fp", browserStorageId: "bs", proxyId: "proxy", runtimeSettingsId: "settings" });
  assert.equal((await app.profiles.launch("profile")).status, "failed");
  const logs = JSON.stringify(await app.operationalEvidence.launchLogs("profile"));
  assert.ok(logs.includes(failure.code));
  assert.ok(logs.includes(failure.message));
  assert.ok(!logs.includes("COOKIE_STORE"));
  assert.ok(!logs.includes("private deployment path"));
});
