import { AutomationInputValidationError, AutomationRouteUnavailableError } from "../model.js";
import { PersistenceRecordConflictError } from "../../persistence/index.js";
import { parseRuntimeSettingsUpdate } from "../../runtime-settings/index.js";
import { requireRuntimeSettings } from "./resources.js";
import { randomUUID } from "node:crypto";
import { createFingerprintRecord, updateFingerprintRecord, FingerprintValidationError, FingerprintRecordError } from "../../fingerprint-core/index.js";
import { type RuntimeSettingsRepository, type RuntimeSettings, mergeRuntimeSettings } from "../../runtime-settings/index.js";

export async function withFingerprintErrorBoundary<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (error) {
    if (error instanceof FingerprintValidationError && error.issues[0]?.path) {
      throw new AutomationInputValidationError(error.message, { reason: "fingerprint-invalid", field: error.issues[0].path });
    }
    if (error instanceof AutomationInputValidationError) throw error;
    if (error instanceof FingerprintRecordError) {
      throw new AutomationRouteUnavailableError(error.message, { reason: "fingerprint-record-invalid", field: error.field });
    }
    if (error instanceof PersistenceRecordConflictError) {
      throw new AutomationInputValidationError("Fingerprint already exists.", { reason: "fingerprint-conflict", field: "id" });
    }
    throw new AutomationRouteUnavailableError("Fingerprint data is unavailable; the operation outcome could not be confirmed.", { reason: "fingerprint-data-unavailable" });
  }
}

export function normalizeFingerprintCreate(input: unknown) {
  const body = fingerprintInput(input, ["id", "name", "schema", "schemaPatch", "templateId"]);
  return {
    id: body.id === undefined ? `fingerprint-${randomUUID()}` : body.id as string,
    name: body.name === undefined ? "New Fingerprint" : body.name as string,
    schema: body.schema as Parameters<typeof createFingerprintRecord>[1]["schema"],
    schemaPatch: body.schemaPatch as Parameters<typeof createFingerprintRecord>[1]["schemaPatch"],
    templateId: body.templateId as string | undefined,
    status: "ready" as const
  };
}

export function normalizeFingerprintUpdate(input: unknown) {
  const body = fingerprintInput(input, ["name", "schema", "templateId"]);
  return {
    ...(body.name === undefined ? {} : { name: body.name as string }),
    ...(body.schema === undefined ? {} : { schema: body.schema as Parameters<typeof updateFingerprintRecord>[2]["schema"] }),
    ...(body.templateId === undefined ? {} : { templateId: body.templateId as string })
  };
}

function fingerprintInput(input: unknown, fields: readonly string[]): Record<string, unknown> {
  const object = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
  const invalid = () => new AutomationInputValidationError("Fingerprint request must contain only supported fields in an object.", { reason: "fingerprint-invalid", field: "fingerprint" });
  if (!object(input)) throw invalid();
  let body = input;
  if (Object.hasOwn(input, "fingerprint")) {
    if (Object.keys(input).some(key => key !== "fingerprint") || !object(input.fingerprint)) throw invalid();
    body = input.fingerprint;
  }
  if (Object.keys(body).some(key => !fields.includes(key))) throw invalid();
  return body;
}

export function normalizeRuntimeSettingsUpdate(input: unknown) {
  if (input && typeof input === "object" && !Array.isArray(input) && Object.hasOwn(input, "runtimeSettings")) {
    const extra = Object.keys(input).find(key => key !== "runtimeSettings");
    if (extra) throw new AutomationInputValidationError("Runtime Settings request contains an unsupported field.", { field: extra });
    return parseRuntimeSettingsUpdate((input as { readonly runtimeSettings?: unknown }).runtimeSettings);
  }
  return parseRuntimeSettingsUpdate(input);
}

export async function updateRuntimeSettingsRecord(
  repository: RuntimeSettingsRepository,
  runtimeSettingsId: string,
  update: ReturnType<typeof normalizeRuntimeSettingsUpdate>,
  updatedAt: Date
): Promise<RuntimeSettings> {
  if (repository.update) return repository.update(runtimeSettingsId, update, updatedAt);
  const current = await requireRuntimeSettings(repository, runtimeSettingsId);
  const saved = mergeRuntimeSettings(current, update, updatedAt);
  await repository.save(saved);
  return saved;
}
