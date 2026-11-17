import { randomUUID } from "node:crypto";
import { mkdir, open, rm } from "node:fs/promises";
import { join } from "node:path";
import type { ExecutionPlan } from "../browser-bridge/index.js";
import { serializeChromiumRuntimeConfiguration } from "../browser-carriers/chromium-runtime-config.js";
import { CHROMIUM_CAPABILITIES_METHOD, RUNTIME_CONFIGURATION_OWNERSHIP_CONTRACT } from "../browser-carriers/index.js";
import type { ChromiumConnection } from "./chromium-connection.js";
import { readChromiumMobileState } from "./chromium-mobile.js";
import { RuntimeNativeConfigurationError } from "./model.js";

/** Compiled support and an actual accepted root are both required, including native desktop mode. */
export async function assertChromiumRuntimeConfigurationReady(connection: ChromiumConnection, mobileExpected: boolean): Promise<void> {
  try {
    const capabilities = await connection.send<{ contracts?: unknown }>(CHROMIUM_CAPABILITIES_METHOD);
    if (!Array.isArray(capabilities.contracts) || !capabilities.contracts.includes(RUNTIME_CONFIGURATION_OWNERSHIP_CONTRACT)) {
      throw new RuntimeNativeConfigurationError("unsupported", "runtime.configuration");
    }
    const state = await readChromiumMobileState(connection);
    if (!state.valid) throw new RuntimeNativeConfigurationError("unavailable", "runtime.configuration");
    if (state.configured !== mobileExpected) throw new RuntimeNativeConfigurationError("mismatch", "runtime.configuration");
  } catch (error) {
    if (error instanceof RuntimeNativeConfigurationError) throw error;
    throw new RuntimeNativeConfigurationError("unavailable", "runtime.configuration");
  }
}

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
