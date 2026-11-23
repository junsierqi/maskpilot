import type { CarrierRequirement, CarrierRequirementKind } from "../browser-bridge/index.js";
export { RUNTIME_ARTIFACT_MANIFEST, COOKIE_STORE_RUNTIME_CONTRACT, MEDIA_METADATA_RUNTIME_CONTRACT, GPU_CONSTRAINTS_RUNTIME_CONTRACT, ANDROID_MOBILE_RUNTIME_CONTRACT, WINDOWS_STORAGE_RUNTIME_CONTRACT, WINDOWS_PROFILE_DIRECTORY_RUNTIME_CONTRACT, WINDOWS_NETWORK_SANDBOX_RUNTIME_CONTRACT, PRIVATE_DEBUGGER_RUNTIME_CONTRACT, NATIVE_SHUTDOWN_RUNTIME_CONTRACT, RUNTIME_CONFIGURATION_OWNERSHIP_CONTRACT, CHROMIUM_CAPABILITIES_METHOD, parseRuntimeArtifactManifest, type RuntimeArtifactManifest } from "./runtime-artifact.js";
export { chromiumMediaMetadataConfiguration, type ChromiumMediaMetadataConfiguration } from "./chromium-media-metadata.js";
export { chromiumGraphicsConstraintsConfiguration, chromiumDisabledWebGpuFeatures, CHROMIUM_WEBGPU_FEATURE_DEPENDENCIES, type ChromiumGraphicsConstraintsConfiguration } from "./chromium-graphics-constraints.js";
export { requiredChromiumRuntimeContracts } from "./chromium-runtime-contracts.js";
import { chromiumPermissionCommands, type ChromiumPermissionCommand } from "./chromium-permissions.js";
export { chromiumPermissionCommands } from "./chromium-permissions.js";
export { chromiumCanvasSeed, chromiumAudioSeed, chromiumClientRectsSeed } from "./chromium-noise-seeds.js";

export const browserCarriersModule = "Browser Carriers";
export { MANAGED_SESSION_COOKIES_RUNTIME_CONTRACT } from "./runtime-artifact.js";
export { PORTABLE_LOCAL_STORAGE_RUNTIME_CONTRACT } from "./runtime-artifact.js";
export { COOKIE_ENCODING_RUNTIME_CONTRACT } from "./runtime-artifact.js";

export type CarrierExecutionStatus = "prepared" | "applied" | "skipped" | "failed" | "unsupported" | "diagnostic-only";
export type RuntimeScriptContext =
  | "page"
  | "iframe"
  | "worker"
  | "shared-worker"
  | "service-worker"
  | "worklet"
  | "capability-only";
export type RuntimeScriptCoverageStatus = "supported" | "evidence-required" | "unsupported";
export type ChromiumPatchVerificationKind = "local-unit" | "patch-apply" | "chromium-build" | "runtime-evidence";
export type ChromiumPatchVerificationStatus = "passed" | "failed" | "unverified";

export interface ChromiumPatchsetTarget {
  readonly browserFamily: "chromium";
  readonly majorVersion: number;
  readonly patchsetPath: string;
}

export interface ChromiumPatchVerificationCommand {
  readonly kind: ChromiumPatchVerificationKind;
  readonly command: string;
  readonly required: boolean;
  readonly status: ChromiumPatchVerificationStatus;
  readonly unverifiedReason?: string;
}

export interface ChromiumPatchUnverifiedFact {
  readonly id: string;
  readonly fact: string;
  readonly reason: string;
}

export interface ChromiumPatchCarrierRecord {
  readonly id: string;
  readonly capability: string;
  readonly inputOwner: "Fingerprint Core" | "Browser Storage" | "Proxy Core" | "Runtime Settings";
  readonly bridgeGroup: string;
  readonly sourceImplementationLevel?: "runtime" | "chromium-source" | "runtime-and-chromium-source";
  readonly patchFiles?: readonly string[];
  readonly runtimeAdapterImpact: string;
  readonly diagnosticsEvidence: readonly string[];
  readonly reopenCondition: string;
  readonly target: ChromiumPatchsetTarget;
  readonly verification: readonly ChromiumPatchVerificationCommand[];
  readonly unverifiedFacts: readonly ChromiumPatchUnverifiedFact[];
}

export interface ChromiumPatchsetGovernance {
  readonly module: "Browser Carriers";
  readonly carrierKind: "patch";
  readonly versionScopedPathPattern: "browser/chromium/patchsets/chromium-{chromiumMajor}/";
  readonly records: readonly ChromiumPatchCarrierRecord[];
}

