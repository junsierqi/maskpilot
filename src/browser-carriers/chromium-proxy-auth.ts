import type { ExecutionPlan } from "../browser-bridge/index.js";
import { createHash } from "node:crypto";

export const PROXY_AUTHENTICATION_RUNTIME_CONTRACT = "proxy-credentials-dpapi/v1";
const PRIVATE_INPUT_PURPOSE = "maskpilot.proxy-authentication/v2";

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

/** Execution metadata binds a private descriptor without putting credentials in the plan. */
export function chromiumProxyAuthenticationBinding(plan: ExecutionPlan): string | undefined {
  const requirement = plan.requirements.find(item => item.id === "network.proxy" && item.kind === "proxy");
  const expected = requirement?.expectedValue as { proxyId?: string; endpoint?: string; mode?: string; authentication?: string } | undefined;
  if (!expected?.authentication) return undefined;
  if (expected.authentication !== "native-http-basic" || expected.mode !== "http"
      || typeof plan.id !== "string" || !plan.id || typeof plan.profileId !== "string" || !plan.profileId
      || typeof expected.proxyId !== "string" || !expected.proxyId
      || typeof expected.endpoint !== "string") throw new ChromiumProxyAuthenticationError();
  let endpoint: URL;
  try { endpoint = new URL(expected.endpoint); } catch { throw new ChromiumProxyAuthenticationError(); }
  if (!["http:", "https:"].includes(endpoint.protocol) || endpoint.username || endpoint.password || !endpoint.hostname) {
    throw new ChromiumProxyAuthenticationError();
  }
  const hash = createHash("sha256").update(PRIVATE_INPUT_PURPOSE + "\0");
  for (const field of [plan.id, plan.profileId, expected.proxyId, endpoint.origin]) {
    const bytes = Buffer.from(field, "utf8"), length = Buffer.alloc(4);
    length.writeUInt32BE(bytes.length);
    hash.update(length).update(bytes);
  }
  return hash.digest("hex");
}

export function chromiumProxyAuthenticationEntropy(binding: string): Buffer {
  if (!/^[a-f0-9]{64}$/u.test(binding)) throw new ChromiumProxyAuthenticationError();
  return Buffer.from(PRIVATE_INPUT_PURPOSE + ":" + binding, "utf8");
}

export function serializeProtectedChromiumProxyAuthentication(ciphertext: Buffer): string {
  if (!ciphertext.length || ciphertext.length > 96 * 1024) throw new ChromiumProxyAuthenticationError();
  return JSON.stringify({ schemaVersion: 2, scheme: "windows-dpapi-current-user", ciphertext: ciphertext.toString("base64") });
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
