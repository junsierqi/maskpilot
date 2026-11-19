export const proxyCoreModule = "Proxy Core";
export const PROXY_CORE_SCHEMA_VERSION = 1 as const;

export function proxyFromConnectionUrl(input: unknown, id: string, now = new Date()): ProxyConfig {
  const value = input && typeof input === "object" ? input as Record<string, unknown> : {};
  if (typeof value.name !== "string" || !value.name.trim() || typeof value.url !== "string" || !value.url.trim()) throw new Error("Quick Proxy requires a name and connection URL.");
  let url: URL;
  try { url = new URL(value.url); } catch { throw new Error("Quick Proxy connection URL is invalid."); }
  const type = url.protocol.slice(0, -1);
  if (!["http", "https", "socks5"].includes(type) || !url.hostname || url.pathname && url.pathname !== "/" || url.search || url.hash) throw new Error("Quick Proxy connection URL is invalid.");
  let parsed: ProxyConfig;
  try { parsed = parseProxyUrl(id, url.href, now); }
  catch { throw new Error("Quick Proxy connection or credentials are invalid."); }
  return { ...parsed, name: value.name.trim(),
    geoHint: typeof value.country === "string" || typeof value.city === "string" ? { country: typeof value.country === "string" ? value.country : undefined, city: typeof value.city === "string" ? value.city : undefined } : undefined };
}

export type ProxyId = string;
export type ProxyProfileId = string;
export const PROXY_TYPES = ["direct", "http", "https", "socks5"] as const;
export type ProxyType = typeof PROXY_TYPES[number];
export const PROXY_CHECK_KINDS = ["tcp-connectivity", "exit-ip", "route-evidence", "external-facts"] as const;
export type ProxyCheckKind = typeof PROXY_CHECK_KINDS[number];
export const PROXY_CHECK_LIMITS = { minTimeoutMs: 500, maxTimeoutMs: 30000, defaultTimeoutMs: 3000 } as const;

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
  readonly lastCheck?: {
    readonly status: ProxyCheckStatus;
    readonly checkedAt: Date;
    readonly latencyMs?: number;
    readonly exitIp?: string;
    readonly message?: string;
  };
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
  readonly id: ProxyId;
  readonly mode: "none" | "http" | "socks5";
  readonly endpoint: string;
  readonly username?: string;
  readonly hasPassword: boolean;
  readonly requiresAuthentication?: boolean;
}

export interface ProxyDiagnosticExpectation {
  readonly proxyId: ProxyId;
  readonly expectedRoute: ProxyRouteEvidence;
  readonly checks: readonly ProxyCheckKind[];
  readonly webRtcPolicy: WebRtcIpHandlingPolicy;
  readonly evidenceSource: "proxy-core";
}

export interface ProxyRepository {
  readonly save: (proxy: ProxyConfig, options?: { readonly ifAbsent?: boolean }) => Promise<void>;
  readonly read: (id: ProxyId) => Promise<ProxyConfig | undefined>;
  readonly list: () => Promise<readonly ProxyConfig[]>;
  readonly delete: (id: ProxyId) => Promise<void>;
  readonly bindProfile: (binding: ProxyProfileBinding) => Promise<void>;
  readonly unbindProfile: (profileId: ProxyProfileId) => Promise<void>;
  readonly readBinding: (profileId: ProxyProfileId) => Promise<ProxyProfileBinding | undefined>;
  readonly listBindings: (proxyId: ProxyId) => Promise<readonly ProxyProfileBinding[]>;
  readonly saveCheckResult: (result: ProxyCheckResult) => Promise<void>;
  readonly readLastCheck: (proxyId: ProxyId) => Promise<ProxyCheckResult | undefined>;
}

export interface ProxyCheckerPort {
  readonly check: (proxy: ProxyConfig, request: ProxyCheckRequest) => Promise<ProxyCheckResult>;
}

export type ProxyOperationAction =
  | "proxy.create"
  | "proxy.update"
  | "proxy.delete"
  | "proxy.check"
  | "profile.proxy.bind"
  | "profile.proxy.unbind";

