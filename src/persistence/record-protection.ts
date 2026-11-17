import type { SensitiveFieldRule } from "./model.js";
import { transformWindowsProtectedData } from "./windows-host.js";

export interface PlainDiskRecord {
  readonly dataset: string;
  readonly id: string;
  readonly version: number;
  readonly data: Record<string, unknown>;
  readonly createdAt: string;
  readonly updatedAt: string;
}
interface ProtectedDiskRecord extends Omit<PlainDiskRecord, "data"> {
  readonly protectedData: { readonly scheme: "windows-dpapi-current-user"; readonly version: 1; readonly ciphertext: string };
}
export type DiskRecord = PlainDiskRecord | ProtectedDiskRecord;

export class PersistenceProtectionError extends Error {
  readonly code = "MP_PERSISTENCE_PROTECTION_UNAVAILABLE";
  constructor() {
    super("Protected persistence is unavailable, corrupt or incompatible. Preserve stored data and restore authorized access before retrying.");
    this.name = "PersistenceProtectionError";
  }
}

function hasPath(value: unknown, segments: readonly string[]): boolean {
  if (Array.isArray(value)) return value.some(item => hasPath(item, segments));
  if (!value || typeof value !== "object") return false;
  const [head, ...tail] = segments;
  const object = value as Record<string, unknown>;
  return Object.hasOwn(object, head) && (tail.length ? hasPath(object[head], tail) : object[head] !== undefined);
}

export function needsRecordProtection(record: PlainDiskRecord, rules: readonly SensitiveFieldRule[]): boolean {
  return rules.some(rule => rule.dataset === record.dataset && rule.policy === "encrypted" && hasPath(record.data, rule.path.split(".")));
}

function binding(record: Omit<PlainDiskRecord, "data">): Buffer {
  return Buffer.from(JSON.stringify(["maskpilot.persistence.data/v1", record.dataset, record.id, record.version, record.createdAt, record.updatedAt]), "utf8");
}

export async function protectDiskRecord(record: PlainDiskRecord, rules: readonly SensitiveFieldRule[]): Promise<DiskRecord> {
  if (!needsRecordProtection(record, rules)) return record;
  const plaintext = Buffer.from(JSON.stringify(record.data), "utf8");
  try {
    const ciphertext = await transformWindowsProtectedData("protect", plaintext, binding(record));
    const { data: _data, ...metadata } = record;
    return { ...metadata, protectedData: { scheme: "windows-dpapi-current-user", version: 1, ciphertext: ciphertext.toString("base64") } };
  } catch { throw new PersistenceProtectionError(); }
  finally { plaintext.fill(0); }
}

export async function restoreDiskRecord(input: unknown, expectedDataset: string): Promise<PlainDiskRecord> {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new PersistenceProtectionError();
  const record = input as Record<string, unknown>;
  if (record.dataset !== expectedDataset || typeof record.id !== "string" || !record.id.length
      || !Number.isSafeInteger(record.version) || Number(record.version) < 1
      || typeof record.createdAt !== "string" || !Number.isFinite(Date.parse(record.createdAt))
      || typeof record.updatedAt !== "string" || !Number.isFinite(Date.parse(record.updatedAt))) throw new PersistenceProtectionError();
  if (!Object.hasOwn(record, "protectedData")) {
    if (!record.data || typeof record.data !== "object" || Array.isArray(record.data)) throw new PersistenceProtectionError();
    return record as unknown as PlainDiskRecord;
  }
  const protection = record.protectedData as ProtectedDiskRecord["protectedData"] | undefined;
  if (Object.hasOwn(record, "data") || !protection || protection.scheme !== "windows-dpapi-current-user" || protection.version !== 1
      || typeof protection.ciphertext !== "string" || !protection.ciphertext.length
      || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(protection.ciphertext)) throw new PersistenceProtectionError();
  let plaintext: Buffer | undefined;
  try {
    plaintext = await transformWindowsProtectedData("unprotect", Buffer.from(protection.ciphertext, "base64"), binding(record as unknown as PlainDiskRecord));
    const data: unknown = JSON.parse(plaintext.toString("utf8"));
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new PersistenceProtectionError();
    const { protectedData: _protection, ...metadata } = record;
    return { ...metadata, data } as unknown as PlainDiskRecord;
  } catch { throw new PersistenceProtectionError(); }
  finally { plaintext?.fill(0); }
}
