import { ProfileValidationError } from "./errors.js";

export const PROFILE_ANNOTATION_LIMITS = {
  groupLabel: 128,
  platformLabel: 128,
  loginUsername: 254,
  notes: 8192
} as const;

export const PROFILE_ANNOTATION_REDACTION_PATHS = ["annotations.notes", "annotations.loginUsername"] as const;

export interface ProfileAnnotations {
  readonly groupLabel?: string;
  readonly platformLabel?: string;
  readonly loginUsername?: string;
  readonly notes?: string;
}

/** Empty strings are explicit clearing values; omitted keys preserve their values. */
export function parseProfileAnnotationPatch(value: unknown): ProfileAnnotations | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== "object" || Array.isArray(value) || Object.getPrototypeOf(value) !== Object.prototype) {
    throw new ProfileValidationError("Profile annotations must be an object.", ["annotations must be an object"], "profile-invalid", "annotations");
  }
  const parsed: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    const field = `annotations.${key}`;
    if (!Object.hasOwn(PROFILE_ANNOTATION_LIMITS, key)) throw new ProfileValidationError("Profile annotation field is unsupported.", ["annotations contains an unsupported field"], "profile-invalid", "annotations");
    const limit = PROFILE_ANNOTATION_LIMITS[key as keyof ProfileAnnotations];
    const controls = key === "notes" ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/u : /[\u0000-\u001F\u007F-\u009F]/u;
    if (typeof entry !== "string" || Array.from(entry).length > limit || controls.test(entry) || /[\uD800-\uDFFF]/u.test(entry)) {
      throw new ProfileValidationError("Profile annotation text is invalid or exceeds its limit.", [field], "profile-invalid", field);
    }
    parsed[key] = key === "notes" ? entry : entry.trim();
  }
  return parsed;
}

export function mergeProfileAnnotations(current: ProfileAnnotations | undefined, input: unknown): ProfileAnnotations | undefined {
  const patch = parseProfileAnnotationPatch(input);
  if (patch === undefined) return current;
  const merged = { ...current, ...patch };
  for (const key of Object.keys(merged) as (keyof ProfileAnnotations)[]) if (merged[key] === "") delete merged[key];
  return Object.keys(merged).length ? merged : undefined;
}
