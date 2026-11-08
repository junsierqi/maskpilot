import { AutomationInputValidationError } from "../model.js";
import { parseRuntimeSettingsUpdate } from "../../runtime-settings/index.js";
import { requireRuntimeSettings } from "./resources.js";
import { randomUUID } from "node:crypto";
import { createFingerprintRecord, updateFingerprintRecord } from "../../fingerprint-core/index.js";
import { type RuntimeSettingsRepository, type RuntimeSettings, mergeRuntimeSettings } from "../../runtime-settings/index.js";

export function normalizeFingerprintCreate(input: unknown) {
  const record = input && typeof input === "object" && "fingerprint" in input
    ? (input as { readonly fingerprint?: unknown }).fingerprint
    : input;
  const body = record && typeof record === "object" ? record as Record<string, unknown> : {};
  return {
    id: body.id === undefined ? `fingerprint-${randomUUID()}` : String(body.id),
    name: body.name === undefined ? "New Fingerprint" : String(body.name),
    schema: body.schema as Parameters<typeof createFingerprintRecord>[1]["schema"],
    templateId: body.templateId === undefined ? undefined : String(body.templateId),
    status: "ready" as const
  };
}

export function normalizeFingerprintUpdate(input: unknown) {
  const record = input && typeof input === "object" && "fingerprint" in input
    ? (input as { readonly fingerprint?: unknown }).fingerprint
    : input;
  const body = record && typeof record === "object" ? record as Record<string, unknown> : {};
  return {
    ...(body.name === undefined ? {} : { name: String(body.name) }),
    ...(body.schema === undefined ? {} : { schema: body.schema as Parameters<typeof updateFingerprintRecord>[2]["schema"] }),
    ...(body.templateId === undefined ? {} : { templateId: String(body.templateId) })
  };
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
