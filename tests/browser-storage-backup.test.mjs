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
  for (const change of [x => { x.schemaVersion = 2; }, x => { x.native = null; }, x => { x.snapshots = Array(4097).fill({}); }, x => { x.initialization = { status: "unknown" }; }, x => { x.sourceProfileId = ""; }, x => { x.extra = true; }]) {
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
