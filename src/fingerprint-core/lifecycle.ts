import { defaultSchema } from "./defaults.js";
import { type CreateFingerprintInput, type Fingerprint, type FingerprintId, type FingerprintRepository, FingerprintValidationError, type MediaProfile, type UpdateFingerprintInput } from "./model.js";
import { assertValidFingerprint, mergeFingerprintSchema, normalizeMediaPolicies } from "./validation.js";

export function createFingerprint(input: CreateFingerprintInput): Fingerprint {
  const now = input.now ?? new Date();
  const fingerprint: Fingerprint = {
    id: input.id,
    name: input.name.trim(),
    status: input.status ?? "draft",
    templateId: input.templateId,
    schemaVersion: 1,
    schema: mergeFingerprintSchema(defaultSchema, input.schema),
    createdAt: now,
    updatedAt: now
  };

  assertValidFingerprint(fingerprint);

  return fingerprint;
}

export function updateFingerprint(fingerprint: Fingerprint, input: UpdateFingerprintInput): Fingerprint {
  const current = restoreFingerprint(fingerprint);
  const updated: Fingerprint = {
    ...current,
    name: input.name === undefined ? current.name : input.name.trim(),
    status: input.status ?? current.status,
    templateId: input.templateId ?? current.templateId,
    schema: mergeFingerprintSchema(current.schema, input.schema),
    updatedAt: input.now ?? new Date()
  };

  assertValidFingerprint(updated);

  return updated;
}

export function restoreFingerprint(fingerprint: Fingerprint): Fingerprint {
  const media = normalizeMediaPolicies(fingerprint.schema?.media, true);
  if (media === fingerprint.schema?.media) return fingerprint;
  return { ...fingerprint, schema: { ...fingerprint.schema, media: media as MediaProfile } };
}

export function markFingerprintReady(fingerprint: Fingerprint, now = new Date()): Fingerprint {
  return updateFingerprint(fingerprint, { status: "ready", now });
}

export function archiveFingerprint(fingerprint: Fingerprint, now = new Date()): Fingerprint {
  return updateFingerprint(fingerprint, { status: "archived", now });
}

export async function createFingerprintRecord(
  repository: FingerprintRepository,
  input: CreateFingerprintInput
): Promise<Fingerprint> {
  const fingerprint = createFingerprint(input);
  await repository.create(fingerprint);
  return fingerprint;
}

export async function updateFingerprintRecord(
  repository: FingerprintRepository,
  fingerprintId: FingerprintId,
  input: UpdateFingerprintInput
): Promise<Fingerprint> {
  const existing = await repository.read(fingerprintId);

  if (!existing) {
    throw new FingerprintValidationError("Fingerprint does not exist.", [
      { path: "id", message: "fingerprint must exist before update" }
    ]);
  }

  const updated = updateFingerprint(existing, input);
  await repository.update(updated);
  return updated;
}

export async function deleteFingerprintRecord(
  repository: FingerprintRepository,
  fingerprintId: FingerprintId
): Promise<void> {
  await repository.delete(fingerprintId);
}
