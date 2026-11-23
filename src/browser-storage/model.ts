import type { createCookieInitializationService, CookieInitializationRepository } from "./initial-cookies.js";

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
  readonly partitionKey?: { readonly topLevelSite: string; readonly hasCrossSiteAncestor?: boolean };
  readonly priority?: "Low" | "Medium" | "High";
  readonly sameParty?: boolean;
  readonly sourceScheme?: "Unset" | "NonSecure" | "Secure";
  readonly sourcePort?: number;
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
  readonly initialization: CookieInitializationRepository;
  readonly saveReference: (reference: BrowserStorageReference) => Promise<void>;
  readonly readReference: (id: BrowserStorageId) => Promise<BrowserStorageReference | undefined>;
  readonly listReferences: () => Promise<readonly BrowserStorageReference[]>;
  readonly saveCookieSnapshot: (snapshot: CookieSnapshot) => Promise<CookieSnapshot>;
  readonly renameCookieSnapshot?: (id: string, reference: BrowserStorageReference, name: string, now: Date) => Promise<CookieSnapshot>;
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
  readonly captureBackup: (reference: BrowserStorageReference, captureNative: () => Promise<unknown>) => Promise<import("./backup-transfer.js").BrowserStorageBackup>;
  readonly restoreBackup: (reference: BrowserStorageReference, backup: unknown, restoreNative: (native: unknown) => Promise<unknown>) => Promise<void>;
  readonly discardTransferData: (reference: BrowserStorageReference) => Promise<void>;
  readonly convertTransfer: (request: { readonly reference: BrowserStorageReference; readonly input: unknown }) => Promise<import("./cookie-transfer.js").CookieTransferResult>;
  readonly initialization: ReturnType<typeof createCookieInitializationService>;
  readonly saveReference: (reference: BrowserStorageReference) => Promise<void>;
  readonly readReference: (id: BrowserStorageId) => Promise<BrowserStorageReference | undefined>;
  readonly listReferences: () => Promise<readonly BrowserStorageReference[]>;
  readonly saveSnapshot: (snapshot: CookieSnapshot) => Promise<CookieSnapshot>;
  readonly renameSnapshot: (request: { readonly snapshotId: string; readonly reference: BrowserStorageReference; readonly name: unknown; readonly requestedAt?: Date }) => Promise<CookieSnapshot>;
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
    readonly transfer?: { readonly format: unknown; readonly origin?: unknown };
    readonly requestedAt?: Date;
  }) => Promise<CookieSnapshot & { readonly transfer?: import("./cookie-transfer.js").CookieTransferResult }>;
  readonly clear: (input: {
    readonly reference: BrowserStorageReference;
    readonly areas: readonly BrowserStorageArea[];
    readonly requestedAt?: Date;
  }) => Promise<BrowserStorageActionResult>;
}