export interface RuntimeScriptSurface {
  readonly bridgeGroup: string;
  readonly observable: string;
  readonly contexts: readonly RuntimeScriptContext[];
  readonly coverageStatus: RuntimeScriptCoverageStatus;
  readonly evidenceGate: string;
  readonly requirementIds: readonly string[];
}

export interface RuntimeScriptManifest {
  readonly id: "fingerprint-runtime-script";
  readonly supportedCarrierKinds: readonly CarrierRequirementKind[];
  readonly surfaces: readonly RuntimeScriptSurface[];
  readonly outputPolicy: {
    readonly browserObservableOnly: true;
    readonly secretsAllowed: false;
    readonly productSchemaAllowed: false;
  };
}

export interface RuntimeScriptPayload {
  readonly requirementId: string;
  readonly bridgeGroup: string;
  readonly observable: string;
  readonly expectedValue: unknown;
  readonly contexts: readonly RuntimeScriptContext[];
  readonly coverageStatus: RuntimeScriptCoverageStatus;
  readonly evidenceGate: string;
}

export interface CarrierExecutionContext {
  readonly planId: string;
  readonly profileId: string;
  readonly target: "chromium";
  readonly runtimeSessionId?: string;
  readonly runtime?: BrowserCarrierRuntimePort;
}

export interface BrowserCarrierRuntimePort {
  readonly setPermission: (command: ChromiumPermissionCommand) => Promise<void>;
}

export interface CarrierExecutionResult {
  readonly requirementId: string;
  readonly kind: CarrierRequirementKind;
  readonly status: CarrierExecutionStatus;
  readonly bridgeGroup: string;
  readonly owner: string;
  readonly sourcePath: string;
  readonly diagnostic: CarrierDiagnosticPayload;
  readonly error?: string;
}

export interface CarrierDiagnosticPayload {
  readonly observable: string;
  readonly evidenceSource: string;
  readonly expectedValue: unknown;
  readonly actualValue?: unknown;
}

export interface CarrierExecutor {
  readonly kind: CarrierRequirementKind;
  readonly execute: (
    requirement: CarrierRequirement,
    context: CarrierExecutionContext
  ) => Promise<CarrierExecutionResult>;
}

export type CarrierExecutorRegistry = ReadonlyMap<CarrierRequirementKind, CarrierExecutor>;

export class CarrierExecutionError extends Error {
  constructor(
    message: string,
    readonly result: CarrierExecutionResult
  ) {
    super(message);
    this.name = "CarrierExecutionError";
  }
}

export function createCarrierExecutorRegistry(executors: readonly CarrierExecutor[]): CarrierExecutorRegistry {
  return new Map(executors.map((executor) => [executor.kind, executor]));
}

export function createDefaultCarrierExecutorRegistry(): CarrierExecutorRegistry {
  return createCarrierExecutorRegistry([
    createNativeConfigurationCarrierExecutor(),
    createRuntimeScriptCarrierExecutor("hook"),
    createRuntimeScriptCarrierExecutor("inject"),
    createPermissionCarrierExecutor(),
    createBaselineCarrierExecutor("args", "prepared", "Args requirements are prepared for Runtime Adapter during Chromium launch."),
    createBaselineCarrierExecutor("proxy", "prepared", "Proxy configuration is prepared for Runtime Adapter; endpoint evidence remains required."),
    createBaselineCarrierExecutor("config-only", "skipped", "Config-only requirement does not require a browser carrier action."),
    createBaselineCarrierExecutor("diagnostic-only", "diagnostic-only", "Diagnostic-only requirement collects evidence without spoofing or enforcement.")
  ]);
}

export function createPermissionCarrierExecutor(): CarrierExecutor {
  return {
    kind: "cdp",
    async execute(requirement, context) {
      if (requirement.kind !== "cdp" || requirement.id !== "capabilities.permissions") {
        return createCarrierResult(requirement, "unsupported", { error: "CDP requirement is unsupported." });
      }
      try {
        const commands = chromiumPermissionCommands(requirement.expectedValue);
        if (commands.length && !context.runtime) {
          return createCarrierResult(requirement, "unsupported", { error: "CDP carrier requires Runtime Adapter CDP command integration." });
        }
        for (const command of commands) await context.runtime!.setPermission(command);
        return createCarrierResult(requirement, commands.length ? "applied" : "skipped", {
          actualValue: { implementation: "native-permission-overrides", commandCount: commands.length,
            nativeDefaultsRetained: commands.length === 0 }
        });
      } catch {
        return createCarrierResult(requirement, "failed", { error: "Native permission configuration failed." });
      }
    }
  };
}

