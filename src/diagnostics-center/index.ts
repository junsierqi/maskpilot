import { summarizeDiagnosticReports, type DiagnosticSummary } from "./report-summary.js";
export { type DiagnosticSummary } from "./report-summary.js";
import { randomUUID } from "node:crypto";
import type { CarrierRequirement, ExecutionPlan } from "../browser-bridge/index.js";
import type { CarrierExecutionResult } from "../browser-carriers/index.js";

export const diagnosticsCenterModule = "Diagnostics Center";
export { parseProfileTransferAudit, serializeProfileTransferAudit, profileTransferAuditProjection, type ProfileTransferAudit } from "./profile-transfer-audit.js";

export type DiagnosticEvidenceStatus = "pending" | "passed" | "failed" | "partial" | "unverified";
export type DiagnosticProbeCategory =
  | "identity"
  | "client-hints"
  | "language"
  | "timezone"
  | "screen-dpr"
  | "hardware"
  | "webgl-webgpu"
  | "canvas-audio"
  | "fonts-text"
  | "media-capability"
  | "webrtc-network"
  | "workers"
  | "automation"
  | "proxy"
  | "runtime";
export type BrowserObservationComparison = "match" | "mismatch" | "missing" | "diagnostic-only" | "unsupported" | "provided";
export type AuditActor = "local-user" | "sdk" | "agent" | "system";
export type AuditRisk = "low" | "medium" | "high";
export type AuditCategory =
  | "profile"
  | "fingerprint"
  | "storage"
  | "proxy"
  | "settings"
  | "launch"
  | "diagnostics"
  | "browser-control"
  | "agent"
  | "audit"
  | "runtime";
export type LaunchLogStatus = "starting" | "running" | "stopped" | "failed" | "crashed" | "timeout";
export type OperationalEvidenceKind = "audit-event" | "launch-log" | "runtime-event";

export interface DiagnosticReportInput {
  readonly plan: ExecutionPlan;
  readonly carrierResults?: readonly CarrierExecutionResult[];
  readonly observations?: readonly BrowserObservation[];
  readonly runtimeEvents?: readonly RuntimeEventEvidenceRecord[];
  readonly auditEvents?: readonly AuditEventRecord[];
  readonly launchLogs?: readonly LaunchLogRecord[];
  readonly createdAt?: Date;
}

export interface DiagnosticRunRequest extends DiagnosticReportInput {
  readonly requestedBy?: AuditActor;
}

export interface DiagnosticReportRepository {
  readonly list?: () => Promise<readonly DiagnosticReport[]>;
  readonly save: (report: DiagnosticReport) => Promise<void>;
  readonly read: (id: string) => Promise<DiagnosticReport | undefined>;
  readonly listByProfile: (profileId: string) => Promise<readonly DiagnosticReport[]>;
}

export interface DiagnosticsEvidenceProvider {
  readonly collect: (request: DiagnosticRunRequest) => Promise<Omit<DiagnosticReportInput, "plan" | "createdAt">>;
}

export interface DiagnosticsRunner {
  readonly summariesByProfile: (profileIds: readonly string[]) => Promise<ReadonlyMap<string, DiagnosticSummary>>;
  readonly run: (request: DiagnosticRunRequest) => Promise<DiagnosticReport>;
  readonly read: (id: string) => Promise<DiagnosticApiProjection | undefined>;
  readonly listByProfile: (profileId: string) => Promise<readonly DiagnosticApiProjection[]>;
}

export interface BrowserObservation {
  readonly requirementId?: string;
  readonly bridgeGroup?: string;
  readonly category?: DiagnosticProbeCategory;
  readonly observable: string;
  readonly evidenceSource: string;
  readonly expectedValue?: unknown;
  readonly actualValue?: unknown;
  readonly status: DiagnosticEvidenceStatus;
  readonly comparison?: BrowserObservationComparison;
  readonly message?: string;
}

