export const proxyCoreModule = "Proxy Core";
export const PROXY_CORE_SCHEMA_VERSION = 1 as const;

export type ProxyId = string;
export type ProxyProfileId = string;
export type ProxyType = "http" | "https" | "socks5";
export type ProxyCheckKind = "tcp-connectivity" | "exit-ip" | "route-evidence" | "external-facts";
export type ProxyCheckStatus = "passed" | "failed" | "unverified";
export type ProxyRouteTransport =
  | "direct-tcp"
  | "http-proxy-absolute-form"
  | "http-proxy-connect"
  | "socks5-domain-connect";
export type ProxyDnsResolution = "proxy" | "local" | "not-applicable" | "unknown";
export type WebRtcIpHandlingPolicy = "default" | "disable-non-proxied-udp" | "block" | "relay-only";

export interface ProxyCredentials {
  readonly username?: string;
  readonly password?: string;
}

export interface ProxyGeoHint {
  readonly country?: string;
  readonly region?: string;
  readonly city?: string;
}

export interface ProxyConfig {
  readonly id: ProxyId;
  readonly schemaVersion: typeof PROXY_CORE_SCHEMA_VERSION;
  readonly name?: string;
  readonly type: ProxyType;
  readonly host: string;
  readonly port: number;
  readonly credentials?: ProxyCredentials;
  readonly geoHint?: ProxyGeoHint;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface PublicProxyConfig {
  readonly id: ProxyId;
  readonly name?: string;
  readonly type: ProxyType;
  readonly host: string;
  readonly port: number;
  readonly username?: string;
  readonly hasPassword: boolean;
  readonly geoHint?: ProxyGeoHint;
}

export interface ProxyProfileBinding {
  readonly profileId: ProxyProfileId;
  readonly proxyId: ProxyId;
  readonly boundAt: Date;
}

export interface ProxyRouteEvidence {
  readonly targetUrl?: string;
  readonly targetHost?: string;
  readonly targetPort?: number;
  readonly proxyType: ProxyType;
  readonly proxyHost: string;
  readonly proxyPort: number;
  readonly transport: ProxyRouteTransport;
  readonly tunnel: "none" | "http-connect" | "socks5-connect";
  readonly dnsResolution: ProxyDnsResolution;
}

export interface ProxyCheckRequest {
  readonly proxyId: ProxyId;
  readonly kind: ProxyCheckKind;
  readonly targetUrl?: string;
  readonly timeoutMs?: number;
  readonly requestedAt: Date;
}

export interface ProxyCheckResult {
  readonly proxyId: ProxyId;
  readonly kind: ProxyCheckKind;
  readonly status: ProxyCheckStatus;
  readonly checkedAt: Date;
  readonly latencyMs?: number;
  readonly exitIp?: string;
  readonly route?: ProxyRouteEvidence;
  readonly geoFact?: ProxyGeoHint;
  readonly unavailableFacts?: readonly string[];
  readonly message?: string;
}

export interface ProxyBridgeInput {
  readonly proxyId: ProxyId;
  readonly type: ProxyType;
  readonly host: string;
  readonly port: number;
  readonly username?: string;
  readonly hasPassword: boolean;
}

export interface ProxyDiagnosticExpectation {
  readonly proxyId: ProxyId;
  readonly expectedRoute: ProxyRouteEvidence;
  readonly checks: readonly ProxyCheckKind[];
  readonly webRtcPolicy: WebRtcIpHandlingPolicy;
  readonly evidenceSource: "proxy-core";
}

export interface ProxyRepository {
  readonly save: (proxy: ProxyConfig) => Promise<void>;
  readonly read: (id: ProxyId) => Promise<ProxyConfig | undefined>;
  readonly delete: (id: ProxyId) => Promise<void>;
  readonly bindProfile: (binding: ProxyProfileBinding) => Promise<void>;
  readonly readBinding: (profileId: ProxyProfileId) => Promise<ProxyProfileBinding | undefined>;
}

export class ProxyValidationError extends Error {
  constructor(
    message: string,
    readonly issues: readonly string[]
  ) {
    super(message);
    this.name = "ProxyValidationError";
  }
}

export function createProxyConfig(input: {
  readonly id: ProxyId;
  readonly name?: string;
  readonly type: ProxyType;
  readonly host: string;
  readonly port: number;
  readonly credentials?: ProxyCredentials;
  readonly geoHint?: ProxyGeoHint;
  readonly now?: Date;
}): ProxyConfig {
  const now = input.now ?? new Date();
  const proxy: ProxyConfig = {
    id: input.id,
    schemaVersion: PROXY_CORE_SCHEMA_VERSION,
    name: input.name?.trim(),
    type: input.type,
    host: input.host.trim(),
    port: input.port,
    credentials: normalizeCredentials(input.credentials),
    geoHint: input.geoHint,
    createdAt: now,
    updatedAt: now
  };

  assertValidProxy(proxy);
  return proxy;
}

export function parseProxyUrl(id: ProxyId, value: string, now = new Date()): ProxyConfig {
  const normalized = value.includes("://") ? value : `http://${value}`;
  const url = new URL(normalized);
  const type = normalizeProxyType(url.protocol);
  const port = Number(url.port || defaultPort(type));

  return createProxyConfig({
    id,
    type,
    host: url.hostname,
    port,
    credentials: {
      username: url.username ? decodeURIComponent(url.username) : undefined,
      password: url.password ? decodeURIComponent(url.password) : undefined
    },
    now
  });
}

export function toPublicProxyConfig(proxy: ProxyConfig): PublicProxyConfig {
  return {
    id: proxy.id,
    name: proxy.name,
    type: proxy.type,
    host: proxy.host,
    port: proxy.port,
    username: proxy.credentials?.username,
    hasPassword: Boolean(proxy.credentials?.password),
    geoHint: proxy.geoHint
  };
}

export function bindProxyToProfile(input: {
  readonly profileId: ProxyProfileId;
  readonly proxyId: ProxyId;
  readonly now?: Date;
}): ProxyProfileBinding {
  return {
    profileId: input.profileId,
    proxyId: input.proxyId,
    boundAt: input.now ?? new Date()
  };
}

export function toProxyBridgeInput(proxy: ProxyConfig): ProxyBridgeInput {
  return {
    proxyId: proxy.id,
    type: proxy.type,
    host: proxy.host,
    port: proxy.port,
    username: proxy.credentials?.username,
    hasPassword: Boolean(proxy.credentials?.password)
  };
}

export function buildProxyRouteEvidence(proxy: ProxyConfig, request: ProxyCheckRequest): ProxyRouteEvidence {
  if (request.kind === "tcp-connectivity") {
    return {
      proxyType: proxy.type,
      proxyHost: proxy.host,
      proxyPort: proxy.port,
      transport: "direct-tcp",
      tunnel: "none",
      dnsResolution: "not-applicable"
    };
  }

  const target = parseTarget(request.targetUrl);
  const socks5 = proxy.type === "socks5";
  const httpsTarget = target?.protocol === "https:";

  return {
    targetUrl: request.targetUrl,
    targetHost: target?.hostname,
    targetPort: target ? Number(target.port || (httpsTarget ? 443 : 80)) : undefined,
    proxyType: proxy.type,
    proxyHost: proxy.host,
    proxyPort: proxy.port,
    transport: socks5 ? "socks5-domain-connect" : httpsTarget ? "http-proxy-connect" : "http-proxy-absolute-form",
    tunnel: socks5 ? "socks5-connect" : httpsTarget ? "http-connect" : "none",
    dnsResolution: socks5 || proxy.type === "http" ? "proxy" : "unknown"
  };
}

export function buildProxyDiagnosticExpectation(input: {
  readonly proxy: ProxyConfig;
  readonly webRtcPolicy: WebRtcIpHandlingPolicy;
  readonly targetUrl?: string;
  readonly requestedAt?: Date;
}): ProxyDiagnosticExpectation {
  const request: ProxyCheckRequest = {
    proxyId: input.proxy.id,
    kind: "route-evidence",
    targetUrl: input.targetUrl,
    requestedAt: input.requestedAt ?? new Date()
  };

  return {
    proxyId: input.proxy.id,
    expectedRoute: buildProxyRouteEvidence(input.proxy, request),
    checks: ["tcp-connectivity", "exit-ip", "route-evidence", "external-facts"],
    webRtcPolicy: input.webRtcPolicy,
    evidenceSource: "proxy-core"
  };
}

export function buildUnavailableExternalFacts(proxyId: ProxyId, checkedAt = new Date()): ProxyCheckResult {
  return {
    proxyId,
    kind: "external-facts",
    status: "unverified",
    checkedAt,
    unavailableFacts: ["exitIp", "geoFact"],
    message: "External network facts require endpoint-backed evidence."
  };
}

function assertValidProxy(proxy: ProxyConfig): void {
  const issues = [
    proxy.id.trim() ? undefined : "id is required",
    allowedType(proxy.type),
    proxy.host.trim() ? undefined : "host is required",
    Number.isInteger(proxy.port) && proxy.port > 0 && proxy.port <= 65535 ? undefined : "port must be between 1 and 65535"
  ].filter((issue): issue is string => issue !== undefined);

  if (issues.length > 0) {
    throw new ProxyValidationError("Proxy configuration is invalid.", issues);
  }
}

function allowedType(type: ProxyType): string | undefined {
  const allowed: readonly ProxyType[] = ["http", "https", "socks5"];
  return allowed.includes(type) ? undefined : "type must be http, https, or socks5";
}

function normalizeProxyType(protocol: string): ProxyType {
  const clean = protocol.replace(/:$/gu, "");
  if (clean === "http" || clean === "https" || clean === "socks5") {
    return clean;
  }
  throw new ProxyValidationError("Proxy protocol is not supported.", ["type must be http, https, or socks5"]);
}

function defaultPort(type: ProxyType): number {
  if (type === "https") return 443;
  if (type === "socks5") return 1080;
  return 80;
}

function normalizeCredentials(credentials: ProxyCredentials | undefined): ProxyCredentials | undefined {
  if (!credentials?.username && !credentials?.password) return undefined;

  return {
    username: credentials.username?.trim(),
    password: credentials.password
  };
}

function parseTarget(value: string | undefined): URL | undefined {
  if (!value) return undefined;

  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}