export function createBaselineCarrierExecutor(
  kind: CarrierRequirementKind,
  status: CarrierExecutionStatus,
  disposition: string
): CarrierExecutor {
  return {
    kind,
    async execute(requirement, context) {
      if (requirement.kind !== kind) {
        return createCarrierResult(requirement, "skipped", {
          actualValue: baselineCarrierActualValue(kind, context, "mismatched requirement kind"),
          error: `${kind} carrier skipped ${requirement.kind} requirement.`
        });
      }

      return createCarrierResult(requirement, status, {
        actualValue: baselineCarrierActualValue(kind, context, disposition),
        error: status === "failed" || status === "unsupported" ? disposition : undefined
      });
    }
  };
}

export function createNativeConfigurationCarrierExecutor(): CarrierExecutor {
  const nativeRequirements = new Set([
    "mobile.android",
    "graphics.constraints",
    "privacy.doNotTrack",
    "identity.clientHintsMetadata",
    "identity.clientHintsPlatform",
    "locale.primary",
    "locale.timezone",
    "fontText.expectedFamilies",
    "fontText.clientRects",
    "display.screen",
    "network.webRtc",
    "network.portGuard",
    "graphics.webgpu",
    "graphics.audioNoise",
    "media.speechVoices",
    "media.deviceLabels",
    "media.voiceNames",
    "media.highSignalApis",
    "media.plugins",
    "media.pdfViewer",
    "media.mediaDevices"
  ]);
  const fallback = createBaselineCarrierExecutor("patch", "unsupported", "Patch carrier requires a version-scoped Chromium patchset artifact.");
  return {
    kind: "patch",
    async execute(requirement, context) {
      if (requirement.kind !== "patch" || !nativeRequirements.has(requirement.id)) return fallback.execute(requirement, context);
      return createCarrierResult(requirement, "prepared", {
        actualValue: { implementation: "chromium-source", configuration: "native-runtime-config", requirementId: requirement.id }
      });
    }
  };
}

export function buildFingerprintRuntimeScriptManifest(): RuntimeScriptManifest {
  return {
    id: "fingerprint-runtime-script",
    supportedCarrierKinds: ["hook", "inject"],
    surfaces: [
      runtimeSurface("Identity Bridge", "navigator.userAgent", ["page", "iframe", "worker", "shared-worker"], "evidence-required", ["identity.userAgent"]),
      runtimeSurface("Identity Bridge", "navigator.userAgentData", ["page", "iframe", "worker", "shared-worker"], "evidence-required", ["identity.clientHintsPlatform"]),
      runtimeSurface("Identity Bridge", "navigator.platform", ["page", "iframe", "worker", "shared-worker"], "evidence-required", ["identity.platform"]),
      runtimeSurface("Locale/Time Bridge", "navigator.languages", ["page", "iframe", "worker", "shared-worker"], "evidence-required", ["locale.languages"]),
      runtimeSurface("Locale/Time Bridge", "Intl.DateTimeFormat", ["page", "iframe", "worker", "shared-worker"], "evidence-required", ["locale.timezone"]),
      runtimeSurface("Config Bridge", "screen", ["page", "iframe"], "supported", ["display.viewport"]),
      runtimeSurface("Capability Bridge", "navigator.hardwareConcurrency", ["page", "iframe", "worker", "shared-worker"], "evidence-required", ["hardware.concurrency"]),
      runtimeSurface("Capability Bridge", "navigator.deviceMemory", ["page", "iframe", "worker", "shared-worker"], "evidence-required", ["hardware.deviceMemory"]),
      runtimeSurface("Graphics Bridge", "WebGL vendor and renderer", ["page", "iframe", "worker"], "evidence-required", ["graphics.webgl"]),
      runtimeSurface("Graphics Bridge", "canvas readback and encoding hash", ["page", "iframe", "worker"], "evidence-required", ["graphics.canvasNoise"]),
      runtimeSurface("Graphics Bridge", "OfflineAudioContext hash", ["page", "iframe"], "evidence-required", ["graphics.audioNoise"]),
      runtimeSurface("Graphics Bridge", "WebGPU API presence and adapter availability", ["page", "iframe", "worker"], "unsupported", ["graphics.webgpu"]),
      runtimeSurface("Font/Text Bridge", "Element DOMRect and Range DOMRect", ["page", "iframe"], "unsupported", ["fontText.clientRects"]),
      runtimeSurface("Capability Bridge", "navigator.plugins", ["page", "iframe"], "supported", ["media.plugins"]),
      runtimeSurface("Capability Bridge", "PDF viewer exposure", ["page", "iframe", "capability-only"], "evidence-required", ["media.pdfViewer"]),
      runtimeSurface("Capability Bridge", "navigator.mediaDevices.enumerateDevices", ["page", "iframe"], "evidence-required", ["media.mediaDevices"]),
      runtimeSurface("Capability Bridge", "speechSynthesis.getVoices", ["page", "iframe"], "evidence-required", ["media.speechVoices"]),
      runtimeSurface("Capability Bridge", "high-signal API presence", ["page", "iframe", "worker", "capability-only"], "evidence-required", ["media.highSignalApis"]),
      runtimeSurface("Capability Bridge", "permissions API state", ["page", "iframe", "capability-only"], "unsupported", ["capabilities.permissions"]),
      runtimeSurface("Network Identity Bridge", "localhost port probe behavior", ["page", "iframe"], "unsupported", ["network.portGuard"]),
      runtimeSurface("Context Propagation Bridge", "runtimePropagation", ["worker", "shared-worker", "service-worker", "worklet"], "evidence-required", ["context.propagation"])
    ],
    outputPolicy: {
      browserObservableOnly: true,
      secretsAllowed: false,
      productSchemaAllowed: false
    }
  };
}

