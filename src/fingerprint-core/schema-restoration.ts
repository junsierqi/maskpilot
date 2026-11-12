import { defaultSchema } from "./defaults.js";
import type { FingerprintSchema } from "./model.js";
import { isSchemaRecord } from "./validation.js";

// Only wholly absent, explicitly supported historical groups receive native defaults.
const restorableGroups = ["location", "privacy", "mediaMetadata", "graphicsConstraints", "mobile"] as const satisfies readonly (keyof FingerprintSchema)[];

export function restoreMissingFingerprintGroups(schema: FingerprintSchema): FingerprintSchema {
  if (!isSchemaRecord(schema)) return schema;
  const missing = restorableGroups.filter(group => !Object.hasOwn(schema, group));
  if (!missing.length) return schema;
  return { ...schema, ...Object.fromEntries(missing.map(group => [group, structuredClone(defaultSchema[group])])) };
}
