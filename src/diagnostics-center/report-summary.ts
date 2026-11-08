import type { DiagnosticEvidenceStatus, DiagnosticReport } from "./index.js";

export interface DiagnosticSummary {
  readonly status: DiagnosticEvidenceStatus;
  readonly reportId?: string;
  readonly planId?: string;
  readonly createdAt?: string;
}

/** Report creation time defines latest; equal times use the report ID as a stable tie-break. */
export function summarizeDiagnosticReports(reports: readonly DiagnosticReport[], profileIds: readonly string[]): ReadonlyMap<string, DiagnosticSummary> {
  const summaries = new Map<string, DiagnosticSummary>(profileIds.map(id => [id, { status: "unverified" }]));
  const statuses: readonly DiagnosticEvidenceStatus[] = ["pending", "passed", "failed", "partial", "unverified"];
  for (const report of reports) {
    if (!report || typeof report.id !== "string" || !report.id || typeof report.profileId !== "string" || !report.profileId
        || typeof report.planId !== "string" || !report.planId || !(report.createdAt instanceof Date) || !Number.isFinite(report.createdAt.getTime())
        || !report.acceptance || !statuses.includes(report.acceptance.status)) throw new Error("Diagnostic summary source is corrupt or unsupported.");
    const current = summaries.get(report.profileId);
    if (!current) continue;
    const createdAt = report.createdAt.toISOString(), timestamp = report.createdAt.getTime();
    const currentTime = current.createdAt === undefined ? -Infinity : Date.parse(current.createdAt);
    if (currentTime > timestamp || currentTime === timestamp && current.reportId! >= report.id) continue;
    summaries.set(report.profileId, { status: report.acceptance.status, reportId: report.id, planId: report.planId, createdAt });
  }
  return summaries;
}