export function createRuntimeScriptPayload(requirement: CarrierRequirement): RuntimeScriptPayload {
  const surface = findRuntimeSurface(requirement);

  return {
    requirementId: requirement.id,
    bridgeGroup: requirement.bridgeGroup,
    observable: requirement.diagnostic.observable,
    expectedValue: sanitizeRuntimeScriptValue(requirement.expectedValue),
    contexts: surface?.contexts ?? ["page"],
    coverageStatus: surface?.coverageStatus ?? "unsupported",
    evidenceGate: surface?.evidenceGate ?? "Runtime script carrier has no declared surface for this requirement."
  };
}

export function createRuntimeScriptCarrierExecutor(kind: "hook" | "inject"): CarrierExecutor {
  return {
    kind,
    async execute(requirement) {
      if (requirement.kind !== kind) {
        return createCarrierResult(requirement, "skipped", {
          error: `Runtime script ${kind} carrier skipped ${requirement.kind} requirement.`
        });
      }

      const manifest = buildFingerprintRuntimeScriptManifest();
      const surface = findRuntimeSurface(requirement, manifest);

      if (!surface) {
        return createCarrierResult(requirement, "unsupported", {
          error: `Runtime script carrier has no surface for ${requirement.bridgeGroup}:${requirement.diagnostic.observable}.`
        });
      }

      return createCarrierResult(requirement, surface.coverageStatus === "unsupported" ? "unsupported" : "prepared", {
        actualValue: {
          carrier: kind,
          manifestId: manifest.id,
          payload: createRuntimeScriptPayload(requirement),
          evidenceGate: surface.evidenceGate,
          coverageStatus: surface.coverageStatus
        }
      });
    }
  };
}

export function buildChromiumPatchsetGovernance(
  records: readonly ChromiumPatchCarrierRecord[] = []
): ChromiumPatchsetGovernance {
  return {
    module: "Browser Carriers",
    carrierKind: "patch",
    versionScopedPathPattern: "browser/chromium/patchsets/chromium-{chromiumMajor}/",
    records
  };
}

export function validateChromiumPatchCarrierRecord(record: ChromiumPatchCarrierRecord): readonly string[] {
  const issues = [
    requiredText("id", record.id),
    requiredText("capability", record.capability),
    ["Fingerprint Core", "Browser Storage", "Proxy Core", "Runtime Settings"].includes(record.inputOwner)
      ? undefined
      : "inputOwner must be Fingerprint Core, Browser Storage, Proxy Core or Runtime Settings",
    requiredText("bridgeGroup", record.bridgeGroup),
    requiredText("runtimeAdapterImpact", record.runtimeAdapterImpact),
    record.diagnosticsEvidence.length > 0 ? undefined : "diagnosticsEvidence is required",
    requiredText("reopenCondition", record.reopenCondition),
    record.target.browserFamily === "chromium" ? undefined : "target.browserFamily must be chromium",
    Number.isInteger(record.target.majorVersion) && record.target.majorVersion > 0
      ? undefined
      : "target.majorVersion must be a positive integer",
    record.target.patchsetPath.includes(String(record.target.majorVersion))
      ? undefined
      : "target.patchsetPath must include the Chromium major version",
    record.verification.some((item) => item.kind === "local-unit")
      ? undefined
      : "local unit verification command is required",
    record.verification.some((item) => item.kind === "patch-apply")
      ? undefined
      : "patch apply verification command is required",
    record.verification.some((item) => item.kind === "chromium-build")
      ? undefined
      : "Chromium build verification command is required",
    record.verification.some((item) => item.kind === "runtime-evidence")
      ? undefined
      : "runtime evidence verification command is required"
  ].filter((issue): issue is string => issue !== undefined);

  return issues;
}

