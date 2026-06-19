import {
  assertBrowserStorageIsolation,
  createBrowserStorageActionPlan,
  createBrowserStorageReference,
  createCookieSnapshot,
  redactCookieSnapshot,
  type BrowserStorageActionPlan,
  type BrowserStorageReference,
  type CookieSnapshot
} from "../src/browser-storage/index.js";

const now = new Date("2026-01-01T00:00:00.000Z");

const reference = createBrowserStorageReference({
  id: "browser-storage-1",
  profileId: "profile-1",
  now
});

reference satisfies BrowserStorageReference;
assertBrowserStorageIsolation(reference, "profile-1");

const snapshot = createCookieSnapshot({
  id: "snapshot-1",
  browserStorageId: reference.id,
  profileId: reference.profileId,
  name: "Session",
  cookies: [
    {
      name: "session",
      value: "secret",
      domain: "example.test",
      path: "/",
      httpOnly: true,
      secure: true,
      sameSite: "Lax"
    }
  ],
  now
});

snapshot satisfies CookieSnapshot;
redactCookieSnapshot(snapshot) satisfies CookieSnapshot;

const plan = createBrowserStorageActionPlan({
  operation: "clear",
  profileId: reference.profileId,
  browserStorageId: reference.id,
  areas: ["cookies", "localStorage", "indexedDB", "cache", "serviceWorkers", "sessionData"],
  requestedAt: now
});

plan satisfies BrowserStorageActionPlan;
