import type { ExecutionPlan } from "../src/browser-bridge/index.js";
import {
  buildDiagnosticReport,
  completeLaunchLog,
  createAuditEvent,
  createLaunchLog,
  toDiagnosticViewModel,
  toOperationalEvidence,
  type AuditEventRecord,
  type LaunchLogRecord,
  type OperationalEvidenceRecord
} from "../src/diagnostics-center/index.js";

const now = new Date("2026-01-01T00:00:00.000Z");

const plan: ExecutionPlan = {
  id: "plan-1",
  profileId: "profile-1",
  target: "chromium",
  requirements: [],
  createdAt: now
};

const auditEvent = createAuditEvent({
  id: "audit-1",
  actor: "agent",
  category: "browser-control",
  action: "type",
  resources: [{ module: "Profile Core", resourceType: "profile", resourceId: "profile-1" }],
  risk: "high",
  payload: {
    typedText: "secret",
    nested: { token: "token-1" }
  },
  createdAt: now
});

auditEvent satisfies AuditEventRecord;

const launchLog = completeLaunchLog(
  createLaunchLog({
    id: "launch-1",
    profileId: "profile-1",
    runtimeSessionId: "runtime-1",
    planId: "plan-1",
    startedAt: now,
    process: { processId: 1234, adapterKind: "chromium", cdpPort: 9222 }
  }),
  {
    status: "failed",
    endedAt: new Date("2026-01-01T00:00:05.000Z"),
    failure: {
      reason: "failed-start",
      code: "MP_RUNTIME_FAILED",
      message: "token leaked in command context"
    }
  }
);

launchLog satisfies LaunchLogRecord;

const operationalEvidence = toOperationalEvidence([auditEvent], [launchLog]);

operationalEvidence satisfies readonly OperationalEvidenceRecord[];

const report = buildDiagnosticReport({
  plan,
  auditEvents: [auditEvent],
  launchLogs: [launchLog],
  createdAt: now
});

toDiagnosticViewModel(report);
