import {
  allPersistenceDatasets,
  buildPersistenceBaseline,
  createFileStorePersistenceRepository,
  createPersistenceRepositories,
  redactPersistenceRecord,
  type PersistenceBaseline,
  type PersistenceDataset,
  type PersistenceRecord,
  type PersistenceRepositoryFactoryInput,
  type PersistenceRepository
} from "../src/persistence/index.js";

const datasets = allPersistenceDatasets();
const baseline = buildPersistenceBaseline();
const factoryInput: PersistenceRepositoryFactoryInput = {
  backend: "memory"
};

datasets satisfies readonly PersistenceDataset[];
baseline satisfies PersistenceBaseline;
createPersistenceRepositories(factoryInput) satisfies Readonly<Record<PersistenceDataset, PersistenceRepository<Record<string, unknown>>>>;
createFileStorePersistenceRepository("profiles", "runtime/persistence") satisfies PersistenceRepository<Record<string, unknown>>;

const repository: PersistenceRepository = {
  dataset: "profiles",
  async put() {},
  async mutate() {
    return undefined;
  },
  async get() {
    return undefined;
  },
  async getRedacted() {
    return undefined;
  },
  async delete() {},
  async list() {
    return { records: [] };
  },
  async listRedacted() {
    return { records: [] };
  }
};

repository satisfies PersistenceRepository;
// @ts-expect-error Mutation callbacks are synchronous within the storage transaction.
repository.mutate("record", async () => undefined);

const record: PersistenceRecord = {
  dataset: "proxies",
  id: "proxy-1",
  version: 1,
  data: {
    credentials: {
      username: "user",
      password: "secret"
    }
  },
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z")
};

redactPersistenceRecord(record) satisfies PersistenceRecord<Record<string, unknown>>;
