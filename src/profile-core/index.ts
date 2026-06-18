export const profileCoreModule = "Profile Core";

export type ProfileId = string;
export type WorkspaceId = string;
export type FingerprintId = string;
export type BrowserStorageId = string;
export type ProxyId = string;
export type RuntimeSettingsId = string;

export type ProfileLifecycleStatus = "draft" | "ready" | "archived";

export interface ProfileReferences {
  readonly workspaceId?: WorkspaceId;
  readonly fingerprintId: FingerprintId;
  readonly browserStorageId: BrowserStorageId;
  readonly proxyId: ProxyId;
  readonly runtimeSettingsId: RuntimeSettingsId;
}

export interface Profile {
  readonly id: ProfileId;
  readonly name: string;
  readonly status: ProfileLifecycleStatus;
  readonly references: ProfileReferences;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CreateProfileInput {
  readonly id: ProfileId;
  readonly name: string;
  readonly references: ProfileReferences;
  readonly status?: ProfileLifecycleStatus;
  readonly now?: Date;
}

export interface UpdateProfileInput {
  readonly name?: string;
  readonly references?: Partial<ProfileReferences>;
  readonly status?: ProfileLifecycleStatus;
  readonly now?: Date;
}

export interface ProfileLaunchIntent {
  readonly profileId: ProfileId;
  readonly requestedAt: Date;
  readonly references: ProfileReferences;
}

export interface ProfileRepository {
  readonly create: (profile: Profile) => Promise<void>;
  readonly read: (id: ProfileId) => Promise<Profile | undefined>;
  readonly update: (profile: Profile) => Promise<void>;
  readonly delete: (id: ProfileId) => Promise<void>;
}

export class ProfileValidationError extends Error {
  constructor(
    message: string,
    readonly issues: readonly string[]
  ) {
    super(message);
    this.name = "ProfileValidationError";
  }
}

export function createProfile(input: CreateProfileInput): Profile {
  const now = input.now ?? new Date();
  const profile: Profile = {
    id: input.id,
    name: input.name.trim(),
    status: input.status ?? "draft",
    references: input.references,
    createdAt: now,
    updatedAt: now
  };

  assertValidProfile(profile);

  return profile;
}

export function updateProfile(profile: Profile, input: UpdateProfileInput): Profile {
  const updated: Profile = {
    ...profile,
    name: input.name === undefined ? profile.name : input.name.trim(),
    status: input.status ?? profile.status,
    references: {
      ...profile.references,
      ...input.references
    },
    updatedAt: input.now ?? new Date()
  };

  assertValidProfile(updated);

  return updated;
}

export function archiveProfile(profile: Profile, now = new Date()): Profile {
  return updateProfile(profile, { status: "archived", now });
}

export function markProfileReady(profile: Profile, now = new Date()): Profile {
  return updateProfile(profile, { status: "ready", now });
}

export function createProfileLaunchIntent(profile: Profile, requestedAt = new Date()): ProfileLaunchIntent {
  if (profile.status !== "ready") {
    throw new ProfileValidationError("Profile is not ready to launch.", ["status must be ready before launch"]);
  }

  return {
    profileId: profile.id,
    requestedAt,
    references: profile.references
  };
}

export async function createProfileRecord(repository: ProfileRepository, input: CreateProfileInput): Promise<Profile> {
  const profile = createProfile(input);
  await repository.create(profile);
  return profile;
}

export async function updateProfileRecord(
  repository: ProfileRepository,
  profileId: ProfileId,
  input: UpdateProfileInput
): Promise<Profile> {
  const existing = await repository.read(profileId);

  if (!existing) {
    throw new ProfileValidationError("Profile does not exist.", ["profile must exist before update"]);
  }

  const updated = updateProfile(existing, input);
  await repository.update(updated);
  return updated;
}

export async function deleteProfileRecord(repository: ProfileRepository, profileId: ProfileId): Promise<void> {
  await repository.delete(profileId);
}

export function assertValidProfile(profile: Profile): void {
  const issues = [
    required("id", profile.id),
    required("name", profile.name),
    required("references.fingerprintId", profile.references.fingerprintId),
    required("references.browserStorageId", profile.references.browserStorageId),
    required("references.proxyId", profile.references.proxyId),
    required("references.runtimeSettingsId", profile.references.runtimeSettingsId),
    allowedStatus(profile.status)
  ].filter((issue): issue is string => issue !== undefined);

  if (issues.length > 0) {
    throw new ProfileValidationError("Profile is invalid.", issues);
  }
}

function required(field: string, value: string | undefined): string | undefined {
  return value?.trim() ? undefined : `${field} is required`;
}

function allowedStatus(status: string): string | undefined {
  const allowed: readonly ProfileLifecycleStatus[] = ["draft", "ready", "archived"];
  return allowed.includes(status as ProfileLifecycleStatus) ? undefined : "status is invalid";
}