export async function executeCarrierRequirement(
  registry: CarrierExecutorRegistry,
  requirement: CarrierRequirement,
  context: CarrierExecutionContext
): Promise<CarrierExecutionResult> {
  const executor = registry.get(requirement.kind);

  if (!executor) {
    return createCarrierResult(requirement, "unsupported", {
      error: `No carrier executor registered for ${requirement.kind}.`
    });
  }

  return executor.execute(requirement, context);
}

export async function executeCarrierRequirements(
  registry: CarrierExecutorRegistry,
  requirements: readonly CarrierRequirement[],
  context: CarrierExecutionContext
): Promise<readonly CarrierExecutionResult[]> {
  const results: CarrierExecutionResult[] = [];

  for (const requirement of requirements) {
    results.push(await executeCarrierRequirement(registry, requirement, context));
  }

  return results;
}

export function createCarrierResult(
  requirement: CarrierRequirement,
  status: CarrierExecutionStatus,
  options: { readonly actualValue?: unknown; readonly error?: string } = {}
): CarrierExecutionResult {
  return {
    requirementId: requirement.id,
    kind: requirement.kind,
    status,
    bridgeGroup: requirement.bridgeGroup,
    owner: requirement.owner,
    sourcePath: requirement.sourcePath,
    diagnostic: {
      observable: requirement.diagnostic.observable,
      evidenceSource: requirement.diagnostic.evidenceSource,
      expectedValue: sanitizeCarrierValue(requirement.expectedValue),
      actualValue: options.actualValue === undefined ? undefined : sanitizeCarrierValue(options.actualValue)
    },
    error: options.error
  };
}

function baselineCarrierActualValue(
  carrier: CarrierRequirementKind,
  context: CarrierExecutionContext,
  disposition: string
): Record<string, unknown> {
  return {
    carrier,
    planId: context.planId,
    profileId: context.profileId,
    target: context.target,
    runtimeSessionId: context.runtimeSessionId,
    disposition
  };
}

function runtimeSurface(
  bridgeGroup: string,
  observable: string,
  contexts: readonly RuntimeScriptContext[],
  coverageStatus: RuntimeScriptCoverageStatus,
  requirementIds: readonly string[] = []
): RuntimeScriptSurface {
  return {
    bridgeGroup,
    observable,
    contexts,
    coverageStatus,
    requirementIds,
    evidenceGate:
      coverageStatus === "supported"
        ? "Carrier result must be paired with browser observation."
        : coverageStatus === "evidence-required"
          ? "Carrier result is not sufficient until this context has browser evidence."
          : "Runtime script carrier does not claim this surface yet."
  };
}

function findRuntimeSurface(
  requirement: CarrierRequirement,
  manifest = buildFingerprintRuntimeScriptManifest()
): RuntimeScriptSurface | undefined {
  return manifest.surfaces.find(
    (surface) =>
      surface.bridgeGroup === requirement.bridgeGroup &&
      (surface.requirementIds.includes(requirement.id) ||
        surface.observable === requirement.diagnostic.observable ||
        requirement.diagnostic.observable.startsWith(surface.observable))
  );
}

function sanitizeRuntimeScriptValue(value: unknown): unknown {
  return sanitizeCarrierValue(value);
}

function sanitizeCarrierValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sanitizeCarrierValue);
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  const sanitized: Record<string, unknown> = {};

  for (const [key, nestedValue] of Object.entries(value as Record<string, unknown>)) {
    sanitized[key] = isSensitiveRuntimeScriptKey(key) ? "[REDACTED]" : sanitizeCarrierValue(nestedValue);
  }

  return sanitized;
}

function isSensitiveRuntimeScriptKey(key: string): boolean {
  const lower = key.toLowerCase();
  return lower.includes("password") || lower.includes("token") || lower.includes("secret") || lower.includes("cookie");
}

function requiredText(path: string, value: string): string | undefined {
  return value.trim() ? undefined : `${path} is required`;
}
