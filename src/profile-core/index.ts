import { ProfileValidationError, ProfileRuntimeUnavailableError } from "./errors.js";
import { mergeProfileAnnotations, parseProfileAnnotationPatch, type ProfileAnnotations } from "./annotations.js";
export { ProfileValidationError, ProfileRuntimeUnavailableError } from "./errors.js";
export { PROFILE_ANNOTATION_LIMITS, PROFILE_ANNOTATION_REDACTION_PATHS, parseProfileAnnotationPatch, mergeProfileAnnotations, type ProfileAnnotations } from "./annotations.js";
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

export interface ProfileTransferSummary {
  readonly portableAvailable?: boolean;
  readonly portableCookies?: number;
  readonly appliedCookies?: number;
  readonly skippedCookies?: readonly { readonly area: string; readonly index: number; readonly reason: string }[];
  readonly localStorageAreas?: number;
  readonly transferMode?: "native" | "portable";
  readonly targetEngineProduct?: string;
  readonly fingerprintIgnoredFields?: readonly string[];
  readonly notRestored?: readonly string[];
  readonly requiresCompatibilityAcknowledgement?: boolean;
  readonly compatibilityToken?: string;
  readonly profileName: string;
  readonly fingerprintId: string;
  readonly engineProduct: string;
  readonly files: number;
  readonly directories: number;
  readonly rawBytes: number;
  readonly maximumRawBytes: number;
  readonly snapshots: number;
  readonly initializationStatus?: "pending" | "applied";
  readonly operationalExclusions: readonly string[];
  readonly operationalRuntimeExclusions: readonly string[];
}
export interface ProfileTransferExport {
  readonly filename: string;
  readonly data: string;
  readonly summary: ProfileTransferSummary;
}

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
export const PROFILE_RUNTIME_AVAILABILITIES = ["owned", "unowned", "unavailable", "inactive", "unknown"] as const;
export type ProfileRuntimeAvailability = typeof PROFILE_RUNTIME_AVAILABILITIES[number];

export type ProfileOperationKind = "create" | "delete" | "launch" | "stop" | "failure" | "recovery";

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
  readonly annotations?: ProfileAnnotations;
  readonly status: ProfileLifecycleStatus;
  readonly references: ProfileReferences;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CreateProfileInput {
  readonly annotations?: unknown;
  readonly id: ProfileId;
  readonly name: string;
  readonly references: ProfileReferences;
  readonly status?: ProfileLifecycleStatus;
  readonly now?: Date;
}

