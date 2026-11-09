import { defaultSchema } from "./defaults.js";
import { type CreateFingerprintInput, type Fingerprint, type FingerprintId, type FingerprintRepository, FingerprintValidationError, type FingerprintValidationIssue, type MediaProfile, type UpdateFingerprintInput } from "./model.js";
import { assertValidFingerprint, isSchemaRecord, mergeFingerprintSchema, normalizeMediaPolicies, requireText } from "./validation.js";

export function createFingerprint(input: CreateFingerprintInput): Fingerprint {
  validateMetadata(input, true);
  const now = input.now ?? new Date();
  const fingerprint: Fingerprint = {
    id: input.id,
    name: input.name.trim(),
    status: input.status ?? "draft",
    templateId: input.templateId,
    schemaVersion: 1,
    schema: mergeFingerprintSchema(mergeFingerprintSchema(defaultSchema, input.schema), input.schemaPatch),
    createdAt: now,
    updatedAt: now
  };

  assertValidFingerprint(fingerprint);

  return fingerprint;
}

export function updateFingerprint(fingerprint: Fingerprint, input: UpdateFingerprintInput): Fingerprint {
  validateMetadata(input);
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

function validateMetadata(input: { readonly id?: string; readonly name?: string; readonly templateId?: string }, creating = false): void {
  const issues: FingerprintValidationIssue[] = [];
  for (const path of ["id", "name"] as const) if (creating || input[path] !== undefined) requireText(issues, path, input[path]);
  if (input.templateId !== undefined && typeof input.templateId !== "string") issues.push({ path: "templateId", message: "must be a string when provided" });
  if (issues.length) throw new FingerprintValidationError("Fingerprint metadata is invalid.", issues);
}

export function restoreFingerprint(fingerprint: Fingerprint): Fingerprint {
  const media = normalizeMediaPolicies(fingerprint.schema?.media, true);
  const missingLocation = isSchemaRecord(fingerprint.schema) && !Object.hasOwn(fingerprint.schema, "location");
  if (media === fingerprint.schema?.media && !missingLocation) return fingerprint;
  return { ...fingerprint, schema: { ...fingerprint.schema, media: media as MediaProfile,
    ...(missingLocation ? { location: { mode: "native" as const } } : {}) } };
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
  return repository.mutate(fingerprintId, existing => {
    if (!existing) {
      throw new FingerprintValidationError("Fingerprint does not exist.", [
        { path: "id", message: "fingerprint must exist before update" }
      ]);
    }
    return updateFingerprint(existing, input);
  });
}

export async function deleteFingerprintRecord(
  repository: FingerprintRepository,
  fingerprintId: FingerprintId
): Promise<void> {
  await repository.delete(fingerprintId);
}
