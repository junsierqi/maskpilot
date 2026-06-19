import {
  checkRepositoryIntegrity,
  createFileStorePersistenceRepository,
  createInMemoryPersistenceRepositories,
  createPersistenceRepositories,
  createPersistenceRecord,
  clearFileStorePersistenceRepository,
  type PersistenceIntegrityCheck,
  type PersistenceRecord,
  type PersistenceRepository
} from "../src/persistence/index.js";

const repositories = createInMemoryPersistenceRepositories();
const factoryRepositories = createPersistenceRepositories({ backend: "memory" });
const fileRepository = createFileStorePersistenceRepository("idempotencyRecords", "runtime/persistence-test");
const now = new Date("2026-01-01T00:00:00.000Z");

const proxyRecord = createPersistenceRecord({
  dataset: "proxies",
  id: "proxy-1",
  now,
  data: {
    profileId: "profile-1",
    credentials: {
      password: "secret"
    }
  }
});

proxyRecord satisfies PersistenceRecord<Record<string, unknown>>;
repositories.proxies satisfies PersistenceRepository<Record<string, unknown>>;
factoryRepositories.idempotencyRecords satisfies PersistenceRepository<Record<string, unknown>>;
fileRepository satisfies PersistenceRepository<Record<string, unknown>>;

await repositories.proxies.put(proxyRecord);
const stored = await repositories.proxies.get("proxy-1");
const redacted = await repositories.proxies.getRedacted("proxy-1");
const list = await repositories.proxies.list({ profileId: "profile-1" });
const redactedList = await repositories.proxies.listRedacted({ profileId: "profile-1" });
const integrity = await checkRepositoryIntegrity(repositories);
await clearFileStorePersistenceRepository("idempotencyRecords", "runtime/persistence-test");

stored satisfies PersistenceRecord<Record<string, unknown>> | undefined;
redacted satisfies PersistenceRecord<Record<string, unknown>> | undefined;
list.records satisfies readonly PersistenceRecord<Record<string, unknown>>[];
redactedList.records satisfies readonly PersistenceRecord<Record<string, unknown>>[];
integrity satisfies readonly PersistenceIntegrityCheck[];
