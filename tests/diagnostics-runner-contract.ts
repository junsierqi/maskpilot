import { createExecutionPlan, type ExecutionPlan } from "../src/browser-bridge/index.js";
import { createCarrierResult, type CarrierExecutionResult } from "../src/browser-carriers/index.js";
import {
  buildDiagnosticReport,
  buildBrowserObservationProbes,
  createRuntimeEventEvidence,
  createBrowserObservation,
  createDiagnosticsRunner,
  createInMemoryDiagnosticReportRepository,
  summarizeAcceptance,
  toDiagnosticApiProjection,
  type BrowserObservation,
  type DiagnosticEvidenceStatus,
  type DiagnosticApiProjection,
  type DiagnosticReport,
  type DiagnosticsRunner
} from "../src/diagnostics-center/index.js";
import { createFingerprint } from "../src/fingerprint-core/index.js";

const now = new Date("2026-01-01T00:00:00.000Z");
const fingerprint = createFingerprint({ id: "fingerprint-1", name: "Desktop", now });
const plan: ExecutionPlan = createExecutionPlan({
  profileId: "profile-1",
  fingerprint: {
    id: fingerprint.id,
    schemaVersion: fingerprint.schemaVersion,
    schema: fingerprint.schema
  },
  runtimeSettings: {
    id: "runtime-settings-1",
    target: "chromium",
    headless: false
  },
  requestedAt: now
});
const requirement = plan.requirements[0];

if (!requirement) {
  throw new Error("expected at least one requirement");
}

const carrierResults: readonly CarrierExecutionResult[] = [
  createCarrierResult(requirement, "applied", { actualValue: requirement.expectedValue })
];
const probes = buildBrowserObservationProbes(plan);
const observations: readonly BrowserObservation[] = [
  createBrowserObservation(probes[0], {
    actualValue: requirement.expectedValue,
    evidenceSource: "browser probe"
  })
];
const runner = createDiagnosticsRunner({
  repository: createInMemoryDiagnosticReportRepository(),
  evidenceProvider: {
    async collect() {
      return {
        carrierResults,
        observations,
        runtimeEvents: [
          createRuntimeEventEvidence({
            id: "runtime-event-1",
            runtimeSessionId: "runtime-session-1",
            profileId: plan.profileId,
            planId: plan.id,
            kind: "launch-ready",
            severity: "info",
            message: "ready",
            data: { token: "secret" },
            createdAt: now
          })
        ]
      };
    }
  }
});

runner satisfies DiagnosticsRunner;

const report = await runner.run({ plan, createdAt: now });
const projection = await runner.read(report.id);
const reports = await runner.listByProfile(plan.profileId);

report satisfies DiagnosticReport;
projection satisfies DiagnosticApiProjection | undefined;
reports satisfies readonly DiagnosticApiProjection[];

toDiagnosticApiProjection(report) satisfies DiagnosticApiProjection;

summarizeAcceptance(plan.requirements.map((item) => ({
  requirementId: item.id,
  bridgeGroup: item.bridgeGroup,
  owner: item.owner,
  sourcePath: item.sourcePath,
  expectedValue: item.expectedValue,
  observable: item.diagnostic.observable,
  evidenceSource: item.diagnostic.evidenceSource
})), [], [], []).status satisfies DiagnosticEvidenceStatus;

buildDiagnosticReport({ plan, carrierResults, createdAt: now }).acceptance.status satisfies DiagnosticEvidenceStatus;
buildDiagnosticReport({ plan, observations: [{ ...observations[0], status: "failed" }], createdAt: now }).acceptance.status satisfies DiagnosticEvidenceStatus;
buildDiagnosticReport({ plan, observations: [{ ...observations[0], status: "partial" }], createdAt: now }).acceptance.status satisfies DiagnosticEvidenceStatus;
buildDiagnosticReport({ plan, observations: [{ ...observations[0], status: "unverified" }], createdAt: now }).acceptance.status satisfies DiagnosticEvidenceStatus;
buildDiagnosticReport({ plan, observations, createdAt: now }).acceptance.status satisfies DiagnosticEvidenceStatus;
