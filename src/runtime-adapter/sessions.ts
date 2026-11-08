import { RUNTIME_ADAPTER_SCHEMA_VERSION, type RuntimeCdpAttachment, type RuntimeEvent, type RuntimeEventKind, type RuntimeFailure, type RuntimeLaunchRequest, type RuntimeSession, type RuntimeSessionId, type RuntimeSessionRepository } from "./model.js";

export function createInMemoryRuntimeSessionRepository(): RuntimeSessionRepository {
  const sessions = new Map<RuntimeSessionId, RuntimeSession>();

  return {
    async save(session) {
      sessions.set(session.id, session);
    },
    async read(sessionId) {
      return sessions.get(sessionId);
    },
    async listByProfile(profileId) {
      return Array.from(sessions.values()).filter((session) => session.profileId === profileId);
    }
  };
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
    downloadDirectory: input.request.downloadDirectory,
    startedAt: input.request.requestedAt,
    updatedAt: input.request.requestedAt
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
  const redactedData = data ? redactRecord(data) : undefined;

  return {
    id: `${session.id}:${kind}:${now.toISOString()}`,
    sessionId: session.id,
    profileId: session.profileId,
    planId: session.planId,
    kind,
    createdAt: now,
    severity,
    message,
    data: redactedData?.data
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

export function redactRecord(data: Record<string, unknown>): { readonly data: Record<string, unknown>; readonly redactedFields: readonly string[] } {
  const redactedFields: string[] = [];
  const redacted = redactValue(data, [], redactedFields) as Record<string, unknown>;

  return {
    data: redacted,
    redactedFields
  };
}

export function redactValue(value: unknown, path: readonly string[], redactedFields: string[]): unknown {
  if (Array.isArray(value)) {
    return value.map((item, index) => redactValue(item, [...path, String(index)], redactedFields));
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, entry]) => {
    const nextPath = [...path, key];
    if (isSensitiveRuntimeField(key)) {
      redactedFields.push(nextPath.join("."));
      return [key, "[REDACTED]"];
    }

    return [key, redactValue(entry, nextPath, redactedFields)];
  }));
}

export function isSensitiveRuntimeField(field: string): boolean {
  return /password|credential|token|cookie|secret|typedText|rawCdpPayload|userDataDir|cdpEndpoint|value/iu.test(field);
}
