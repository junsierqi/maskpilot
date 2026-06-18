import {
  archiveFingerprint,
  createFingerprint,
  createFingerprintRecord,
  type Fingerprint,
  type FingerprintRepository,
  type FingerprintSchema,
  fingerprintFieldDefinitions,
  markFingerprintReady,
  updateFingerprint,
  updateFingerprintRecord,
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

const fingerprintContract: Fingerprint = archived;
const schemaContract: FingerprintSchema = fingerprintContract.schema;

fingerprintFieldDefinitions satisfies readonly {
  readonly key: string;
  readonly defaultBehavior: string;
  readonly validation: string;
  readonly migrationStrategy: string;
  readonly coherenceRules: readonly string[];
  readonly diagnosticExpectations: readonly string[];
}[];

schemaContract.locale.languages satisfies readonly string[];
validateFingerprint(fingerprintContract) satisfies readonly { readonly path: string; readonly message: string }[];

const repository: FingerprintRepository = {
  create: async (_fingerprint) => undefined,
  read: async (_id) => fingerprint,
  update: async (_fingerprint) => undefined,
  delete: async (_id) => undefined
};

await createFingerprintRecord(repository, {
  id: "fingerprint-2",
  name: "Created"
});

await updateFingerprintRecord(repository, "fingerprint-1", {
  status: "ready"
});
