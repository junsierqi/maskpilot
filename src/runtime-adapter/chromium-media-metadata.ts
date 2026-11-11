import { CHROMIUM_CAPABILITIES_METHOD, MEDIA_METADATA_RUNTIME_CONTRACT, type ChromiumMediaMetadataConfiguration } from "../browser-carriers/index.js";
import type { ChromiumConnection } from "./chromium-connection.js";
import { RuntimeNativeConfigurationError } from "./model.js";

export interface ChromiumMediaMetadataState {
  readonly contracts: readonly string[];
  readonly mediaMetadataValid: boolean;
  readonly deviceLabelKinds: number;
  readonly voiceNameAliases: number;
}

/** Native parser/support receipt only; it does not enumerate, capture or speak. */
export async function readChromiumMediaMetadataState(connection: ChromiumConnection): Promise<ChromiumMediaMetadataState> {
  const state = await connection.send<ChromiumMediaMetadataState>(CHROMIUM_CAPABILITIES_METHOD);
  if (!state || !Array.isArray(state.contracts) || state.contracts.length > 32 ||
      !state.contracts.every(contract => typeof contract === "string" && /^[a-z0-9-]+\/v[1-9][0-9]*$/u.test(contract)) ||
      typeof state.mediaMetadataValid !== "boolean" || !Number.isInteger(state.deviceLabelKinds) || state.deviceLabelKinds < 0 || state.deviceLabelKinds > 3 ||
      !Number.isInteger(state.voiceNameAliases) || state.voiceNameAliases < 0 || state.voiceNameAliases > 32) {
    throw new Error("Native media metadata capability response is invalid.");
  }
  return state;
}

export async function assertChromiumMediaMetadataReady(connection: ChromiumConnection, expected: ChromiumMediaMetadataConfiguration): Promise<void> {
  const primary = expected.deviceLabels ? "media.deviceLabels" : "media.voiceNames";
  let state: ChromiumMediaMetadataState;
  try { state = await readChromiumMediaMetadataState(connection); }
  catch { throw new RuntimeNativeConfigurationError("unavailable", primary); }
  if (!state.contracts.includes(MEDIA_METADATA_RUNTIME_CONTRACT)) throw new RuntimeNativeConfigurationError("unsupported", primary);
  if (!state.mediaMetadataValid) throw new RuntimeNativeConfigurationError("mismatch", primary);
  if (state.deviceLabelKinds !== Object.keys(expected.deviceLabels ?? {}).length) throw new RuntimeNativeConfigurationError("mismatch", expected.deviceLabels ? "media.deviceLabels" : primary);
  if (state.voiceNameAliases !== (expected.voiceNames?.length ?? 0)) throw new RuntimeNativeConfigurationError("mismatch", expected.voiceNames ? "media.voiceNames" : primary);
}
