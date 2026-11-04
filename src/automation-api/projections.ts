import { profileRuntimeActions, type Profile, type ProfileRuntimeAction, type ProfileOperationRecord } from "../profile-core/index.js";
import type { RuntimeSettings } from "../runtime-settings/index.js";

export function toRuntimeSettingsProjection(settings: RuntimeSettings): Record<string, unknown> {
  return {
    id: settings.id,
    name: settings.paths.productExecutablePath ? "Packaged MaskPilot Chromium" : "MaskPilot Chromium",
    profileId: settings.profileId,
    status: settings.paths.productExecutablePath ? "ready" : "unverified",
    mode: settings.mode,
    browserUiLocale: settings.browserUiLocale,
    certificateErrorPolicy: settings.certificateErrorPolicy,
    paths: settings.paths,
    launchArgs: settings.launchArgs,
    extensionPolicy: settings.extensionPolicy,
    allowedCarriers: settings.allowedCarriers,
    updatedAt: settings.updatedAt.toISOString()
  };
}

export function toLaunchLogProjection(operation: ProfileOperationRecord): Record<string, unknown> {
  return {
    id: `launch-${operation.id}`,
    profileId: operation.profileId,
    name: `Profile ${operation.profileId}`,
    operation: operation.kind,
    status: operation.status,
    detail: operation.message ?? "Runtime operation evidence from Profile Core and Runtime Adapter.",
    updatedAt: operation.createdAt.toISOString()
  };
}

export function toAuditEventProjection(operation: ProfileOperationRecord): Record<string, unknown> {
  return {
    id: `audit-${operation.id}`,
    profileId: operation.profileId,
    actor: "Desktop UI / Local API",
    action: operation.kind,
    scope: `profile:${operation.profileId}`,
    status: operation.status,
    detail: operation.message ?? "Controlled profile action recorded by the Local API projection.",
    updatedAt: operation.createdAt.toISOString()
  };
}

export function toProfileProjection(profile: Profile): Profile & { readonly availableActions: readonly ProfileRuntimeAction[] } {
  return { ...profile, availableActions: profileRuntimeActions(profile) };
}