export interface BrowserObservationProbe {
  readonly id: string;
  readonly requirementId: string;
  readonly bridgeGroup: string;
  readonly category: DiagnosticProbeCategory;
  readonly carrierKind: string;
  readonly observable: string;
  readonly evidenceSource: string;
  readonly expectedValue: unknown;
  readonly required: boolean;
}

export interface DiagnosticReport {
  readonly id: string;
  readonly profileId: string;
  readonly planId: string;
  readonly createdAt: Date;
  readonly plannedConfiguration: readonly PlannedConfigurationEvidence[];
  readonly carrierEvidence: readonly CarrierEvidenceRecord[];
  readonly observedEvidence: readonly BrowserObservation[];
  readonly operationalEvidence: readonly OperationalEvidenceRecord[];
  readonly acceptance: DiagnosticAcceptance;
}

export interface AuditResourceReference {
  readonly module: string;
  readonly resourceType: string;
  readonly resourceId: string;
}

export interface RedactedPayload {
  readonly data: Readonly<Record<string, unknown>>;
  readonly redactedFields: readonly string[];
}

export interface AuditEventRecord {
  readonly id: string;
  readonly actor: AuditActor;
  readonly category: AuditCategory;
  readonly action: string;
  readonly resources: readonly AuditResourceReference[];
  readonly risk: AuditRisk;
  readonly payload: RedactedPayload;
  readonly createdAt: Date;
}

export interface RuntimeProcessSummary {
  readonly processId?: number;
  readonly adapterKind?: string;
  readonly cdpPort?: number;
}

export interface LaunchFailureSummary {
  readonly reason: string;
  readonly code?: string;
  readonly message: string;
}

export interface LaunchLogRecord {
  readonly id: string;
  readonly profileId: string;
  readonly runtimeSessionId?: string;
  readonly planId?: string;
  readonly status: LaunchLogStatus;
  readonly startedAt: Date;
  readonly updatedAt: Date;
  readonly endedAt?: Date;
  readonly durationMs?: number;
  readonly process: RuntimeProcessSummary;
  readonly failure?: LaunchFailureSummary;
  readonly redactedFields: readonly string[];
}

export interface RuntimeEventEvidenceRecord {
  readonly id: string;
  readonly runtimeSessionId: string;
  readonly profileId: string;
  readonly planId: string;
  readonly kind: string;
  readonly severity: "info" | "warning" | "error";
  readonly message: string;
  readonly data: RedactedPayload;
  readonly createdAt: Date;
}

export interface OperationalEvidenceRecord {
  readonly kind: OperationalEvidenceKind;
  readonly id: string;
  readonly profileId?: string;
  readonly status: DiagnosticEvidenceStatus;
  readonly evidenceSource: string;
  readonly message: string;
  readonly redactedFields: readonly string[];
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
  readonly kind?: "planned" | "carrier" | "observed" | "operational";
  readonly requirementId?: string;
  readonly label: string;
  readonly status: DiagnosticEvidenceStatus;
  readonly expected?: unknown;
  readonly actual?: unknown;
  readonly source: string;
  readonly message?: string;
}

export interface DiagnosticApiProjection {
  readonly reportId: string;
  readonly profileId: string;
  readonly planId: string;
  readonly createdAt: string;
  readonly status: DiagnosticEvidenceStatus;
  readonly sections: {
    readonly planned: number;
    readonly carrier: number;
    readonly observed: number;
    readonly operational: number;
  };
  readonly acceptance: DiagnosticAcceptance;
  readonly rows: readonly DiagnosticViewRow[];
}

export function createInMemoryDiagnosticReportRepository(): DiagnosticReportRepository {
  const reports = new Map<string, DiagnosticReport>();

  return {
    async save(report) {
      reports.set(report.id, report);
    },
    async read(id) {
      return reports.get(id);
    },
    async listByProfile(profileId) {
      return Array.from(reports.values()).filter((report) => report.profileId === profileId);
    }
  };
}

