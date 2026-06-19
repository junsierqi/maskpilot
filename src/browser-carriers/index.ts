import type { CarrierRequirement, CarrierRequirementKind } from "../browser-bridge/index.js";

export const browserCarriersModule = "Browser Carriers";

export type CarrierExecutionStatus = "applied" | "skipped" | "failed" | "unsupported";
export type RuntimeScriptContext =
  | "page"
  | "iframe"
  | "worker"
  | "shared-worker"
  | "service-worker"
  | "worklet";
export type RuntimeScriptCoverageStatus = "supported" | "evidence-required" | "unsupported";

export interface RuntimeScriptSurface {
  readonly bridgeGroup: string;
  readonly observable: string;
  readonly contexts: readonly RuntimeScriptContext[];
  readonly coverageStatus: RuntimeScriptCoverageStatus;
  readonly evidenceGate: string;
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
}

export interface CarrierExecutionContext {
  readonly planId: string;
  readonly profileId: string;
  readonly target: "chromium";
  readonly runtimeSessionId?: string;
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

export function buildFingerprintRuntimeScriptManifest(): RuntimeScriptManifest {
  return {
    id: "fingerprint-runtime-script",
    supportedCarrierKinds: ["hook", "inject"],
    surfaces: [
      runtimeSurface("Identity Bridge", "navigator.userAgent", ["page", "iframe", "worker", "shared-worker"], "evidence-required"),
      runtimeSurface("Identity Bridge", "navigator.userAgentData", ["page", "iframe", "worker", "shared-worker"], "evidence-required"),
      runtimeSurface("Locale/Time Bridge", "navigator.languages", ["page", "iframe", "worker", "shared-worker"], "evidence-required"),
      runtimeSurface("Locale/Time Bridge", "Intl.DateTimeFormat", ["page", "iframe", "worker", "shared-worker"], "evidence-required"),
      runtimeSurface("Config Bridge", "screen", ["page", "iframe"], "supported"),
      runtimeSurface("Graphics Bridge", "webgl", ["page", "iframe", "worker"], "evidence-required"),
      runtimeSurface("Capability Bridge", "plugins", ["page", "iframe"], "supported"),
      runtimeSurface("Capability Bridge", "mediaDevices", ["page", "iframe"], "evidence-required"),
      runtimeSurface("Context Propagation Bridge", "runtimePropagation", ["worker", "shared-worker", "service-worker", "worklet"], "evidence-required")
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
    contexts: surface?.contexts ?? ["page"]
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

      return createCarrierResult(requirement, surface.coverageStatus === "unsupported" ? "unsupported" : "applied", {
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
      expectedValue: requirement.expectedValue,
      actualValue: options.actualValue
    },
    error: options.error
  };
}

function runtimeSurface(
  bridgeGroup: string,
  observable: string,
  contexts: readonly RuntimeScriptContext[],
  coverageStatus: RuntimeScriptCoverageStatus
): RuntimeScriptSurface {
  return {
    bridgeGroup,
    observable,
    contexts,
    coverageStatus,
    evidenceGate:
      coverageStatus === "supported"
        ? "Carrier result must be paired with browser observation."
        : "Carrier result is not sufficient until this context has browser evidence."
  };
}

function findRuntimeSurface(
  requirement: CarrierRequirement,
  manifest = buildFingerprintRuntimeScriptManifest()
): RuntimeScriptSurface | undefined {
  return manifest.surfaces.find(
    (surface) =>
      surface.bridgeGroup === requirement.bridgeGroup &&
      (surface.observable === requirement.diagnostic.observable ||
        requirement.diagnostic.observable.startsWith(surface.observable))
  );
}

function sanitizeRuntimeScriptValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sanitizeRuntimeScriptValue);
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  const sanitized: Record<string, unknown> = {};

  for (const [key, nestedValue] of Object.entries(value as Record<string, unknown>)) {
    sanitized[key] = isSensitiveRuntimeScriptKey(key) ? "[REDACTED]" : sanitizeRuntimeScriptValue(nestedValue);
  }

  return sanitized;
}

function isSensitiveRuntimeScriptKey(key: string): boolean {
  const lower = key.toLowerCase();
  return lower.includes("password") || lower.includes("token") || lower.includes("secret") || lower.includes("cookie");
}
