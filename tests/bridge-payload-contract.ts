import type { RequirementPayloads } from "../src/browser-bridge/requirement-values.js";
import type { ChromiumRuntimeConfiguration } from "../src/browser-carriers/chromium-runtime-config.js";

const cpu: RequirementPayloads["hardware.concurrency"] = 8;
const hints: RequirementPayloads["identity.clientHintsMetadata"] = { brands: [], platform: "Android", platformVersion: "", architecture: "arm", bitness: "64", mobile: true };
// @ts-expect-error Native CPU intent is numeric, not a text field.
const invalidCpu: RequirementPayloads["hardware.concurrency"] = "8";
// @ts-expect-error A display payload must include its scale.
const missingScale: RequirementPayloads["display.screen"] = { width: 390, height: 844 };
// @ts-expect-error The known requirement inventory does not accept misspelled IDs.
const unknownId: RequirementPayloads["hardware.cores"] = 8;
// @ts-expect-error Device lists are not a permission policy payload.
const invalidPermissions: RequirementPayloads["capabilities.permissions"] = ["camera"];
// @ts-expect-error Native runtime hardware memory retains a numeric representation.
const invalidNative: ChromiumRuntimeConfiguration["fingerprint"]["hardware"] = { memoryGb: "8" };
void [cpu, hints, invalidCpu, missingScale, unknownId, invalidPermissions, invalidNative];