export function createDiagnosticsRunner(input: {
  readonly repository: DiagnosticReportRepository;
  readonly evidenceProvider?: DiagnosticsEvidenceProvider;
}): DiagnosticsRunner {
  return {
    async summariesByProfile(profileIds) {
      if (!profileIds.length) return new Map();
      if (input.repository.list) return summarizeDiagnosticReports(await input.repository.list(), profileIds);
      const reports = await Promise.all([...new Set(profileIds)].map(async id => {
        const rows = await input.repository.listByProfile(id);
        if (rows.some(report => report.profileId !== id)) throw new Error("Diagnostic repository returned a foreign Profile report.");
        return rows;
      }));
      return summarizeDiagnosticReports(reports.flat(), profileIds);
    },
    async run(request) {
      const collected = await input.evidenceProvider?.collect(request);
      const report = buildDiagnosticReport({
        plan: request.plan,
        carrierResults: collected?.carrierResults ?? request.carrierResults,
        observations: collected?.observations ?? request.observations,
        runtimeEvents: collected?.runtimeEvents ?? request.runtimeEvents,
        auditEvents: collected?.auditEvents ?? request.auditEvents,
        launchLogs: collected?.launchLogs ?? request.launchLogs,
        createdAt: request.createdAt
      });

      await input.repository.save(report);
      return report;
    },
    async read(id) {
      const report = await input.repository.read(id);
      return report ? toDiagnosticApiProjection(report) : undefined;
    },
    async listByProfile(profileId) {
      const reports = await input.repository.listByProfile(profileId);
      return reports.map(toDiagnosticApiProjection);
    }
  };
}

export function buildDiagnosticReport(input: DiagnosticReportInput): DiagnosticReport {
  const plannedConfiguration = input.plan.requirements.map(toPlannedConfigurationEvidence);
  const carrierEvidence = (input.carrierResults ?? []).map(toCarrierEvidenceRecord);
  const observedEvidence = normalizeBrowserObservations(input.observations ?? [], buildBrowserObservationProbes(input.plan));
  const operationalEvidence = toOperationalEvidence(input.auditEvents ?? [], input.launchLogs ?? [], input.runtimeEvents ?? []);
  const acceptance = summarizeAcceptance(plannedConfiguration, carrierEvidence, observedEvidence, operationalEvidence);
  const createdAt = input.createdAt ?? new Date();

  return {
    id: `${input.plan.id}:diagnostics:${createdAt.toISOString()}:${randomUUID()}`,
    profileId: input.plan.profileId,
    planId: input.plan.id,
    createdAt,
    plannedConfiguration,
    carrierEvidence,
    observedEvidence,
    operationalEvidence,
    acceptance
  };
}

export function buildBrowserObservationProbes(plan: ExecutionPlan): readonly BrowserObservationProbe[] {
  return plan.requirements.map((requirement) => ({
    id: `probe:${requirement.id}`,
    requirementId: requirement.id,
    bridgeGroup: requirement.bridgeGroup,
    category: classifyProbeCategory(requirement),
    carrierKind: requirement.kind,
    observable: requirement.diagnostic.observable,
    evidenceSource: requirement.diagnostic.evidenceSource,
    expectedValue: sanitizeDiagnosticValue(requirement.expectedValue),
    required: requirement.kind !== "config-only"
  }));
}

export function createBrowserObservation(
  probe: BrowserObservationProbe,
  input: {
    readonly actualValue?: unknown;
    readonly status?: DiagnosticEvidenceStatus;
    readonly evidenceSource?: string;
    readonly message?: string;
  } = {}
): BrowserObservation {
  const actualValue = input.actualValue === undefined ? undefined : sanitizeDiagnosticValue(input.actualValue);
  const comparison = compareProbeObservation(probe, actualValue, input.status);
  const status = input.status ?? comparisonStatus(comparison);

  return {
    requirementId: probe.requirementId,
    bridgeGroup: probe.bridgeGroup,
    category: probe.category,
    observable: probe.observable,
    evidenceSource: input.evidenceSource ?? probe.evidenceSource,
    expectedValue: probe.expectedValue,
    actualValue,
    status,
    comparison,
    message: input.message ?? defaultObservationMessage(comparison)
  };
}

