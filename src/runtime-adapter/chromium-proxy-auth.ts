import { randomUUID } from "node:crypto";
import { mkdir, open, rm } from "node:fs/promises";
import { join } from "node:path";
import type { ExecutionPlan } from "../browser-bridge/index.js";
import { serializeChromiumProxyAuthentication, type ChromiumProxyCredentials } from "../browser-carriers/chromium-proxy-auth.js";

export async function writeChromiumProxyAuthentication(plan: ExecutionPlan, credentials: ChromiumProxyCredentials | undefined, directory: string): Promise<string | undefined> {
  const configuration = serializeChromiumProxyAuthentication(plan, credentials);
  if (configuration === undefined) return undefined;
  await mkdir(directory, { recursive: true });
  const path = join(directory, `${randomUUID()}.json`);
  const file = await open(path, "wx", 0o600);
  try {
    try { await file.writeFile(configuration, "utf8"); }
    finally { await file.close(); }
  } catch (error) {
    await rm(path, { force: true });
    throw error;
  }
  return path;
}
