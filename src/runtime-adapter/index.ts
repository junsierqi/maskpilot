import type { ExecutionPlan } from "../browser-bridge/index.js";
import {
  executeCarrierRequirements,
  type CarrierExecutionContext,
  type CarrierExecutionResult,
  type CarrierExecutorRegistry
} from "../browser-carriers/index.js";

export const runtimeAdapterModule = "Runtime Adapter";
export const RUNTIME_ADAPTER_SCHEMA_VERSION = 1 as const;

export type RuntimeSessionId = string;
export type RuntimeSessionStatus = "starting" | "running" | "stopping" | "stopped" | "failed" | "crashed" | "timeout";
export type RuntimeStopReason = "normal-stop" | "failed-start" | "crash" | "timeout";
export type RuntimeAdapterKind = "chromium" | "playwright" | "puppeteer" | "desktop";
export type RuntimeEventKind = "launch-started" | "launch-failed" | "launch-ready" | "carrier-results" | "stopped" | "crashed" | "timeout";

export interface RuntimeLaunchRequest {
  readonly sessionId: RuntimeSessionId;
  readonly plan: ExecutionPlan;
  readonly adapterKind: RuntimeAdapterKind;
  readonly executablePath?: string;
  readonly cdpPort?: number;
  readonly requestedAt: Date;
}

export interface RuntimeSession {
  readonly id: RuntimeSessionId;
  readonly schemaVersion: typeof RUNTIME_ADAPTER_SCHEMA_VERSION;
  readonly profileId: string;
  readonly planId: string;
  readonly adapterKind: RuntimeAdapterKind;
  readonly targetBrowser: ExecutionPlan["target"];
  readonly status: RuntimeSessionStatus;
  readonly processId?: number;
  readonly cdpEndpoint?: string;
  readonly cdpPort?: number;
  readonly startedAt: Date;
  readonly updatedAt: Date;
  readonly endedAt?: Date;
  readonly failure?: RuntimeFailure;
}

export interface RuntimeFailure {
  readonly reason: RuntimeStopReason;
  readonly message: string;
  readonly code?: string;
}

export interface RuntimeLaunchResult {
  readonly session: RuntimeSession;
  readonly carrierResults: readonly CarrierExecutionResult[];
  readonly events: readonly RuntimeEvent[];
}

export interface RuntimeEvent {
  readonly id: string;
  readonly sessionId: RuntimeSessionId;
  readonly profileId: string;
  readonly planId: string;
  readonly kind: RuntimeEventKind;
  readonly createdAt: Date;
  readonly severity: "info" | "warning" | "error";
  readonly message: string;
  readonly data?: Record<string, unknown>;
}

export interface RuntimeCdpAttachment {
  readonly sessionId: RuntimeSessionId;
  readonly cdpEndpoint: string;
  readonly attachedAt: Date;
  readonly status: "attached" | "failed";
  readonly message?: string;
}

export interface RuntimeAdapter {
  readonly kind: RuntimeAdapterKind;
  readonly launch: (request: RuntimeLaunchRequest) => Promise<RuntimeSession>;
  readonly shutdown: (sessionId: RuntimeSessionId, requestedAt: Date) => Promise<RuntimeSession>;
  readonly status: (sessionId: RuntimeSessionId) => Promise<RuntimeSession | undefined>;
  readonly attachCdp: (session: RuntimeSession, requestedAt: Date) => Promise<RuntimeCdpAttachment>;
}

export function createRuntimeSession(input: {
  readonly request: RuntimeLaunchRequest;
  readonly processId?: number;
  readonly cdpEndpoint?: string;
}): RuntimeSession {
  return {
    id: input.request.sessionId,
    schemaVersion: RUNTIME_ADAPTER_SCHEMA_VERSION,
    profileId: input.request.plan.profileId,
    planId: input.request.plan.id,
    adapterKind: input.request.adapterKind,
    targetBrowser: input.request.plan.target,
    status: "starting",
    processId: input.processId,
    cdpEndpoint: input.cdpEndpoint,
    cdpPort: input.request.cdpPort,
    startedAt: input.request.requestedAt,
    updatedAt: input.request.requestedAt
  };
}

export async function applyExecutionPlanWithCarriers(input: {
  readonly session: RuntimeSession;
  readonly plan: ExecutionPlan;
  readonly registry: CarrierExecutorRegistry;
}): Promise<RuntimeLaunchResult> {
  const context: CarrierExecutionContext = {
    planId: input.plan.id,
    profileId: input.plan.profileId,
    target: input.plan.target,
    runtimeSessionId: input.session.id
  };
  const carrierResults = await executeCarrierRequirements(input.registry, input.plan.requirements, context);
  const failed = carrierResults.filter((result) => result.status === "failed");
  const session = failed.length > 0
    ? failRuntimeSession(input.session, {
        reason: "failed-start",
        message: "One or more carrier requirements failed.",
        code: "MP_RUNTIME_CARRIER_FAILED"
      })
    : markRuntimeSessionRunning(input.session);

  return {
    session,
    carrierResults,
    events: [
      runtimeEvent(session, "carrier-results", failed.length > 0 ? "error" : "info", "Browser Carriers returned execution results.", {
        applied: carrierResults.filter((result) => result.status === "applied").length,
        failed: failed.length,
        skipped: carrierResults.filter((result) => result.status === "skipped").length,
        unsupported: carrierResults.filter((result) => result.status === "unsupported").length
      })
    ]
  };
}

export function markRuntimeSessionRunning(session: RuntimeSession, now = new Date()): RuntimeSession {
  return {
    ...session,
    status: "running",
    updatedAt: now
  };
}

export function stopRuntimeSession(session: RuntimeSession, now = new Date()): RuntimeSession {
  return {
    ...session,
    status: "stopped",
    updatedAt: now,
    endedAt: now,
    failure: undefined
  };
}

export function failRuntimeSession(session: RuntimeSession, failure: RuntimeFailure, now = new Date()): RuntimeSession {
  return {
    ...session,
    status: failure.reason === "timeout" ? "timeout" : failure.reason === "crash" ? "crashed" : "failed",
    updatedAt: now,
    endedAt: now,
    failure
  };
}

export function runtimeEvent(
  session: RuntimeSession,
  kind: RuntimeEventKind,
  severity: RuntimeEvent["severity"],
  message: string,
  data?: Record<string, unknown>,
  now = new Date()
): RuntimeEvent {
  return {
    id: `${session.id}:${kind}:${now.toISOString()}`,
    sessionId: session.id,
    profileId: session.profileId,
    planId: session.planId,
    kind,
    createdAt: now,
    severity,
    message,
    data
  };
}

export function attachRuntimeCdp(session: RuntimeSession, requestedAt = new Date()): RuntimeCdpAttachment {
  if (!session.cdpEndpoint) {
    return {
      sessionId: session.id,
      cdpEndpoint: "",
      attachedAt: requestedAt,
      status: "failed",
      message: "Runtime session has no CDP endpoint."
    };
  }

  return {
    sessionId: session.id,
    cdpEndpoint: session.cdpEndpoint,
    attachedAt: requestedAt,
    status: "attached"
  };
}