export function toDiagnosticApiProjection(report: DiagnosticReport): DiagnosticApiProjection {
  const viewModel = toDiagnosticViewModel(report);

  return {
    reportId: report.id,
    profileId: report.profileId,
    planId: report.planId,
    createdAt: report.createdAt.toISOString(),
    status: report.acceptance.status,
    sections: {
      planned: report.plannedConfiguration.length,
      carrier: report.carrierEvidence.length,
      observed: report.observedEvidence.length,
      operational: report.operationalEvidence.length
    },
    acceptance: report.acceptance,
    rows: viewModel.rows
  };
}

export function toDiagnosticViewModel(report: DiagnosticReport): DiagnosticViewModel {
  return {
    reportId: report.id,
    profileId: report.profileId,
    status: report.acceptance.status,
    rows: [
      ...report.plannedConfiguration.map((item) => ({
        kind: "planned" as const,
        requirementId: item.requirementId,
        label: item.observable,
        status: "pending" as const,
        expected: item.expectedValue,
        source: item.evidenceSource,
        message: "Planned configuration is waiting for carrier and browser evidence."
      })),
      ...report.carrierEvidence.map((item) => ({
        kind: "carrier" as const,
        requirementId: item.requirementId,
        label: item.observable,
        status: item.status,
        expected: item.expectedValue,
        actual: item.actualValue,
        source: item.evidenceSource,
        message: item.message
      })),
      ...report.observedEvidence.map((item) => ({
        kind: "observed" as const,
        requirementId: item.requirementId,
        label: item.observable,
        status: item.status,
        expected: item.expectedValue,
        actual: item.actualValue,
        source: item.evidenceSource,
        message: item.message
      })),
      ...report.operationalEvidence.map((item) => ({
        kind: "operational" as const,
        label: item.kind,
        status: item.status,
        source: item.evidenceSource,
        message: item.message
      }))
    ]
  };
}

export function createAuditEvent(input: {
  readonly id: string;
  readonly actor: AuditActor;
  readonly category: AuditCategory;
  readonly action: string;
  readonly resources?: readonly AuditResourceReference[];
  readonly risk: AuditRisk;
  readonly payload?: Readonly<Record<string, unknown>>;
  readonly createdAt?: Date;
}): AuditEventRecord {
  return {
    id: input.id,
    actor: input.actor,
    category: input.category,
    action: input.action,
    resources: input.resources ?? [],
    risk: input.risk,
    payload: redactOperationalPayload(input.payload ?? {}),
    createdAt: input.createdAt ?? new Date()
  };
}

export function createLaunchLog(input: {
  readonly id: string;
  readonly profileId: string;
  readonly runtimeSessionId?: string;
  readonly planId?: string;
  readonly status?: LaunchLogStatus;
  readonly startedAt?: Date;
  readonly process?: RuntimeProcessSummary;
}): LaunchLogRecord {
  const startedAt = input.startedAt ?? new Date();

  return {
    id: input.id,
    profileId: input.profileId,
    runtimeSessionId: input.runtimeSessionId,
    planId: input.planId,
    status: input.status ?? "starting",
    startedAt,
    updatedAt: startedAt,
    process: input.process ?? {},
    redactedFields: []
  };
}

