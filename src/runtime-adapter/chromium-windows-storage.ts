import { CHROMIUM_CAPABILITIES_METHOD, WINDOWS_STORAGE_RUNTIME_CONTRACT, WINDOWS_PROFILE_DIRECTORY_RUNTIME_CONTRACT, WINDOWS_NETWORK_SANDBOX_RUNTIME_CONTRACT, PRIVATE_DEBUGGER_RUNTIME_CONTRACT, NATIVE_SHUTDOWN_RUNTIME_CONTRACT } from "../browser-carriers/index.js";
import type { ChromiumConnection } from "./chromium-connection.js";
import { RuntimeArtifactVerificationError } from "./model.js";

/** Runtime filesystem compatibility is separate from fingerprint configuration. */
export async function assertChromiumWindowsStorageReady(connection: ChromiumConnection): Promise<void> {
  try {
    const state = await connection.send<{ contracts?: unknown }>(CHROMIUM_CAPABILITIES_METHOD);
    const contracts = state.contracts;
    if (!Array.isArray(contracts) || ![WINDOWS_STORAGE_RUNTIME_CONTRACT, WINDOWS_PROFILE_DIRECTORY_RUNTIME_CONTRACT, WINDOWS_NETWORK_SANDBOX_RUNTIME_CONTRACT, PRIVATE_DEBUGGER_RUNTIME_CONTRACT, NATIVE_SHUTDOWN_RUNTIME_CONTRACT].every(contract => contracts.includes(contract))) throw new Error("Native Windows storage contract is unavailable.");
  } catch { throw new RuntimeArtifactVerificationError(); }
}
