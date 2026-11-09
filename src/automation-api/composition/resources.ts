import { type ProfileRepository, type Profile } from "../../profile-core/index.js";
import { type RuntimeSettingsRepository, type RuntimeSettings } from "../../runtime-settings/index.js";
import { type FingerprintRepository, type Fingerprint, assertValidFingerprint, fingerprintSchemaMetadataFields } from "../../fingerprint-core/index.js";

export type FingerprintManagementProjection = Fingerprint & { readonly schemaMetadataFields?: readonly string[] };

export function toFingerprintProjection(fingerprint: Fingerprint): FingerprintManagementProjection {
  const fields = fingerprintSchemaMetadataFields(fingerprint.schema);
  return { ...fingerprint, ...(fields.length ? { schemaMetadataFields: fields } : {}) };
}

export async function listProfiles(repository: ProfileRepository): Promise<readonly Profile[]> {
  const typedRepository = repository as ProfileRepository & { readonly list?: () => Promise<readonly Profile[]> };
  if (typedRepository.list) {
    return typedRepository.list();
  }

  return [];
}

export async function listFingerprints(repository: FingerprintRepository): Promise<readonly Fingerprint[]> {
  const typedRepository = repository as FingerprintRepository & { readonly list?: () => Promise<readonly Fingerprint[]> };
  if (typedRepository.list) {
    return typedRepository.list();
  }

  return [];
}

export async function requireProfile(repository: ProfileRepository, id: string): Promise<Profile> {
  const profile = await repository.read(id);
  if (!profile) throw new Error(`Profile not found: ${id}`);
  return profile;
}

export async function requireFingerprint(repository: FingerprintRepository, id: string): Promise<Fingerprint> {
  const fingerprint = await repository.read(id);
  if (!fingerprint) throw new Error(`Fingerprint not found: ${id}`);
  assertValidFingerprint(fingerprint);
  return fingerprint;
}

export async function requireRuntimeSettings(repository: RuntimeSettingsRepository, id: string): Promise<RuntimeSettings> {
  const settings = await repository.read(id);
  if (!settings) throw new Error(`Runtime Settings not found: ${id}`);
  return settings;
}