export function completeLaunchLog(log: LaunchLogRecord, input: {
  readonly status: Exclude<LaunchLogStatus, "starting">;
  readonly endedAt?: Date;
  readonly process?: RuntimeProcessSummary;
  readonly failure?: LaunchFailureSummary;
}): LaunchLogRecord {
  const endedAt = input.endedAt ?? new Date();
  const failure = input.failure ? redactLaunchFailure(input.failure) : undefined;
  const redactedFields = failure?.message === "[REDACTED]" ? ["failure.message"] : [];

  return {
    ...log,
    status: input.status,
    endedAt,
    updatedAt: endedAt,
    durationMs: Math.max(0, endedAt.getTime() - log.startedAt.getTime()),
    process: input.process ?? log.process,
    failure,
    redactedFields
  };
}

export function createRuntimeEventEvidence(input: {
  readonly id: string;
  readonly runtimeSessionId: string;
  readonly profileId: string;
  readonly planId: string;
  readonly kind: string;
  readonly severity: RuntimeEventEvidenceRecord["severity"];
  readonly message: string;
  readonly data?: Readonly<Record<string, unknown>>;
  readonly createdAt?: Date;
}): RuntimeEventEvidenceRecord {
  return {
    id: input.id,
    runtimeSessionId: input.runtimeSessionId,
    profileId: input.profileId,
    planId: input.planId,
    kind: input.kind,
    severity: input.severity,
    message: containsSensitiveText(input.message) ? "[REDACTED]" : input.message,
    data: redactOperationalPayload(input.data ?? {}),
    createdAt: input.createdAt ?? new Date()
  };
}

export function toOperationalEvidence(
  auditEvents: readonly AuditEventRecord[],
  launchLogs: readonly LaunchLogRecord[],
  runtimeEvents: readonly RuntimeEventEvidenceRecord[] = []
): readonly OperationalEvidenceRecord[] {
  return [
    ...auditEvents.map((event) => ({
      kind: "audit-event" as const,
      id: event.id,
      profileId: event.resources.find((resource) => resource.resourceType === "profile")?.resourceId,
      status: event.risk === "high" ? "partial" as const : "passed" as const,
      evidenceSource: "Diagnostics Center audit input",
      message: `${event.category}.${event.action}`,
      redactedFields: event.payload.redactedFields
    })),
    ...launchLogs.map((log) => ({
      kind: "launch-log" as const,
      id: log.id,
      profileId: log.profileId,
      status: launchLogStatusToEvidenceStatus(log.status),
      evidenceSource: "Diagnostics Center launch log input",
      message: log.failure ? `${log.status}: ${log.failure.reason}` : log.status,
      redactedFields: log.redactedFields
    })),
    ...runtimeEvents.map((event) => ({
      kind: "runtime-event" as const,
      id: event.id,
      profileId: event.profileId,
      status: runtimeSeverityToEvidenceStatus(event.severity),
      evidenceSource: "Diagnostics Center runtime event input",
      message: `${event.kind}: ${event.message}`,
      redactedFields: event.data.redactedFields
    }))
  ];
}

export function summarizeAcceptance(
  plannedConfiguration: readonly PlannedConfigurationEvidence[],
  carrierEvidence: readonly CarrierEvidenceRecord[],
  observedEvidence: readonly BrowserObservation[],
  operationalEvidence: readonly OperationalEvidenceRecord[] = []
): DiagnosticAcceptance {
  const statuses: DiagnosticEvidenceStatus[] = [
    ...plannedConfiguration.map((planned) =>
      summarizeRequirementAcceptance(
        carrierEvidence.filter((item) => item.requirementId === planned.requirementId),
        observedEvidence.filter((item) => item.requirementId === planned.requirementId)
      )
    ),
    ...observedEvidence.filter((item) => !item.requirementId).map((item) => item.status),
    ...operationalEvidence.map((item) => item.status).filter((status) => status !== "passed" && status !== "pending")
  ];
  const acceptanceStatuses: readonly DiagnosticEvidenceStatus[] = statuses.length > 0 ? statuses : ["pending"];

  const summary = {
    passed: countStatus(acceptanceStatuses, "passed"),
    failed: countStatus(acceptanceStatuses, "failed"),
    pending: countStatus(acceptanceStatuses, "pending"),
    partial: countStatus(acceptanceStatuses, "partial"),
    unverified: countStatus(acceptanceStatuses, "unverified")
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
    message: result.error ?? (result.status === "prepared" ? "Carrier configuration is prepared; browser application and observations are not verified." : undefined)
  };
}

