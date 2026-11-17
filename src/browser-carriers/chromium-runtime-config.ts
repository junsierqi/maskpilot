import type { RequirementPayloads } from "../browser-bridge/requirement-values.js";
import type { ChromiumPortGuardConfiguration } from "./chromium-port-guard.js";
import type { ExecutionPlan } from "../browser-bridge/index.js";
import { isPositiveChromiumUint32, positiveChromiumFloat32 } from "../browser-bridge/chromium-numbers.js";
import { chromiumPortGuardConfiguration } from "./chromium-port-guard.js";
import { chromiumCanvasSeed, chromiumAudioSeed, chromiumClientRectsSeed } from "./chromium-noise-seeds.js";
import { chromiumPermissionCommands } from "./chromium-permissions.js";
import { chromiumMediaMetadataConfiguration, type ChromiumMediaMetadataConfiguration } from "./chromium-media-metadata.js";
import { chromiumGraphicsConstraintsConfiguration, type ChromiumGraphicsConstraintsConfiguration } from "./chromium-graphics-constraints.js";
import { chromiumProxyAuthenticationBinding } from "./chromium-proxy-auth.js";

export const MAX_CHROMIUM_RUNTIME_CONFIGURATION_BYTES = 1024 * 1024;

export interface ChromiumRuntimeConfiguration {
  readonly schemaVersion: 1;
  readonly profileId: string;
  readonly proxyAuthenticationBinding?: string;
  readonly fingerprint: ChromiumFingerprintConfiguration;
}

/** Native wire format owned by Browser Carriers; optional values preserve existing omission rules. */
export interface ChromiumFingerprintConfiguration {
  readonly mobile?: RequirementPayloads["mobile.android"];
  readonly graphicsConstraints?: ChromiumGraphicsConstraintsConfiguration;
  readonly privacy?: { readonly doNotTrack: boolean };
  readonly userAgent?: string;
  readonly media?: ChromiumMediaMetadataConfiguration & { readonly highSignalApis?: "hidden"; readonly speechVoices?: "empty" | "custom"; readonly pdfViewer?: "hidden"; readonly mediaDevices?: "empty" | "metadata" };
  readonly network?: { readonly webRtc?: "block"; readonly portGuard?: ChromiumPortGuardConfiguration };
  readonly webgpu?: { readonly policy: "disabled" };
  readonly display?: ChromiumDisplayConfiguration;
  readonly location?: { readonly mode: "override"; readonly latitude: number; readonly longitude: number; readonly accuracy: number };
  readonly permissions?: { readonly originScope: "requesting-origin" };
  readonly clientHints?: Partial<RequirementPayloads["identity.clientHintsMetadata"]>;
  readonly locale: { readonly language?: string; readonly languages?: readonly string[]; readonly timezone?: string };
  readonly hardware: { readonly cpuCores?: number; readonly memoryGb?: number; readonly platform?: string };
  readonly audio?: { readonly policy: "stable"; readonly noiseSeed: number };
  readonly canvas?: { readonly noiseSeed: number; readonly noiseAmplitude: number };
  readonly fonts: { readonly expectedFamilies?: readonly string[]; readonly clientRects?: { readonly policy: "stable-noise"; readonly noiseSeed: number } };
  readonly webgl: { readonly expectedParameters: { readonly UNMASKED_VENDOR_WEBGL?: string; readonly UNMASKED_RENDERER_WEBGL?: string } };
}

export interface ChromiumDisplayConfiguration {
  readonly width: number;
  readonly height: number;
  readonly deviceScaleFactor: number;
}

