import { parseLiveCookies, parsePortableCookieBatch, assertKnownBrowserCookieAttributes } from "./cookie-validation.js";
import { BrowserStorageError } from "./errors.js";
import { parseCookieSnapshotName } from "./cookie-snapshots.js";
import type { BrowserCookie } from "./model.js";
import { parsePortableBrowserStorage, type PortableBrowserStorage } from "./portable-storage.js";

export interface BrowserStorageBackup {
  readonly schemaVersion: 1;
  readonly sourceProfileId: string;
  readonly sourceStorageId: string;
  readonly native: unknown;
  readonly portable?: PortableBrowserStorage;
  readonly snapshots: readonly { readonly name: string; readonly cookies: readonly BrowserCookie[]; readonly createdAt: string; readonly updatedAt: string }[];
  readonly initialization?: { readonly status: "pending" | "applied"; readonly cookieCount: number; readonly cookies: readonly BrowserCookie[]; readonly createdAt: string; readonly updatedAt: string };
}
function fail(): never { throw new BrowserStorageError("Complete Browser Storage backup is invalid or exceeds its supported metadata size.", ["invalid complete storage backup"], "browserStorage"); }
function object(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value); }
function date(value: unknown): string {
  if (typeof value !== "string" || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString() !== value) fail();
  return value;
}

function backupCookies(input: unknown, includeNativeRecords = false): readonly BrowserCookie[] {
  if (!Array.isArray(input) || input.length > 500) fail();
  assertKnownBrowserCookieAttributes(input);
  if (!includeNativeRecords) return parseLiveCookies(input);
  return input.flatMap(cookie => {
    try { return parseLiveCookies([cookie]); }
    catch (error) {
      if (!(error instanceof BrowserStorageError)) throw error;
      return parsePortableCookieBatch([cookie]);
    }
  });
}

/** Native data stays opaque here; its injected owner validates its complete representation. */
export function parseBrowserStorageBackup(input: unknown): BrowserStorageBackup {
  if (!object(input) || Object.keys(input).some(k => !["schemaVersion", "sourceProfileId", "sourceStorageId", "native", "portable", "snapshots", "initialization"].includes(k))
      || input.schemaVersion !== 1 || !object(input.native) || !Array.isArray(input.snapshots) || input.snapshots.length > 4096
      || typeof input.sourceProfileId !== "string" || !input.sourceProfileId || input.sourceProfileId.length > 4096
      || typeof input.sourceStorageId !== "string" || !input.sourceStorageId || input.sourceStorageId.length > 4096) fail();
  let budget = 0;
  const snapshots = input.snapshots.map(row => {
    if (!object(row) || Object.keys(row).some(k => !["name", "cookies", "createdAt", "updatedAt"].includes(k))) fail();
    const result = { name: parseCookieSnapshotName(row.name), cookies: backupCookies(row.cookies, true), createdAt: date(row.createdAt), updatedAt: date(row.updatedAt) };
    budget += Buffer.byteLength(JSON.stringify(result)); if (budget > 8 * 1024 * 1024) fail();
    return result;
  });
  let initialization: BrowserStorageBackup["initialization"];
  if (input.initialization !== undefined) {
    const row = input.initialization;
    if (!object(row) || Object.keys(row).some(k => !["status", "cookieCount", "cookies", "createdAt", "updatedAt"].includes(k)) || typeof row.status !== "string" || !["pending", "applied"].includes(row.status)
        || !Number.isSafeInteger(row.cookieCount) || Number(row.cookieCount) < 0 || Number(row.cookieCount) > 500) fail();
    const cookies = backupCookies(row.cookies);
    if (row.status === "pending" ? row.cookieCount !== cookies.length : cookies.length !== 0) fail();
    initialization = { status: row.status as "pending" | "applied", cookieCount: Number(row.cookieCount), cookies, createdAt: date(row.createdAt), updatedAt: date(row.updatedAt) };
    budget += Buffer.byteLength(JSON.stringify(initialization)); if (budget > 8 * 1024 * 1024) fail();
  }
  return { schemaVersion: 1, sourceProfileId: input.sourceProfileId, sourceStorageId: input.sourceStorageId, native: input.native,
    ...(input.portable === undefined ? {} : { portable: parsePortableBrowserStorage(input.portable) }), snapshots, ...(initialization ? { initialization } : {}) };
}
