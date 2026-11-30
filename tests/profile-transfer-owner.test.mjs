import "../scripts/artifacts/environment.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { register } from "tsx/esm/api";
register();
const { createMaskPilotApplication } = await import("../src/automation-api/composition.ts");
const { createCookieSnapshot } = await import("../src/browser-storage/index.ts");
const { openTransferBytes, sealTransferBytes } = await import("../src/persistence/index.ts");
const { createProfileTransferService } = await import("../src/automation-api/composition/profile-transfer.ts");
const password = "fixture package password only";
function snapshot() {
  const files = [ ["Local State", JSON.stringify({ os_crypt: { encrypted_key: Buffer.from("DPAPIfixture").toString("base64") } })], ["Last Version", "149.0.7827.115"], ["Default/Local Storage/fixture", "all-origin-fixture"] ].map(([path, text]) => {
    const bytes = Buffer.from(text); return { path, bytes: bytes.length, content: bytes.toString("base64"), sha256: createHash("sha256").update(bytes).digest("hex"), modifiedAt: 1 };
  });
  return { format: "maskpilot.native-profile/v1", platform: "win32", engineProduct: "Chrome/149.0.7827.115", masterKey: Buffer.alloc(32, 2).toString("base64"),
    rawBytes: files.reduce((n, f) => n + f.bytes, 0), directories: ["Default", "Default/Local Storage"].map(path => ({ path, modifiedAt: 1 })), files, operationalExclusions: [] };
}
function fixtureAdapter() {
  const state = { restoreFail: false, cleanupFail: false, active: false, unavailable: false, restores: [], discards: [] };
  return Object.assign(state, { kind: "chromium", async launch() { throw Error("fixture does not launch"); }, async shutdown() {}, async status() {}, async attachCdp() {},
    async inspectProfile() { return { state: state.active ? "owned" : "absent", source: "fixture" }; }, async captureProfileStorage() { return snapshot(); },
    async validateProfileStorage() { if (state.unavailable) throw Error("fixture unavailable"); },
    async restoreProfileStorage(request, data) { state.restores.push({ request, data }); if (state.restoreFail) throw Error("fixture restore failure"); },
    async discardProfileStorageTransfer(request) { state.discards.push(request); if (state.cleanupFail) throw Error("fixture cleanup failure"); }
  });
}
async function pair(portable = false, targetPersistenceRoot) {
  const sourceAdapter = fixtureAdapter(), targetAdapter = fixtureAdapter();
  const source = createMaskPilotApplication({ runtimeAdapter: sourceAdapter }), target = createMaskPilotApplication({ runtimeAdapter: targetAdapter, ...(targetPersistenceRoot ? { persistenceRoot: targetPersistenceRoot } : {}) });
  await source.ready(); await target.ready();
  const seed = (app, id) => app.seedProfileResources({ profileId: id, profileName: id, fingerprintId: id + "-fp", browserStorageId: id + "-bs", proxyId: id + "-proxy", runtimeSettingsId: id + "-rs" });
  await seed(source, "source"); await seed(target, "blueprint");
  for (const [app, id] of [[source, "source"], [target, "blueprint"]]) await app.runtimeSettings.update(id + "-rs", { runtimeSettings: { paths: { userDataRoot: id + "/data", downloadRoot: id + "/downloads", productExecutablePath: "fixture-owned.exe" } } });
  await source.browserStorage.saveSnapshot(createCookieSnapshot({ id: "saved", browserStorageId: "source-bs", profileId: "source", name: "All saved", cookies: [{ name: "private", value: "fixture-cookie", url: "https://origin.example/" }] }));
  if (portable) {
    sourceAdapter.describeProfileStorageRuntime = async () => ({ engineProduct: "Chrome/149.0.7827.115", portableStorage: true });
    sourceAdapter.capturePortableProfileStorage = async () => ({ format: "maskpilot.browser-storage/v1", cookies: [
      { name: "ordinary", value: "fixture-private-session", url: "https://origin.example/", path: "/", secure: true, httpOnly: true },
      { name: "partition", value: "fixture-private-partition", url: "https://origin.example/", path: "/", secure: true, partitionKey: { topLevelSite: "https://top.example", hasCrossSiteAncestor: false } }
    ], localStorage: [{ storageKey: "https://origin.example/", entries: [["key", "fixture-private-storage"]] }] });
    targetAdapter.describeProfileStorageRuntime = async () => ({ engineProduct: "Chrome/122.0.6261.112", portableStorage: true });
    targetAdapter.inspectPortableProfileStorage = async data => ({ engineProduct: "Chrome/122.0.6261.112", unsupportedCookies: data.cookies.flatMap((cookie, index) => cookie.partitionKey ? [{ index, reason: "partition-dimension" }] : []) });
    targetAdapter.restorePortableProfileStorage = targetAdapter.restoreProfileStorage;
  }
  const exported = await source.exportProfile("source", { password, ...(portable ? { includePortable: true } : {}) });
  return { source, target, sourceAdapter, targetAdapter, exported, input: { data: exported.data, password, targetRuntimeSettingsId: "blueprint-rs", importId: randomUUID() } };
}
async function counts(app) { return { profiles: (await app.listProfiles()).length, fingerprints: (await app.fingerprints.list()).length, proxies: (await app.proxies.list()).length, settings: (await app.runtimeSettings.list()).length, storage: (await app.browserStorage.listReferences()).length }; }

