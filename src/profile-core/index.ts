import { parseProfileBrowserAction, ProfileBrowserActionError, type ProfileBrowserActionIntent, type ProfileBrowserActionResult } from "./browser-actions.js";
export { parseProfileBrowserAction, ProfileBrowserActionError, PROFILE_BROWSER_ACTION_LIMITS } from "./browser-actions.js";
export type { ProfileBrowserAction, ProfileBrowserActionIntent, ProfileBrowserActionResult } from "./browser-actions.js";

export const profileCoreModule = "Profile Core";

export type ProfileId = string;
export type WorkspaceId = string;
export type FingerprintId = string;
export type BrowserStorageId = string;
export type ProxyId = string;
export type RuntimeSettingsId = string;

export type ProfileLifecycleStatus =
  | "created"
  | "ready"
  | "starting"
  | "running"
  | "stopping"
  | "stopped"
  | "failed"
  | "crashed"
  | "archived";
export type ProfileWorkflowModule =
  | "Profile Core"
  | "Fingerprint Core"
  | "Browser Storage"
  | "Proxy Core"
  | "Runtime Settings"
  | "Browser Bridge"
  | "Browser Carriers"
  | "Runtime Adapter"
  | "Diagnostics Center";
export type ProfileRuntimeAction = "launch" | "stop";

export type ProfileOperationKind = "create" | "launch" | "stop" | "failure";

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
  readonly route: readonly ProfileWorkflowModule[];
}

export interface ProfileStopIntent {
  readonly profileId: ProfileId;
  readonly requestedAt: Date;
  readonly route: readonly ProfileWorkflowModule[];
}

export interface ProfileOperationRecord {
  readonly id: string;
  readonly profileId: ProfileId;
  readonly kind: ProfileOperationKind;
  readonly status: ProfileLifecycleStatus;
  readonly createdAt: Date;
  readonly message?: string;
  readonly errorCode?: string;
  readonly redactedFields: readonly string[];
  readonly route: readonly ProfileWorkflowModule[];
}

export interface ProfileRepository {
  readonly create: (profile: Profile) => Promise<void>;
  readonly read: (id: ProfileId) => Promise<Profile | undefined>;
  readonly update: (profile: Profile) => Promise<void>;
  readonly delete: (id: ProfileId) => Promise<void>;
}

export interface ProfileOperationSink {
  readonly record: (operation: ProfileOperationRecord) => Promise<void>;
}

export interface ProfileRuntimePort {
  readonly control?: (intent: ProfileBrowserActionIntent) => Promise<ProfileBrowserActionResult>;
  readonly launch: (intent: ProfileLaunchIntent) => Promise<{ readonly status: "running" | "failed"; readonly message?: string; readonly errorCode?: string }>;
  readonly stop: (intent: ProfileStopIntent) => Promise<{ readonly status: "stopped" | "failed"; readonly message?: string; readonly errorCode?: string }>;
  readonly status: (profileId: ProfileId) => Promise<ProfileLifecycleStatus | undefined>;
}

export interface ProfileApplicationService {
  readonly controlBrowser: (id: ProfileId, input: unknown, requestedAt?: Date) => Promise<ProfileBrowserActionResult>;
  readonly create: (input: CreateProfileInput) => Promise<Profile>;
  readonly read: (id: ProfileId) => Promise<Profile | undefined>;
  readonly update: (id: ProfileId, input: UpdateProfileInput) => Promise<Profile>;
  readonly delete: (id: ProfileId) => Promise<void>;
  readonly launch: (id: ProfileId, requestedAt?: Date) => Promise<Profile>;
  readonly stop: (id: ProfileId, requestedAt?: Date) => Promise<Profile>;
  readonly reconcileStatus: (id: ProfileId, checkedAt?: Date) => Promise<Profile | undefined>;
}

