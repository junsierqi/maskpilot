import { parseLiveCookies } from "./cookie-validation.js";
export { parsePortableBrowserStorage, preparePortableBrowserStorage, parseCookieCompatibilityIssues, PORTABLE_BROWSER_STORAGE_MAX_BYTES, type PortableBrowserStorage, type CookieCompatibilityIssue } from "./portable-storage.js";
import { randomUUID } from "node:crypto";
import { parseBrowserStorageBackup } from "./backup-transfer.js";
export { parseBrowserStorageBackup, type BrowserStorageBackup } from "./backup-transfer.js";
import { convertCookieTransfer } from "./cookie-transfer.js";
export { parseLiveCookies } from "./cookie-validation.js";
export { parseCookieTransfer, convertCookieTransfer, parseCookiePayload, type CookieTransferFormat } from "./cookie-transfer.js";
import { createCookieInitializationService, mergeCookieInitialization, acknowledgeCookieInitialization, type CookieInitialization } from "./initial-cookies.js";
import { BrowserStorageError, BrowserStorageUnavailableError } from "./errors.js";
import { parseCookieSnapshotName, assertCookieSnapshotOwner, mergeCookieSnapshot, renameCookieSnapshot } from "./cookie-snapshots.js";
export { BrowserStorageError, BrowserStorageUnavailableError } from "./errors.js";
export { MAX_COOKIE_SNAPSHOT_NAME_LENGTH, parseCookieSnapshotName, parseCookieSnapshotRenameInput, assertCookieSnapshotOwner, mergeCookieSnapshot, renameCookieSnapshot } from "./cookie-snapshots.js";
export { mergeCookieInitialization, acknowledgeCookieInitialization, type CookieInitialization, type CookieInitializationRepository } from "./initial-cookies.js";

