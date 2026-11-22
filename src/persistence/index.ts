import { randomUUID } from "node:crypto";
import type { PersistenceRecordMutation } from "./model.js";
import { mkdir, open, readFile, rename, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { withWindowsFileStoreLock } from "./windows-host.js";
import { protectDiskRecord, restoreDiskRecord, needsRecordProtection, PersistenceProtectionError, type PlainDiskRecord } from "./record-protection.js";
export { PersistenceProtectionError } from "./record-protection.js";
export { TransferEnvelopeError, PORTABLE_TRANSFER_MAX_BYTES, sealTransferBytes, openTransferBytes } from "./transfer-envelope.js";
export { WindowsPersistenceHostError, protectWindowsData, protectWindowsDirectory, transformWindowsProtectedData } from "./windows-host.js";
export { windowsPersistenceHostFiles } from "./windows-assembly.js";

export * from "./model.js";
export { createPersistenceCoordinator, PersistenceCoordinationError, type PersistenceCoordinator } from "./coordination.js";
import { persistenceModule, PERSISTENCE_SCHEMA_VERSION, PersistenceRecordConflictError, type PersistenceDataset, type PersistenceBackendKind, type PersistenceSecretPolicy, type MigrationDirection, type IntegrityCheckStatus, type PersistenceRecord, type PersistenceQuery, type PersistenceQueryResult, type PersistenceRepository, type PersistenceRepositoryFactoryInput, type PersistenceMigrationStep, type PersistenceMigrationPlan, type SensitiveFieldRule, type PersistenceIntegrityCheck, type PersistenceBaseline } from "./model.js";

const fileStoreWriteQueues = new Map<string, Promise<void>>();

export function buildPersistenceBaseline(): PersistenceBaseline {
  const datasets = allPersistenceDatasets();

  return {
    schemaVersion: PERSISTENCE_SCHEMA_VERSION,
    datasets,
    backends: ["sqlite", "file-store", "memory"],
    migrationPlan: {
      backend: "sqlite",
      currentVersion: 0,
      targetVersion: PERSISTENCE_SCHEMA_VERSION,
      steps: [
        {
          id: "persistence-001-create-core-datasets",
          fromVersion: 0,
          toVersion: PERSISTENCE_SCHEMA_VERSION,
          direction: "up",
          datasets,
          description: "Create durable records for module-owned data without taking ownership of product rules."
        }
      ]
    },
    sensitiveFields: buildSensitiveFieldRules(),
    integrityChecks: datasets.map((dataset) => ({
      id: `${dataset}.record-shape`,
      dataset,
      status: "unverified",
      message: "Concrete backend checks are implemented by the selected repository adapter."
    }))
  };
}

export function allPersistenceDatasets(): readonly PersistenceDataset[] {
  return [
    "profiles",
    "fingerprints",
    "browserStorage",
    "proxies",
    "runtimeSettings",
    "diagnosticReports",
    "launchLogs",
    "auditEvents",
    "idempotencyRecords"
  ];
}

export function buildSensitiveFieldRules(): readonly SensitiveFieldRule[] {
  return [
    {
      dataset: "browserStorage",
      path: "cookies.value",
      policy: "encrypted",
      reason: "Cookie values can contain session credentials."
    },
    {
      dataset: "browserStorage",
      path: "localStorage",
      policy: "encrypted",
      reason: "Browser storage can contain tokens and account data."
    },
    {
      dataset: "proxies",
      path: "credentials.password",
      policy: "encrypted",
      reason: "Proxy credentials are secrets."
    },
    {
      dataset: "runtimeSettings",
      path: "paths",
      policy: "redacted",
      reason: "Runtime paths can expose local machine details."
    },
    {
      dataset: "diagnosticReports",
      path: "network",
      policy: "redacted",
      reason: "Network evidence can expose exit IP and location details."
    },
    {
      dataset: "launchLogs",
      path: "runtime",
      policy: "redacted",
      reason: "Launch logs can expose runtime paths and local process metadata."
    },
    {
      dataset: "launchLogs",
      path: "failure.message",
      policy: "redacted",
      reason: "Failure messages can contain local paths or secret-bearing command context."
    },
    {
      dataset: "auditEvents",
      path: "payload",
      policy: "redacted",
      reason: "Audit payloads can include sensitive action context."
    },
    {
      dataset: "idempotencyRecords",
      path: "request.body",
      policy: "redacted",
      reason: "Idempotency request records can contain action payloads."
    },
    {
      dataset: "idempotencyRecords",
      path: "response.body",
      policy: "redacted",
      reason: "Idempotency response records can contain product or diagnostics payloads."
    }
  ];
}

export function createPersistenceRecord<TData extends Record<string, unknown>>(input: {
  readonly dataset: PersistenceDataset;
  readonly id: string;
  readonly data: TData;
  readonly version?: number;
  readonly now?: Date;
}): PersistenceRecord<TData> {
  const now = input.now ?? new Date();

  return {
    dataset: input.dataset,
    id: input.id,
    version: input.version ?? PERSISTENCE_SCHEMA_VERSION,
    data: input.data,
    createdAt: now,
    updatedAt: now
  };
}

export function createInMemoryPersistenceRepository<TData extends Record<string, unknown>>(
  dataset: PersistenceDataset,
  rules: readonly SensitiveFieldRule[] = buildSensitiveFieldRules()
): PersistenceRepository<TData> {
  const records = new Map<string, PersistenceRecord<TData>>();

  return {
    dataset,
    async put(record, options = {}) {
      if (record.dataset !== dataset) {
        throw new Error(`Repository ${dataset} cannot store ${record.dataset}.`);
      }

      if (options.ifAbsent && records.has(record.id)) throw new PersistenceRecordConflictError(dataset);
      records.set(record.id, record);
    },
    async mutate(id, transform) {
      return mutatePersistenceRecord(records, dataset, id, transform);
    },
    async get(id) {
      return records.get(id);
    },
    async getRedacted(id) {
      const record = records.get(id);
      return record ? redactPersistenceRecord(record, rules) : undefined;
    },
    async delete(id) {
      records.delete(id);
    },
    async list(query = {}) {
      return queryRecords(Array.from(records.values()), query);
    },
    async listRedacted(query = {}) {
      const result = queryRecords(Array.from(records.values()), query);
      return {
        records: result.records.map((record) => redactPersistenceRecord(record, rules)),
        nextCursor: result.nextCursor
      };
    }
  };
}

export function createInMemoryPersistenceRepositories(): Readonly<Record<PersistenceDataset, PersistenceRepository<Record<string, unknown>>>> {
  return Object.fromEntries(allPersistenceDatasets().map((dataset) => [
    dataset,
    createInMemoryPersistenceRepository<Record<string, unknown>>(dataset)
  ])) as Readonly<Record<PersistenceDataset, PersistenceRepository<Record<string, unknown>>>>;
}

export function createFileStorePersistenceRepository<TData extends Record<string, unknown>>(
  dataset: PersistenceDataset,
  rootDirectory: string,
  rules: readonly SensitiveFieldRule[] = buildSensitiveFieldRules()
): PersistenceRepository<TData> {
  const filePath = resolve(rootDirectory, `${dataset}.json`);

  return {
    dataset,
    async put(record, options = {}) {
      if (record.dataset !== dataset) {
        throw new Error(`Repository ${dataset} cannot store ${record.dataset}.`);
      }

      await withFileStoreWriteLock(filePath, async publish => {
        const records = await readFileStoreRecords<TData>(filePath);
        if (options.ifAbsent && records.has(record.id)) throw new PersistenceRecordConflictError(dataset);
        records.set(record.id, record);
        await writeFileStoreRecords(filePath, records, publish, rules);
      });
    },
    async mutate(id, transform) {
      return withFileStoreWriteLock(filePath, async publish => {
        const records = await readFileStoreRecords<TData>(filePath);
        const result = mutatePersistenceRecord(records, dataset, id, transform);
        await writeFileStoreRecords(filePath, records, publish, rules);
        return result;
      });
    },
    async get(id) {
      return (await readFileStoreRecords<TData>(filePath)).get(id);
    },
    async getRedacted(id) {
      const record = (await readFileStoreRecords<TData>(filePath)).get(id);
      return record ? redactPersistenceRecord(record, rules) : undefined;
    },
    async delete(id) {
      await withFileStoreWriteLock(filePath, async publish => {
        const records = await readFileStoreRecords<TData>(filePath);
        records.delete(id);
        await writeFileStoreRecords(filePath, records, publish, rules);
      });
    },
    async list(query = {}) {
      return queryRecords(Array.from((await readFileStoreRecords<TData>(filePath)).values()), query);
    },
    async listRedacted(query = {}) {
      const result = queryRecords(Array.from((await readFileStoreRecords<TData>(filePath)).values()), query);
      return {
        records: result.records.map((record) => redactPersistenceRecord(record, rules)),
        nextCursor: result.nextCursor
      };
    }
  };
}

export async function clearFileStorePersistenceRepository(
  dataset: PersistenceDataset,
  rootDirectory: string
): Promise<void> {
  const filePath = resolve(rootDirectory, `${dataset}.json`);
  await withFileStoreWriteLock(filePath, publish => writeFileStoreRecords(filePath, new Map(), publish));
}

/** Explicit startup maintenance; ordinary repository reads never rewrite stored data. */
export async function migrateFileStoreSecretProtection(
  rootDirectory: string,
  rules: readonly SensitiveFieldRule[] = buildSensitiveFieldRules()
): Promise<{ readonly migratedDatasets: readonly PersistenceDataset[] }> {
  const migratedDatasets: PersistenceDataset[] = [];
  const datasets = [...new Set(rules.filter(rule => rule.policy === "encrypted").map(rule => rule.dataset))];
  for (const dataset of datasets) {
    const filePath = resolve(rootDirectory, `${dataset}.json`);
    await withFileStoreWriteLock(filePath, async publish => {
      let raw: unknown;
      try { raw = JSON.parse(await readFile(filePath, "utf8")); }
      catch (error) { if (isFileNotFoundError(error)) return; throw error instanceof SyntaxError ? new SyntaxError("Stored persistence JSON is invalid.") : error; }
      if (!Array.isArray(raw)) throw new PersistenceProtectionError();
      // Validate and authorize the complete dataset before changing any bytes.
      const records = await readFileStoreRecords<Record<string, unknown>>(filePath);
      if (!raw.some(record => record && !Object.hasOwn(record, "protectedData") && needsRecordProtection(record as PlainDiskRecord, rules))) return;
      await writeFileStoreRecords(filePath, records, publish, rules);
      migratedDatasets.push(dataset);
    });
  }
  return { migratedDatasets };
}

export function createPersistenceRepositories(
  input: PersistenceRepositoryFactoryInput
): Readonly<Record<PersistenceDataset, PersistenceRepository<Record<string, unknown>>>> {
  const rules = input.rules ?? buildSensitiveFieldRules();

  if (input.backend === "memory") {
    return Object.fromEntries(allPersistenceDatasets().map((dataset) => [
      dataset,
      createInMemoryPersistenceRepository<Record<string, unknown>>(dataset, rules)
    ])) as Readonly<Record<PersistenceDataset, PersistenceRepository<Record<string, unknown>>>>;
  }

  if (input.backend === "file-store") {
    const fileStoreRoot = input.fileStoreRoot;

    if (!fileStoreRoot?.trim()) {
      throw new Error("fileStoreRoot is required for file-store persistence.");
    }

    return Object.fromEntries(allPersistenceDatasets().map((dataset) => [
      dataset,
      createFileStorePersistenceRepository<Record<string, unknown>>(dataset, fileStoreRoot, rules)
    ])) as Readonly<Record<PersistenceDataset, PersistenceRepository<Record<string, unknown>>>>;
  }

  throw new Error("sqlite persistence backend is declared but not implemented in this repository baseline.");
}

export async function checkRepositoryIntegrity(
  repositories: Readonly<Record<PersistenceDataset, PersistenceRepository<Record<string, unknown>>>>
): Promise<readonly PersistenceIntegrityCheck[]> {
  const datasets = allPersistenceDatasets();

  return datasets.map((dataset) => {
    const repository = repositories[dataset];
    return {
      id: `${dataset}.repository-present`,
      dataset,
      status: repository?.dataset === dataset ? "passed" as const : "failed" as const,
      message: repository?.dataset === dataset ? "Repository is available." : "Repository is missing or bound to the wrong dataset."
    };
  });
}

export function redactPersistenceRecord<TData extends Record<string, unknown>>(
  record: PersistenceRecord<TData>,
  rules: readonly SensitiveFieldRule[] = buildSensitiveFieldRules()
): PersistenceRecord<Record<string, unknown>> {
  const data = cloneRecord(record.data);

  for (const rule of rules) {
    if (rule.dataset === record.dataset && rule.policy !== "plain") {
      redactPath(data, rule.path);
    }
  }

  return {
    ...record,
    data
  };
}

function cloneRecord(data: Record<string, unknown>): Record<string, unknown> {
  return JSON.parse(JSON.stringify(data)) as Record<string, unknown>;
}

function mutatePersistenceRecord<TData extends Record<string, unknown>>(
  records: Map<string, PersistenceRecord<TData>>,
  dataset: PersistenceDataset,
  id: string,
  transform: PersistenceRecordMutation<TData>
): PersistenceRecord<TData> | undefined {
  const current = records.get(id);
  const next = transform(current ? clonePersistenceRecord(current) : undefined);
  if (next === undefined) {
    records.delete(id);
    return undefined;
  }
  if (!next || typeof next !== "object" || next.dataset !== dataset || next.id !== id) {
    throw new Error("Record mutation cannot change its dataset or identifier.");
  }
  const stored = clonePersistenceRecord(next);
  records.set(id, stored);
  return clonePersistenceRecord(stored);
}

function clonePersistenceRecord<TData extends Record<string, unknown>>(record: PersistenceRecord<TData>): PersistenceRecord<TData> {
  return deserializePersistenceRecord(JSON.parse(JSON.stringify(serializePersistenceRecord(record))) as SerializedPersistenceRecord<TData>);
}

async function readFileStoreRecords<TData extends Record<string, unknown>>(
  filePath: string
): Promise<Map<string, PersistenceRecord<TData>>> {
  try {
    const raw = await readFile(filePath, "utf8");
    let records: readonly SerializedPersistenceRecord<TData>[];
    try { records = JSON.parse(raw) as readonly SerializedPersistenceRecord<TData>[]; }
    catch { throw new SyntaxError("Stored persistence JSON is invalid."); }

    if (!Array.isArray(records)) throw new PersistenceProtectionError();
    const expectedDataset = basename(filePath, ".json");
    const restored = await Promise.all(records.map(record => restoreDiskRecord(record, expectedDataset)));
    if (new Set(restored.map(record => record.id)).size !== restored.length) throw new PersistenceProtectionError();
    return new Map(restored.map((record) => [record.id, deserializePersistenceRecord(record as SerializedPersistenceRecord<TData>)]));
  } catch (error) {
    if (isFileNotFoundError(error)) {
      return new Map();
    }

    throw error;
  }
}

async function writeFileStoreRecords<TData extends Record<string, unknown>>(
  filePath: string,
  records: ReadonlyMap<string, PersistenceRecord<TData>>,
  publish: (temporaryPath: string) => Promise<void>,
  rules: readonly SensitiveFieldRule[] = buildSensitiveFieldRules()
): Promise<void> {
  const protectedRecords = await Promise.all(Array.from(records.values()).map(async record => {
    const serialized = serializePersistenceRecord(record);
    await restoreDiskRecord(serialized, basename(filePath, ".json"));
    return protectDiskRecord(serialized, rules);
  }));
  const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
  try {
    const file = await open(temporaryPath, "wx", 0o600);
    try {
      await file.writeFile(`${JSON.stringify(protectedRecords, null, 2)}\n`, "utf8");
      await file.sync();
    } finally {
      await file.close();
    }
    await retryFileStoreOperation(
      () => publish(temporaryPath),
      ["EPERM", "EBUSY"],
      `Timed out replacing the persistence file: ${filePath}`
    );
  } finally {
    await rm(temporaryPath, { force: true, maxRetries: 5, retryDelay: 10 });
  }
}

async function withFileStoreWriteLock<T>(filePath: string, operation: (publish: (temporaryPath: string) => Promise<void>) => Promise<T>): Promise<T> {
  const previous = fileStoreWriteQueues.get(filePath) ?? Promise.resolve();
  const result = previous.then(() => acquireFileStoreWriteLock(filePath, operation));
  const settled = result.then(() => undefined, () => undefined);
  fileStoreWriteQueues.set(filePath, settled);
  try {
    return await result;
  } finally {
    if (fileStoreWriteQueues.get(filePath) === settled) fileStoreWriteQueues.delete(filePath);
  }
}

async function acquireFileStoreWriteLock<T>(filePath: string, operation: (publish: (temporaryPath: string) => Promise<void>) => Promise<T>): Promise<T> {
  const lockPath = `${filePath}.lock`;
  await mkdir(dirname(filePath), { recursive: true });
  if (process.platform === "win32") return withWindowsFileStoreLock(filePath, operation);
  const lock = await retryFileStoreOperation(
    () => open(lockPath, "wx", 0o600),
    ["EEXIST", "EPERM", "EBUSY"],
    `Timed out waiting for the persistence write lock: ${lockPath}`
  );

  try {
    return await operation(temporaryPath => rename(temporaryPath, filePath));
  } finally {
    await lock.close();
    await rm(lockPath, { maxRetries: 5, retryDelay: 10 });
  }
}

async function retryFileStoreOperation<T>(operation: () => Promise<T>, retryCodes: readonly string[], message: string): Promise<T> {
  const deadline = Date.now() + 5000;
  for (;;) {
    try {
      return await operation();
    } catch (error) {
      if (!(error instanceof Error && "code" in error && retryCodes.includes(String(error.code)))) throw error;
      if (Date.now() >= deadline) throw new Error(message, { cause: error });
      await new Promise((complete) => setTimeout(complete, 10));
    }
  }
}

interface SerializedPersistenceRecord<TData extends Record<string, unknown> = Record<string, unknown>> {
  readonly dataset: PersistenceDataset;
  readonly id: string;
  readonly version: number;
  readonly data: TData;
  readonly createdAt: string;
  readonly updatedAt: string;
}

function serializePersistenceRecord<TData extends Record<string, unknown>>(
  record: PersistenceRecord<TData>
): SerializedPersistenceRecord<TData> {
  return {
    dataset: record.dataset,
    id: record.id,
    version: record.version,
    data: record.data,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString()
  };
}

function deserializePersistenceRecord<TData extends Record<string, unknown>>(
  record: SerializedPersistenceRecord<TData>
): PersistenceRecord<TData> {
  return {
    ...record,
    createdAt: new Date(record.createdAt),
    updatedAt: new Date(record.updatedAt)
  };
}

function isFileNotFoundError(error: unknown): boolean {
  return error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === "ENOENT";
}

function queryRecords<TData extends Record<string, unknown>>(
  records: readonly PersistenceRecord<TData>[],
  query: Omit<PersistenceQuery, "dataset">
): PersistenceQueryResult<TData> {
  const filtered = query.profileId
    ? records.filter((record) => record.data.profileId === query.profileId)
    : records;
  const limit = query.limit ?? filtered.length;

  return {
    records: filtered.slice(0, limit),
    nextCursor: filtered.length > limit ? String(limit) : undefined
  };
}

function redactPath(data: Record<string, unknown>, path: string): void {
  const segments = path.split(".");
  let current: unknown = data;

  for (let index = 0; index < segments.length; index += 1) {
    const segment = segments[index];

    if (!current || typeof current !== "object") return;

    if (Array.isArray(current)) {
      for (const item of current) {
        if (item && typeof item === "object") {
          redactPath(item as Record<string, unknown>, segments.slice(index).join("."));
        }
      }
      return;
    }

    const record = current as Record<string, unknown>;
    if (index === segments.length - 1) {
      if (segment in record) {
        record[segment] = "[REDACTED]";
      }
      return;
    }

    current = record[segment];
  }
}
