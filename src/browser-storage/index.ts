export const browserStorageModule = "Browser Storage";
export const BROWSER_STORAGE_SCHEMA_VERSION = 1 as const;

export type BrowserStorageId = string;
export type BrowserStorageProfileId = string;
export type CookieSameSite = "Strict" | "Lax" | "None";
export type BrowserStorageArea = "cookies" | "localStorage" | "indexedDB" | "cache" | "serviceWorkers" | "sessionData";
export type BrowserStorageOperation = "import" | "export" | "clear" | "backup" | "restore";
export type BrowserStorageProtection = "plain" | "redact" | "encrypt";

export interface BrowserStorageReference {
  readonly id: BrowserStorageId;
  readonly profileId: BrowserStorageProfileId;
  readonly schemaVersion: typeof BROWSER_STORAGE_SCHEMA_VERSION;
  readonly isolationKey: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface BrowserCookie {
  readonly name: string;
  readonly value: string;
  readonly domain?: string;
  readonly path?: string;
  readonly url?: string;
  readonly secure?: boolean;
  readonly httpOnly?: boolean;
  readonly sameSite?: CookieSameSite;
  readonly expires?: number | string;
}

export interface CookieSnapshot {
  readonly id: string;
  readonly browserStorageId: BrowserStorageId;
  readonly profileId: BrowserStorageProfileId;
  readonly name: string;
  readonly cookies: readonly BrowserCookie[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface LocalStorageEntry {
  readonly origin: string;
  readonly key: string;
  readonly value: string;
}

export interface IndexedDbDatabase {
  readonly origin: string;
  readonly name: string;
  readonly objectStores: readonly string[];
}

export interface CacheEntry {
  readonly origin: string;
  readonly cacheName: string;
  readonly requestUrl: string;
  readonly metadata?: Record<string, unknown>;
}

export interface ServiceWorkerRegistration {
  readonly origin: string;
  readonly scope: string;
  readonly scriptUrl: string;
}

export interface BrowserSessionData {
  readonly key: string;
  readonly value: unknown;
  readonly protection: BrowserStorageProtection;
}

export interface SiteStorageBundle {
  readonly browserStorageId: BrowserStorageId;
  readonly profileId: BrowserStorageProfileId;
  readonly localStorage: readonly LocalStorageEntry[];
  readonly indexedDB: readonly IndexedDbDatabase[];
  readonly cache: readonly CacheEntry[];
  readonly serviceWorkers: readonly ServiceWorkerRegistration[];
  readonly sessionData: readonly BrowserSessionData[];
}

export interface BrowserStorageActionRequest {
  readonly operation: BrowserStorageOperation;
  readonly profileId: BrowserStorageProfileId;
  readonly browserStorageId: BrowserStorageId;
  readonly areas: readonly BrowserStorageArea[];
  readonly requestedAt: Date;
}

export interface BrowserStorageActionPlan {
  readonly id: string;
  readonly operation: BrowserStorageOperation;
  readonly profileId: BrowserStorageProfileId;
  readonly browserStorageId: BrowserStorageId;
  readonly areas: readonly BrowserStorageArea[];
  readonly requiresRuntimeAdapter: boolean;
  readonly sensitiveFields: readonly BrowserStorageSensitiveField[];
  readonly diagnosticLabels: readonly string[];
}

export interface BrowserStorageSensitiveField {
  readonly area: BrowserStorageArea;
  readonly path: string;
  readonly protection: BrowserStorageProtection;
  readonly reason: string;
}

export interface BrowserStorageRepository {
  readonly saveReference: (reference: BrowserStorageReference) => Promise<void>;
  readonly readReference: (id: BrowserStorageId) => Promise<BrowserStorageReference | undefined>;
  readonly saveCookieSnapshot: (snapshot: CookieSnapshot) => Promise<void>;
  readonly listCookieSnapshots: (profileId: BrowserStorageProfileId) => Promise<readonly CookieSnapshot[]>;
  readonly deleteByProfile: (profileId: BrowserStorageProfileId) => Promise<void>;
}

export function createBrowserStorageReference(input: {
  readonly id: BrowserStorageId;
  readonly profileId: BrowserStorageProfileId;
  readonly now?: Date;
}): BrowserStorageReference {
  const now = input.now ?? new Date();

  return {
    id: input.id,
    profileId: input.profileId,
    schemaVersion: BROWSER_STORAGE_SCHEMA_VERSION,
    isolationKey: `${input.profileId}:${input.id}`,
    createdAt: now,
    updatedAt: now
  };
}

export function createCookieSnapshot(input: {
  readonly id: string;
  readonly browserStorageId: BrowserStorageId;
  readonly profileId: BrowserStorageProfileId;
  readonly name: string;
  readonly cookies: readonly BrowserCookie[];
  readonly now?: Date;
}): CookieSnapshot {
  const now = input.now ?? new Date();

  return {
    id: input.id,
    browserStorageId: input.browserStorageId,
    profileId: input.profileId,
    name: input.name.trim(),
    cookies: input.cookies.map(normalizeCookie),
    createdAt: now,
    updatedAt: now
  };
}

export function createBrowserStorageActionPlan(request: BrowserStorageActionRequest): BrowserStorageActionPlan {
  return {
    id: `${request.profileId}:${request.operation}:${request.requestedAt.toISOString()}`,
    operation: request.operation,
    profileId: request.profileId,
    browserStorageId: request.browserStorageId,
    areas: request.areas,
    requiresRuntimeAdapter: request.operation === "import" || request.operation === "export" || request.operation === "clear",
    sensitiveFields: browserStorageSensitiveFields().filter((field) => request.areas.includes(field.area)),
    diagnosticLabels: request.areas.map((area) => `browserStorage.${area}.${request.operation}`)
  };
}

export function browserStorageSensitiveFields(): readonly BrowserStorageSensitiveField[] {
  return [
    {
      area: "cookies",
      path: "cookies.value",
      protection: "encrypt",
      reason: "Cookie values can contain session credentials."
    },
    {
      area: "localStorage",
      path: "localStorage.value",
      protection: "encrypt",
      reason: "LocalStorage can contain tokens and account data."
    },
    {
      area: "indexedDB",
      path: "indexedDB",
      protection: "encrypt",
      reason: "IndexedDB can contain application data and account identifiers."
    },
    {
      area: "cache",
      path: "cache.metadata",
      protection: "redact",
      reason: "Cache metadata can reveal visited application state."
    },
    {
      area: "serviceWorkers",
      path: "serviceWorkers.scriptUrl",
      protection: "redact",
      reason: "Service worker script URLs can reveal application origins."
    },
    {
      area: "sessionData",
      path: "sessionData.value",
      protection: "encrypt",
      reason: "Session data can contain temporary credentials."
    }
  ];
}

export function redactCookieSnapshot(snapshot: CookieSnapshot): CookieSnapshot {
  return {
    ...snapshot,
    cookies: snapshot.cookies.map((cookie) => ({
      ...cookie,
      value: "[REDACTED]"
    }))
  };
}

export function assertBrowserStorageIsolation(reference: BrowserStorageReference, profileId: BrowserStorageProfileId): void {
  if (reference.profileId !== profileId) {
    throw new BrowserStorageError("Browser Storage reference is attached to a different Profile.", [
      "browserStorage.profileId must match the owning Profile reference"
    ]);
  }
}

export class BrowserStorageError extends Error {
  constructor(
    message: string,
    readonly issues: readonly string[]
  ) {
    super(message);
    this.name = "BrowserStorageError";
  }
}

function normalizeCookie(cookie: BrowserCookie): BrowserCookie {
  return {
    ...cookie,
    name: cookie.name.trim(),
    domain: cookie.domain?.trim(),
    path: cookie.path?.trim(),
    url: cookie.url?.trim()
  };
}
