export const fingerprintCoreModule = "Fingerprint Core";

export type FingerprintId = string;

export type FingerprintTemplateId = string;

export type FingerprintStatus = "draft" | "ready" | "archived";

export type FingerprintFieldType = "string" | "number" | "boolean" | "string-list" | "object";

export type DeviceFamily = "desktop" | "android" | "ios";

export type DeviceProfileAvailability = "available" | "future";

export type DeviceProfileOs = "Windows" | "macOS" | "Linux" | "Android" | "iOS";

export type FingerprintSurfaceId =
  | "identity.ua-client-hints"
  | "locale.time"
  | "display.hardware"
  | "graphics.rendering"
  | "font-text.metrics"
  | "media.capabilities"
  | "network.identity"
  | "context.propagation"
  | "automation.indicators";

export type FingerprintSurfaceAcceptanceState = "passed" | "failed" | "unverified" | "config-only" | "planned" | "deferred";

export type FingerprintSurfaceCarrierStrategy = "patch" | "hook" | "inject" | "cdp" | "args" | "proxy" | "config-only" | "diagnostic-only";

export type VisibilityPolicy = "real" | "hidden";

export type NoisePolicy = "off" | "stable";

export type WebGpuPolicy = "disabled" | "report-only";

export type WebRtcPolicy = "default" | "block" | "relay-only";

export type PortGuardPolicy = "off" | "block-localhost";

export type DoNotTrackPolicy = "native" | "enabled" | "disabled";

export type MediaDevicesPolicy = "real" | "empty" | "metadata";

export type SpeechVoicesPolicy = "real" | "empty" | "custom";

export type MediaDeviceLabelKind = "audioinput" | "videoinput" | "audiooutput";

export interface MediaVoiceNameAlias {
  readonly voiceURI: string;
  readonly name: string;
}

export interface MediaMetadataProfile {
  readonly deviceLabels: Readonly<Partial<Record<MediaDeviceLabelKind, string>>>;
  readonly voiceNames: readonly MediaVoiceNameAlias[];
}

export type PermissionPolicyState = "default" | "granted" | "denied" | "prompt";

export type HighSignalApiPolicy = "real" | "hidden" | "diagnostic-only";

export const HIGH_SIGNAL_API_IDS = Object.freeze(["bluetooth", "hid", "serial", "usb"] as const);

export type HighSignalApiId = typeof HIGH_SIGNAL_API_IDS[number];

export type ClientRectsPolicy = "native" | "stable-noise" | "diagnostic-only";

export interface BrowserVersionProfile {
  readonly browserFamily: "chromium";
  readonly majorVersion: number;
  readonly userAgent: string;
  readonly clientHintsPlatform: string;
  readonly clientHintsPlatformVersion?: string;
  readonly clientHintsArchitecture?: "" | "x86" | "arm";
  readonly clientHintsBitness?: "" | "32" | "64";
  readonly clientHintsMobile?: boolean;
  readonly clientHintsBrands?: readonly { readonly brand: string; readonly version: string }[];
}

export interface LocaleProfile {
  readonly locale: string;
  readonly languages: readonly string[];
  readonly timezone: string;
}

export interface LocationProfile {
  readonly mode: "native" | "override";
  readonly latitude?: number;
  readonly longitude?: number;
  readonly accuracy?: number;
}

export interface DisplayProfile {
  // Logical screen dimensions in CSS pixels; content viewport remains native.
  readonly width: number;
  readonly height: number;
  readonly deviceScaleFactor: number;
}

export type MobileMode = "native" | "android";

export type MobileOrientation = "portrait" | "landscape";

export interface MobileProfile {
  readonly mode: MobileMode;
  readonly model?: string;
  readonly orientation?: MobileOrientation;
  readonly maxTouchPoints?: number;
}

export interface HardwareProfile {
  readonly concurrency: number;
  readonly deviceMemory: number;
  readonly platform: string;
}

export interface GraphicsProfile {
  // GPU driver identity exposed by WEBGL_debug_renderer_info.
  readonly webglVendor: string;
  readonly webglRenderer: string;
  readonly canvasNoiseSeed?: string;
  readonly canvasNoise: NoisePolicy;
  readonly audioNoise: NoisePolicy;
  readonly webgpu: WebGpuPolicy;
}

export type WebGlLimitName = "MAX_TEXTURE_SIZE" | "MAX_CUBE_MAP_TEXTURE_SIZE" | "MAX_RENDERBUFFER_SIZE";
export type WebGpuLimitName = "maxTextureDimension1D" | "maxTextureDimension2D" | "maxTextureDimension3D" | "maxTextureArrayLayers" |
  "maxUniformBufferBindingSize" | "maxStorageBufferBindingSize" | "maxBufferSize";

export interface GraphicsConstraintsProfile {
  readonly webglLimits: Readonly<Partial<Record<WebGlLimitName, number>>>;
  readonly webglDisabledExtensions: readonly string[];
  readonly webgpuLimits: Readonly<Partial<Record<WebGpuLimitName, number>>>;
  readonly webgpuDisabledFeatures: readonly string[];
}

