export interface ProfileTransferAudit {
  readonly schemaVersion: 1;
  readonly kind: "profile-transfer";
  readonly id: string;
  readonly profileId: string;
  readonly action: "export" | "import" | "recovery";
  readonly status: "started" | "completed" | "failed" | "unconfirmed";
  readonly occurredAt: Date;
  readonly errorCode?: string;
  readonly fileCount?: number;
  readonly rawBytes?: number;
}

export function parseProfileTransferAudit(input: Record<string, unknown>): ProfileTransferAudit {
  const date = typeof input.occurredAt === "string" ? new Date(input.occurredAt) : new Date(NaN);
  if (Object.keys(input).some(k => !["schemaVersion", "kind", "id", "profileId", "action", "status", "occurredAt", "errorCode", "fileCount", "rawBytes"].includes(k))
      || input.schemaVersion !== 1 || input.kind !== "profile-transfer"
      || typeof input.id !== "string" || !input.id || input.id.length > 4096 || typeof input.profileId !== "string" || !input.profileId || input.profileId.length > 4096
      || !["export", "import", "recovery"].includes(String(input.action)) || !["started", "completed", "failed", "unconfirmed"].includes(String(input.status))
      || !Number.isFinite(date.getTime()) || date.toISOString() !== input.occurredAt
      || (input.errorCode !== undefined && (typeof input.errorCode !== "string" || !/^MP_[A-Z0-9_]{1,120}$/u.test(input.errorCode)))
      || (input.fileCount !== undefined && (!Number.isSafeInteger(input.fileCount) || Number(input.fileCount) < 0 || Number(input.fileCount) > 16384))
      || (input.rawBytes !== undefined && (!Number.isSafeInteger(input.rawBytes) || Number(input.rawBytes) < 0 || Number(input.rawBytes) > 128 * 1024 * 1024))) {
    throw new Error("Profile transfer audit metadata is invalid.");
  }
  return { ...input, occurredAt: date } as unknown as ProfileTransferAudit;
}
export function serializeProfileTransferAudit(event: ProfileTransferAudit): Record<string, unknown> {
  const data = { ...event, occurredAt: event.occurredAt.toISOString() }; parseProfileTransferAudit(data); return data;
}
export function profileTransferAuditProjection(input: Record<string, unknown>): Record<string, unknown> {
  const event = parseProfileTransferAudit(input);
  return { id: event.id, profileId: event.profileId, actor: "local-user", category: "profile-transfer", action: `profile.${event.action}`,
    scope: `profile:${event.profileId}`, status: event.status, detail: `Profile transfer ${event.action}: ${event.status}.`, updatedAt: event.occurredAt.toISOString(),
    ...(event.errorCode ? { errorCode: event.errorCode } : {}) };
}
