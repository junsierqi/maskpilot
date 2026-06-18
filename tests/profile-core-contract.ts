import {
  archiveProfile,
  createProfile,
  createProfileLaunchIntent,
  createProfileRecord,
  deleteProfileRecord,
  markProfileReady,
  type Profile,
  type ProfileRepository,
  type ProfileReferences,
  updateProfile,
  updateProfileRecord
} from "../src/profile-core/index.js";

const references: ProfileReferences = {
  workspaceId: "workspace-1",
  fingerprintId: "fingerprint-1",
  browserStorageId: "browser-storage-1",
  proxyId: "proxy-1",
  runtimeSettingsId: "runtime-settings-1"
};

const profile = createProfile({
  id: "profile-1",
  name: "Primary",
  references,
  now: new Date("2026-01-01T00:00:00.000Z")
});

const renamed = updateProfile(profile, {
  name: "Renamed",
  references: {
    proxyId: "proxy-2"
  },
  now: new Date("2026-01-02T00:00:00.000Z")
});

const ready = markProfileReady(renamed, new Date("2026-01-03T00:00:00.000Z"));
const launchIntent = createProfileLaunchIntent(ready, new Date("2026-01-04T00:00:00.000Z"));
const archived = archiveProfile(ready, new Date("2026-01-05T00:00:00.000Z"));

const profileContract: Profile = archived;

launchIntent satisfies {
  readonly profileId: string;
  readonly requestedAt: Date;
  readonly references: ProfileReferences;
};

profileContract.references satisfies ProfileReferences;

const repository: ProfileRepository = {
  create: async (_profile) => undefined,
  read: async (_id) => profile,
  update: async (_profile) => undefined,
  delete: async (_id) => undefined
};

await createProfileRecord(repository, {
  id: "profile-2",
  name: "Created",
  references
});

await updateProfileRecord(repository, "profile-1", {
  status: "ready"
});

await deleteProfileRecord(repository, "profile-1");
