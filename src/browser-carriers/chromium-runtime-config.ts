import type { ExecutionPlan } from "../browser-bridge/index.js";

export const MAX_CHROMIUM_RUNTIME_CONFIGURATION_BYTES = 1024 * 1024;

export interface ChromiumRuntimeConfiguration {
  readonly schemaVersion: 1;
  readonly profileId: string;
  readonly fingerprint: Readonly<Record<string, unknown>>;
}

export function serializeChromiumRuntimeConfiguration(plan: ExecutionPlan): string {
  const serialized = JSON.stringify(buildChromiumRuntimeConfiguration(plan), null, 2);
  if (Buffer.byteLength(serialized, "utf8") > MAX_CHROMIUM_RUNTIME_CONFIGURATION_BYTES) {
    throw new Error(`Native Chromium runtime configuration exceeds ${MAX_CHROMIUM_RUNTIME_CONFIGURATION_BYTES} bytes.`);
  }
  return serialized;
}

export function buildChromiumRuntimeConfiguration(plan: ExecutionPlan): ChromiumRuntimeConfiguration {
  const value = (id: string) => plan.requirements.find((requirement) => requirement.id === id)?.expectedValue;
  const graphics = objectValue(value("graphics.webgl"));
  const canvas = objectValue(value("graphics.canvasNoise"));
  const clientHints = objectValue(value("identity.clientHintsMetadata"));
  const languages = value("locale.languages");
  const seed = canvas.seed === undefined ? 1 : nativeNoiseSeed(String(canvas.seed));

  return {
    schemaVersion: 1,
    profileId: plan.profileId,
    fingerprint: {
      userAgent: value("identity.userAgent"),
      ...(Object.keys(clientHints).length ? { clientHints } : {}),
      locale: {
        language: value("locale.primary"),
        languages,
        timezone: value("locale.timezone")
      },
      hardware: {
        cpuCores: value("hardware.concurrency"),
        memoryGb: value("hardware.deviceMemory")
      },
      ...(canvas.policy === "stable" ? { canvas: { noiseSeed: seed, noiseAmplitude: 1 } } : {}),
      fonts: { expectedFamilies: value("fontText.expectedFamilies") },
      webgl: { expectedParameters: { UNMASKED_VENDOR_WEBGL: graphics.vendor, UNMASKED_RENDERER_WEBGL: graphics.renderer } }
    }
  };
}

function objectValue(value: unknown): Readonly<Record<string, unknown>> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function nativeNoiseSeed(value: string): number {
  const numeric = Number(value);
  if (Number.isSafeInteger(numeric) && numeric >= 0 && numeric <= 0x7fffffff) return numeric;
  let hash = 2166136261;
  for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 1;
}
