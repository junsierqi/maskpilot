import { randomUUID } from "node:crypto";
import { mkdir, open, rm } from "node:fs/promises";
import { join } from "node:path";
import type { ExecutionPlan } from "../browser-bridge/index.js";
import { serializeChromiumProxyAuthentication, serializeProtectedChromiumProxyAuthentication,
  chromiumProxyAuthenticationBinding, chromiumProxyAuthenticationEntropy, ChromiumProxyAuthenticationError,
  type ChromiumProxyCredentials } from "../browser-carriers/chromium-proxy-auth.js";
import type { RuntimePrivateInputProtection } from "./model.js";
import { CHROMIUM_CAPABILITIES_METHOD } from "../browser-carriers/index.js";
import { PROXY_AUTHENTICATION_RUNTIME_CONTRACT } from "../browser-carriers/chromium-proxy-auth.js";
import type { ChromiumConnection } from "./chromium-connection.js";

export async function assertChromiumProxyAuthenticationReady(connection: ChromiumConnection): Promise<void> {
  try {
    const state = await connection.send<{ contracts?: unknown; proxyAuthenticationState?: unknown }>(CHROMIUM_CAPABILITIES_METHOD);
    if (!Array.isArray(state.contracts) || !state.contracts.includes(PROXY_AUTHENTICATION_RUNTIME_CONTRACT)
        || state.proxyAuthenticationState !== "configured") throw new ChromiumProxyAuthenticationError();
  } catch { throw new ChromiumProxyAuthenticationError(); }
}

export async function writeChromiumProxyAuthentication(plan: ExecutionPlan, credentials: ChromiumProxyCredentials | undefined, directory: string,
  protection?: RuntimePrivateInputProtection): Promise<string | undefined> {
  const configuration = serializeChromiumProxyAuthentication(plan, credentials);
  if (configuration === undefined) return undefined;
  if (process.platform !== "win32" || !protection) throw new ChromiumProxyAuthenticationError();
  const plaintext = Buffer.from(configuration, "utf8");
  let protectedConfiguration: string;
  try {
    const binding = chromiumProxyAuthenticationBinding(plan);
    if (!binding) throw new ChromiumProxyAuthenticationError();
    protectedConfiguration = serializeProtectedChromiumProxyAuthentication(await protection.protect(plaintext, chromiumProxyAuthenticationEntropy(binding)));
  } catch { throw new ChromiumProxyAuthenticationError(); }
  finally { plaintext.fill(0); }
  await mkdir(directory, { recursive: true });
  const path = join(directory, `${randomUUID()}.json`);
  const file = await open(path, "wx", 0o600);
  try {
    try { await file.writeFile(protectedConfiguration, "utf8"); await file.sync(); }
    finally { await file.close(); }
  } catch (error) {
    await rm(path, { force: true });
    throw error;
  }
  return path;
}
