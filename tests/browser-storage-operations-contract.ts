import {
  createBrowserStorageReference,
  createBrowserStorageService,
  createInMemoryBrowserStorageRepository,
  redactSiteStorageBundle,
  type BrowserCookie,
  type BrowserStorageActionResult,
  type BrowserStorageRuntimePort,
  type CookieSnapshot,
  type SiteStorageBundle
} from "../src/browser-storage/index.js";

const now = new Date("2026-01-01T00:00:00.000Z");
const reference = createBrowserStorageReference({ id: "browser-storage-1", profileId: "profile-1", now });
const liveCookies: BrowserCookie[] = [];

const runtime: BrowserStorageRuntimePort = {
  async importCookies(_profileId, cookies) {
    liveCookies.push(...cookies);
  },
  async exportCookies() {
    return liveCookies;
  },
  async clear(plan) {
    liveCookies.length = 0;
    return {
      planId: plan.id,
      profileId: plan.profileId,
      operation: plan.operation,
      areas: plan.areas,
      status: "completed"
    };
  }
};

const service = createBrowserStorageService({
  repository: createInMemoryBrowserStorageRepository(),
  runtime
});

await service.saveReference(reference);
const importResult = await service.importCookies({
  reference,
  snapshotId: "snapshot-1",
  snapshotName: "Imported",
  cookies: [{ name: "session", value: "secret", domain: "example.test" }],
  requestedAt: now
});
const exported = await service.exportCookies({
  reference,
  snapshotId: "snapshot-2",
  snapshotName: "Exported",
  requestedAt: now
});
const snapshots = await service.listSnapshots(reference.profileId);
const clearResult = await service.clear({ reference, areas: ["cookies", "cache"], requestedAt: now });

importResult satisfies BrowserStorageActionResult;
exported satisfies CookieSnapshot;
snapshots satisfies readonly CookieSnapshot[];
clearResult satisfies BrowserStorageActionResult;

const bundle: SiteStorageBundle = {
  browserStorageId: reference.id,
  profileId: reference.profileId,
  localStorage: [{ origin: "https://example.test", key: "token", value: "secret" }],
  indexedDB: [],
  cache: [],
  serviceWorkers: [],
  sessionData: [{ key: "session", value: "secret", protection: "encrypt" }]
};

redactSiteStorageBundle(bundle) satisfies SiteStorageBundle;
