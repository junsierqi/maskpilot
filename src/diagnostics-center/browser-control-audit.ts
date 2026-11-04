import { createAuditEvent, type AuditEventRecord, type AuditRisk } from "./index.js";

export interface BrowserControlExecutionEvidence {
  readonly sessionId: string;
  readonly launchPlanId: string;
  readonly actionPlanId: string;
  readonly carrier: "cdp";
  readonly carrierStatus: "applied" | "failed";
}

export function parseBrowserControlExecutionEvidence(input: unknown): BrowserControlExecutionEvidence {
  if (!input || typeof input !== "object") throw new Error("Browser control execution evidence is invalid.");
  const data = input as Record<string, unknown>;
  if (["sessionId", "launchPlanId", "actionPlanId"].some(key => typeof data[key] !== "string" || !data[key]) ||
      data.carrier !== "cdp" || !["applied", "failed"].includes(String(data.carrierStatus))) {
    throw new Error("Browser control execution evidence is invalid.");
  }
  return { sessionId: data.sessionId as string, launchPlanId: data.launchPlanId as string, actionPlanId: data.actionPlanId as string,
    carrier: "cdp", carrierStatus: data.carrierStatus as "applied" | "failed" };
}

export interface BrowserControlAuditRecord extends AuditEventRecord {
  readonly profileId: string;
  readonly status: "started" | "completed" | "failed";
  readonly requestId?: string;
  readonly updatedAt: Date;
  readonly execution?: BrowserControlExecutionEvidence;
}

export function createBrowserControlAudit(input: {
  readonly id: string;
  readonly profileId: string;
  readonly action: string;
  readonly risk: AuditRisk;
  readonly status: BrowserControlAuditRecord["status"];
  readonly requestId?: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly execution?: BrowserControlExecutionEvidence;
}): BrowserControlAuditRecord {
  if (input.status === "completed" && input.execution?.carrierStatus !== "applied") throw new Error("Completed browser control requires applied execution evidence.");
  return {
    ...createAuditEvent({
      id: input.id, actor: "local-user", category: "browser-control", action: input.action, risk: input.risk,
      resources: [{ module: "Profile Core", resourceType: "Profile", resourceId: input.profileId }],
      payload: { status: input.status, requestId: input.requestId }, createdAt: input.createdAt
    }),
    profileId: input.profileId, status: input.status, requestId: input.requestId, updatedAt: input.updatedAt, execution: input.execution
  };
}

export function serializeBrowserControlAudit(event: BrowserControlAuditRecord): Record<string, unknown> {
  return { ...event, schemaVersion: 1, kind: "browser-control", createdAt: event.createdAt.toISOString(), updatedAt: event.updatedAt.toISOString() };
}

export function browserControlAuditProjection(data: Record<string, unknown>): Record<string, unknown> {
  const createdAt = new Date(String(data.createdAt)), updatedAt = new Date(String(data.updatedAt));
  if (data.schemaVersion !== 1 || data.kind !== "browser-control" || typeof data.id !== "string" ||
      typeof data.profileId !== "string" || typeof data.action !== "string" || !/^browserControl\.[a-zA-Z]{1,32}$/u.test(data.action) ||
      !["started", "completed", "failed"].includes(String(data.status)) || !["low", "medium", "high"].includes(String(data.risk)) ||
      !Number.isFinite(createdAt.getTime()) || !Number.isFinite(updatedAt.getTime()) ||
      (data.requestId !== undefined && typeof data.requestId !== "string")) {
    throw new Error("Stored Browser Control audit data is corrupt or unsupported.");
  }
  const execution = data.execution === undefined ? undefined : parseBrowserControlExecutionEvidence(data.execution);
  if (data.status === "completed" && execution?.carrierStatus !== "applied") throw new Error("Stored completed browser control lacks execution evidence.");
  // Project allowlisted metadata only, even if stored payload content is altered.
  return { id: data.id, profileId: data.profileId, actor: "local-user", category: "browser-control", action: data.action,
    scope: `profile:${data.profileId}`, status: data.status, requestId: data.requestId,
    detail: `Browser control ${data.status}.`, updatedAt: updatedAt.toISOString(), execution };
}
