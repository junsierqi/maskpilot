import {
  archiveFingerprint,
  availableDeviceProfileCatalogEntries,
  createFingerprint,
  createFingerprintRecord,
  deviceProfileCatalog,
  findDeviceProfileCatalogEntry,
  findFingerprintSurfaceClosure,
  type Fingerprint,
  type DeviceProfileCatalogEntry,
  type FingerprintRepository,
  type FingerprintSchema,
  type FingerprintSurfaceClosureRecord,
  fingerprintFieldDefinitions,
  fingerprintSurfaceClosures,
  fingerprintSurfaceClosuresByAcceptance,
  generateFingerprintFromDeviceProfile,
  markFingerprintReady,
  updateFingerprint,
  updateFingerprintRecord,
  validateFingerprintSurfaceClosures,
  validateFingerprint
} from "../src/fingerprint-core/index.js";

const fingerprint = createFingerprint({
  id: "fingerprint-1",
  name: "Desktop Windows",
  now: new Date("2026-01-01T00:00:00.000Z")
});

const updated = updateFingerprint(fingerprint, {
  schema: {
    locale: {
      timezone: "America/New_York",
      languages: ["en-US", "en"]
    },
    display: {
      width: 1440,
      height: 900
    }
  },
  now: new Date("2026-01-02T00:00:00.000Z")
});

const ready = markFingerprintReady(updated, new Date("2026-01-03T00:00:00.000Z"));
const archived = archiveFingerprint(ready, new Date("2026-01-04T00:00:00.000Z"));
const generated = generateFingerprintFromDeviceProfile({
  id: "fingerprint-2",
  name: "Generated",
  profileId: "profile-1",
  catalogEntryId: "desktop_windows_chrome_us",
  schema: {
    locale: {
      timezone: "America/New_York"
    }
  },
  now: new Date("2026-01-05T00:00:00.000Z")
});
const surfaceIntent = createFingerprint({
  id: "fingerprint-3",
  name: "Surface Intent",
  schema: {
    graphics: {
      canvasNoise: "off",
      audioNoise: "stable",
      webgpu: "report-only"
    },
    fontText: {
      expectedFamilies: ["Arial", "Segoe UI"],
      clientRects: "stable-noise"
    },
    media: {
      plugins: "hidden",
      pdfViewer: "hidden",
      mediaDevices: "metadata",
      speechVoices: "custom",
      highSignalApis: "hidden"
    },
    mediaMetadata: {
      deviceLabels: { audioinput: "Native microphone display name" },
      voiceNames: [{ voiceURI: "Existing native source", name: "Native voice display name" }]
    },
    network: {
      webRtc: "block",
      portGuard: "block-localhost",
      portAllowlist: [80, 443]
    },
    capabilities: {
      permissions: [{ name: "geolocation", state: "denied", origin: "https://example.test" }]
    }
  },
  now: new Date("2026-01-06T00:00:00.000Z")
});

const fingerprintContract: Fingerprint = archived;
const generatedContract: Fingerprint = generated;
const surfaceIntentContract: Fingerprint = surfaceIntent;
const schemaContract: FingerprintSchema = fingerprintContract.schema;
const generatedSchemaContract: FingerprintSchema = generatedContract.schema;
const surfaceIntentSchemaContract: FingerprintSchema = surfaceIntentContract.schema;

fingerprintFieldDefinitions satisfies readonly {
  readonly key: string;
  readonly defaultBehavior: string;
  readonly validation: string;
  readonly migrationStrategy: string;
  readonly coherenceRules: readonly string[];
  readonly diagnosticExpectations: readonly string[];
}[];

schemaContract.locale.languages satisfies readonly string[];
generatedSchemaContract.graphics.canvasNoiseSeed satisfies string | undefined;
surfaceIntentSchemaContract.fontText.expectedFamilies satisfies readonly string[];
surfaceIntentSchemaContract.network.portAllowlist satisfies readonly number[];
surfaceIntentSchemaContract.capabilities.permissions satisfies readonly { readonly name: string; readonly state: string; readonly origin?: string }[];
validateFingerprint(fingerprintContract) satisfies readonly { readonly path: string; readonly message: string }[];
deviceProfileCatalog satisfies readonly DeviceProfileCatalogEntry[];
availableDeviceProfileCatalogEntries() satisfies readonly DeviceProfileCatalogEntry[];
findDeviceProfileCatalogEntry("desktop_windows_chrome_us") satisfies DeviceProfileCatalogEntry | undefined;
fingerprintSurfaceClosures satisfies readonly FingerprintSurfaceClosureRecord[];
findFingerprintSurfaceClosure("identity.ua-client-hints") satisfies FingerprintSurfaceClosureRecord | undefined;
fingerprintSurfaceClosuresByAcceptance("unverified") satisfies readonly FingerprintSurfaceClosureRecord[];
validateFingerprintSurfaceClosures() satisfies readonly { readonly path: string; readonly message: string }[];

const repository: FingerprintRepository = {
  create: async (_fingerprint) => undefined,
  read: async (_id) => fingerprint,
  mutate: async (_id, transform) => transform(fingerprint),
  delete: async (_id) => undefined
};

await createFingerprintRecord(repository, {
  id: "fingerprint-2",
  name: "Created"
});

await updateFingerprintRecord(repository, "fingerprint-1", {
  status: "ready"
});
