import {
  createMaskPilotApplication,
  type MaskPilotApplication,
  type SeedProfileResourcesResult
} from "../src/automation-api/composition.js";

const now = new Date("2026-01-01T00:00:00.000Z");
const app = createMaskPilotApplication({ now: () => now });

app satisfies MaskPilotApplication;

const seeded = await app.seedProfileResources({
  profileId: "profile-1",
  profileName: "Composed Profile",
  fingerprintId: "fingerprint-1",
  browserStorageId: "browser-storage-1",
  proxyId: "proxy-1",
  runtimeSettingsId: "runtime-settings-1",
  now
});

seeded satisfies SeedProfileResourcesResult;

const launched = await app.profiles.launch(seeded.profile.id, now);
const diagnostics = await app.diagnosticsForProfile(seeded.profile.id);
const stopped = await app.profiles.stop(seeded.profile.id, now);

launched.status satisfies string;
diagnostics[0]?.status satisfies string | undefined;
stopped.status satisfies string;
(await app.operationalEvidence.launchLogs()) satisfies readonly unknown[];
(await app.operationalEvidence.auditEvents()) satisfies readonly unknown[];
