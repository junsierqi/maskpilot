import type { CarrierRequirement, ExecutionPlan } from "../browser-bridge/index.js";
import type { CarrierExecutionResult } from "../browser-carriers/index.js";

export const diagnosticsCenterModule = "Diagnostics Center";

export type DiagnosticEvidenceStatus = "pending" | "passed" | "failed" | "partial" | "unverified";

export interface DiagnosticReportInput {
  readonly plan: ExecutionPlan;
  readonly carrierResults?: readonly CarrierExecutionResult[];
  readonly observations?: readonly BrowserObservation[];
  readonly createdAt?: Date;
}

export interface BrowserObservation {
  readonly requirementId?: string;
  readonly observable: string;
  readonly evidenceSource: string;
  readonly actualValue?: unknown;
  readonly status: DiagnosticEvidenceStatus;
  readonly message?: string;
}

export interface DiagnosticReport {
  readonly id: string;
  readonly profileId: string;
  readonly planId: string;
  readonly createdAt: Date;
  readonly plannedConfiguration: readonly PlannedConfigurationEvidence[];
  readonly carrierEvidence: readonly CarrierEvidenceRecord[];
  readonly observedEvidence: readonly BrowserObservation[];
  readonly acceptance: DiagnosticAcceptance;
}

export interface PlannedConfigurationEvidence {
  readonly requirementId: string;
  readonly bridgeGroup: string;
  readonly owner: string;
  readonly sourcePath: string;
  readonly expectedValue: unknown;
  readonly observable: string;
  readonly evidenceSource: string;
}

export interface CarrierEvidenceRecord {
  readonly requirementId: string;
  readonly kind: string;
  readonly bridgeGroup: string;
  readonly owner: string;
  readonly sourcePath: string;
  readonly status: DiagnosticEvidenceStatus;
  readonly expectedValue: unknown;
  readonly actualValue?: unknown;
  readonly observable: string;
  readonly evidenceSource: string;
  readonly message?: string;
}

export interface DiagnosticAcceptance {
  readonly status: DiagnosticEvidenceStatus;
  readonly passed: number;
  readonly failed: number;
  readonly pending: number;
  readonly partial: number;
  readonly unverified: number;
}

export interface DiagnosticViewModel {
  readonly reportId: string;
  readonly profileId: string;
  readonly status: DiagnosticEvidenceStatus;
  readonly rows: readonly DiagnosticViewRow[];
}

export interface DiagnosticViewRow {
  readonly requirementId?: string;
  readonly label: string;
  readonly status: DiagnosticEvidenceStatus;
  readonly expected?: unknown;
  readonly actual?: unknown;
  readonly source: string;
  readonly message?: string;
}

export function buildDiagnosticReport(input: DiagnosticReportInput): DiagnosticReport {
  const plannedConfiguration = input.plan.requirements.map(toPlannedConfigurationEvidence);
  const carrierEvidence = (input.carrierResults ?? []).map(toCarrierEvidenceRecord);
  const observedEvidence = input.observations ?? [];
  const acceptance = summarizeAcceptance(plannedConfiguration, carrierEvidence, observedEvidence);
  const createdAt = input.createdAt ?? new Date();

  return {
    id: `${input.plan.id}:diagnostics:${createdAt.toISOString()}`,
    profileId: input.plan.profileId,
    planId: input.plan.id,
    createdAt,
    plannedConfiguration,
    carrierEvidence,
    observedEvidence,
    acceptance
  };
}

export function toDiagnosticViewModel(report: DiagnosticReport): DiagnosticViewModel {
  return {
    reportId: report.id,
    profileId: report.profileId,
    status: report.acceptance.status,
    rows: [
      ...report.plannedConfiguration.map((item) => ({
        requirementId: item.requirementId,
        label: item.observable,
        status: "pending" as const,
        expected: item.expectedValue,
        source: item.evidenceSource,
        message: "Planned configuration is waiting for carrier and browser evidence."
      })),
      ...report.carrierEvidence.map((item) => ({
        requirementId: item.requirementId,
        label: item.observable,
        status: item.status,
        expected: item.expectedValue,
        actual: item.actualValue,
        source: item.evidenceSource,
        message: item.message
      })),
      ...report.observedEvidence.map((item) => ({
        requirementId: item.requirementId,
        label: item.observable,
        status: item.status,
        actual: item.actualValue,
        source: item.evidenceSource,
        message: item.message
      }))
    ]
  };
}

export function summarizeAcceptance(
  plannedConfiguration: readonly PlannedConfigurationEvidence[],
  carrierEvidence: readonly CarrierEvidenceRecord[],
  observedEvidence: readonly BrowserObservation[]
): DiagnosticAcceptance {
  const evidenceStatuses: DiagnosticEvidenceStatus[] = [
    ...carrierEvidence.map((item) => item.status),
    ...observedEvidence.map((item) => item.status)
  ];
  const statuses: DiagnosticEvidenceStatus[] =
    evidenceStatuses.length > 0 ? evidenceStatuses : plannedConfiguration.map(() => "pending" as const);

  const summary = {
    passed: countStatus(statuses, "passed"),
    failed: countStatus(statuses, "failed"),
    pending: countStatus(statuses, "pending"),
    partial: countStatus(statuses, "partial"),
    unverified: countStatus(statuses, "unverified")
  };

  return {
    ...summary,
    status: overallStatus(summary)
  };
}

function toPlannedConfigurationEvidence(requirement: CarrierRequirement): PlannedConfigurationEvidence {
  return {
    requirementId: requirement.id,
    bridgeGroup: requirement.bridgeGroup,
    owner: requirement.owner,
    sourcePath: requirement.sourcePath,
    expectedValue: requirement.expectedValue,
    observable: requirement.diagnostic.observable,
    evidenceSource: requirement.diagnostic.evidenceSource
  };
}

function toCarrierEvidenceRecord(result: CarrierExecutionResult): CarrierEvidenceRecord {
  return {
    requirementId: result.requirementId,
    kind: result.kind,
    bridgeGroup: result.bridgeGroup,
    owner: result.owner,
    sourcePath: result.sourcePath,
    status: carrierStatusToDiagnosticStatus(result.status),
    expectedValue: result.diagnostic.expectedValue,
    actualValue: result.diagnostic.actualValue,
    observable: result.diagnostic.observable,
    evidenceSource: result.diagnostic.evidenceSource,
    message: result.error
  };
}

function carrierStatusToDiagnosticStatus(status: CarrierExecutionResult["status"]): DiagnosticEvidenceStatus {
  if (status === "applied") return "passed";
  if (status === "failed") return "failed";
  if (status === "skipped") return "partial";
  return "unverified";
}

function countStatus(statuses: readonly DiagnosticEvidenceStatus[], status: DiagnosticEvidenceStatus): number {
  return statuses.filter((item) => item === status).length;
}

function overallStatus(summary: Omit<DiagnosticAcceptance, "status">): DiagnosticEvidenceStatus {
  if (summary.failed > 0) return "failed";
  if (summary.partial > 0) return "partial";
  if (summary.unverified > 0) return "unverified";
  if (summary.pending > 0) return "pending";
  return "passed";
}