test("whole Profile owner orchestration retains identity and all bound metadata with fresh target owners and replay receipt", async () => {
  const f = await pair(), before = await counts(f.source);
  const { importId: _importId, ...previewInput } = f.input;
  assert.equal((await f.target.previewProfileImport(previewInput)).fingerprintId, "source-fp");
  const { profile } = await f.target.importProfile(f.input), replay = await f.target.importProfile(f.input);
  assert.equal(replay.profile.id, profile.id); assert.equal(f.targetAdapter.restores.length, 1);
  assert.equal(profile.references.fingerprintId, "source-fp");
  for (const field of ["browserStorageId", "proxyId", "runtimeSettingsId"]) assert.notEqual(profile.references[field], (await f.source.profiles.read("source")).references[field]);
  const settings = await f.target.runtimeSettings.read(profile.references.runtimeSettingsId);
  assert.equal(settings.paths.userDataRoot, "blueprint/data"); assert.equal(settings.profileId, profile.id);
  const rows = await f.target.browserStorage.listSnapshots(profile.id, { includeSecrets: true });
  assert.equal(rows.length, 1); assert.equal(rows[0].cookies[0].value, "fixture-cookie"); assert.notEqual(rows[0].id, "saved");
  assert.equal(f.targetAdapter.restores[0].request.plan.storageTransfer.fingerprintId, "source-fp");
  assert.equal(f.targetAdapter.restores[0].data.files.length, 3); assert.deepEqual(await counts(f.source), before);
  const audits = await f.target.operationalEvidence.auditEvents();
  assert.ok(audits.some(x => x.category === "profile-transfer" && x.action === "profile.import"));
  assert.ok(!JSON.stringify(audits).includes("fixture-cookie")); assert.ok(!JSON.stringify(audits).includes(password));
});

test("invalid packages, unavailable targets and active sources preserve owners before native writes", async () => {
  const f = await pair(), baseline = await counts(f.target);
  for (const input of [{ ...f.input, password: "wrong password value" }, { ...f.input, data: "not-base64" }, { ...f.input, importId: "bad-id" }, { ...f.input, targetRuntimeSettingsId: "missing" }]) await assert.rejects(f.target.importProfile(input));
  f.targetAdapter.unavailable = true; await assert.rejects(f.target.importProfile(f.input)); f.targetAdapter.unavailable = false;
  const payload = JSON.parse((await openTransferBytes(Buffer.from(f.exported.data, "base64"), password)).toString());
  payload.fingerprint.schemaVersion = 9;
  const malformed = await sealTransferBytes(Buffer.from(JSON.stringify(payload)), password);
  await assert.rejects(f.target.importProfile({ ...f.input, data: malformed.toString("base64") }));
  f.sourceAdapter.active = true; await assert.rejects(f.source.exportProfile("source", { password }));
  assert.equal(f.targetAdapter.restores.length, 0); assert.deepEqual(await counts(f.target), baseline);
});

