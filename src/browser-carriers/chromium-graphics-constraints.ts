import { chromiumGraphicsConstraintsExpectation, type ExecutionPlan } from "../browser-bridge/index.js";
import type { RequirementPayloads } from "../browser-bridge/requirement-values.js";

export type ChromiumGraphicsConstraintsConfiguration = RequirementPayloads["graphics.constraints"];

/** Native capabilities which expose or implicitly enable the configured optional capability. */
export const CHROMIUM_WEBGPU_FEATURE_DEPENDENCIES = Object.freeze({
  "timestamp-query": Object.freeze(["chromium-experimental-timestamp-query-inside-passes"]),
  "texture-compression-bc": Object.freeze(["texture-compression-bc-sliced-3d"]),
  "texture-compression-astc": Object.freeze(["texture-compression-astc-sliced-3d"]),
  "rg11b10ufloat-renderable": Object.freeze(["texture-formats-tier1", "texture-formats-tier2"])
} as const);

export function chromiumDisabledWebGpuFeatures(configured: readonly string[]): readonly string[] {
  const disabled = new Set(configured);
  for (const name of disabled) {
    const dependents = Object.hasOwn(CHROMIUM_WEBGPU_FEATURE_DEPENDENCIES, name)
      ? CHROMIUM_WEBGPU_FEATURE_DEPENDENCIES[name as keyof typeof CHROMIUM_WEBGPU_FEATURE_DEPENDENCIES] : [];
    for (const dependent of dependents) disabled.add(dependent);
  }
  return [...disabled];
}

export function chromiumGraphicsConstraintsConfiguration(plan: ExecutionPlan): ChromiumGraphicsConstraintsConfiguration | undefined {
  const requirement = plan.requirements.find(row => row.id === "graphics.constraints");
  return requirement ? chromiumGraphicsConstraintsExpectation(requirement.expectedValue) : undefined;
}