export interface ProxyOperationRecord {
  readonly id: string;
  readonly action: ProxyOperationAction;
  readonly proxyId?: ProxyId;
  readonly profileId?: ProxyProfileId;
  readonly occurredAt: Date;
  readonly status: "completed" | "failed";
  readonly publicProxy?: PublicProxyConfig;
  readonly redactedFields: readonly string[];
  readonly message?: string;
}

export interface ProxyOperationSink {
  readonly record: (operation: ProxyOperationRecord) => Promise<void>;
}

export interface ProxyManagementService {
  readonly create: (input: {
    readonly id: ProxyId;
    readonly name?: string;
    readonly type: ProxyType;
    readonly host: string;
    readonly port: number;
    readonly credentials?: ProxyCredentials;
    readonly geoHint?: ProxyGeoHint;
    readonly now?: Date;
  }) => Promise<PublicProxyConfig>;
  readonly update: (id: ProxyId, input: {
    readonly name?: string;
    readonly type?: ProxyType;
    readonly host?: string;
    readonly port?: number;
    readonly credentials?: ProxyCredentials;
    readonly geoHint?: ProxyGeoHint;
    readonly now?: Date;
  }) => Promise<PublicProxyConfig>;
  readonly delete: (id: ProxyId, now?: Date) => Promise<void>;
  readonly list: () => Promise<readonly PublicProxyConfig[]>;
  readonly read: (id: ProxyId) => Promise<PublicProxyConfig | undefined>;
  readonly bindProfile: (input: {
    readonly profileId: ProxyProfileId;
    readonly proxyId: ProxyId;
    readonly now?: Date;
  }) => Promise<ProxyProfileBinding>;
  readonly unbindProfile: (profileId: ProxyProfileId, now?: Date) => Promise<void>;
  readonly readBinding: (profileId: ProxyProfileId) => Promise<ProxyProfileBinding | undefined>;
  readonly check: (input: {
    readonly proxyId: ProxyId;
    readonly kind: ProxyCheckKind;
    readonly targetUrl?: string;
    readonly timeoutMs?: number;
    readonly requestedAt?: Date;
  }) => Promise<ProxyCheckResult>;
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

export function toPublicProxyConfig(proxy: ProxyConfig, lastCheck?: ProxyCheckResult): PublicProxyConfig {
  return {
    id: proxy.id,
    name: proxy.name,
    type: proxy.type,
    host: proxy.host,
    port: proxy.port,
    username: proxy.credentials?.username,
    hasPassword: Boolean(proxy.credentials?.password),
    geoHint: proxy.geoHint,
    lastCheck: lastCheck
      ? {
          status: lastCheck.status,
          checkedAt: lastCheck.checkedAt,
          latencyMs: lastCheck.latencyMs,
          exitIp: lastCheck.exitIp,
          message: lastCheck.message
        }
      : undefined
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
  assertValidProxy(proxy);
  if (proxy.type === "direct") return { id: proxy.id, mode: "none", endpoint: "", hasPassword: false };
  return {
    id: proxy.id,
    mode: proxy.type === "https" ? "http" : proxy.type,
    endpoint: `${proxy.type}://${proxyEndpointHost(proxy.host)}:${proxy.port}`,
    username: proxy.credentials?.username,
    hasPassword: Boolean(proxy.credentials?.password),
    requiresAuthentication: Boolean(proxy.credentials?.username || proxy.credentials?.password)
  };
}

function proxyEndpointHost(host: string): string {
  if (!host.includes(":") || host.startsWith("[")) return host;
  try {
    const candidate = new URL(`http://[${host}]/`);
    if (candidate.hostname.startsWith("[") && candidate.pathname === "/" && !candidate.port &&
        !candidate.username && !candidate.password && !candidate.search && !candidate.hash) return `[${host}]`;
  } catch {
    // Invalid input retains the existing downstream validation path.
  }
  return host;
}

function isProxyHost(host: string): boolean {
  if (!host || /[\s/@\\?#]/u.test(host)) return false;
  try {
    const endpoint = new URL(`http://${proxyEndpointHost(host)}:1088/`);
    return Boolean(endpoint.hostname) && endpoint.port === "1088" && endpoint.pathname === "/" &&
      !endpoint.username && !endpoint.password && !endpoint.search && !endpoint.hash;
  } catch { return false; }
}

export function createInMemoryProxyRepository(): ProxyRepository {
  const proxies = new Map<ProxyId, ProxyConfig>();
  const bindings = new Map<ProxyProfileId, ProxyProfileBinding>();
  const checks = new Map<ProxyId, ProxyCheckResult>();

  return {
    async save(proxy, options) {
      if (options?.ifAbsent && proxies.has(proxy.id)) throw new Error("Proxy already exists.");
      proxies.set(proxy.id, proxy);
    },
    async read(id) {
      return proxies.get(id);
    },
    async list() {
      return Array.from(proxies.values());
    },
    async delete(id) {
      proxies.delete(id);
      checks.delete(id);

      for (const [profileId, binding] of bindings.entries()) {
        if (binding.proxyId === id) {
          bindings.delete(profileId);
        }
      }
    },
    async bindProfile(binding) {
      bindings.set(binding.profileId, binding);
    },
    async unbindProfile(profileId) {
      bindings.delete(profileId);
    },
    async readBinding(profileId) {
      return bindings.get(profileId);
    },
    async listBindings(proxyId) {
      return Array.from(bindings.values()).filter((binding) => binding.proxyId === proxyId);
    },
    async saveCheckResult(result) {
      checks.set(result.proxyId, result);
    },
    async readLastCheck(proxyId) {
      return checks.get(proxyId);
    }
  };
}

export function createProxyManagementService(input: {
  readonly repository: ProxyRepository;
  readonly checker?: ProxyCheckerPort;
  readonly operations?: ProxyOperationSink;
  readonly operationId?: (action: ProxyOperationAction, proxyId?: ProxyId, profileId?: ProxyProfileId) => string;
}): ProxyManagementService {
  return {
    async create(request) {
      const proxy = createProxyConfig(request);
      if (await input.repository.read(proxy.id)) throw new Error("Proxy already exists.");
      await input.repository.save(proxy, { ifAbsent: true });
      await recordOperation(input, "proxy.create", proxy.id, undefined, request.now, "completed", toPublicProxyConfig(proxy));
      return toPublicProxyConfig(proxy);
    },
    async update(id, request) {
      const current = await requireProxy(input.repository, id);
      const proxy = createProxyConfig({
        id,
        name: request.name ?? current.name,
        type: request.type ?? current.type,
        host: request.host ?? current.host,
        port: request.port ?? current.port,
        credentials: request.credentials ?? (request.type === "direct" ? {} : current.credentials),
        geoHint: request.geoHint ?? current.geoHint,
        now: request.now ?? new Date()
      });

      await input.repository.save({
        ...proxy,
        createdAt: current.createdAt
      });
      await recordOperation(input, "proxy.update", id, undefined, request.now, "completed", toPublicProxyConfig(proxy));
      return toPublicProxyConfig(proxy);
    },
    async delete(id, now) {
      await requireProxy(input.repository, id);
      await input.repository.delete(id);
      await recordOperation(input, "proxy.delete", id, undefined, now, "completed");
    },
    async list() {
      const proxies = await input.repository.list();
      return Promise.all(proxies.map(async (proxy) => toPublicProxyConfig(proxy, await input.repository.readLastCheck(proxy.id))));
    },
    async read(id) {
      const proxy = await input.repository.read(id);
      return proxy ? toPublicProxyConfig(proxy, await input.repository.readLastCheck(proxy.id)) : undefined;
    },
    async bindProfile(request) {
      await requireProxy(input.repository, request.proxyId);
      const binding = bindProxyToProfile(request);
      await input.repository.bindProfile(binding);
      await recordOperation(input, "profile.proxy.bind", request.proxyId, request.profileId, request.now, "completed");
      return binding;
    },
    async unbindProfile(profileId, now) {
      const binding = await input.repository.readBinding(profileId);
      await input.repository.unbindProfile(profileId);
      await recordOperation(input, "profile.proxy.unbind", binding?.proxyId, profileId, now, "completed");
    },
    async readBinding(profileId) {
      return input.repository.readBinding(profileId);
    },
    async check(request) {
      const proxy = await requireProxy(input.repository, request.proxyId);
      const checkRequest: ProxyCheckRequest = {
        proxyId: proxy.id,
        kind: parseProxyCheckKind(request.kind),
        targetUrl: request.targetUrl,
        timeoutMs: request.timeoutMs,
        requestedAt: request.requestedAt ?? new Date()
      };
      assertValidProxyCheckRequest(checkRequest);
      const result = input.checker && proxy.type !== "direct" && checkRequest.kind !== "route-evidence"
        ? await input.checker.check(proxy, checkRequest)
        : createProxyCheckResult(proxy, checkRequest);

      if (result.proxyId !== proxy.id || result.kind !== checkRequest.kind) {
        throw new ProxyValidationError("Proxy checker returned evidence for a different request.", ["check evidence must match proxyId and kind"]);
      }
      await input.repository.saveCheckResult(result);
      await recordOperation(input, "proxy.check", proxy.id, undefined, request.requestedAt, result.status === "failed" ? "failed" : "completed", toPublicProxyConfig(proxy), result.message);
      return result;
    }
  };
}

export function parseProxyCheckKind(value: unknown): ProxyCheckKind {
  if (value === undefined) return "exit-ip";
  if (typeof value === "string" && PROXY_CHECK_KINDS.includes(value as ProxyCheckKind)) return value as ProxyCheckKind;
  throw new ProxyValidationError("Proxy check kind is invalid.", ["kind must name a supported Proxy check"]);
}

export function assertValidProxyCheckRequest(request: ProxyCheckRequest): void {
  if (request.kind === undefined) throw new ProxyValidationError("Proxy check kind is required.", ["kind is required for a checker request"]);
  parseProxyCheckKind(request.kind);
  const issues: string[] = [];
  if (request.timeoutMs !== undefined && (!Number.isInteger(request.timeoutMs) ||
      request.timeoutMs < PROXY_CHECK_LIMITS.minTimeoutMs || request.timeoutMs > PROXY_CHECK_LIMITS.maxTimeoutMs)) {
    issues.push("timeoutMs must be an integer between 500 and 30000");
  }
  if (request.targetUrl !== undefined) {
    const target = typeof request.targetUrl === "string" ? parseTarget(request.targetUrl) : undefined;
    if (!target || (target.protocol !== "http:" && target.protocol !== "https:") || target.username || target.password) {
      issues.push("targetUrl must be an HTTP or HTTPS URL without embedded credentials");
    }
  }
  if (issues.length) throw new ProxyValidationError("Proxy check request is invalid.", issues);
}

export function createProxyCheckResult(proxy: ProxyConfig, request: ProxyCheckRequest): ProxyCheckResult {
  if (proxy.type === "direct") return {
    proxyId: proxy.id, kind: request.kind, status: "unverified", checkedAt: request.requestedAt,
    message: "Direct configuration has no proxy endpoint to check. Browser network-exit evidence is separate."
  };
  if (request.kind === "external-facts") {
    return buildUnavailableExternalFacts(proxy.id, request.requestedAt);
  }

  const route = buildProxyRouteEvidence(proxy, request);
  const unsupportedExitIp = request.kind === "exit-ip" && proxy.type === "https";
  const needsEndpointEvidence = request.kind === "tcp-connectivity" || request.kind === "exit-ip";

  return {
    proxyId: proxy.id,
    kind: request.kind,
    status: unsupportedExitIp ? "failed" : needsEndpointEvidence ? "unverified" : "passed",
    checkedAt: request.requestedAt,
    route,
    unavailableFacts: needsEndpointEvidence && !unsupportedExitIp ? ["endpointEvidence"] : undefined,
    message: unsupportedExitIp
      ? "Exit IP checking currently requires an HTTP or SOCKS5 proxy check adapter."
      : needsEndpointEvidence
        ? "Endpoint-backed proxy evidence requires a checker port."
        : "Proxy route evidence was derived from Proxy Core configuration."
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
    checks: PROXY_CHECK_KINDS,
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

export function assertValidProxy(proxy: ProxyConfig): void {
  const issues = [
    proxy.id.trim() ? undefined : "id is required",
    allowedType(proxy.type),
    proxy.type === "direct" ? (proxy.host === "" && proxy.port === 0 && !proxy.credentials ? undefined : "direct configuration requires an empty endpoint and no credentials") :
      isProxyHost(proxy.host) ? undefined : "host must be a DNS name or IPv4/IPv6 address without a port or URL components",
    proxy.type === "direct" || (Number.isInteger(proxy.port) && proxy.port > 0 && proxy.port <= 65535) ? undefined : "port must be between 1 and 65535"
  ].filter((issue): issue is string => issue !== undefined);

  if (issues.length > 0) {
    throw new ProxyValidationError("Proxy configuration is invalid.", issues);
  }
}

export function parseProxyType(value: unknown): ProxyType {
  if (typeof value === "string" && allowedType(value as ProxyType) === undefined) return value as ProxyType;
  throw new ProxyValidationError("Proxy protocol is invalid.", ["type must be direct, http, https, or socks5"]);
}

function allowedType(type: ProxyType): string | undefined {
  return PROXY_TYPES.includes(type) ? undefined : "type must be direct, http, https, or socks5";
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

export function parseProxyCredentials(value: unknown): ProxyCredentials | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ProxyValidationError("Proxy credentials are invalid.", ["credentials must be an object"]);
  }
  const credentials = value as Record<string, unknown>;
  if (Object.keys(credentials).length && !Object.hasOwn(credentials, "username") && !Object.hasOwn(credentials, "password")) {
    throw new ProxyValidationError("Proxy credentials are invalid.", ["a nonempty credentials object must specify username or password"]);
  }
  if ((credentials.username !== undefined && typeof credentials.username !== "string") ||
      (credentials.password !== undefined && typeof credentials.password !== "string")) {
    throw new ProxyValidationError("Proxy credentials are invalid.", ["username and password must be strings"]);
  }
  return { username: credentials.username as string | undefined, password: credentials.password as string | undefined };
}

function normalizeCredentials(input: ProxyCredentials | undefined): ProxyCredentials | undefined {
  const credentials = parseProxyCredentials(input);
  if (!credentials?.username && !credentials?.password) return undefined;
  return { username: credentials.username?.trim(), password: credentials.password };
}

function parseTarget(value: string | undefined): URL | undefined {
  if (!value) return undefined;

  try {
    return new URL(value);
  } catch {
    return undefined;
  }
}

async function requireProxy(repository: ProxyRepository, id: ProxyId): Promise<ProxyConfig> {
  const proxy = await repository.read(id);
  if (!proxy) {
    throw new ProxyValidationError("Proxy configuration was not found.", [`proxy not found: ${id}`]);
  }

  return proxy;
}

async function recordOperation(
  input: {
    readonly operations?: ProxyOperationSink;
    readonly operationId?: (action: ProxyOperationAction, proxyId?: ProxyId, profileId?: ProxyProfileId) => string;
  },
  action: ProxyOperationAction,
  proxyId: ProxyId | undefined,
  profileId: ProxyProfileId | undefined,
  occurredAt: Date | undefined,
  status: ProxyOperationRecord["status"],
  publicProxy?: PublicProxyConfig,
  message?: string
): Promise<void> {
  if (!input.operations) return;

  await input.operations.record({
    id: input.operationId?.(action, proxyId, profileId) ?? `${action}:${proxyId ?? profileId ?? "global"}:${(occurredAt ?? new Date()).toISOString()}`,
    action,
    proxyId,
    profileId,
    occurredAt: occurredAt ?? new Date(),
    status,
    publicProxy,
    redactedFields: ["credentials.password"],
    message
  });
}
