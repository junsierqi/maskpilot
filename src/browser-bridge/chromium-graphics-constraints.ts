import { validateGraphicsConstraints, type GraphicsConstraintsProfile, type FingerprintValidationIssue } from "../fingerprint-core/index.js";

/** Validate the native target projection without promoting opaque metadata or changing owner data. */
export function chromiumGraphicsConstraintsExpectation(value: unknown): GraphicsConstraintsProfile {
  const issues: FingerprintValidationIssue[] = [];
  validateGraphicsConstraints(issues, value as GraphicsConstraintsProfile);
  if (issues.length) throw new Error("Native graphics constraint projection is invalid.");
  const input = value as GraphicsConstraintsProfile;
  return { webglLimits: { ...input.webglLimits }, webglDisabledExtensions: [...input.webglDisabledExtensions],
    webgpuLimits: { ...input.webgpuLimits }, webgpuDisabledFeatures: [...input.webgpuDisabledFeatures] };
}
