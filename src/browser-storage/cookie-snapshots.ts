import type { BrowserStorageReference, CookieSnapshot } from "./model.js";
import { BrowserStorageError } from "./errors.js";

export const MAX_COOKIE_SNAPSHOT_NAME_LENGTH = 256;

export function parseCookieSnapshotRenameInput(value: unknown): { readonly name: string } {
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype
      || Object.keys(value).some(key => key !== "name")) {
    throw new BrowserStorageError("Cookie snapshot metadata updates accept a name only.", ["snapshot must contain only name"], "snapshot");
  }
  return { name: parseCookieSnapshotName((value as Record<string, unknown>).name) };
}

export function parseCookieSnapshotName(value: unknown): string {
  if (typeof value !== "string" || !value.trim() || Array.from(value).length > MAX_COOKIE_SNAPSHOT_NAME_LENGTH
      || /[\u0000-\u001F\u007F-\u009F\uD800-\uDFFF]/u.test(value)) {
    throw new BrowserStorageError("Cookie snapshot name must be nonempty bounded text without control characters.", ["snapshot.name is invalid"], "snapshot.name", { maxLength: MAX_COOKIE_SNAPSHOT_NAME_LENGTH });
  }
  return value.trim();
}

export function assertCookieSnapshotOwner(snapshot: CookieSnapshot, reference: Pick<BrowserStorageReference, "id" | "profileId">): void {
  if (snapshot.browserStorageId !== reference.id || snapshot.profileId !== reference.profileId) {
    throw new BrowserStorageError("Cookie snapshot belongs to a different Browser Storage reference.", ["snapshot ownership cannot change"]);
  }
}

export function mergeCookieSnapshot(current: CookieSnapshot | undefined, incoming: CookieSnapshot): CookieSnapshot {
  const name = parseCookieSnapshotName(incoming.name);
  if (!current) return { ...incoming, name };
  assertCookieSnapshotOwner(current, { id: incoming.browserStorageId, profileId: incoming.profileId });
  if (current.id !== incoming.id) throw new BrowserStorageError("Cookie snapshot identifier cannot change.", ["snapshot id must match the stored record"]);
  return { ...incoming, name, createdAt: current.createdAt };
}

/** The caller applies this owner transform inside the stored record's atomic mutation. */
export function renameCookieSnapshot(current: CookieSnapshot | undefined, id: string, reference: BrowserStorageReference, name: unknown, now: Date): CookieSnapshot {
  const parsed = parseCookieSnapshotName(name);
  if (!current) throw new BrowserStorageError("Cookie snapshot was not found.", ["snapshot must exist before rename"]);
  if (current.id !== id) throw new BrowserStorageError("Cookie snapshot identifier does not match the stored record.", ["snapshot id must match the stored record"]);
  assertCookieSnapshotOwner(current, reference);
  return current.name === parsed ? current : { ...current, name: parsed, updatedAt: now };
}
