import { type PersistenceDataset } from "../../persistence/index.js";
import { type Profile, parseProfileAnnotationPatch } from "../../profile-core/index.js";
import { type Fingerprint, restoreFingerprint } from "../../fingerprint-core/index.js";
import { type BrowserStorageReference, type CookieSnapshot, type CookieInitialization, parseCookieInitialization } from "../../browser-storage/index.js";
import { type ProxyConfig, type ProxyProfileBinding, type ProxyCheckResult } from "../../proxy-core/index.js";

export function persistenceRecord(
  dataset: PersistenceDataset,
  id: string,
  data: Record<string, unknown>,
  createdAt = new Date(),
  updatedAt = createdAt
) {
  return {
    dataset,
    id,
    version: 1,
    data,
    createdAt,
    updatedAt
  };
}

export function serializeProfile(profile: Profile): Record<string, unknown> {
  return {
    ...profile,
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString()
  };
}

export function deserializeProfile(data: Record<string, unknown>): Profile {
  const annotations = parseProfileAnnotationPatch(data.annotations);
  return {
    ...(annotations ? { annotations } : {}),
    id: String(data.id),
    name: String(data.name),
    status: data.status as Profile["status"],
    references: data.references as Profile["references"],
    createdAt: dateFrom(data.createdAt),
    updatedAt: dateFrom(data.updatedAt)
  };
}

export function serializeFingerprint(fingerprint: Fingerprint): Record<string, unknown> {
  return {
    ...fingerprint,
    createdAt: fingerprint.createdAt.toISOString(),
    updatedAt: fingerprint.updatedAt.toISOString()
  };
}

export function deserializeFingerprint(data: Record<string, unknown>): Fingerprint {
  return restoreFingerprint({
    id: String(data.id),
    name: String(data.name),
    status: data.status as Fingerprint["status"],
    templateId: typeof data.templateId === "string" ? data.templateId : undefined,
    schemaVersion: 1,
    schema: data.schema as Fingerprint["schema"],
    createdAt: dateFrom(data.createdAt),
    updatedAt: dateFrom(data.updatedAt)
  });
}

export function serializeBrowserStorageReference(reference: BrowserStorageReference): Record<string, unknown> {
  return {
    ...reference,
    createdAt: reference.createdAt.toISOString(),
    updatedAt: reference.updatedAt.toISOString()
  };
}

export function deserializeBrowserStorageReference(data: Record<string, unknown>): BrowserStorageReference {
  return {
    id: String(data.id),
    profileId: String(data.profileId),
    schemaVersion: 1,
    isolationKey: String(data.isolationKey),
    createdAt: dateFrom(data.createdAt),
    updatedAt: dateFrom(data.updatedAt)
  };
}

export function serializeCookieSnapshot(snapshot: CookieSnapshot): Record<string, unknown> {
  return {
    ...snapshot,
    createdAt: snapshot.createdAt.toISOString(),
    updatedAt: snapshot.updatedAt.toISOString()
  };
}

export function serializeCookieInitialization(record: CookieInitialization): Record<string, unknown> {
  return { ...record, createdAt: record.createdAt.toISOString(), updatedAt: record.updatedAt.toISOString() };
}

export function deserializeCookieInitialization(data: Record<string, unknown>): CookieInitialization {
  return parseCookieInitialization({ ...data, createdAt: dateFrom(data.createdAt), updatedAt: dateFrom(data.updatedAt) });
}

export function deserializeCookieSnapshot(data: Record<string, unknown>): CookieSnapshot {
  return {
    id: String(data.id),
    browserStorageId: String(data.browserStorageId),
    profileId: String(data.profileId),
    name: String(data.name),
    cookies: data.cookies as CookieSnapshot["cookies"],
    createdAt: dateFrom(data.createdAt),
    updatedAt: dateFrom(data.updatedAt)
  };
}

export function serializeProxy(proxy: ProxyConfig): Record<string, unknown> {
  return {
    ...proxy,
    createdAt: proxy.createdAt.toISOString(),
    updatedAt: proxy.updatedAt.toISOString()
  };
}

export function deserializeProxy(data: Record<string, unknown>): ProxyConfig {
  return {
    id: String(data.id),
    schemaVersion: 1,
    name: typeof data.name === "string" ? data.name : undefined,
    type: data.type as ProxyConfig["type"],
    host: String(data.host),
    port: Number(data.port),
    credentials: data.credentials as ProxyConfig["credentials"],
    geoHint: data.geoHint as ProxyConfig["geoHint"],
    createdAt: dateFrom(data.createdAt),
    updatedAt: dateFrom(data.updatedAt)
  };
}

export function serializeProxyBinding(binding: ProxyProfileBinding): Record<string, unknown> {
  return {
    ...binding,
    boundAt: binding.boundAt.toISOString()
  };
}

export function deserializeProxyBinding(data: Record<string, unknown>): ProxyProfileBinding {
  return {
    profileId: String(data.profileId),
    proxyId: String(data.proxyId),
    boundAt: dateFrom(data.boundAt)
  };
}

export function serializeProxyCheckResult(result: ProxyCheckResult): Record<string, unknown> {
  return {
    ...result,
    checkedAt: result.checkedAt.toISOString()
  };
}

export function deserializeProxyCheckResult(data: Record<string, unknown>): ProxyCheckResult {
  return {
    proxyId: String(data.proxyId),
    kind: data.kind as ProxyCheckResult["kind"],
    status: data.status as ProxyCheckResult["status"],
    checkedAt: dateFrom(data.checkedAt),
    latencyMs: typeof data.latencyMs === "number" ? data.latencyMs : undefined,
    exitIp: typeof data.exitIp === "string" ? data.exitIp : undefined,
    route: data.route as ProxyCheckResult["route"],
    geoFact: data.geoFact as ProxyCheckResult["geoFact"],
    unavailableFacts: data.unavailableFacts as ProxyCheckResult["unavailableFacts"],
    message: typeof data.message === "string" ? data.message : undefined
  };
}

export function browserStorageReferenceKey(id: string): string {
  return `reference:${id}`;
}

export function browserStorageSnapshotKey(id: string): string {
  return `snapshot:${id}`;
}

export function proxyKey(id: string): string {
  return `proxy:${id}`;
}

export function proxyBindingKey(profileId: string): string {
  return `binding:${profileId}`;
}

export function proxyCheckKey(proxyId: string): string {
  return `check:${proxyId}`;
}

export function runtimeSettingsKey(id: string): string {
  return `settings:${id}`;
}

export function runtimeSettingsBindingKey(profileId: string): string {
  return `binding:${profileId}`;
}

export function dateFrom(value: unknown): Date {
  return value instanceof Date ? value : new Date(String(value));
}
