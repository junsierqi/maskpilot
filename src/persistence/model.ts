export const persistenceModule = "Persistence Infrastructure";
export const PERSISTENCE_SCHEMA_VERSION = 1 as const;

export class PersistenceRecordConflictError extends Error {
  constructor(readonly dataset: PersistenceDataset) {
    super(`Record already exists in ${dataset}.`);
    this.name = "PersistenceRecordConflictError";
  }
}


export type PersistenceDataset =
  | "profiles"
  | "fingerprints"
  | "browserStorage"
  | "proxies"
  | "runtimeSettings"
  | "diagnosticReports"
  | "launchLogs"
  | "auditEvents"
  | "idempotencyRecords";

export type PersistenceBackendKind = "sqlite" | "file-store" | "memory";
export type PersistenceSecretPolicy = "plain" | "redacted" | "encrypted";
export type MigrationDirection = "up" | "down";
export type IntegrityCheckStatus = "passed" | "failed" | "unverified";

export interface PersistenceRecord<TData extends Record<string, unknown> = Record<string, unknown>> {
  readonly dataset: PersistenceDataset;
  readonly id: string;
  readonly version: number;
  readonly data: TData;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface PersistenceQuery {
  readonly dataset: PersistenceDataset;
  readonly profileId?: string;
  readonly limit?: number;
  readonly cursor?: string;
}

export interface PersistenceQueryResult<TData extends Record<string, unknown> = Record<string, unknown>> {
  readonly records: readonly PersistenceRecord<TData>[];
  readonly nextCursor?: string;
}

/** Synchronous callback; throwing rejects the record change. */
export type PersistenceRecordMutation<TData extends Record<string, unknown>> =
  (current: PersistenceRecord<TData> | undefined) => PersistenceRecord<TData> | undefined;

export interface PersistenceRepository<TData extends Record<string, unknown> = Record<string, unknown>> {
  readonly dataset: PersistenceDataset;
  readonly put: (record: PersistenceRecord<TData>, options?: { readonly ifAbsent?: boolean }) => Promise<void>;
  readonly mutate: (id: string, transform: PersistenceRecordMutation<TData>) => Promise<PersistenceRecord<TData> | undefined>;
  readonly get: (id: string) => Promise<PersistenceRecord<TData> | undefined>;
  readonly getRedacted: (id: string) => Promise<PersistenceRecord<Record<string, unknown>> | undefined>;
  readonly delete: (id: string) => Promise<void>;
  readonly list: (query?: Omit<PersistenceQuery, "dataset">) => Promise<PersistenceQueryResult<TData>>;
  readonly listRedacted: (query?: Omit<PersistenceQuery, "dataset">) => Promise<PersistenceQueryResult<Record<string, unknown>>>;
}

export interface PersistenceRepositoryFactoryInput {
  readonly backend: PersistenceBackendKind;
  readonly fileStoreRoot?: string;
  readonly rules?: readonly SensitiveFieldRule[];
}

export interface PersistenceMigrationStep {
  readonly id: string;
  readonly fromVersion: number;
  readonly toVersion: number;
  readonly direction: MigrationDirection;
  readonly datasets: readonly PersistenceDataset[];
  readonly description: string;
}

export interface PersistenceMigrationPlan {
  readonly backend: PersistenceBackendKind;
  readonly currentVersion: number;
  readonly targetVersion: number;
  readonly steps: readonly PersistenceMigrationStep[];
}

export interface SensitiveFieldRule {
  readonly dataset: PersistenceDataset;
  readonly path: string;
  readonly policy: PersistenceSecretPolicy;
  readonly reason: string;
}

export interface PersistenceIntegrityCheck {
  readonly id: string;
  readonly dataset: PersistenceDataset;
  readonly status: IntegrityCheckStatus;
  readonly message?: string;
}

export interface PersistenceBaseline {
  readonly schemaVersion: typeof PERSISTENCE_SCHEMA_VERSION;
  readonly datasets: readonly PersistenceDataset[];
  readonly backends: readonly PersistenceBackendKind[];
  readonly migrationPlan: PersistenceMigrationPlan;
  readonly sensitiveFields: readonly SensitiveFieldRule[];
  readonly integrityChecks: readonly PersistenceIntegrityCheck[];
}