function normalizeBrowserObservations(
  observations: readonly BrowserObservation[],
  probes: readonly BrowserObservationProbe[]
): readonly BrowserObservation[] {
  return observations.map((observation) => {
    const probe = observation.requirementId
      ? probes.find((item) => item.requirementId === observation.requirementId)
      : probes.find((item) => item.observable === observation.observable);

    if (!probe) {
      return {
        ...observation,
        actualValue: observation.actualValue === undefined ? undefined : sanitizeDiagnosticValue(observation.actualValue),
        expectedValue: observation.expectedValue === undefined ? undefined : sanitizeDiagnosticValue(observation.expectedValue),
        comparison: observation.comparison ?? "provided"
      };
    }

    if (observation.status) {
      return {
        ...createBrowserObservation(probe, {
          actualValue: observation.actualValue,
          status: observation.status,
          evidenceSource: observation.evidenceSource,
          message: observation.message
        }),
        ...(observation.comparison ? { comparison: observation.comparison } : {}),
        expectedValue: observation.expectedValue === undefined ? probe.expectedValue : sanitizeDiagnosticValue(observation.expectedValue)
      };
    }

    return createBrowserObservation(probe, {
      actualValue: observation.actualValue,
      evidenceSource: observation.evidenceSource,
      message: observation.message
    });
  });
}

function classifyProbeCategory(requirement: CarrierRequirement): DiagnosticProbeCategory {
  if (requirement.id.includes("clientHints")) return "client-hints";
  if (requirement.id.startsWith("identity.")) return "identity";
  if (requirement.id === "locale.languages") return "language";
  if (requirement.id === "locale.timezone") return "timezone";
  if (requirement.id === "locale.geolocation") return "media-capability";
  if (requirement.id.startsWith("display.")) return "screen-dpr";
  if (requirement.id.startsWith("hardware.")) return "hardware";
  if (["graphics.webgl", "graphics.webgpu", "graphics.constraints", "graphics.shaderPrecision"].includes(requirement.id)) return "webgl-webgpu";
  if (requirement.id === "graphics.canvasNoise" || requirement.id === "graphics.audioNoise") return "canvas-audio";
  if (requirement.id.startsWith("fontText.")) return "fonts-text";
  if (requirement.id.startsWith("media.") || requirement.id.startsWith("capabilities.")) return "media-capability";
  if (requirement.id.startsWith("network.proxy")) return "proxy";
  if (requirement.id.startsWith("network.")) return "webrtc-network";
  if (requirement.id.startsWith("context.")) return "workers";
  if (requirement.id.startsWith("automation.")) return "automation";
  return "runtime";
}

function compareProbeObservation(
  probe: BrowserObservationProbe,
  actualValue: unknown,
  explicitStatus: DiagnosticEvidenceStatus | undefined
): BrowserObservationComparison {
  if (explicitStatus) {
    if (explicitStatus === "unverified") return "unsupported";
    return "provided";
  }

  if (actualValue === undefined) return "missing";
  if (deepEqual(probe.expectedValue, actualValue)) {
    return probe.carrierKind === "diagnostic-only" ? "diagnostic-only" : "match";
  }

  return "mismatch";
}

function comparisonStatus(comparison: BrowserObservationComparison): DiagnosticEvidenceStatus {
  if (comparison === "match" || comparison === "diagnostic-only") return "passed";
  if (comparison === "mismatch") return "failed";
  if (comparison === "unsupported") return "unverified";
  if (comparison === "missing") return "unverified";
  return "partial";
}