test("complete package scalar tags reject array coercion before creating owners or restoring native files", async () => {
  const f = await pair(), baseline = await counts(f.target);
  const original = JSON.parse((await openTransferBytes(Buffer.from(f.exported.data, "base64"), password)).toString());
  for (const mutate of [
    payload => { payload.format = ["maskpilot.profile/v1"]; },
    payload => { payload.operationalRuntimeExclusions = [["--remote-debugging-port"]]; },
    payload => { payload.browserStorage.initialization = { status: ["applied"], cookieCount: 0, cookies: [], createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString() }; },
    payload => { payload.browserStorage.snapshots[0].cookies[0].priority = ["High"]; }
  ]) {
    const payload = structuredClone(original); mutate(payload);
    const data = (await sealTransferBytes(Buffer.from(JSON.stringify(payload)), password)).toString("base64");
    await assert.rejects(f.target.importProfile({ ...f.input, data }), error => error.details?.reason === "profile-transfer-invalid");
    assert.deepEqual(await counts(f.target), baseline); assert.equal(f.targetAdapter.restores.length, 0);
  }
});

test("failed fresh imports roll back only their new owners and retry safely after deferred cleanup recovery", async () => {
  const f = await pair(), baseline = await counts(f.target);
  f.targetAdapter.restoreFail = true;
  await assert.rejects(f.target.importProfile(f.input), /rolled back/);
  assert.deepEqual(await counts(f.target), baseline); assert.equal(f.targetAdapter.discards.length, 1);
  f.targetAdapter.cleanupFail = true;
  await assert.rejects(f.target.importProfile(f.input), /cleanup could not be confirmed/);
  assert.equal((await f.target.listProfiles()).length, 1, "partial target is not a published Profile");
  await assert.rejects(f.target.importProfile(f.input), /ownership recovery/);
  f.targetAdapter.cleanupFail = false; await f.target.ready(); assert.deepEqual(await counts(f.target), baseline);
  f.targetAdapter.restoreFail = false; const result = await f.target.importProfile(f.input);
  assert.equal(result.profile.status, "ready"); assert.equal((await f.source.listProfiles()).length, 1);
});

test("publication with an unconfirmed binding acknowledgement is retained and recovered with the same import identifier", async () => {
  const f = await pair(), original = f.target.proxies.bindProfile;
  let fail = true;
  f.target.proxies.bindProfile = async (...args) => { if (fail && args[0].profileId.startsWith("imported-")) throw Error("fixture acknowledgement failure"); return original(...args); };
  await assert.rejects(f.target.importProfile(f.input), /may have completed/);
  const published = (await f.target.listProfiles()).find(x => x.id.startsWith("imported-")); assert.ok(published);
  assert.equal(f.targetAdapter.discards.length, 0);
  fail = false; await f.target.ready(); const result = await f.target.importProfile(f.input);
  assert.equal(result.profile.id, published.id); assert.equal(f.targetAdapter.restores.length, 1);
});

test("failed import never rolls back a concurrent same-ID Fingerprint creation", async () => {
  const f = await pair();
  f.targetAdapter.validateProfileStorage = async () => { await f.target.fingerprints.create({ id: "source-fp", name: "Independent concurrent resource" }); };
  await assert.rejects(f.target.importProfile(f.input), /rolled back/);
  const retained = (await f.target.fingerprints.list()).find(x => x.id === "source-fp");
  assert.equal(retained?.name, "Independent concurrent resource"); assert.equal(f.targetAdapter.restores.length, 0);
  assert.equal((await f.target.listProfiles()).length, 1);
});

test("fresh rollback conditionally preserves a concurrently edited reusable Fingerprint", async () => {
  const f = await pair();
  f.targetAdapter.restoreProfileStorage = async () => { await f.target.fingerprints.update("source-fp", { name: "Acknowledged independent edit" }); throw Error("fixture native restoration failure"); };
  await assert.rejects(f.target.importProfile(f.input), /rolled back/);
  assert.equal((await f.target.fingerprints.list()).find(x => x.id === "source-fp")?.name, "Acknowledged independent edit");
  assert.equal((await f.target.listProfiles()).length, 1); assert.equal((await f.target.runtimeSettings.list()).length, 1);
});

