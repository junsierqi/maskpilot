import type { RuntimeSettings, RuntimeSettingsInspection, RuntimeSettingsReference } from "./model.js";
import { RuntimeSettingsRecordError, RuntimeSettingsValidationError } from "./errors.js";
import { editableRuntimeSettings, parseRuntimeSettingsUpdate, runtimeSettingsIssues, settingsDate, settingsObject } from "./validation.js";

export function restoreRuntimeSettings(input: unknown, expectedId?: string): RuntimeSettings {
  const issues = [...runtimeSettingsIssues(input)];
  if (expectedId !== undefined && (!settingsObject(input) || input.id !== expectedId)) issues.push({ field: "id", code: "immutable-record", message: "Runtime Settings record identity does not match." });
  if (issues.length) throw new RuntimeSettingsRecordError(issues);
  // All fields have been checked; detach arrays, nested policy data and date objects before returning them.
  const data = input as RuntimeSettings;
  return { ...data, paths: { ...data.paths }, launchArgs: { allowlist: [...data.launchArgs.allowlist], denylist: [...data.launchArgs.denylist], extraArgs: [...data.launchArgs.extraArgs] },
    extensionPolicy: { mode: data.extensionPolicy.mode, allowedExtensionIds: [...data.extensionPolicy.allowedExtensionIds], allowedExtensionPaths: [...data.extensionPolicy.allowedExtensionPaths] },
    allowedCarriers: [...data.allowedCarriers], createdAt: settingsDate(data.createdAt, "createdAt"), updatedAt: settingsDate(data.updatedAt, "updatedAt") };
}

export function serializeRuntimeSettings(settings: RuntimeSettings): Record<string, unknown> {
  const safe = restoreRuntimeSettings(settings);
  return { ...safe, createdAt: safe.createdAt.toISOString(), updatedAt: safe.updatedAt.toISOString() };
}

export function inspectRuntimeSettings(input: unknown, expectedId: string): RuntimeSettingsInspection {
  try { return { id: expectedId, status: "valid", settings: restoreRuntimeSettings(input, expectedId) }; }
  catch (error) {
    if (!(error instanceof RuntimeSettingsRecordError)) throw error;
    const canRepair = !error.issues.some(issue => ["immutable-record", "unknown-field"].includes(issue.code) || issue.field === "record");
    return { id: expectedId, status: "invalid", profileId: settingsObject(input) && typeof input.profileId === "string" ? input.profileId : undefined,
      canRepair, issues: error.issues, editable: settingsObject(input) ? editableRuntimeSettings(input) : {} };
  }
}

/** Explicit repair keeps immutable metadata and does not apply creation defaults to omitted invalid values. */
export function mergeStoredRuntimeSettings(input: unknown, patch: unknown, updatedAt: Date, expectedId?: string): RuntimeSettings {
  const parsed = parseRuntimeSettingsUpdate(patch);
  const inspection = inspectRuntimeSettings(input, expectedId ?? (settingsObject(input) && typeof input.id === "string" ? input.id : ""));
  if (inspection.status === "invalid" && !inspection.canRepair) throw new RuntimeSettingsRecordError(inspection.issues);
  if (!settingsObject(input)) throw new RuntimeSettingsRecordError([{ field: "record", code: "immutable-record", message: "Runtime Settings record is unavailable." }]);
  const next: Record<string, unknown> = { ...input, ...parsed, updatedAt: settingsDate(updatedAt, "updatedAt") };
  for (const key of ["paths", "launchArgs", "extensionPolicy"] as const) {
    if (Object.hasOwn(parsed, key)) next[key] = { ...(settingsObject(input[key]) ? input[key] : {}), ...parsed[key] };
  }
  const issues = runtimeSettingsIssues(next);
  if (issues.length) throw new RuntimeSettingsValidationError("Runtime Settings repair is incomplete or invalid.", issues.map(issue => issue.message), issues[0].field, issues[0].code);
  return restoreRuntimeSettings(next, expectedId);
}

export function assertRuntimeSettingsReplacement(previous: RuntimeSettings, next: RuntimeSettings): void {
  const current = restoreRuntimeSettings(previous), candidate = restoreRuntimeSettings(next);
  const field = current.id !== candidate.id ? "id" : current.profileId !== candidate.profileId ? "profileId" : current.createdAt.getTime() !== candidate.createdAt.getTime() ? "createdAt" : undefined;
  if (field) throw new RuntimeSettingsValidationError("Runtime Settings immutable metadata cannot change.", [`${field} must be preserved.`], field, "immutable-record");
}

export function restoreRuntimeSettingsReference(input: unknown, expectedProfileId?: string): RuntimeSettingsReference {
  if (!settingsObject(input) || Object.keys(input).some(key => !["profileId", "runtimeSettingsId"].includes(key))
      || typeof input.profileId !== "string" || !input.profileId.trim() || typeof input.runtimeSettingsId !== "string" || !input.runtimeSettingsId.trim()
      || expectedProfileId !== undefined && input.profileId !== expectedProfileId) throw new RuntimeSettingsRecordError([{ field: "binding", code: "immutable-record", message: "Runtime Settings binding is invalid or unsupported." }]);
  return { profileId: input.profileId, runtimeSettingsId: input.runtimeSettingsId };
}
