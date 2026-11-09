import type { FingerprintValidationIssue, LocationProfile } from "./model.js";

const coordinates = ["latitude", "longitude", "accuracy"] as const;

export function validateLocation(issues: FingerprintValidationIssue[], value: LocationProfile): void {
  if (value.mode !== "native" && value.mode !== "override") {
    issues.push({ path: "schema.location.mode", message: "must be native or override" });
    return;
  }
  for (const key of coordinates) {
    const number = value[key];
    if (value.mode === "native") {
      if (number !== undefined) issues.push({ path: `schema.location.${key}`, message: "must be omitted in native mode" });
    } else if (typeof number !== "number" || !Number.isFinite(number) ||
      (key === "latitude" ? Math.abs(number) > 90 : key === "longitude" ? Math.abs(number) > 180 : number < 0)) {
      issues.push({ path: `schema.location.${key}`, message: key === "accuracy" ? "must be a finite nonnegative number" : `must be a finite number within ${key === "latitude" ? "[-90, 90]" : "[-180, 180]"}` });
    }
  }
}

export function mergeLocation(base: LocationProfile, patch?: Partial<LocationProfile>): LocationProfile {
  if (patch === undefined) return base;
  const merged = { ...base, ...patch };
  // Explicit native reset removes old coordinates; explicitly supplied coordinates still validate.
  if (patch?.mode === "native") for (const key of coordinates) {
    if (!Object.hasOwn(patch, key)) delete merged[key];
  }
  return merged;
}
