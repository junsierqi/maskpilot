import "../scripts/artifacts/environment.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { tsImport } from "tsx/esm/api";
const owner = await tsImport("../src/browser-storage/index.ts", import.meta.url);

test("complete storage metadata preserves every bound snapshot and initialization under fresh ownership", async () => {
  let nativeImports = 0;
  const source = owner.createBrowserStorageService({ repository: owner.createInMemoryBrowserStorageRepository() });
  const target = owner.createBrowserStorageService({ repository: owner.createInMemoryBrowserStorageRepository(), runtime: { importCookies: async () => { nativeImports++; }, exportCookies: async () => [], clear: async () => { throw new Error("unused"); } } });
  const a = owner.createBrowserStorageReference({ id: "source-storage", profileId: "source-owner" }), b = owner.createBrowserStorageReference({ id: "target-storage", profileId: "target-owner" });
  await source.saveReference(a); await target.saveReference(b);
  for (const [id, host] of [["snapshot-a", "a.example"], ["snapshot-b", "b.example"]]) {
    await source.saveSnapshot(owner.createCookieSnapshot({ id, browserStorageId: a.id, profileId: a.profileId, name: id,
      cookies: [{ name: "session", value: "fixture-private-" + id, url: `https://${host}/`, httpOnly: true }] }));
  }
  await source.initialization.schedule(a, [{ name: "initial", value: "fixture-initial", url: "https://c.example/" }], "source-generation");
  const backup = await source.captureBackup(a, async () => ({ format: "explicit-native-fixture", complete: true }));
  assert.equal(backup.snapshots.length, 2); assert.equal(backup.initialization.status, "pending");
  const applied = structuredClone(backup); applied.initialization.status = "applied"; applied.initialization.cookies = [];
  let restores = 0;
  await target.restoreBackup(b, applied, async native => { restores++; assert.equal(native.complete, true); });
  const rows = await target.listSnapshots(b.profileId, { includeSecrets: true, browserStorageId: b.id });
  assert.equal(restores, 1); assert.equal(rows.length, 2); assert.equal(nativeImports, 0, "applied initialization is not replayed over imported current cookies");
  assert.deepEqual(new Set(rows.map(x => x.cookies[0].url)), new Set(["https://a.example/", "https://b.example/"]));
  assert.ok(rows.every(x => x.profileId === b.profileId && x.browserStorageId === b.id && !["snapshot-a", "snapshot-b"].includes(x.id)));
  assert.deepEqual(await target.initialization.describe(b), { status: "applied", cookieCount: 1 });
  await assert.rejects(target.discardTransferData({ ...b, profileId: "foreign" }));
  await target.discardTransferData(b); assert.equal(await target.readReference(b.id), undefined); assert.equal((await source.listSnapshots(a.profileId)).length, 2);
});

test("invalid complete metadata and owner mismatches fail before native writes", async () => {
  const storage = owner.createBrowserStorageService({ repository: owner.createInMemoryBrowserStorageRepository() });
  const reference = owner.createBrowserStorageReference({ id: "storage", profileId: "owner" }); await storage.saveReference(reference);
  const valid = await storage.captureBackup(reference, async () => ({ fixture: true }));
  let writes = 0;
  for (const change of [x => { x.schemaVersion = 2; }, x => { x.native = null; }, x => { x.snapshots = Array(4097).fill({}); }, x => { x.initialization = { status: "unknown" }; },
    x => { x.initialization = { status: ["applied"], cookieCount: 0, cookies: [], createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString() }; },
    x => { x.sourceProfileId = ""; }, x => { x.extra = true; }]) {
    const bad = structuredClone(valid); change(bad);
    await assert.rejects(storage.restoreBackup(reference, bad, async () => { writes++; }));
  }
  await assert.rejects(storage.captureBackup({ ...reference, isolationKey: "foreign" }, async () => { writes++; return {}; }));
  assert.equal(writes, 0);
});

