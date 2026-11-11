import { CHROMIUM_CAPABILITIES_METHOD, GPU_CONSTRAINTS_RUNTIME_CONTRACT, type ChromiumGraphicsConstraintsConfiguration } from "../browser-carriers/index.js";
import type { ChromiumConnection } from "./chromium-connection.js";
import { RuntimeNativeConfigurationError } from "./model.js";

interface ChromiumGraphicsConstraintsState {
  readonly contracts: readonly string[];
  readonly gpuConstraintsValid: boolean;
  readonly gpuConstraintRules: number;
}

/** This is an atomic native parser receipt, never proof of rendering or feature application. */
export async function readChromiumGraphicsConstraintsState(connection: ChromiumConnection): Promise<ChromiumGraphicsConstraintsState> {
  const state = await connection.send<ChromiumGraphicsConstraintsState>(CHROMIUM_CAPABILITIES_METHOD);
  if (!state || !Array.isArray(state.contracts) || state.contracts.length > 32 ||
      !state.contracts.every(value => typeof value === "string" && /^[a-z0-9-]+\/v[1-9][0-9]*$/u.test(value)) ||
      typeof state.gpuConstraintsValid !== "boolean" || !Number.isInteger(state.gpuConstraintRules) || state.gpuConstraintRules < 0 || state.gpuConstraintRules > 138) {
    throw new Error("Native GPU constraint capability response is invalid.");
  }
  return state;
}

export async function assertChromiumGraphicsConstraintsReady(connection: ChromiumConnection, expected: ChromiumGraphicsConstraintsConfiguration): Promise<void> {
  let state: ChromiumGraphicsConstraintsState;
  try { state = await readChromiumGraphicsConstraintsState(connection); }
  catch { throw new RuntimeNativeConfigurationError("unavailable", "graphics.constraints"); }
  if (!state.contracts.includes(GPU_CONSTRAINTS_RUNTIME_CONTRACT)) throw new RuntimeNativeConfigurationError("unsupported", "graphics.constraints");
  const count = Object.keys(expected.webglLimits).length + expected.webglDisabledExtensions.length +
    Object.keys(expected.webgpuLimits).length + expected.webgpuDisabledFeatures.length;
  if (!state.gpuConstraintsValid || state.gpuConstraintRules !== count) throw new RuntimeNativeConfigurationError("mismatch", "graphics.constraints");
}
