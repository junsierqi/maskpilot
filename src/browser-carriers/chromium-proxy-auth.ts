import type { ExecutionPlan } from "../browser-bridge/index.js";

/** Protected launch input, kept outside public plans and carrier evidence. */
export interface ChromiumProxyCredentials {
  readonly planId: string;
  readonly profileId: string;
  readonly proxyId: string;
  readonly endpoint: string;
  readonly username?: string;
  readonly password?: string;
}

export class ChromiumProxyAuthenticationError extends Error {
  readonly code = "MP_RUNTIME_PROXY_AUTH_UNAVAILABLE";

  constructor() {
    super("Configured proxy authentication cannot be applied to this launch. Check the supported proxy mechanism and credential binding.");
    this.name = "ChromiumProxyAuthenticationError";
  }
}

export function serializeChromiumProxyAuthentication(plan: ExecutionPlan, credentials: ChromiumProxyCredentials | undefined): string | undefined {
  const requirement = plan.requirements.find(item => item.id === "network.proxy" && item.kind === "proxy");
  const expected = requirement?.expectedValue as { proxyId?: string; endpoint?: string; mode?: string; authentication?: string } | undefined;
  if (!expected?.authentication && !credentials) return undefined;
  if (expected?.authentication !== "native-http-basic" || expected.mode !== "http" || !credentials ||
      credentials.planId !== plan.id || credentials.profileId !== plan.profileId ||
      credentials.proxyId !== expected.proxyId || credentials.endpoint !== expected.endpoint ||
      (credentials.username !== undefined && typeof credentials.username !== "string") ||
      (credentials.password !== undefined && typeof credentials.password !== "string") ||
      (!credentials.username && !credentials.password) || credentials.username?.includes(":")) {
    throw new ChromiumProxyAuthenticationError();
  }
  let endpoint: URL;
  try { endpoint = new URL(credentials.endpoint); }
  catch { throw new ChromiumProxyAuthenticationError(); }
  if (!["http:", "https:"].includes(endpoint.protocol) || endpoint.username || endpoint.password || !endpoint.hostname) {
    throw new ChromiumProxyAuthenticationError();
  }
  const configuration = JSON.stringify({ schemaVersion: 1, planId: plan.id, profileId: plan.profileId, proxyId: credentials.proxyId,
    endpoint: endpoint.origin, username: credentials.username ?? "", password: credentials.password ?? "" });
  if (Buffer.byteLength(configuration, "utf8") > 64 * 1024) throw new ChromiumProxyAuthenticationError();
  return configuration;
}
