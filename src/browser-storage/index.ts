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
  readonly listReferences: () => Promise<readonly BrowserStorageReference[]>;
  readonly saveCookieSnapshot: (snapshot: CookieSnapshot) => Promise<CookieSnapshot>;
  readonly listCookieSnapshots: (profileId: BrowserStorageProfileId) => Promise<readonly CookieSnapshot[]>;
  readonly deleteCookieSnapshot: (id: string, reference: BrowserStorageReference) => Promise<void>;
  readonly deleteByProfile: (profileId: BrowserStorageProfileId) => Promise<void>;
}

export interface BrowserStorageRuntimePort {
  readonly importCookies: (profileId: BrowserStorageProfileId, cookies: readonly BrowserCookie[]) => Promise<void>;
  readonly exportCookies: (profileId: BrowserStorageProfileId) => Promise<readonly BrowserCookie[]>;
  readonly clear: (request: BrowserStorageActionPlan) => Promise<BrowserStorageActionResult>;
}

export interface BrowserStorageActionResult {
  readonly planId: string;
  readonly profileId: BrowserStorageProfileId;
  readonly operation: BrowserStorageOperation;
  readonly areas: readonly BrowserStorageArea[];
  readonly status: "completed" | "failed";
  readonly message?: string;
}

export interface BrowserStorageService {
  readonly saveReference: (reference: BrowserStorageReference) => Promise<void>;
  readonly readReference: (id: BrowserStorageId) => Promise<BrowserStorageReference | undefined>;
  readonly listReferences: () => Promise<readonly BrowserStorageReference[]>;
  readonly saveSnapshot: (snapshot: CookieSnapshot) => Promise<CookieSnapshot>;
  readonly listSnapshots: (profileId: BrowserStorageProfileId, options?: { readonly includeSecrets?: boolean; readonly browserStorageId?: BrowserStorageId }) => Promise<readonly CookieSnapshot[]>;
  readonly deleteSnapshot: (request: { readonly snapshotId: string; readonly reference: BrowserStorageReference }) => Promise<void>;
  readonly importCookies: (input: {
    readonly reference: BrowserStorageReference;
    readonly cookies: readonly BrowserCookie[];
    readonly snapshotId?: string;
    readonly snapshotName?: string;
    readonly requestedAt?: Date;
  }) => Promise<BrowserStorageActionResult>;
  readonly exportCookies: (input: {
    readonly reference: BrowserStorageReference;
    readonly snapshotId: string;
    readonly snapshotName: string;
    readonly requestedAt?: Date;
  }) => Promise<CookieSnapshot>;
  readonly clear: (input: {
    readonly reference: BrowserStorageReference;
    readonly areas: readonly BrowserStorageArea[];
    readonly requestedAt?: Date;
  }) => Promise<BrowserStorageActionResult>;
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

export function redactSiteStorageBundle(bundle: SiteStorageBundle): SiteStorageBundle {
  return {
    ...bundle,
    localStorage: bundle.localStorage.map((entry) => ({ ...entry, value: "[REDACTED]" })),
    sessionData: bundle.sessionData.map((entry) => ({ ...entry, value: "[REDACTED]", protection: "redact" }))
  };
}

export function createInMemoryBrowserStorageRepository(): BrowserStorageRepository {
  const references = new Map<BrowserStorageId, BrowserStorageReference>();
  const snapshots = new Map<string, CookieSnapshot>();

  return {
    async saveReference(reference) {
      references.set(reference.id, reference);
    },
    async readReference(id) {
      return references.get(id);
    },
    async listReferences() {
      return Array.from(references.values());
    },
    async saveCookieSnapshot(snapshot) {
      const saved = mergeCookieSnapshot(snapshots.get(snapshot.id), snapshot);
      snapshots.set(snapshot.id, saved);
      return saved;
    },
    async listCookieSnapshots(profileId) {
      return Array.from(snapshots.values()).filter((snapshot) => snapshot.profileId === profileId);
    },
    async deleteCookieSnapshot(id, reference) {
      const snapshot = snapshots.get(id);
      if (snapshot) assertCookieSnapshotOwner(snapshot, reference);
      snapshots.delete(id);
    },
    async deleteByProfile(profileId) {
      for (const [id, snapshot] of snapshots.entries()) {
        if (snapshot.profileId === profileId) {
          snapshots.delete(id);
        }
      }

      for (const [id, reference] of references.entries()) {
        if (reference.profileId === profileId) {
          references.delete(id);
        }
      }
    }
  };
}

export function createBrowserStorageService(input: {
  readonly repository: BrowserStorageRepository;
  readonly runtime?: BrowserStorageRuntimePort;
}): BrowserStorageService {
  async function assertOwnedReference(reference: BrowserStorageReference): Promise<void> {
    const stored = await input.repository.readReference(reference.id);
    if (!stored) throw new BrowserStorageError("Browser Storage reference was not found.", ["reference must exist before storage operations"]);
    assertBrowserStorageIsolation(stored, reference.profileId);
    if (stored.isolationKey !== reference.isolationKey) throw new BrowserStorageError("Browser Storage isolation key does not match.", ["reference must match stored ownership"]);
  }
  return {
    async saveReference(reference) {
      await input.repository.saveReference(reference);
    },
    async readReference(id) {
      return input.repository.readReference(id);
    },
    async listReferences() {
      return input.repository.listReferences();
    },
    async saveSnapshot(snapshot) {
      const reference = await input.repository.readReference(snapshot.browserStorageId);
      if (!reference) throw new BrowserStorageError("Browser Storage reference was not found.", ["snapshot reference must exist"]);
      assertBrowserStorageIsolation(reference, snapshot.profileId);
      return input.repository.saveCookieSnapshot(snapshot);
    },
    async listSnapshots(profileId, options = {}) {
      const snapshots = (await input.repository.listCookieSnapshots(profileId))
        .filter(snapshot => options.browserStorageId === undefined || snapshot.browserStorageId === options.browserStorageId);
      return options.includeSecrets ? snapshots : snapshots.map(redactCookieSnapshot);
    },
    async deleteSnapshot(request) {
      await assertOwnedReference(request.reference);
      await input.repository.deleteCookieSnapshot(request.snapshotId, request.reference);
    },
    async importCookies(request) {
      await assertOwnedReference(request.reference);
      const cookies = parseLiveCookies(request.cookies);
      const runtime = requireRuntime(input.runtime, "import");
      const plan = createBrowserStorageActionPlan({
        operation: "import",
        profileId: request.reference.profileId,
        browserStorageId: request.reference.id,
        areas: ["cookies"],
        requestedAt: request.requestedAt ?? new Date()
      });

      await runtime.importCookies(request.reference.profileId, cookies);

      if (request.snapshotId) {
        await input.repository.saveCookieSnapshot(createCookieSnapshot({
          id: request.snapshotId,
          browserStorageId: request.reference.id,
          profileId: request.reference.profileId,
          name: request.snapshotName ?? "Imported cookies",
          cookies,
          now: request.requestedAt
        }));
      }

      return actionResult(plan, "completed");
    },
    async exportCookies(request) {
      await assertOwnedReference(request.reference);
      const runtime = requireRuntime(input.runtime, "export");
      const cookies = await runtime.exportCookies(request.reference.profileId);
      const snapshot = createCookieSnapshot({
        id: request.snapshotId,
        browserStorageId: request.reference.id,
        profileId: request.reference.profileId,
        name: request.snapshotName,
        cookies,
        now: request.requestedAt
      });
      return input.repository.saveCookieSnapshot(snapshot);
    },
    async clear(request) {
      await assertOwnedReference(request.reference);
      parseCookieClearAreas(request.areas);
      const runtime = requireRuntime(input.runtime, "clear");
      const plan = createBrowserStorageActionPlan({
        operation: "clear",
        profileId: request.reference.profileId,
        browserStorageId: request.reference.id,
        areas: request.areas,
        requestedAt: request.requestedAt ?? new Date()
      });

      return runtime.clear(plan);
    }
  };
}

export function assertBrowserStorageIsolation(reference: BrowserStorageReference, profileId: BrowserStorageProfileId): void {
  if (reference.profileId !== profileId) {
    throw new BrowserStorageError("Browser Storage reference is attached to a different Profile.", [
      "browserStorage.profileId must match the owning Profile reference"
    ]);
  }
}

export function assertCookieSnapshotOwner(snapshot: CookieSnapshot, reference: Pick<BrowserStorageReference, "id" | "profileId">): void {
  if (snapshot.browserStorageId !== reference.id || snapshot.profileId !== reference.profileId) {
    throw new BrowserStorageError("Cookie snapshot belongs to a different Browser Storage reference.", ["snapshot ownership cannot change"]);
  }
}

export function mergeCookieSnapshot(current: CookieSnapshot | undefined, incoming: CookieSnapshot): CookieSnapshot {
  if (!current) return incoming;
  assertCookieSnapshotOwner(current, { id: incoming.browserStorageId, profileId: incoming.profileId });
  if (current.id !== incoming.id) throw new BrowserStorageError("Cookie snapshot identifier cannot change.", ["snapshot id must match the stored record"]);
  return { ...incoming, createdAt: current.createdAt };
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

export function parseCookieClearAreas(input: unknown): readonly BrowserStorageArea[] {
  if (!Array.isArray(input) || input.length !== 1 || input[0] !== "cookies") {
    throw new BrowserStorageError("Live clear currently supports cookies only.", ["areas must contain only cookies"]);
  }
  return ["cookies"];
}

export function parseLiveCookies(input: unknown): readonly BrowserCookie[] {
  if (!Array.isArray(input) || input.length > 500) {
    throw new BrowserStorageError("Cookie import requires an array with at most 500 entries.", ["cookies must be a bounded array"]);
  }
  return input.map((entry, index) => {
    const fail = (field: string): never => { throw new BrowserStorageError(`Cookie row ${index + 1} has an invalid ${field}.`, [`cookies[${index}].${field}`]); };
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) fail("object");
    const cookie = entry as Record<string, unknown>;
    if (cookie.partitionKey !== undefined) fail("partitionKey");
    if (typeof cookie.name !== "string" || !/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/u.test(cookie.name) || cookie.name.length > 256) fail("name");
    if (typeof cookie.value !== "string" || /[\x00-\x1f\x7f;]/u.test(cookie.value) || new TextEncoder().encode(cookie.value).byteLength > 4096) fail("value");
    for (const key of ["secure", "httpOnly"]) if (cookie[key] !== undefined && typeof cookie[key] !== "boolean") fail(key);
    if (cookie.sameSite !== undefined && !["Strict", "Lax", "None"].includes(String(cookie.sameSite))) fail("sameSite");
    if (cookie.sameSite === "None" && cookie.secure !== true) fail("sameSite");
    let url: string | undefined;
    if (cookie.url !== undefined) {
      if (typeof cookie.url !== "string") fail("url");
      try {
        const parsed = new URL(cookie.url as string);
        if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password || !parsed.hostname) fail("url");
        url = parsed.href;
      } catch { fail("url"); }
    }
    const domain = cookie.domain === undefined ? undefined : typeof cookie.domain === "string" ? cookie.domain.trim().toLowerCase() : fail("domain");
    if (domain !== undefined && (!/^\.?[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/u.test(domain) || domain.length > 253 || domain.includes(".."))) fail("domain");
    if (!url && !domain) fail("domain or url");
    if (url && domain && new URL(url).hostname !== domain.replace(/^\./u, "") && !new URL(url).hostname.endsWith(`.${domain.replace(/^\./u, "")}`)) fail("domain");
    const path = cookie.path ?? "/";
    if (typeof path !== "string" || !path.startsWith("/") || /[\x00-\x1f\x7f;]/u.test(path) || path.length > 1024) fail("path");
    let expires: number | undefined;
    if (cookie.expires !== undefined && cookie.expires !== "" && cookie.expires !== "session" && cookie.expires !== -1) {
      expires = typeof cookie.expires === "number" ? cookie.expires : typeof cookie.expires === "string" ? (/^\d+(?:\.\d+)?$/u.test(cookie.expires) ? Number(cookie.expires) : Date.parse(cookie.expires) / 1000) : NaN;
      if (!Number.isFinite(expires) || expires < 0 || expires > 253402300799) fail("expires");
    }
    if ((cookie.name as string).startsWith("__Secure-") && cookie.secure !== true) fail("secure");
    if ((cookie.name as string).startsWith("__Host-") && (cookie.secure !== true || domain || path !== "/" || !url?.startsWith("https:"))) fail("host prefix");
    return { name: cookie.name as string, value: cookie.value as string, domain, url, path: path as string, expires,
      secure: cookie.secure as boolean | undefined, httpOnly: cookie.httpOnly as boolean | undefined, sameSite: cookie.sameSite as CookieSameSite | undefined };
  });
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

function actionResult(plan: BrowserStorageActionPlan, status: BrowserStorageActionResult["status"], message?: string): BrowserStorageActionResult {
  return {
    planId: plan.id,
    profileId: plan.profileId,
    operation: plan.operation,
    areas: plan.areas,
    status,
    message
  };
}

function requireRuntime(runtime: BrowserStorageRuntimePort | undefined, operation: BrowserStorageOperation): BrowserStorageRuntimePort {
  if (!runtime) {
    throw new BrowserStorageError(`Browser Storage ${operation} operation requires an active runtime port.`, [
      "live browser storage operations must route through a running MaskPilot profile session"
    ]);
  }

  return runtime;
}