export * from "./model.js";
import { BROWSER_STORAGE_SCHEMA_VERSION, type BrowserStorageId, type BrowserStorageProfileId, type CookieSameSite, type BrowserStorageArea, type BrowserStorageOperation, type BrowserStorageProtection, type BrowserStorageReference, type BrowserCookie, type CookieSnapshot, type LocalStorageEntry, type IndexedDbDatabase, type CacheEntry, type ServiceWorkerRegistration, type BrowserSessionData, type SiteStorageBundle, type BrowserStorageActionRequest, type BrowserStorageActionPlan, type BrowserStorageSensitiveField, type BrowserStorageRepository, type BrowserStorageRuntimePort, type BrowserStorageActionResult, type BrowserStorageService } from "./model.js";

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
  readonly name: unknown;
  readonly cookies: readonly BrowserCookie[];
  readonly now?: Date;
}): CookieSnapshot {
  const now = input.now ?? new Date();

  return {
    id: input.id,
    browserStorageId: input.browserStorageId,
    profileId: input.profileId,
    name: parseCookieSnapshotName(input.name),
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
  const initializations = new Map<string, CookieInitialization>();

  return {
    initialization: {
      async read(id) { return structuredClone(initializations.get(id)); },
      async save(record) { initializations.set(record.browserStorageId, structuredClone(mergeCookieInitialization(initializations.get(record.browserStorageId), record))); },
      async acknowledge(reference, generation, now) {
        const result = acknowledgeCookieInitialization(initializations.get(reference.id), reference, generation, now);
        if (!result) throw new Error("Cookie initialization disappeared before acknowledgement.");
        initializations.set(reference.id, result);
      }
    },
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
    async renameCookieSnapshot(id, reference, name, now) {
      const saved = renameCookieSnapshot(snapshots.get(id), id, reference, name, now);
      snapshots.set(id, saved);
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
      for (const [id, record] of initializations) if (record.profileId === profileId) initializations.delete(id);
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
  async function storageCall<T>(operation: () => Promise<T>, message: string): Promise<T> {
    try { return await operation(); }
    catch (error) {
      if (error instanceof BrowserStorageError || error instanceof BrowserStorageUnavailableError) throw error;
      throw new BrowserStorageUnavailableError(message, { cause: error });
    }
  }
  async function readStoredReference(id: BrowserStorageId): Promise<BrowserStorageReference | undefined> {
    return storageCall(() => input.repository.readReference(id), "Browser Storage reference data is unavailable; refresh before retrying.");
  }
  async function assertOwnedReference(reference: BrowserStorageReference): Promise<void> {
    const stored = await readStoredReference(reference.id);
    if (!stored) throw new BrowserStorageError("Browser Storage reference was not found.", ["reference must exist before storage operations"]);
    assertBrowserStorageIsolation(stored, reference.profileId);
    if (stored.isolationKey !== reference.isolationKey) throw new BrowserStorageError("Browser Storage isolation key does not match.", ["reference must match stored ownership"]);
  }
  const service: BrowserStorageService = {
    async captureBackup(reference, captureNative) {
      await assertOwnedReference(reference);
      const snapshots = (await input.repository.listCookieSnapshots(reference.profileId)).filter(row => row.browserStorageId === reference.id);
      for (const snapshot of snapshots) assertCookieSnapshotOwner(snapshot, reference);
      const initial = await input.repository.initialization.read(reference.id);
      if (initial && (initial.profileId !== reference.profileId || initial.browserStorageId !== reference.id)) throw new BrowserStorageUnavailableError();
      const native = await captureNative();
      await assertOwnedReference(reference);
      const latestSnapshots = (await input.repository.listCookieSnapshots(reference.profileId)).filter(row => row.browserStorageId === reference.id);
      const latestInitial = await input.repository.initialization.read(reference.id);
      const ordered = (rows: readonly CookieSnapshot[]) => [...rows].sort((a, b) => a.id.localeCompare(b.id));
      if (JSON.stringify(ordered(snapshots)) !== JSON.stringify(ordered(latestSnapshots)) || JSON.stringify(initial) !== JSON.stringify(latestInitial)) {
        throw new BrowserStorageUnavailableError("Storage archives changed during complete export; preserve the source and retry after changes settle.");
      }
      return parseBrowserStorageBackup({ schemaVersion: 1, sourceProfileId: reference.profileId, sourceStorageId: reference.id, native,
        snapshots: snapshots.map(row => ({ name: row.name, cookies: row.cookies, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString() })),
        ...(initial ? { initialization: { status: initial.status, cookieCount: initial.cookieCount, cookies: initial.cookies, createdAt: initial.createdAt.toISOString(), updatedAt: initial.updatedAt.toISOString() } } : {}) });
    },
    async restoreBackup(reference, inputBackup, restoreNative) {
      const backup = parseBrowserStorageBackup(inputBackup);
      await assertOwnedReference(reference);
      await restoreNative(backup.native);
      for (const row of backup.snapshots) {
        await service.saveSnapshot({ ...createCookieSnapshot({ id: randomUUID(), browserStorageId: reference.id, profileId: reference.profileId,
          name: row.name, cookies: row.cookies, now: new Date(row.createdAt) }), updatedAt: new Date(row.updatedAt) });
      }
      if (backup.initialization) {
        const initial = backup.initialization;
        await input.repository.initialization.save({ browserStorageId: reference.id, profileId: reference.profileId, generation: randomUUID(),
          status: initial.status, cookies: initial.cookies, cookieCount: initial.cookieCount, createdAt: new Date(initial.createdAt), updatedAt: new Date(initial.updatedAt) });
      }
    },
    async discardTransferData(reference) {
      const stored = await readStoredReference(reference.id);
      if (!stored) return;
      await assertOwnedReference(reference);
      const owned = (await input.repository.listReferences()).filter(row => row.profileId === reference.profileId);
      if (owned.some(row => row.id !== reference.id)) throw new BrowserStorageUnavailableError("Transfer rollback found additional owner data; preserve it for recovery.");
      await input.repository.deleteByProfile(reference.profileId);
    },
    async convertTransfer(request) {
      await assertOwnedReference(request.reference);
      return convertCookieTransfer(request.input);
    },
    initialization: createCookieInitializationService({ repository: input.repository.initialization, assertReference: assertOwnedReference,
      parseCookies: parseLiveCookies, importCookies: (reference, cookies, requestedAt) => service.importCookies({ reference, cookies, requestedAt }) }),
    async saveReference(reference) {
      await input.repository.saveReference(reference);
    },
    async readReference(id) {
      return readStoredReference(id);
    },
    async listReferences() {
      return storageCall(() => input.repository.listReferences(), "Browser Storage metadata is unavailable; refresh before retrying.");
    },
    async saveSnapshot(snapshot) {
      parseCookieSnapshotName(snapshot.name);
      const reference = await readStoredReference(snapshot.browserStorageId);
      if (!reference) throw new BrowserStorageError("Browser Storage reference was not found.", ["snapshot reference must exist"]);
      assertBrowserStorageIsolation(reference, snapshot.profileId);
      return storageCall(() => input.repository.saveCookieSnapshot(snapshot), "Cookie snapshot Save could not be confirmed; refresh before retrying.");
    },
    async renameSnapshot(request) {
      const name = parseCookieSnapshotName(request.name);
      try {
        await assertOwnedReference(request.reference);
        if (!input.repository.renameCookieSnapshot) throw new BrowserStorageUnavailableError("Cookie snapshot metadata updates are unavailable for this repository.");
        return await input.repository.renameCookieSnapshot(request.snapshotId, request.reference, name, request.requestedAt ?? new Date());
      } catch (error) {
        if (error instanceof BrowserStorageError || error instanceof BrowserStorageUnavailableError) throw error;
        throw new BrowserStorageUnavailableError("Cookie snapshot rename could not be confirmed; refresh before retrying.", { cause: error });
      }
    },
    async listSnapshots(profileId, options = {}) {
      const snapshots = (await storageCall(() => input.repository.listCookieSnapshots(profileId), "Cookie snapshot data is unavailable; refresh before retrying."))
        .filter(snapshot => options.browserStorageId === undefined || snapshot.browserStorageId === options.browserStorageId);
      return options.includeSecrets ? snapshots : snapshots.map(redactCookieSnapshot);
    },
    async deleteSnapshot(request) {
      await assertOwnedReference(request.reference);
      await storageCall(() => input.repository.deleteCookieSnapshot(request.snapshotId, request.reference), "Cookie snapshot deletion could not be confirmed; refresh before retrying.");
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
      if (request.transfer) convertCookieTransfer({ cookies: [], ...request.transfer });
      const runtime = requireRuntime(input.runtime, "export");
      const cookies = await runtime.exportCookies(request.reference.profileId);
      const transfer = request.transfer ? convertCookieTransfer({ cookies, ...request.transfer }) : undefined;
      const snapshot = createCookieSnapshot({
        id: request.snapshotId,
        browserStorageId: request.reference.id,
        profileId: request.reference.profileId,
        name: request.snapshotName,
        cookies,
        now: request.requestedAt
      });
      const saved = await storageCall(() => input.repository.saveCookieSnapshot(snapshot), "Exported Cookie snapshot Save could not be confirmed; refresh before retrying.");
      return transfer ? { ...saved, transfer } : saved;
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
  return service;
}

export function assertBrowserStorageIsolation(reference: BrowserStorageReference, profileId: BrowserStorageProfileId): void {
  if (reference.profileId !== profileId) {
    throw new BrowserStorageError("Browser Storage reference is attached to a different Profile.", [
      "browserStorage.profileId must match the owning Profile reference"
    ]);
  }
}

export function parseCookieInitialization(input: Record<string, unknown>): CookieInitialization {
  if (![input.browserStorageId, input.profileId, input.generation].every(value => typeof value === "string" && value.length > 0)
    || typeof input.status !== "string" || !["pending", "applied"].includes(input.status)
    || !Number.isInteger(input.cookieCount) || Number(input.cookieCount) < 0 || Number(input.cookieCount) > 500
    || ![input.createdAt, input.updatedAt].every(value => value instanceof Date && Number.isFinite(value.getTime()))) {
    throw new BrowserStorageError("Stored Cookie initialization is invalid.", ["initialization metadata must be valid"]);
  }
  const cookies = parseLiveCookies(input.cookies);
  if (cookies.length !== (input.status === "pending" ? input.cookieCount : 0)) throw new BrowserStorageError("Stored Cookie initialization is invalid.", ["initialization Cookie count must match its state"]);
  return { browserStorageId: input.browserStorageId as string, profileId: input.profileId as string, generation: input.generation as string,
    status: input.status as CookieInitialization["status"], cookies, cookieCount: Number(input.cookieCount), createdAt: input.createdAt as Date, updatedAt: input.updatedAt as Date };
}

export function parseCookieClearAreas(input: unknown): readonly BrowserStorageArea[] {
  if (!Array.isArray(input) || input.length !== 1 || input[0] !== "cookies") {
    throw new BrowserStorageError("Live clear currently supports cookies only.", ["areas must contain only cookies"]);
  }
  return ["cookies"];
}


function normalizeCookie(cookie: BrowserCookie): BrowserCookie {
  return {
    ...cookie,
    domain: cookie.domain?.trim(),
    path: cookie.path,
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
