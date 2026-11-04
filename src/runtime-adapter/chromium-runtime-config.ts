import { randomUUID } from "node:crypto";
import { mkdir, open, rm } from "node:fs/promises";
import { join } from "node:path";
import type { ExecutionPlan } from "../browser-bridge/index.js";
import { serializeChromiumRuntimeConfiguration } from "../browser-carriers/chromium-runtime-config.js";

export async function writeChromiumRuntimeConfiguration(plan: ExecutionPlan, directory: string): Promise<string> {
  const configuration = serializeChromiumRuntimeConfiguration(plan);
  await mkdir(directory, { recursive: true });
  const path = join(directory, `${randomUUID()}.json`);
  const file = await open(path, "wx", 0o600);
  try {
    try {
      await file.writeFile(configuration, "utf8");
    } finally {
      await file.close();
    }
  } catch (error) {
    await rm(path, { force: true });
    throw error;
  }
  return path;
}
