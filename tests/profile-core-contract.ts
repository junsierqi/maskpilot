import {
  archiveProfile,
  createProfile,
  createProfileLaunchIntent,
  createProfileOperationRecord,
  createProfileRecord,
  createProfileStopIntent,
  deleteProfileRecord,
  markProfileCrashed,
  markProfileFailed,
  markProfileReady,
  markProfileRunning,
  markProfileStarting,
  markProfileStopped,
  markProfileStopping,
  type Profile,
  type ProfileOperationRecord,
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
const starting = markProfileStarting(ready, new Date("2026-01-06T00:00:00.000Z"));
const running = markProfileRunning(starting, new Date("2026-01-07T00:00:00.000Z"));
const stopIntent = createProfileStopIntent(running, new Date("2026-01-08T00:00:00.000Z"));
const stopping = markProfileStopping(running, new Date("2026-01-09T00:00:00.000Z"));
const stopped = markProfileStopped(stopping, new Date("2026-01-10T00:00:00.000Z"));
const failed = markProfileFailed(stopped, new Date("2026-01-11T00:00:00.000Z"));
const crashed = markProfileCrashed(failed, new Date("2026-01-12T00:00:00.000Z"));
const failureRecord = createProfileOperationRecord({
  id: "operation-1",
  profile: crashed,
  kind: "failure",
  message: "Runtime exited unexpectedly.",
  errorCode: "MP_RUNTIME_EXITED",
  now: new Date("2026-01-13T00:00:00.000Z")
});

const profileContract: Profile = archived;
failureRecord satisfies ProfileOperationRecord;

launchIntent satisfies {
  readonly profileId: string;
  readonly requestedAt: Date;
  readonly references: ProfileReferences;
};
stopIntent satisfies {
  readonly profileId: string;
  readonly requestedAt: Date;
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
