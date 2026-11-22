import { restoreFingerprint } from "./lifecycle.js";
import { createHash } from "node:crypto";
import type { Fingerprint } from "./model.js";
import { assertValidFingerprint, validateFingerprint } from "./validation.js";

export class FingerprintRecordError extends Error {
  constructor(readonly field: string) {
    super("Stored Fingerprint data is invalid or unsupported.");
    this.name = "FingerprintRecordError";
  }
}

/** Record ownership receipt includes timestamps; schema identity is unchanged. */
export function fingerprintRecordHash(fingerprint: Fingerprint): string {
  function ordered(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(ordered);
    if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, item]) => [key, ordered(item)]));
    return value;
  }
  return createHash("sha256").update(JSON.stringify(ordered(serializeFingerprint(fingerprint)))).digest("hex");
}

export function serializeFingerprint(fingerprint: Fingerprint): Record<string, unknown> {
  assertValidFingerprint(fingerprint);
  const date = (field: "createdAt" | "updatedAt") => {
    const value = fingerprint[field];
    if (!(value instanceof Date) || !Number.isFinite(value.getTime())) throw new FingerprintRecordError(field);
    return value.toISOString();
  };
  return {
    id: fingerprint.id, name: fingerprint.name, status: fingerprint.status, templateId: fingerprint.templateId,
    schemaVersion: fingerprint.schemaVersion, schema: fingerprint.schema,
    createdAt: date("createdAt"), updatedAt: date("updatedAt")
  };
}

export function deserializeFingerprint(data: unknown, expectedId?: string): Fingerprint {
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new FingerprintRecordError("record");
  const record = data as Record<string, unknown>;
  const date = (field: "createdAt" | "updatedAt") => {
    const value = record[field];
    if (typeof value !== "string") throw new FingerprintRecordError(field);
    const parsed = new Date(value);
    if (!Number.isFinite(parsed.getTime())) throw new FingerprintRecordError(field);
    return parsed;
  };
  const fingerprint = restoreFingerprint({
    id: record.id as string, name: record.name as string, status: record.status as Fingerprint["status"],
    templateId: record.templateId as string | undefined, schemaVersion: record.schemaVersion as Fingerprint["schemaVersion"],
    schema: record.schema as Fingerprint["schema"], createdAt: date("createdAt"), updatedAt: date("updatedAt")
  });
  const metadata = new Set(["id", "name", "templateId", "status", "schemaVersion"]);
  const invalid = validateFingerprint(fingerprint).find(issue => metadata.has(issue.path));
  if (invalid) throw new FingerprintRecordError(invalid.path);
  if (expectedId !== undefined && fingerprint.id !== expectedId) throw new FingerprintRecordError("id");
  // Supported invalid schema values remain inspectable/repairable; product use validates the full schema.
  return fingerprint;
}
