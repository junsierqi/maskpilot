import type { ExecutionPlan } from "../browser-bridge/index.js";
import { chromiumGraphicsConstraintsConfiguration } from "./chromium-graphics-constraints.js";
import { chromiumMediaMetadataConfiguration } from "./chromium-media-metadata.js";
import { GPU_CONSTRAINTS_RUNTIME_CONTRACT, MEDIA_METADATA_RUNTIME_CONTRACT } from "./runtime-artifact.js";

/** Aggregate independent native execution contracts; each caller validates its own required set. */
export function requiredChromiumRuntimeContracts(plan: ExecutionPlan): readonly string[] {
  return [...(chromiumMediaMetadataConfiguration(plan) ? [MEDIA_METADATA_RUNTIME_CONTRACT] : []),
    ...(chromiumGraphicsConstraintsConfiguration(plan) ? [GPU_CONSTRAINTS_RUNTIME_CONTRACT] : [])];
}