test("archive mutation during native capture refuses a mixed-time complete backup", async () => {
  const storage = owner.createBrowserStorageService({ repository: owner.createInMemoryBrowserStorageRepository() });
  const reference = owner.createBrowserStorageReference({ id: "storage", profileId: "owner" }); await storage.saveReference(reference);
  await assert.rejects(storage.captureBackup(reference, async () => {
    await storage.saveSnapshot(owner.createCookieSnapshot({ id: "concurrent", browserStorageId: reference.id, profileId: reference.profileId, name: "Concurrent", cookies: [] }));
    return { fixture: true };
  }), /changed during complete export/);
  assert.equal((await storage.listSnapshots(reference.profileId)).length, 1);
});


test("complete metadata retains existing ordered duplicate batch entries while refusing unknown Cookie attributes", () => {
  const first = { name: "session", value: "first", url: "https://example.test/" }, second = { ...first, value: "second" }, at = new Date(0).toISOString();
  const backup = { schemaVersion: 1, sourceProfileId: "owner", sourceStorageId: "storage", native: {}, snapshots: [{ name: "Ordered batch", cookies: [first, second], createdAt: at, updatedAt: at }], initialization: { status: "pending", cookieCount: 2, cookies: [first, second], createdAt: at, updatedAt: at } };
  const result = owner.parseBrowserStorageBackup(backup);
  assert.deepEqual(result.snapshots[0].cookies.map(cookie => cookie.value), ["first", "second"]);
  assert.deepEqual(result.initialization.cookies.map(cookie => cookie.value), ["first", "second"]);
  for (const area of ["snapshots", "initialization"]) {
    const bad = structuredClone(backup), cookies = area === "snapshots" ? bad.snapshots[0].cookies : bad.initialization.cookies;
    cookies[0].futureSecurityPolicy = true; assert.throws(() => owner.parseBrowserStorageBackup(bad));
    cookies[0] = first; cookies.push(...Array(499).fill(second)); if (area === "initialization") bad.initialization.cookieCount = cookies.length;
    assert.throws(() => owner.parseBrowserStorageBackup(bad));
  }
});


test("complete metadata preserves Native Cookie names and existing manual archives without broadening pending input", async () => {
  const source = owner.createBrowserStorageService({ repository: owner.createInMemoryBrowserStorageRepository() });
  const target = owner.createBrowserStorageService({ repository: owner.createInMemoryBrowserStorageRepository() });
  const a = owner.createBrowserStorageReference({ id: "native-names-source", profileId: "native-source" }), b = owner.createBrowserStorageReference({ id: "native-names-target", profileId: "native-target" });
  await source.saveReference(a); await target.saveReference(b);
  const names = ["", "x".repeat(300), "名", "\u00a0bound\u00a0"];
  const cookies = names.map(name => ({ name, value: "fixture", url: "https://native-names.example/", secure: true, httpOnly: true }));
  const ordered = [...cookies, cookies[0]];
  const snapshot = owner.createCookieSnapshot({ id: "native-snapshot", browserStorageId: a.id, profileId: a.profileId, name: "Native names", cookies: ordered });
  assert.deepEqual(snapshot.cookies.map(cookie => cookie.name), [...names, names[0]]);
  await source.saveSnapshot(snapshot);
  await source.saveSnapshot(owner.createCookieSnapshot({ id: "manual-snapshot", browserStorageId: a.id, profileId: a.profileId, name: "Existing manual limits", cookies: [{ name: "manual", value: "x".repeat(4096), url: "https://manual.example/" }] }));
  await assert.rejects(source.initialization.schedule(a, [cookies[0]], "invalid-pending-native"));
  const backup = await source.captureBackup(a, async () => ({ format: "explicit-native-fixture" }));
  assert.equal(backup.snapshots[1].cookies[0].value.length, 4096);
  assert.deepEqual(backup.snapshots[0].cookies.map(cookie => cookie.name), [...names, names[0]]);
  await target.restoreBackup(b, backup, async () => {});
  const imported = await target.listSnapshots(b.profileId, { includeSecrets: true, browserStorageId: b.id });
  assert.deepEqual(imported[0].cookies.map(cookie => cookie.name), [...names, names[0]]);
  assert.equal(imported[1].cookies[0].value.length, 4096);
  const unknown = structuredClone(backup); unknown.snapshots[0].cookies[0].futurePolicy = true;
  assert.throws(() => owner.parseBrowserStorageBackup(unknown));
});