function defaultObservationMessage(comparison: BrowserObservationComparison): string {
  if (comparison === "match") return "Observed browser value matches the planned configuration.";
  if (comparison === "diagnostic-only") return "Diagnostic-only observation matches the planned value.";
  if (comparison === "mismatch") return "Observed browser value does not match the planned configuration.";
  if (comparison === "unsupported") return "Browser observation is unverified or unsupported.";
  if (comparison === "missing") return "Browser observation is missing an actual value.";
  return "Browser observation was provided with an explicit status.";
}

function deepEqual(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function carrierStatusToDiagnosticStatus(status: CarrierExecutionResult["status"]): DiagnosticEvidenceStatus {
  if (status === "prepared") return "pending";
  if (status === "failed") return "failed";
  if (status === "applied") return "partial";
  if (status === "skipped") return "partial";
  return "unverified";
}

function launchLogStatusToEvidenceStatus(status: LaunchLogStatus): DiagnosticEvidenceStatus {
  if (status === "running" || status === "stopped") return "passed";
  if (status === "failed" || status === "crashed" || status === "timeout") return "failed";
  return "pending";
}

function runtimeSeverityToEvidenceStatus(severity: RuntimeEventEvidenceRecord["severity"]): DiagnosticEvidenceStatus {
  if (severity === "error") return "failed";
  if (severity === "warning") return "partial";
  return "passed";
}

function summarizeRequirementAcceptance(
  carrierEvidence: readonly CarrierEvidenceRecord[],
  observedEvidence: readonly BrowserObservation[]
): DiagnosticEvidenceStatus {
  if (observedEvidence.some((item) => item.status === "failed")) return "failed";
  if (observedEvidence.some((item) => item.status === "partial")) return "partial";
  if (observedEvidence.some((item) => item.status === "unverified")) return "unverified";
  if (observedEvidence.some((item) => item.status === "pending")) return "pending";
  if (observedEvidence.length > 0 && observedEvidence.every((item) => item.status === "passed")) return "passed";

  if (carrierEvidence.some((item) => item.status === "failed")) return "failed";
  if (carrierEvidence.some((item) => item.status === "partial")) return "partial";
  if (carrierEvidence.some((item) => item.status === "unverified")) return "unverified";

  return "pending";
}

function redactOperationalPayload(payload: Readonly<Record<string, unknown>>): RedactedPayload {
  const redactedFields: string[] = [];
  const data = redactValue(payload, [], redactedFields) as Record<string, unknown>;

  return {
    data,
    redactedFields
  };
}

function sanitizeDiagnosticValue(value: unknown): unknown {
  return redactValue(value, [], []) as unknown;
}

function redactValue(value: unknown, path: readonly string[], redactedFields: string[]): unknown {
  if (Array.isArray(value)) {
    return value.map((item, index) => redactValue(item, [...path, String(index)], redactedFields));
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, entry]) => {
    const nextPath = [...path, key];
    if (isSensitiveField(key)) {
      redactedFields.push(nextPath.join("."));
      return [key, "[REDACTED]"];
    }

    return [key, redactValue(entry, nextPath, redactedFields)];
  }));
}

function redactLaunchFailure(failure: LaunchFailureSummary): LaunchFailureSummary {
  return {
    ...failure,
    message: containsSensitiveText(failure.message) ? "[REDACTED]" : failure.message
  };
}

function isSensitiveField(field: string): boolean {
  return /password|credential|token|cookie|secret|typedText|rawCdpPayload|userDataDir|cdpEndpoint/iu.test(field);
}

function containsSensitiveText(value: string): boolean {
  return /password|credential|token|cookie|secret|raw cdp|user data dir|typed text/iu.test(value);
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

export { createOperationalAudit, serializeOperationalAudit, parseOperationalAudit, operationalAuditProjection, operationalLaunchLogProjection, type OperationalAuditRecord } from "./operational-audit.js";