test("interleaved readiness cannot admit import after failed pending recovery", { timeout: 10000 }, async () => {
  const f = await pair(); f.targetAdapter.cleanupFail = true;
  let firstDone, releaseFirst, releaseSecond;
  const observedFirst = new Promise(done => { firstDone = done; }), firstGate = new Promise(done => { releaseFirst = done; }), secondGate = new Promise(done => { releaseSecond = done; });
  let entered = 0;
  const token = randomUUID(), journal = { kind: "profileTransferImport", token, importId: randomUUID(), packageHash: "a".repeat(64), profileId: "unpublished-owner", fingerprintId: "incoming-fp", fingerprintCreated: false,
    storageId: "pending-storage", proxyId: "pending-proxy", settingsId: "pending-settings", userDataRoot: "fixture", executablePath: "fixture" };
  const service = createProfileTransferService({ profiles: f.target.profiles, fingerprints: { read: async () => undefined }, storage: f.target.browserStorage,
    proxies: f.target.proxies, proxyService: f.target.proxies, settings: f.target.runtimeSettings, adapter: f.targetAdapter,
    coordinator: { async run(_scope, operation) {
      const n = entered++;
      if (n === 0) { let result, error; try { result = await operation(); } catch (failure) { error = failure; } firstDone(); await firstGate; if (error) throw error; return result; }
      if (n === 1) { await secondGate; return operation(); }
      throw Error("Unexpected import admission after failed recovery");
    } }, journal: { list: async () => ({ records: [{ id: "profileTransfer:" + token, data: journal }] }) }, configuration: async () => {}, audit: async () => {}, now: () => new Date() });
  const attempt = service.importProfile(f.input).catch(error => error);
  await observedFirst; const readiness = service.ready(); releaseFirst();
  const failure = await attempt; releaseSecond(); await readiness;
  assert.match(failure.message, /ownership recovery/); assert.equal(entered, 2); assert.equal(f.targetAdapter.restores.length, 0);
});


test("portable Profile import binds the exact omission report before publication and replays its original result", async () => {
  const f = await pair(true), baseline = await counts(f.target);
  const { importId: _id, ...previewInput } = f.input;
  const preview = await f.target.previewProfileImport(previewInput);
  assert.equal(preview.transferMode, "portable"); assert.equal(preview.portableCookies, 2); assert.equal(preview.appliedCookies, 1);
  assert.deepEqual(preview.skippedCookies, [{ area: "cookies", index: 1, reason: "partition-dimension" }]);
  assert.equal(preview.requiresCompatibilityAcknowledgement, true);
  assert.ok(preview.notRestored.includes("cookieTimestamps"));
  const blueprintHash = createHash("sha256").update(JSON.stringify(JSON.parse(JSON.stringify(await f.target.runtimeSettings.read("blueprint-rs"))))).digest("hex");
  const packageHash = createHash("sha256").update(Buffer.from(f.input.data, "base64")).digest("hex");
  const { compatibilityToken: _token, ...safeSummary } = preview;
  assert.equal(preview.compatibilityToken, createHash("sha256").update(JSON.stringify([packageHash, blueprintHash, safeSummary])).digest("hex"));
  const previousPartialToken = createHash("sha256").update(JSON.stringify([packageHash, blueprintHash, preview.targetEngineProduct, preview.transferMode, preview.fingerprintIgnoredFields, preview.skippedCookies])).digest("hex");
  await assert.rejects(f.target.importProfile({ ...f.input, acceptCompatibilityWarnings: true, compatibilityToken: previousPartialToken }), error => error.details?.reason === "profile-transfer-compatibility-review");
  for (const body of [{}, { acceptCompatibilityWarnings: true }, { acceptCompatibilityWarnings: true, compatibilityToken: "0".repeat(64) }]) await assert.rejects(f.target.importProfile({ ...f.input, ...body }), error => error.details?.reason === "profile-transfer-compatibility-review");
  assert.deepEqual(await counts(f.target), baseline); assert.equal(f.targetAdapter.restores.length, 0);
  const input = { ...f.input, acceptCompatibilityWarnings: true, compatibilityToken: preview.compatibilityToken };
  const result = await f.target.importProfile(input);
  assert.equal(f.targetAdapter.restores.length, 1);
  assert.equal(f.targetAdapter.restores[0].data.cookies.length, 1);
  assert.equal(f.targetAdapter.restores[0].data.cookies[0].name, "ordinary");
  assert.equal(f.targetAdapter.restores[0].data.localStorage[0].entries[0][1], "fixture-private-storage");
  f.targetAdapter.describeProfileStorageRuntime = async () => { throw Error("target currently unavailable"); };
  const replay = await f.target.importProfile(input);
  assert.equal(replay.profile.id, result.profile.id); assert.deepEqual(replay.summary, result.summary);
  assert.equal(f.targetAdapter.restores.length, 1);
  const source = JSON.parse((await openTransferBytes(Buffer.from(f.exported.data, "base64"), password)).toString());
  assert.equal(source.format, "maskpilot.profile/v2");
  assert.equal(source.browserStorage.portable.cookies.length, 2); assert.equal(source.browserStorage.native.files.length, 3);
  const audit = JSON.stringify(await f.target.operationalEvidence.auditEvents());
  assert.ok(!audit.includes("fixture-private") && !audit.includes(password));
});

