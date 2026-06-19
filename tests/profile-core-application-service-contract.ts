import {
  createProfileApplicationService,
  type Profile,
  type ProfileApplicationService,
  type ProfileOperationRecord,
  type ProfileRepository,
  type ProfileRuntimePort
} from "../src/profile-core/index.js";

const profiles = new Map<string, Profile>();
const operations: ProfileOperationRecord[] = [];

const repository: ProfileRepository = {
  async create(profile) {
    profiles.set(profile.id, profile);
  },
  async read(id) {
    return profiles.get(id);
  },
  async update(profile) {
    profiles.set(profile.id, profile);
  },
  async delete(id) {
    profiles.delete(id);
  }
};

const runtime: ProfileRuntimePort = {
  async launch() {
    return { status: "running", message: "Running." };
  },
  async stop() {
    return { status: "stopped", message: "Stopped." };
  },
  async status() {
    return "stopped";
  }
};

const service = createProfileApplicationService({
  profiles: repository,
  runtime,
  operations: {
    async record(operation) {
      operations.push(operation);
    }
  },
  operationId: (kind, profileId) => `${profileId}:${kind}`
});

service satisfies ProfileApplicationService;

const profile = await service.create({
  id: "profile-1",
  name: "Profile",
  references: {
    fingerprintId: "fingerprint-1",
    browserStorageId: "browser-storage-1",
    proxyId: "proxy-1",
    runtimeSettingsId: "runtime-settings-1"
  },
  status: "ready",
  now: new Date("2026-01-01T00:00:00.000Z")
});

await service.launch(profile.id, new Date("2026-01-02T00:00:00.000Z"));
await service.stop(profile.id, new Date("2026-01-03T00:00:00.000Z"));
await service.reconcileStatus(profile.id, new Date("2026-01-04T00:00:00.000Z"));

operations satisfies ProfileOperationRecord[];
