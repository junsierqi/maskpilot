import { parsePortableCookieBatch, assertKnownBrowserCookieAttributes } from "./cookie-validation.js";
import { BrowserStorageError } from "./errors.js";
import type { BrowserCookie } from "./model.js";
import type { BrowserStorageBackup } from "./backup-transfer.js";

export const PORTABLE_BROWSER_STORAGE_MAX_BYTES = 32 * 1024 * 1024;
export interface PortableBrowserStorage {
  readonly format: "maskpilot.browser-storage/v1";
  readonly cookies: readonly BrowserCookie[];
  readonly localStorage: readonly { readonly storageKey: string; readonly entries: readonly (readonly [string, string])[] }[];
}
export interface CookieCompatibilityIssue {
  readonly area: "cookies" | "initialization";
  readonly index: number;
  readonly reason: "partition-dimension" | "same-party";
}
export function parseCookieCompatibilityIssues(input: unknown): readonly CookieCompatibilityIssue[] {
  if (!Array.isArray(input) || input.length > 100500) fail();
  const ids = new Set<string>();
  return input.map(row => {
    if (!object(row) || Object.keys(row).some(key => !["area", "index", "reason"].includes(key)) || typeof row.area !== "string" || !["cookies", "initialization"].includes(row.area)
        || !Number.isSafeInteger(row.index) || Number(row.index) < 0 || Number(row.index) >= (row.area === "cookies" ? 100000 : 500)
        || typeof row.reason !== "string" || !["partition-dimension", "same-party"].includes(row.reason)) fail();
    const id = `${row.area}:${row.index}`; if (ids.has(id)) fail(); ids.add(id);
    return { area: row.area as CookieCompatibilityIssue["area"], index: Number(row.index), reason: row.reason as CookieCompatibilityIssue["reason"] };
  });
}

/** Only complete records are omitted; source records and their security attributes stay intact. */
export function preparePortableBrowserStorage(backup: BrowserStorageBackup, input: unknown): { readonly backup: BrowserStorageBackup; readonly portable?: PortableBrowserStorage; readonly skippedCookies: readonly CookieCompatibilityIssue[] } {
  const issues = parseCookieCompatibilityIssues(input);
  const cookies = backup.portable?.cookies ?? [], initialization = backup.initialization;
  const pending = initialization?.status === "pending" ? initialization.cookies : [];
  for (const issue of issues) if (issue.index >= (issue.area === "cookies" ? cookies.length : pending.length)) fail();
  const omitted = new Set(issues.map(issue => `${issue.area}:${issue.index}`));
  const portable = backup.portable ? { ...backup.portable, cookies: cookies.filter((_cookie, index) => !omitted.has(`cookies:${index}`)) } : undefined;
  const targetPending = pending.filter((_cookie, index) => !omitted.has(`initialization:${index}`));
  return { backup: { ...backup, ...(initialization?.status === "pending" ? { initialization: { ...initialization, cookies: targetPending, cookieCount: targetPending.length } } : {}) },
    ...(portable ? { portable } : {}), skippedCookies: issues };
}
function fail(): never { throw new BrowserStorageError("Portable browser storage is invalid or exceeds its complete collection limits.", ["invalid portable storage"], "browserStorage"); }
function object(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value); }

/** All origins are validated before the owning import may publish any target. */
export function parsePortableBrowserStorage(input: unknown): PortableBrowserStorage {
  if (!object(input) || Object.keys(input).some(k => !["format", "cookies", "localStorage"].includes(k))
      || input.format !== "maskpilot.browser-storage/v1" || !Array.isArray(input.cookies) || input.cookies.length > 100000
      || !Array.isArray(input.localStorage) || input.localStorage.length > 16384) fail();
  if (Buffer.byteLength(JSON.stringify(input)) > PORTABLE_BROWSER_STORAGE_MAX_BYTES) fail();
  const cookies: BrowserCookie[] = [], cookieIds = new Set<string>(), storageIds = new Set<string>();
  assertKnownBrowserCookieAttributes(input.cookies);
  for (let offset = 0; offset < input.cookies.length; offset += 500) {
    for (const cookie of parsePortableCookieBatch(input.cookies.slice(offset, offset + 500))) {
      const id = JSON.stringify([cookie.name, cookie.domain ?? new URL(cookie.url!).hostname, cookie.path, cookie.partitionKey]);
      if (cookieIds.has(id)) fail(); cookieIds.add(id); cookies.push(cookie);
    }
  }
  let count = cookies.length;
  const localStorage = input.localStorage.map(area => {
    if (!object(area) || Object.keys(area).some(k => !["storageKey", "entries"].includes(k)) || typeof area.storageKey !== "string"
        || !area.storageKey || area.storageKey.length > 8192 || storageIds.has(area.storageKey) || !Array.isArray(area.entries)) fail();
    storageIds.add(area.storageKey);
    const keys = new Set<string>();
    const entries = area.entries.map(entry => {
      if (++count > 200000 || !Array.isArray(entry) || entry.length !== 2 || typeof entry[0] !== "string" || typeof entry[1] !== "string" || keys.has(entry[0])) fail();
      keys.add(entry[0]); return [entry[0], entry[1]] as const;
    });
    return { storageKey: area.storageKey, entries };
  });
  return { format: "maskpilot.browser-storage/v1", cookies, localStorage };
}