export interface ProfileApplicationServiceOptions {
  readonly profiles: ProfileRepository;
  readonly runtime?: ProfileRuntimePort;
  readonly operations?: ProfileOperationSink;
  readonly operationId?: (kind: ProfileOperationKind, profileId: ProfileId, now: Date) => string;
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

export class ProfileRuntimeUnavailableError extends Error {
  constructor() {
    super("Profile runtime status is unavailable; launch was not attempted.");
    this.name = "ProfileRuntimeUnavailableError";
  }
}

export function profileRuntimeActions(profile: Pick<Profile, "status">): readonly ProfileRuntimeAction[] {
  switch (profile.status) {
    case "ready":
    case "stopped":
    case "failed":
    case "crashed":
      return ["launch"];
    case "starting":
    case "running":
      return ["stop"];
    default:
      return [];
  }
}

export function createProfile(input: CreateProfileInput): Profile {
  const now = input.now ?? new Date();
  const profile: Profile = {
    id: input.id,
    name: input.name.trim(),
    status: input.status ?? "created",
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

export function markProfileStarting(profile: Profile, now = new Date()): Profile {
  return updateProfile(profile, { status: "starting", now });
}

export function markProfileRunning(profile: Profile, now = new Date()): Profile {
  return updateProfile(profile, { status: "running", now });
}

export function markProfileStopping(profile: Profile, now = new Date()): Profile {
  return updateProfile(profile, { status: "stopping", now });
}

export function markProfileStopped(profile: Profile, now = new Date()): Profile {
  return updateProfile(profile, { status: "stopped", now });
}

export function markProfileFailed(profile: Profile, now = new Date()): Profile {
  return updateProfile(profile, { status: "failed", now });
}

export function markProfileCrashed(profile: Profile, now = new Date()): Profile {
  return updateProfile(profile, { status: "crashed", now });
}

export function createProfileLaunchIntent(profile: Profile, requestedAt = new Date()): ProfileLaunchIntent {
  if (!profileRuntimeActions(profile).includes("launch")) {
    throw new ProfileValidationError("Profile is not ready to launch.", ["status must allow launch"]);
  }

  return {
    profileId: profile.id,
    requestedAt,
    references: profile.references,
    route: launchWorkflowRoute()
  };
}

export function createProfileStopIntent(profile: Profile, requestedAt = new Date()): ProfileStopIntent {
  if (!profileRuntimeActions(profile).includes("stop")) {
    throw new ProfileValidationError("Profile is not active.", ["status must be starting or running before stop"]);
  }

  return {
    profileId: profile.id,
    requestedAt,
    route: stopWorkflowRoute()
  };
}

export function createProfileOperationRecord(input: {
  readonly id: string;
  readonly profile: Profile;
  readonly kind: ProfileOperationKind;
  readonly message?: string;
  readonly errorCode?: string;
  readonly now?: Date;
}): ProfileOperationRecord {
  return {
    id: input.id,
    profileId: input.profile.id,
    kind: input.kind,
    status: input.profile.status,
    createdAt: input.now ?? new Date(),
    message: input.message,
    errorCode: input.errorCode,
    redactedFields: ["references.proxyId", "message"],
    route: operationRoute(input.kind)
  };
}

export async function createProfileRecord(repository: ProfileRepository, input: CreateProfileInput): Promise<Profile> {
  const profile = createProfile(input);
  if (await repository.read(profile.id)) throw new ProfileValidationError("Profile already exists.", ["profile id must be unique"]);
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

export function createProfileApplicationService(options: ProfileApplicationServiceOptions): ProfileApplicationService {
  const operationId = options.operationId ?? ((kind, profileId, now) => `${profileId}:${kind}:${now.toISOString()}`);
  const pendingRuntimeOperations = new Set<ProfileId>();

  async function exclusiveRuntimeOperation<T>(id: ProfileId, operation: () => Promise<T>): Promise<T> {
    if (pendingRuntimeOperations.has(id)) {
      throw new ProfileValidationError("A Profile runtime operation is already in progress.", ["wait for the current operation"]);
    }
    pendingRuntimeOperations.add(id);
    try {
      return await operation();
    } finally {
      pendingRuntimeOperations.delete(id);
    }
  }

  async function requireInactiveRuntime(id: ProfileId): Promise<void> {
    if (!options.runtime) throw new ProfileRuntimeUnavailableError();
    let status: ProfileLifecycleStatus | undefined;
    try {
      status = await options.runtime.status(id);
    } catch {
      throw new ProfileRuntimeUnavailableError();
    }
    if (status === "starting" || status === "running" || status === "stopping") {
      throw new ProfileValidationError("Profile already has an active runtime.", ["stop the active runtime before launch"]);
    }
    if (status !== undefined && status !== "stopped" && status !== "failed" && status !== "crashed") {
      throw new ProfileRuntimeUnavailableError();
    }
  }

  async function record(profile: Profile, kind: ProfileOperationKind, now: Date, message?: string, errorCode?: string): Promise<void> {
    await options.operations?.record(createProfileOperationRecord({
      id: operationId(kind, profile.id, now),
      profile,
      kind,
      message,
      errorCode,
      now
    }));
  }

  async function requireProfile(id: ProfileId): Promise<Profile> {
    const profile = await options.profiles.read(id);

    if (!profile) {
      throw new ProfileValidationError("Profile does not exist.", ["profile must exist"]);
    }

    return profile;
  }

  return {
    async controlBrowser(id, input, requestedAt = new Date()) {
      const action = parseProfileBrowserAction(input);
      const profile = await requireProfile(id);
      const live = await options.runtime?.status(id);
      if (profile.status !== "running" || live !== "running" || !options.runtime?.control) {
        throw new ProfileBrowserActionError("Browser control requires a running MaskPilot Profile and an available runtime.", "unavailable");
      }
      return options.runtime.control({ profileId: id, action, requestedAt });
    },
    async create(input) {
      const profile = await createProfileRecord(options.profiles, input);
      await record(profile, "create", input.now ?? profile.createdAt);
      return profile;
    },
    async read(id) {
      return options.profiles.read(id);
    },
    async update(id, input) {
      return updateProfileRecord(options.profiles, id, input);
    },
    async delete(id) {
      await deleteProfileRecord(options.profiles, id);
    },
    async launch(id, requestedAt = new Date()) {
      return exclusiveRuntimeOperation(id, async () => {
        const profile = await requireProfile(id);
        const intent = createProfileLaunchIntent(profile, requestedAt);
        await requireInactiveRuntime(id);
        const starting = markProfileStarting(profile, requestedAt);
        await options.profiles.update(starting);
        await record(starting, "launch", requestedAt, "Profile launch requested.");
        let result: Awaited<ReturnType<ProfileRuntimePort["launch"]>>;
        try {
          if (!options.runtime) throw new Error("Runtime port is not configured.");
          result = await options.runtime.launch(intent);
        } catch {
          result = { status: "failed", message: "Profile runtime launch was unavailable or failed.", errorCode: "MP_PROFILE_RUNTIME_LAUNCH_FAILED" };
        }

        if (result?.status === "failed") {
          const failed = markProfileFailed(starting, requestedAt);
          await options.profiles.update(failed);
          await record(failed, "failure", requestedAt, result.message, result.errorCode);
          return failed;
        }

        const running = markProfileRunning(starting, requestedAt);
        await options.profiles.update(running);
        await record(running, "launch", requestedAt, result?.message);
        return running;
      });
    },
    async stop(id, requestedAt = new Date()) {
      return exclusiveRuntimeOperation(id, async () => {
        const profile = await requireProfile(id);
        const intent = createProfileStopIntent(profile, requestedAt);
        const stopping = markProfileStopping(profile, requestedAt);
        await options.profiles.update(stopping);
        await record(stopping, "stop", requestedAt, "Profile stop requested.");
        let result: Awaited<ReturnType<ProfileRuntimePort["stop"]>>;
        try {
          if (!options.runtime) throw new Error("Runtime port is not configured.");
          result = await options.runtime.stop(intent);
        } catch {
          result = { status: "failed", message: "Profile runtime stop was unavailable or failed.", errorCode: "MP_PROFILE_RUNTIME_STOP_FAILED" };
        }

        if (result?.status === "failed") {
          const failed = markProfileFailed(stopping, requestedAt);
          await options.profiles.update(failed);
          await record(failed, "failure", requestedAt, result.message, result.errorCode);
          return failed;
        }

        const stopped = markProfileStopped(stopping, requestedAt);
        await options.profiles.update(stopped);
        await record(stopped, "stop", requestedAt, result?.message);
        return stopped;
      });
    },
    async reconcileStatus(id, checkedAt = new Date()) {
      const profile = await options.profiles.read(id);
      const status = await options.runtime?.status(id);

      if (!profile || !status || profile.status === status) {
        return profile;
      }

      const updated = updateProfile(profile, { status, now: checkedAt });
      await options.profiles.update(updated);
      return updated;
    }
  };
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
  const allowed: readonly ProfileLifecycleStatus[] = [
    "created",
    "ready",
    "starting",
    "running",
    "stopping",
    "stopped",
    "failed",
    "crashed",
    "archived"
  ];
  return allowed.includes(status as ProfileLifecycleStatus) ? undefined : "status is invalid";
}

function launchWorkflowRoute(): readonly ProfileWorkflowModule[] {
  return [
    "Profile Core",
    "Fingerprint Core",
    "Browser Storage",
    "Proxy Core",
    "Runtime Settings",
    "Browser Bridge",
    "Browser Carriers",
    "Runtime Adapter",
    "Diagnostics Center"
  ];
}

function stopWorkflowRoute(): readonly ProfileWorkflowModule[] {
  return ["Profile Core", "Runtime Adapter", "Diagnostics Center"];
}

function operationRoute(kind: ProfileOperationKind): readonly ProfileWorkflowModule[] {
  if (kind === "create") {
    return ["Profile Core", "Fingerprint Core", "Browser Storage", "Proxy Core", "Runtime Settings"];
  }

  if (kind === "stop" || kind === "failure") {
    return stopWorkflowRoute();
  }

  return launchWorkflowRoute();
}