/** A compiled parser receipt is separate from actual target emulation readiness. */
export function chromiumMobileConfiguration(plan: ExecutionPlan): RequirementPayloads["mobile.android"] | undefined {
  const requirement = plan.requirements.find(entry => entry.id === "mobile.android");
  if (!requirement) return undefined;
  const value = requirement.expectedValue;
  const invalid = (): never => { throw new Error("Native mobile configuration is invalid."); };
  if (!value || typeof value !== "object" || Array.isArray(value)) return invalid();
  const mobile = value as Record<string, unknown>;
  const metadata = objectValue(plan.requirements.find(entry => entry.id === "identity.clientHintsMetadata")?.expectedValue);
  if (metadata.platform !== "Android") return invalid();
  if (Object.keys(mobile).some(key => !["mode", "model", "orientation", "maxTouchPoints"].includes(key)) ||
      mobile.mode !== "android" || typeof mobile.model !== "string" ||
      !/^[\u0020-\u007e]{1,128}$/u.test(mobile.model) || !mobile.model.trim() ||
      (mobile.orientation !== "portrait" && mobile.orientation !== "landscape") ||
      typeof mobile.maxTouchPoints !== "number" || !Number.isInteger(mobile.maxTouchPoints) ||
      mobile.maxTouchPoints < 1 || mobile.maxTouchPoints > 16) return invalid();
  const display = chromiumDisplayConfiguration(plan);
  if (!display || display.width > 10000000 || display.height > 10000000 ||
      (mobile.orientation === "portrait" ? display.width > display.height : display.height > display.width)) return invalid();
  return { mode: "android", model: mobile.model, orientation: mobile.orientation, maxTouchPoints: mobile.maxTouchPoints };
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
  const value = <K extends keyof RequirementPayloads>(id: K) => plan.requirements.find((requirement) => requirement.id === id)?.expectedValue as RequirementPayloads[K] | undefined;
  const doNotTrack = value("privacy.doNotTrack");
  if (doNotTrack !== undefined && doNotTrack !== null && doNotTrack !== "1") throw new Error("Native Do Not Track configuration is invalid.");
  const media: NonNullable<ChromiumFingerprintConfiguration["media"]> = {
    ...chromiumMediaMetadataConfiguration(plan),
    ...(value("media.highSignalApis") === "hidden" ? { highSignalApis: "hidden" } : {}),
    ...(value("media.speechVoices") === "custom" ? { speechVoices: "custom" } : value("media.speechVoices") === "empty" ? { speechVoices: "empty" } : {}),
    ...(value("media.pdfViewer") === "hidden" ? { pdfViewer: "hidden" } : {}),
    ...(value("media.mediaDevices") === "metadata" ? { mediaDevices: "metadata" } : value("media.mediaDevices") === "empty" ? { mediaDevices: "empty" } : {})
  };
  const graphics = objectValue(value("graphics.webgl"));
  const constraints = chromiumGraphicsConstraintsConfiguration(plan);
  const canvas = objectValue(value("graphics.canvasNoise"));
  const audio = objectValue(value("graphics.audioNoise"));
  const clientRects = objectValue(value("fontText.clientRects"));
  const clientRectsSeed = clientRects.policy === "stable-noise" ? chromiumClientRectsSeed(clientRects.seed) : undefined;
  const audioSeed = audio.policy === "stable" ? chromiumAudioSeed(audio.seed) : undefined;
  // Model has one native owner in the active mobile object, never an opaque hint.
  const clientHints = Object.fromEntries(Object.entries(objectValue(value("identity.clientHintsMetadata"))).filter(([key]) => key !== "model"));
  const languages = value("locale.languages");
  const seed = chromiumCanvasSeed(canvas.seed === undefined ? undefined : String(canvas.seed));
  const display = chromiumDisplayConfiguration(plan);
  const mobile = chromiumMobileConfiguration(plan);
  const location = chromiumFixedLocationConfiguration(plan);
  const requestingOriginPermissions = chromiumPermissionCommands(value("capabilities.permissions") ?? []).some(command => command.origin !== undefined);
  const portGuard = chromiumPortGuardConfiguration(plan);
  const network: NonNullable<ChromiumFingerprintConfiguration["network"]> = {
    ...(value("network.webRtc") === "block" ? { webRtc: "block" } : {}),
    ...(portGuard ? { portGuard } : {})
  };
  const concurrency = value("hardware.concurrency"), memory = value("hardware.deviceMemory");
  if ((concurrency !== undefined && !isPositiveChromiumUint32(concurrency)) ||
      (memory !== undefined && (typeof memory !== "number" || positiveChromiumFloat32(memory) !== memory))) {
    throw new Error("Hardware configuration exceeds native numeric limits.");
  }

  const proxyAuthenticationBinding = chromiumProxyAuthenticationBinding(plan);
  return {
    schemaVersion: 1,
    ...(proxyAuthenticationBinding ? { proxyAuthenticationBinding } : {}),
    profileId: plan.profileId,
    fingerprint: {
      ...(mobile ? { mobile } : {}),
      ...(constraints ? { graphicsConstraints: constraints } : {}),
      ...(doNotTrack !== undefined ? { privacy: { doNotTrack: doNotTrack === "1" } } : {}),
      userAgent: value("identity.userAgent"),
      ...(Object.keys(media).length ? { media } : {}),
      ...(Object.keys(network).length ? { network } : {}),
      ...(value("graphics.webgpu") === "disabled" ? { webgpu: { policy: "disabled" } } : {}),
      ...(display ? { display } : {}),
      ...(location ? { location } : {}),
      ...(requestingOriginPermissions ? { permissions: { originScope: "requesting-origin" } } : {}),
      ...(Object.keys(clientHints).length ? { clientHints } : {}),
      locale: {
        language: value("locale.primary"),
        languages,
        timezone: value("locale.timezone")
      },
      hardware: {
        cpuCores: concurrency,
        memoryGb: memory,
        platform: value("identity.platform")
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

export function chromiumFixedLocationConfiguration(plan: ExecutionPlan): ChromiumFingerprintConfiguration["location"] {
  const requirement = plan.requirements.find(row => row.id === "locale.geolocation");
  if (!requirement) return undefined;
  const location = objectValue(requirement.expectedValue);
  if (location.mode === "native" && [location.latitude, location.longitude, location.accuracy].every(value => value === undefined)) return undefined;
  if (location.mode !== "override") throw new Error("Location configuration mode is unsupported.");
  if (typeof location.latitude !== "number" || !Number.isFinite(location.latitude) || Math.abs(location.latitude) > 90 ||
      typeof location.longitude !== "number" || !Number.isFinite(location.longitude) || Math.abs(location.longitude) > 180 ||
      typeof location.accuracy !== "number" || !Number.isFinite(location.accuracy) || location.accuracy < 0) throw new Error("Location configuration exceeds native limits.");
  return { mode: "override", latitude: location.latitude, longitude: location.longitude, accuracy: location.accuracy };
}

function objectValue<T extends object>(value: T | undefined): Partial<T>;
function objectValue(value: unknown): Readonly<Record<string, unknown>>;
function objectValue(value: unknown): Readonly<Record<string, unknown>> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
