import type { ExecutionPlan } from "../browser-bridge/index.js";
import { isPositiveChromiumUint32, positiveChromiumFloat32 } from "../browser-bridge/chromium-numbers.js";
import { chromiumPortGuardConfiguration } from "./chromium-port-guard.js";

export const MAX_CHROMIUM_RUNTIME_CONFIGURATION_BYTES = 1024 * 1024;

export interface ChromiumRuntimeConfiguration {
  readonly schemaVersion: 1;
  readonly profileId: string;
  readonly fingerprint: Readonly<Record<string, unknown>>;
}

export interface ChromiumDisplayConfiguration {
  readonly width: number;
  readonly height: number;
  readonly deviceScaleFactor: number;
}

export function chromiumDisplayConfiguration(plan: ExecutionPlan, requirementId: "display.screen" | "display.viewport" = "display.screen"): ChromiumDisplayConfiguration | undefined {
  const requirement = plan.requirements.find(entry => entry.id === requirementId);
  if (!requirement) return undefined;
  const value = objectValue(requirement.expectedValue);
  const dimension = (item: unknown): item is number => Number.isInteger(item) && (item as number) > 0 && (item as number) <= 2147483647;
  const scale = value.deviceScaleFactor;
  if (!dimension(value.width) || !dimension(value.height) || positiveChromiumFloat32(scale) !== scale || typeof scale !== "number" ||
      value.width * scale > 2147483647 || value.height * scale > 2147483647) {
    throw new Error("Display configuration exceeds native numeric limits.");
  }
  return { width: value.width, height: value.height, deviceScaleFactor: scale };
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
  const media = {
    ...(value("media.highSignalApis") === "hidden" ? { highSignalApis: "hidden" } : {}),
    ...(value("media.speechVoices") === "empty" ? { speechVoices: "empty" } : {}),
    ...(value("media.pdfViewer") === "hidden" ? { pdfViewer: "hidden" } : {}),
    ...(value("media.mediaDevices") === "empty" ? { mediaDevices: "empty" } : {})
  };
  const graphics = objectValue(value("graphics.webgl"));
  const canvas = objectValue(value("graphics.canvasNoise"));
  const audio = objectValue(value("graphics.audioNoise"));
  const clientRects = objectValue(value("fontText.clientRects"));
  const clientRectsSeed = clientRects.policy === "stable-noise" ? nativeClientRectsSeed(clientRects.seed) : undefined;
  const audioSeed = audio.policy === "stable" ? nativeAudioSeed(audio.seed) : undefined;
  const clientHints = objectValue(value("identity.clientHintsMetadata"));
  const languages = value("locale.languages");
  const seed = canvas.seed === undefined ? 1 : nativeNoiseSeed(String(canvas.seed));
  const display = chromiumDisplayConfiguration(plan);
  const portGuard = chromiumPortGuardConfiguration(plan);
  const network = {
    ...(value("network.webRtc") === "block" ? { webRtc: "block" } : {}),
    ...(portGuard ? { portGuard } : {})
  };
  const concurrency = value("hardware.concurrency"), memory = value("hardware.deviceMemory");
  if ((concurrency !== undefined && !isPositiveChromiumUint32(concurrency)) ||
      (memory !== undefined && (typeof memory !== "number" || positiveChromiumFloat32(memory) !== memory))) {
    throw new Error("Hardware configuration exceeds native numeric limits.");
  }

  return {
    schemaVersion: 1,
    profileId: plan.profileId,
    fingerprint: {
      userAgent: value("identity.userAgent"),
      ...(Object.keys(media).length ? { media } : {}),
      ...(Object.keys(network).length ? { network } : {}),
      ...(value("graphics.webgpu") === "disabled" ? { webgpu: { policy: "disabled" } } : {}),
      ...(display ? { display } : {}),
      ...(Object.keys(clientHints).length ? { clientHints } : {}),
      locale: {
        language: value("locale.primary"),
        languages,
        timezone: value("locale.timezone")
      },
      hardware: {
        cpuCores: concurrency,
        memoryGb: memory
      },
      ...(audioSeed !== undefined ? { audio: { policy: "stable", noiseSeed: audioSeed } } : {}),
      ...(canvas.policy === "stable" ? { canvas: { noiseSeed: seed, noiseAmplitude: 1 } } : {}),
      fonts: {
        expectedFamilies: value("fontText.expectedFamilies"),
        ...(clientRectsSeed !== undefined ? { clientRects: { policy: "stable-noise", noiseSeed: clientRectsSeed } } : {})
      },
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
  return hashNoiseSeed(value);
}

function nativeAudioSeed(value: unknown): number {
  if (typeof value !== "string" || !value.trim()) throw new Error("Audio configuration requires a stable Fingerprint seed.");
  return hashNoiseSeed(("audio:" + value).split(""));
}

function nativeClientRectsSeed(value: unknown): number {
  if (typeof value !== "string" || !value.trim()) throw new Error("ClientRects configuration requires a stable Fingerprint seed.");
  return hashNoiseSeed(("client-rects:" + value).split(""));
}

function hashNoiseSeed(value: Iterable<string>): number {
  let hash = 2166136261;
  for (const character of value) hash = Math.imul(hash ^ character.charCodeAt(0), 16777619);
  return hash >>> 1;
}