export interface UpdateProfileInput {
  readonly annotations?: unknown;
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

export interface ProfileOperationContext {
  readonly field?: string;
  readonly binding?: string;
  readonly reason?: string;
  readonly notice?: "existing-directory-not-adopted";
}

export interface ProfileOperationRecord {
  readonly id: string;
  readonly profileId: ProfileId;
  readonly kind: ProfileOperationKind;
  readonly status: ProfileLifecycleStatus;
  readonly createdAt: Date;
  readonly message?: string;
  readonly errorCode?: string;
  readonly context?: ProfileOperationContext;
  readonly redactedFields: readonly string[];
  readonly route: readonly ProfileWorkflowModule[];
}

export interface ProfileRepository {
  readonly list?: () => Promise<readonly Profile[]>;
  readonly create: (profile: Profile) => Promise<void>;
  readonly read: (id: ProfileId) => Promise<Profile | undefined>;
  readonly update: (profile: Profile) => Promise<void>;
  readonly delete: (id: ProfileId) => Promise<void>;
}

export interface ProfileOperationSink {
  readonly record: (operation: ProfileOperationRecord) => Promise<void>;
}

export interface ProfileRuntimePort {
  readonly inspectUntracked?: (profile: Profile) => Promise<{ readonly state: "absent" | "unowned" | "unavailable" }>;
  readonly control?: (intent: ProfileBrowserActionIntent) => Promise<ProfileBrowserActionResult>;
  readonly launch: (intent: ProfileLaunchIntent) => Promise<{ readonly status: "running" | "failed"; readonly message?: string; readonly errorCode?: string; readonly context?: ProfileOperationContext }>;
  readonly stop: (intent: ProfileStopIntent) => Promise<{ readonly status: "stopped" | "failed" | "crashed"; readonly message?: string; readonly errorCode?: string; readonly context?: ProfileOperationContext }>;
  readonly status: (profileId: ProfileId) => Promise<ProfileLifecycleStatus | undefined>;
  readonly failureDetails?: (profileId: ProfileId) => Promise<{ readonly message?: string; readonly errorCode?: string } | undefined>;
}

export interface ProfileApplicationService {
  readonly withInactiveProfile: <T>(id: ProfileId, operation: (profile: Profile) => Promise<T>) => Promise<T>;
  readonly withAbsentProfile: <T>(id: ProfileId, operation: () => Promise<T>) => Promise<T>;
  readonly runtimeAvailability: (profile: Pick<Profile, "id" | "status">) => ProfileRuntimeAvailability;
  readonly runtimeActions: (profile: Pick<Profile, "id" | "status">) => readonly ProfileRuntimeAction[];
  readonly controlBrowser: (id: ProfileId, input: unknown, requestedAt?: Date) => Promise<ProfileBrowserActionResult>;
  readonly create: (input: CreateProfileInput, preparation?: ProfileResourcePreparation) => Promise<Profile>;
  readonly list: () => Promise<readonly Profile[]>;
  readonly read: (id: ProfileId) => Promise<Profile | undefined>;
  readonly update: (id: ProfileId, input: UpdateProfileInput, preparation?: ProfileResourcePreparation) => Promise<Profile>;
  readonly withUnboundResource: <T>(field: keyof ProfileReferences, resourceId: string, operation: () => Promise<T>) => Promise<T>;
  readonly configurationActions: (profile: Pick<Profile, "id" | "status">) => ProfileConfigurationActions;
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
  readonly coordination?: { readonly run: <T>(scope: string, operation: () => Promise<T>) => Promise<T> };
  readonly resources?: {
    readonly validate: (profileId: ProfileId, references: ProfileReferences) => Promise<void>;
    readonly committed?: (profile: Profile) => Promise<void>;
    readonly removed?: (profile: Profile) => Promise<void>;
  };
}

export interface ProfileResourcePreparation {
  readonly requiresInactiveRuntime?: boolean;
  /** Read-only resource planning runs inside coordination, before owner writes and inactive-runtime binding checks. */
  readonly resolveReferences?: (current: Profile | undefined, next: Profile) => Promise<Partial<ProfileReferences> | undefined>;
  readonly apply: (current: Profile | undefined, next: Profile) => Promise<void>;
}

export interface ProfileConfigurationActions {
  readonly delete: boolean;
  readonly edit: boolean;
  readonly bindResources: boolean;
  readonly initializeCookies: boolean;
}

export function profileConfigurationActions(profile: Pick<Profile, "status">): ProfileConfigurationActions {
  const inactive = ["created", "ready", "stopped", "failed", "crashed", "archived"].includes(profile.status);
  return { delete: inactive, edit: inactive || profile.status === "running", bindResources: inactive, initializeCookies: inactive };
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
  const annotations = mergeProfileAnnotations(undefined, input.annotations);
  const profile: Profile = {
    ...(annotations ? { annotations } : {}),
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
  const annotations = mergeProfileAnnotations(profile.annotations, input.annotations);
  const { annotations: previousAnnotations, ...unchanged } = profile;
  const updated: Profile = {
    ...unchanged,
    ...(annotations ? { annotations } : {}),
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
  readonly context?: ProfileOperationContext;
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
    ...(input.context ? { context: { ...input.context } } : {}),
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
  const runtimeOperationVersions = new Map<ProfileId, number>();
  const runtimeAvailability = new Map<ProfileId, ProfileRuntimeAvailability>();
  const activeState = (profile: Pick<Profile, "status">) => ["starting", "running", "stopping"].includes(profile.status);

  function withBindings<T>(operation: () => Promise<T>): Promise<T> {
    return options.coordination?.run("profile-bindings", operation) ?? operation();
  }

  async function exclusiveRuntimeOperation<T>(id: ProfileId, operation: () => Promise<T>): Promise<T> {
    if (pendingRuntimeOperations.has(id)) {
      throw new ProfileValidationError("A Profile runtime operation is already in progress.", ["wait for the current operation"]);
    }
    pendingRuntimeOperations.add(id);
    runtimeOperationVersions.set(id, (runtimeOperationVersions.get(id) ?? 0) + 1);
    try {
      return await (options.coordination?.run(`profile-command:${id}`, operation) ?? operation());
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
      throw new ProfileValidationError("Profile already has an active runtime.", ["stop the active runtime before launch"], "runtime-active");
    }
    if (status !== undefined && status !== "stopped" && status !== "failed" && status !== "crashed") {
      throw new ProfileRuntimeUnavailableError();
    }
    if (status === undefined && options.runtime.inspectUntracked) {
      const current = await options.profiles.read(id);
      if (current && activeState(current)) throw new ProfileRuntimeUnavailableError("Runtime ownership is unavailable; refresh the Profile before management.");
    }
  }

  async function record(profile: Profile, kind: ProfileOperationKind, now: Date, message?: string, errorCode?: string, context?: ProfileOperationContext): Promise<void> {
    await options.operations?.record(createProfileOperationRecord({
      id: operationId(kind, profile.id, now),
      profile,
      kind,
      message,
      errorCode,
      context,
      now
    }));
  }

  async function persistObservedRuntimeStatus(profile: Profile, status: ProfileLifecycleStatus, checkedAt: Date,
    failureDetails?: { readonly message?: string; readonly errorCode?: string }): Promise<Profile> {
    const updated = updateProfile(profile, { status, now: checkedAt });
    if (status === "crashed") await record(updated, "failure", checkedAt,
      "Profile runtime terminated unexpectedly. Browser state may be incomplete.", "MP_PROFILE_RUNTIME_CRASHED");
    if (status === "failed") await record(updated, "failure", checkedAt,
      typeof failureDetails?.message === "string" ? failureDetails.message : "Profile runtime failed. Additional failure details are unavailable; inspect the Profile before restarting.",
      typeof failureDetails?.errorCode === "string" ? failureDetails.errorCode : "MP_PROFILE_RUNTIME_FAILED");
    await options.profiles.update(updated);
    return updated;
  }

  async function requireProfile(id: ProfileId): Promise<Profile> {
    const profile = await options.profiles.read(id);

    if (!profile) {
      throw new ProfileValidationError("Profile does not exist.", ["profile must exist"]);
    }

    return profile;
  }

  async function acknowledgeResources(profile: Profile): Promise<void> {
    try { await options.resources?.committed?.(profile); }
    catch { throw new ProfileRuntimeUnavailableError("Profile changes were saved but resource acknowledgement is unavailable; refresh before retrying."); }
  }

  async function reconcileUntracked(id: ProfileId, checkedAt: Date): Promise<Profile | undefined> {
    if (pendingRuntimeOperations.has(id)) return options.profiles.read(id);
    return exclusiveRuntimeOperation(id, async () => {
      const current = await options.profiles.read(id);
      if (!current || !activeState(current)) { runtimeAvailability.delete(id); return current; }
      const tracked = await options.runtime?.status(id);
      if (tracked) {
        runtimeAvailability.set(id, ["running", "starting", "stopping"].includes(tracked) ? "owned" : "inactive");
        if (current.status === tracked) return current;
        return withBindings(async () => {
          const latest = await options.profiles.read(id);
          if (!latest || JSON.stringify(latest) !== JSON.stringify(current)) return latest;
          return persistObservedRuntimeStatus(latest, tracked, checkedAt);
        });
      }
      let state: "absent" | "unowned" | "unavailable" = "unavailable";
      try { state = (await options.runtime?.inspectUntracked?.(current))?.state ?? "unavailable"; } catch { /* Unavailable evidence cannot establish absence. */ }
      if (state !== "absent") {
        runtimeAvailability.set(id, state === "unowned" ? "unowned" : "unavailable");
        return options.profiles.read(id);
      }
      return withBindings(async () => {
        const latest = await options.profiles.read(id);
        if (!latest || JSON.stringify(latest) !== JSON.stringify(current)) return latest;
        const recovered = markProfileCrashed(latest, checkedAt);
        await options.profiles.update(recovered);
        runtimeAvailability.delete(id);
        await record(recovered, "recovery", checkedAt, "The previous manager session has no matching native product process. Profile resources and browser data were retained for a new Start.", "MP_PROFILE_MANAGER_SESSION_LOST");
        return recovered;
      });
    });
  }

  return {
    async withAbsentProfile(id, operation) {
      return exclusiveRuntimeOperation(id, async () => {
        if (await options.profiles.read(id)) throw new ProfileValidationError("Profile already exists; preserve it before transfer recovery.", ["Profile must be absent"]);
        return operation();
      });
    },
    async withInactiveProfile(id, operation) {
      return exclusiveRuntimeOperation(id, async () => {
        const profile = await requireProfile(id);
        if (!profileConfigurationActions(profile).bindResources) {
          throw new ProfileValidationError("Stop the Profile before transferring its complete browser state.", ["Profile must be inactive"], "runtime-active");
        }
        await requireInactiveRuntime(id);
        if (options.runtime?.inspectUntracked && (await options.runtime.inspectUntracked(profile)).state !== "absent") {
          throw new ProfileRuntimeUnavailableError("Native Profile absence could not be confirmed; preserve its data before transfer.");
        }
        return operation(profile);
      });
    },
    runtimeAvailability(profile) {
      return activeState(profile) ? runtimeAvailability.get(profile.id) ?? "unknown" : "inactive";
    },
    configurationActions(profile) {
      return pendingRuntimeOperations.has(profile.id)
        ? { delete: false, edit: false, bindResources: false, initializeCookies: false }
        : profileConfigurationActions(profile);
    },
    runtimeActions(profile) {
      const blocked = activeState(profile) && options.runtime?.inspectUntracked && runtimeAvailability.get(profile.id) !== "owned";
      return pendingRuntimeOperations.has(profile.id) || blocked ? [] : profileRuntimeActions(profile);
    },
    async controlBrowser(id, input, requestedAt = new Date()) {
      const action = parseProfileBrowserAction(input);
      const profile = await requireProfile(id);
      const live = await options.runtime?.status(id);
      if (profile.status !== "running" || live !== "running" || !options.runtime?.control) {
        throw new ProfileBrowserActionError("Browser control requires a running MaskPilot Profile and an available runtime.", "unavailable");
      }
      return options.runtime.control({ profileId: id, action, requestedAt });
    },
    async list() {
      if (!options.profiles.list) throw new ProfileRuntimeUnavailableError("Profile binding inventory is unavailable.");
      return options.profiles.list();
    },
    async withUnboundResource(field, resourceId, operation) {
      return withBindings(async () => {
        if (!options.profiles.list) throw new ProfileRuntimeUnavailableError("Profile binding inventory is unavailable.");
        let profiles: readonly Profile[];
        try {
          profiles = await options.profiles.list();
          for (const profile of profiles) assertValidProfile(profile);
        } catch {
          throw new ProfileRuntimeUnavailableError("Profile binding inventory is unavailable; refresh before deletion.");
        }
        for (const profile of profiles) {
          if (profile.references[field] === resourceId) throw new ProfileValidationError("Resource is bound to a Profile; select another resource before deletion.", [`references.${field} is in use`], "resource-in-use");
        }
        return operation();
      });
    },
    async create(input, preparation) {
      return exclusiveRuntimeOperation(input.id, () => withBindings(async () => {
        let profile = createProfile(input);
        if (await options.profiles.read(profile.id)) throw new ProfileValidationError("Profile already exists.", ["profile id must be unique"]);
        const references = await preparation?.resolveReferences?.(undefined, profile);
        if (references) profile = updateProfile(profile, { references, now: profile.updatedAt });
        await preparation?.apply(undefined, profile);
        await options.resources?.validate(profile.id, profile.references);
        await options.profiles.create(profile);
        await acknowledgeResources(profile);
        await record(profile, "create", input.now ?? profile.createdAt);
        return profile;
      }));
    },
    async read(id) {
      return options.profiles.read(id);
    },
    async update(id, input, preparation) {
      return exclusiveRuntimeOperation(id, () => withBindings(async () => {
        const current = await requireProfile(id);
        let updated = updateProfile(current, input);
        if (["starting", "stopping"].includes(current.status)) throw new ProfileValidationError("Profile configuration is busy.", ["wait for the current runtime operation"], "configuration-busy");
        const references = await preparation?.resolveReferences?.(current, updated);
        if (references) updated = updateProfile(updated, { references, now: updated.updatedAt });
        const bindingsChanged = (Object.keys(updated.references) as (keyof ProfileReferences)[]).some(field => updated.references[field] !== current.references[field]);
        if (bindingsChanged || preparation?.requiresInactiveRuntime) {
          if (!profileConfigurationActions(current).bindResources) throw new ProfileValidationError("Stop the Profile before changing bound resources or initial Cookies.", ["references require an inactive Profile"], "runtime-active");
          if (options.runtime) await requireInactiveRuntime(id);
        }
        await preparation?.apply(current, updated);
        await options.resources?.validate(id, updated.references);
        await options.profiles.update(updated);
        await acknowledgeResources(updated);
        return updated;
      }));
    },
    async delete(id) {
      return exclusiveRuntimeOperation(id, () => withBindings(async () => {
        const profile = await options.profiles.read(id);
        if (!profile) return;
        if (!profileConfigurationActions(profile).bindResources) throw new ProfileValidationError("Stop the Profile before deletion.", ["Profile must be inactive"]);
        await requireInactiveRuntime(id);
        await options.profiles.delete(id);
        await options.resources?.removed?.(profile);
        await record(profile, "delete", new Date());
      }));
    },
    async launch(id, requestedAt = new Date()) {
      return exclusiveRuntimeOperation(id, async () => {
        const { intent, starting } = await withBindings(async () => {
          const profile = await requireProfile(id);
          const intent = createProfileLaunchIntent(profile, requestedAt);
          await requireInactiveRuntime(id);
          const starting = markProfileStarting(profile, requestedAt);
          await record(starting, "launch", requestedAt, "Profile launch requested.");
          await options.profiles.update(starting);
          return { intent, starting };
        });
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
          await record(failed, "failure", requestedAt, result.message, result.errorCode, result.context);
          return failed;
        }

        const running = markProfileRunning(starting, requestedAt);
        await options.profiles.update(running);
        runtimeAvailability.set(id, "owned");
        await record(running, "launch", requestedAt, result?.message, undefined, result?.context);
        return running;
      });
    },
    async stop(id, requestedAt = new Date()) {
      return exclusiveRuntimeOperation(id, async () => {
        const profile = await requireProfile(id);
        if (options.runtime?.inspectUntracked && await options.runtime.status(id) === undefined) throw new ProfileRuntimeUnavailableError("Stop requires a session owned by this manager. Refresh the Profile to inspect recovery availability.");
        const intent = createProfileStopIntent(profile, requestedAt);
        const stopping = markProfileStopping(profile, requestedAt);
        await record(stopping, "stop", requestedAt, "Profile stop requested.");
        await options.profiles.update(stopping);
        let result: Awaited<ReturnType<ProfileRuntimePort["stop"]>>;
        try {
          if (!options.runtime) throw new Error("Runtime port is not configured.");
          result = await options.runtime.stop(intent);
        } catch (error) {
          if (error instanceof ProfileRuntimeUnavailableError) {
            await options.profiles.update(profile);
            throw error;
          }
          result = { status: "failed", message: "Profile runtime stop was unavailable or failed.", errorCode: "MP_PROFILE_RUNTIME_STOP_FAILED" };
        }

        if (result?.status === "failed" || result?.status === "crashed") {
          const failed = result.status === "crashed" ? markProfileCrashed(stopping, requestedAt) : markProfileFailed(stopping, requestedAt);
          if (result.status === "crashed") runtimeAvailability.set(id, "inactive");
          await options.profiles.update(failed);
          await record(failed, "failure", requestedAt, result.message, result.errorCode, result.context);
          return failed;
        }

        const stopped = markProfileStopped(stopping, requestedAt);
        await options.profiles.update(stopped);
        runtimeAvailability.delete(id);
        await record(stopped, "stop", requestedAt, result?.message);
        return stopped;
      });
    },
    async reconcileStatus(id, checkedAt = new Date()) {
      const operationVersion = runtimeOperationVersions.get(id);
      const profile = await options.profiles.read(id);
      if (!profile || pendingRuntimeOperations.has(id)) return profile;
      const status = await options.runtime?.status(id);
      let failureDetails: { readonly message?: string; readonly errorCode?: string } | undefined;
      if (status === "failed" && profile.status !== status) {
        try { failureDetails = await options.runtime?.failureDetails?.(id); }
        catch { /* Keep observed failure and safe unavailable feedback when detail collection fails. */ }
      }
      const latest = await options.profiles.read(id);
      if (!latest || pendingRuntimeOperations.has(id) || runtimeOperationVersions.get(id) !== operationVersion || JSON.stringify(latest) !== JSON.stringify(profile)) return latest;
      if (!status) {
        if (activeState(latest) && options.runtime?.inspectUntracked) return reconcileUntracked(id, checkedAt);
        runtimeAvailability.delete(id); return latest;
      }
      runtimeAvailability.set(id, ["running", "starting", "stopping"].includes(status) ? "owned" : "inactive");
      if (latest.status === status) return latest;
      return withBindings(async () => {
        const current = await options.profiles.read(id);
        if (!current || pendingRuntimeOperations.has(id) || runtimeOperationVersions.get(id) !== operationVersion || !status || current.status === status || JSON.stringify(current) !== JSON.stringify(profile)) return current;
          return persistObservedRuntimeStatus(current, status, checkedAt, failureDetails);
      });
    }
  };
}

export function assertValidProfile(profile: Profile): void {
  parseProfileAnnotationPatch(profile.annotations);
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
  if (kind === "delete") return ["Profile Core", "Runtime Adapter", "Proxy Core", "Diagnostics Center"];
  if (kind === "create") {
    return ["Profile Core", "Fingerprint Core", "Browser Storage", "Proxy Core", "Runtime Settings"];
  }

  if (kind === "stop" || kind === "failure" || kind === "recovery") {
    return stopWorkflowRoute();
  }

  return launchWorkflowRoute();
}
