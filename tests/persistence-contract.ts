import {
  allPersistenceDatasets,
  buildPersistenceBaseline,
  redactPersistenceRecord,
  type PersistenceBaseline,
  type PersistenceDataset,
  type PersistenceRecord,
  type PersistenceRepository
} from "../src/persistence/index.js";

const datasets = allPersistenceDatasets();
const baseline = buildPersistenceBaseline();

datasets satisfies readonly PersistenceDataset[];
baseline satisfies PersistenceBaseline;

const repository: PersistenceRepository = {
  dataset: "profiles",
  async put() {},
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
