import { profileRuntimeActions, profileConfigurationActions, type ProfileConfigurationActions, type Profile, type ProfileRuntimeAvailability } from "../profile-core/index.js";
import type { PublicProxyConfig } from "../proxy-core/index.js";
import type { RuntimeSettings, RuntimeSettingsInspection } from "../runtime-settings/index.js";

export function toRuntimeSettingsProjection(settings: RuntimeSettings): Record<string, unknown> {
  return {
    validation: { status: "valid", canEdit: true, issues: [] },
    id: settings.id,
    schemaVersion: settings.schemaVersion,
    createdAt: settings.createdAt.toISOString(),
    name: settings.paths.productExecutablePath ? "Packaged MaskPilot Chromium" : "MaskPilot Chromium",
    profileId: settings.profileId,
    status: settings.paths.productExecutablePath ? "ready" : "unverified",
    mode: settings.mode,
    startupUrl: settings.startupUrl ?? "",
    browserUiLocale: settings.browserUiLocale,
    certificateErrorPolicy: settings.certificateErrorPolicy,
    paths: settings.paths,
    launchArgs: settings.launchArgs,
    extensionPolicy: settings.extensionPolicy,
    allowedCarriers: settings.allowedCarriers,
    updatedAt: settings.updatedAt.toISOString()
  };
}

export function toRuntimeSettingsManagementProjection(inspection: RuntimeSettingsInspection): Record<string, unknown> {
  if (inspection.status === "valid") return toRuntimeSettingsProjection(inspection.settings);
  return { id: inspection.id, name: inspection.id, profileId: inspection.profileId, status: "failed",
    validation: { status: inspection.canRepair ? "invalid" : "unavailable", canEdit: inspection.canRepair, issues: inspection.issues },
    ...(inspection.canRepair ? { repairDraft: inspection.editable } : {}) };
}

export function toProfileProjection(profile: Profile, availableActions = profileRuntimeActions(profile), options: {
  readonly diagnostics?: { readonly status: "pending" | "passed" | "failed" | "partial" | "unverified"; readonly reportId?: string; readonly planId?: string; readonly createdAt?: string };
  readonly runtimeAvailability?: ProfileRuntimeAvailability;
  readonly configurationActions?: ProfileConfigurationActions;
  readonly startupUrl?: string;
  readonly proxy?: Pick<PublicProxyConfig, "name" | "type"> | null;
} = {}) {
  return { ...profile, ...(options.startupUrl === undefined ? {} : { startupUrl: options.startupUrl }), availableActions, configurationActions: options.configurationActions ?? profileConfigurationActions(profile),
    ...(options.diagnostics === undefined ? {} : { diagnostics: options.diagnostics, diagnosticsStatus: options.diagnostics.status }),
    ...(options.runtimeAvailability === undefined ? {} : { runtimeAvailability: options.runtimeAvailability }),
    ...(options.proxy !== undefined ? { proxyName: options.proxy?.name ?? profile.references.proxyId, proxyType: options.proxy?.type ?? "unavailable" } : {}) };
}
