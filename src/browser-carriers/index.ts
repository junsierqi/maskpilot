import type { CarrierRequirement, CarrierRequirementKind } from "../browser-bridge/index.js";

export const browserCarriersModule = "Browser Carriers";

export type CarrierExecutionStatus = "applied" | "skipped" | "failed" | "unsupported";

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