export interface MediaProfile {
  readonly pluginsEnabled: boolean;
  readonly pdfViewerEnabled: boolean;
  readonly mediaDevicesEnabled: boolean;
  readonly plugins: VisibilityPolicy;
  readonly pdfViewer: VisibilityPolicy;
  readonly mediaDevices: MediaDevicesPolicy;
  readonly speechVoices: SpeechVoicesPolicy;
  readonly highSignalApis: HighSignalApiPolicy;
}

export interface FontTextProfile {
  readonly expectedFamilies: readonly string[];
  readonly clientRects: ClientRectsPolicy;
}

export interface NetworkProfile {
  readonly webRtc: WebRtcPolicy;
  readonly portGuard: PortGuardPolicy;
  readonly portAllowlist: readonly number[];
}

export interface PermissionProfile {
  readonly name: string;
  readonly state: PermissionPolicyState;
  // Explicit overrides use the requesting origin; omission applies to all origins.
  readonly origin?: string;
}

export interface CapabilityProfile {
  readonly permissions: readonly PermissionProfile[];
}

export interface PrivacyProfile {
  readonly doNotTrack: DoNotTrackPolicy;
}

export interface FingerprintSchema {
  readonly mobile: MobileProfile;
  readonly graphicsConstraints: GraphicsConstraintsProfile;
  readonly privacy: PrivacyProfile;
  readonly mediaMetadata: MediaMetadataProfile;
  readonly browser: BrowserVersionProfile;
  readonly locale: LocaleProfile;
  readonly location: LocationProfile;
  readonly display: DisplayProfile;
  readonly hardware: HardwareProfile;
  readonly graphics: GraphicsProfile;
  readonly fontText: FontTextProfile;
  readonly media: MediaProfile;
  readonly network: NetworkProfile;
  readonly capabilities: CapabilityProfile;
}

export interface DeviceProfileCatalogEntry {
  readonly id: FingerprintTemplateId;
  readonly label: string;
  readonly availability: DeviceProfileAvailability;
  readonly deviceFamily: DeviceFamily;
  readonly os: DeviceProfileOs;
  readonly browserMajorVersion?: number;
  readonly schema?: FingerprintSchema;
  readonly diagnosticExpectations: readonly string[];
  readonly gates: readonly string[];
}

export interface Fingerprint {
  readonly id: FingerprintId;
  readonly name: string;
  readonly status: FingerprintStatus;
  readonly templateId?: FingerprintTemplateId;
  readonly schemaVersion: 1;
  readonly schema: FingerprintSchema;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CreateFingerprintInput {
  readonly id: FingerprintId;
  readonly name: string;
  readonly schema?: PartialFingerprintSchema;
  /** Apply edits to a copied schema using the same Core merge rules as updates. */
  readonly schemaPatch?: PartialFingerprintSchema;
  readonly templateId?: FingerprintTemplateId;
  readonly status?: FingerprintStatus;
  readonly now?: Date;
}

export interface GenerateFingerprintFromDeviceProfileInput {
  readonly id: FingerprintId;
  readonly name: string;
  readonly profileId: string;
  readonly catalogEntryId: FingerprintTemplateId;
  readonly schema?: PartialFingerprintSchema;
  readonly salt?: string;
  readonly now?: Date;
}

export interface UpdateFingerprintInput {
  readonly name?: string;
  readonly schema?: PartialFingerprintSchema;
  readonly templateId?: FingerprintTemplateId;
  readonly status?: FingerprintStatus;
  readonly now?: Date;
}

export interface FingerprintRepository {
  /** Atomically remove only the exact acknowledged record; absent support must preserve it. */
  readonly deleteIfUnchanged?: (id: FingerprintId, recordHash: string) => Promise<boolean>;
  readonly create: (fingerprint: Fingerprint) => Promise<void>;
  readonly read: (id: FingerprintId) => Promise<Fingerprint | undefined>;
  /** Apply the owner's synchronous merge/validation against the latest record atomically. */
  readonly mutate: (id: FingerprintId, transform: (current: Fingerprint | undefined) => Fingerprint) => Promise<Fingerprint>;
  readonly delete: (id: FingerprintId) => Promise<void>;
}

export interface FingerprintFieldDefinition {
  readonly key: string;
  readonly type: FingerprintFieldType;
  readonly defaultBehavior: string;
  readonly validation: string;
  readonly migrationStrategy: string;
  readonly coherenceRules: readonly string[];
  readonly diagnosticExpectations: readonly string[];
}

export interface FingerprintValidationIssue {
  readonly path: string;
  readonly message: string;
}

export interface FingerprintSurfaceClosureRecord {
  readonly id: FingerprintSurfaceId;
  readonly label: string;
  readonly observableCategory: string;
  readonly schemaPath?: string;
  readonly diagnosticOnlyReason?: string;
  readonly bridgeGroup: string;
  readonly carrierStrategy: readonly FingerprintSurfaceCarrierStrategy[];
  readonly runtimeImpact: string;
  readonly diagnosticsExpectations: readonly string[];
  readonly acceptanceState: FingerprintSurfaceAcceptanceState;
  readonly reopenCondition: string;
}

export type PartialFingerprintSchema = {
  readonly [Group in keyof FingerprintSchema]?: Partial<FingerprintSchema[Group]>;
};

export class FingerprintValidationError extends Error {
  constructor(
    message: string,
    readonly issues: readonly FingerprintValidationIssue[]
  ) {
    super(message);
    this.name = "FingerprintValidationError";
  }
}
