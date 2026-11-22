import { randomUUID } from "node:crypto";
import { createOperationalAudit, parseOperationalAudit, serializeOperationalAudit, operationalAuditProjection, operationalLaunchLogProjection, type OperationalAuditRecord } from "../../diagnostics-center/index.js";
import { parseProfileTransferAudit, serializeProfileTransferAudit, profileTransferAuditProjection, type ProfileTransferAudit } from "../../diagnostics-center/index.js";
import { browserControlAuditProjection } from "../../diagnostics-center/browser-control-audit.js";
import type { ProfileOperationRecord } from "../../profile-core/index.js";
import type { ProxyOperationRecord } from "../../proxy-core/index.js";
import type { PersistenceRepository } from "../../persistence/index.js";
import { AutomationRouteUnavailableError } from "../model.js";
import { persistenceRecord } from "./records.js";

/** One acknowledged fact, one canonical write; log and audit views read the same dataset. */
export function createOperationalEvidence(repository: PersistenceRepository<Record<string, unknown>>) {
  async function save(event: OperationalAuditRecord | ProfileTransferAudit, intent: boolean) {
    try { await repository.put(persistenceRecord("auditEvents", event.id, event.kind === "profile-transfer" ? serializeProfileTransferAudit(event) : serializeOperationalAudit(event), event.occurredAt, event.occurredAt), { ifAbsent: true }); }
    catch { throw new AutomationRouteUnavailableError(intent
      ? "Operation was not started because evidence storage is unavailable. Refresh before retrying."
      : "Operation may have completed but its evidence could not be saved. Refresh and inspect actual state before retrying.", { reason: "operation-evidence-unavailable", outcome: intent ? "not-started" : "uncertain" }); }
  }
  async function read(profileId?: string) {
    try {
      // Validate the complete dataset before filtering so corruption cannot become an empty success.
      const records = await repository.list();
      const entries = records.records.map(record => {
        if (record.version !== 1 || record.id !== record.data.id) throw new Error("Invalid evidence envelope.");
        if (record.data.kind === "browser-control") return { browser: browserControlAuditProjection(record.data) };
        if (record.data.kind === "profile-transfer") return { transfer: profileTransferAuditProjection(record.data) };
        return { operation: parseOperationalAudit(record.data) };
      });
      return entries.filter(entry => profileId === undefined || (entry.operation?.profileId ?? entry.browser?.profileId ?? entry.transfer?.profileId) === profileId);
    } catch { throw new AutomationRouteUnavailableError("Operational evidence storage is unavailable, corrupt or unsupported."); }
  }
  return {
    async recordTransfer(event: Omit<ProfileTransferAudit, "schemaVersion" | "kind">, intent = false) {
      await save(parseProfileTransferAudit({ ...event, schemaVersion: 1, kind: "profile-transfer", occurredAt: event.occurredAt.toISOString() }), intent);
    },
    async recordProfile(operation: ProfileOperationRecord) {
      await save(createOperationalAudit({ id: `profile-operation-${randomUUID()}`, kind: "profile-operation", profileId: operation.profileId,
        action: operation.kind, status: operation.status, occurredAt: operation.createdAt, errorCode: operation.errorCode, context: operation.context }), ["starting", "stopping"].includes(operation.status));
    },
    async recordProxy(operation: ProxyOperationRecord) {
      await save(createOperationalAudit({ id: `proxy-operation-${randomUUID()}`, kind: "proxy-operation", profileId: operation.profileId,
        proxyId: operation.proxyId, action: operation.action, status: operation.status, occurredAt: operation.occurredAt }), false);
    },
    async auditEvents(profileId?: string) {
      return (await read(profileId)).map(entry => entry.operation ? operationalAuditProjection(entry.operation) : (entry.browser ?? entry.transfer)!);
    },
    async launchLogs(profileId?: string) {
      return (await read(profileId)).flatMap(entry => {
        const projection = entry.operation && operationalLaunchLogProjection(entry.operation);
        return projection ? [projection] : [];
      });
    }
  };
}