test("portable receipt preserves its actual missing-data report and refuses invalid reports without removing the Profile", async () => {
  const { mkdtemp, readFile, writeFile, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os"), { join, dirname, resolve } = await import("node:path");
  const root = await mkdtemp(join(tmpdir(), "maskpilot-transfer-report-"));
  try {
    const f = await pair(true, root), { importId: _id, ...previewInput } = f.input;
    const preview = await f.target.previewProfileImport(previewInput);
    const input = { ...f.input, acceptCompatibilityWarnings: true, compatibilityToken: preview.compatibilityToken };
    const imported = await f.target.importProfile(input), file = join(root, "idempotencyRecords.json");
    const rows = JSON.parse(await readFile(file, "utf8")), receipt = rows.find(row => row.data.kind === "profileTransferResult");
    assert.ok(receipt); assert.deepEqual(receipt.data.notRestored, preview.notRestored);
    f.targetAdapter.describeProfileStorageRuntime = async () => { throw Error("Replay cannot require a new runtime inspection"); };
    assert.deepEqual((await f.target.importProfile(input)).summary.notRestored, preview.notRestored);
    delete receipt.data.notRestored; await writeFile(file, JSON.stringify(rows));
    const older = await f.target.importProfile(input);
    assert.deepEqual(older.summary.notRestored, ["indexedDB", "cache", "serviceWorkers", "sessionData", "otherBrowserData"]);
    assert.equal(older.profile.id, imported.profile.id);
    const before = await counts(f.target);
    for (const invalid of [["unknown-area"], ["cache", "cache"], ["cookieTimestamps"], "cache"]) {
      receipt.data.notRestored = invalid; await writeFile(file, JSON.stringify(rows));
      await assert.rejects(f.target.importProfile(input), error => error.details?.reason === "profile-transfer-receipt-unavailable");
      assert.deepEqual(await counts(f.target), before); assert.ok(await f.target.profiles.read(imported.profile.id));
    }
    for (const transferMode of [["native"], ["portable"]]) {
      receipt.data.transferMode = transferMode; receipt.data.notRestored = []; await writeFile(file, JSON.stringify(rows));
      await assert.rejects(f.target.importProfile(input), error => error.details?.reason === "profile-transfer-receipt-unavailable");
      assert.deepEqual(await counts(f.target), before); assert.ok(await f.target.profiles.read(imported.profile.id));
    }
    assert.equal(f.targetAdapter.restores.length, 1);
  } finally { assert.equal(dirname(resolve(root)), resolve(tmpdir())); await rm(root, { recursive: true, force: true }); }
});

test("portable preview tokens expire when selected local settings change, without creating target owners", async () => {
  const f = await pair(true), baseline = await counts(f.target), { importId: _id, ...previewInput } = f.input;
  const preview = await f.target.previewProfileImport(previewInput);
  await f.target.runtimeSettings.update("blueprint-rs", { runtimeSettings: { paths: { userDataRoot: "other-target/data" } } });
  await assert.rejects(f.target.importProfile({ ...f.input, acceptCompatibilityWarnings: true, compatibilityToken: preview.compatibilityToken }), error => error.details?.reason === "profile-transfer-compatibility-review");
  assert.deepEqual(await counts(f.target), baseline); assert.equal(f.targetAdapter.restores.length, 0);
});


test("cross-version import filters pending seeds independently and reports unknown fingerprint intent without changing the backup", async () => {
  const f = await pair(true);
  const payload = JSON.parse((await openTransferBytes(Buffer.from(f.exported.data, "base64"), password)).toString());
  payload.browserStorage.initialization = { status: "pending", cookieCount: 2, cookies: structuredClone(payload.browserStorage.portable.cookies), createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString() };
  payload.fingerprint.schema.futureGroup = { enabled: true };
  payload.fingerprint.schema.browser.futureOptional = "fixture metadata";
  const data = (await sealTransferBytes(Buffer.from(JSON.stringify(payload)), password)).toString("base64"), input = { ...f.input, data };
  const { importId: _id, ...previewInput } = input, preview = await f.target.previewProfileImport(previewInput);
  assert.deepEqual(preview.skippedCookies, [{ area: "cookies", index: 1, reason: "partition-dimension" }, { area: "initialization", index: 1, reason: "partition-dimension" }]);
  assert.deepEqual(preview.fingerprintIgnoredFields, ["schema.futureGroup", "schema.browser.futureOptional"]);
  const result = await f.target.importProfile({ ...input, acceptCompatibilityWarnings: true, compatibilityToken: preview.compatibilityToken });
  const reference = await f.target.browserStorage.readReference(result.profile.references.browserStorageId);
  const pending = (await f.target.browserStorage.captureBackup(reference, async () => snapshot())).initialization;
  assert.equal(pending.cookies.length, 1); assert.equal(pending.cookies[0].name, "ordinary");
  assert.equal(payload.browserStorage.initialization.cookies.length, 2); assert.equal(payload.browserStorage.portable.cookies.length, 2);
  const fingerprint = (await f.target.fingerprints.list()).find(row => row.id === "source-fp");
  assert.equal(fingerprint.schema.futureGroup, undefined); assert.equal(fingerprint.schema.browser.futureOptional, "fixture metadata");
});

test("portable restore failure rolls back fresh owners and a later acknowledged retry retains the omission report", async () => {
  const f = await pair(true), baseline = await counts(f.target), { importId: _id, ...previewInput } = f.input;
  const preview = await f.target.previewProfileImport(previewInput), input = { ...f.input, acceptCompatibilityWarnings: true, compatibilityToken: preview.compatibilityToken };
  f.targetAdapter.restoreFail = true; await assert.rejects(f.target.importProfile(input), /rolled back/);
  assert.deepEqual(await counts(f.target), baseline);
  f.targetAdapter.restoreFail = false;
  const result = await f.target.importProfile(input); assert.deepEqual(result.summary.skippedCookies, preview.skippedCookies);
  assert.deepEqual((await f.target.importProfile(input)).summary, result.summary);
});

test("portable source capability failure occurs before native storage capture", async () => {
  const f = await pair(true); let captures = 0;
  f.sourceAdapter.describeProfileStorageRuntime = async () => ({ engineProduct: "Chrome/149.0.7827.115", portableStorage: false });
  f.sourceAdapter.captureProfileStorage = async () => { captures++; return snapshot(); };
  await assert.rejects(f.source.exportProfile("source", { password, includePortable: true }), error => error.details?.reason === "profile-transfer-portable-runtime");
  assert.equal(captures, 0);
});


for (const area of ["snapshots", "initialization", "fingerprint-report"]) test("portable package rejects unrepresentable metadata before ownership: " + area, async () => {
  const f = await pair(true), baseline = await counts(f.target);
  const payload = JSON.parse((await openTransferBytes(Buffer.from(f.exported.data, "base64"), password)).toString());
  if (area === "snapshots") payload.browserStorage.snapshots[0].cookies[0].futureSecurityPolicy = true;
  else if (area === "initialization") payload.browserStorage.initialization = { status: "pending", cookieCount: 1, cookies: [{ ...payload.browserStorage.portable.cookies[0], futureSecurityPolicy: true }], createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString() };
  else Object.assign(payload.fingerprint.schema, Object.fromEntries(Array.from({ length: 16385 }, (_, index) => ["future" + index, {}])));
  const data = (await sealTransferBytes(Buffer.from(JSON.stringify(payload)), password)).toString("base64"), input = { ...f.input, data }, { importId: _id, ...previewInput } = input;
  await assert.rejects(f.target.previewProfileImport(previewInput));
  await assert.rejects(f.target.importProfile(input));
  assert.deepEqual(await counts(f.target), baseline); assert.equal(f.targetAdapter.restores.length, 0);
});
