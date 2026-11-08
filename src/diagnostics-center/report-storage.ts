import { summarizeAcceptance, type DiagnosticReport } from "./index.js";

export function serializeDiagnosticReport(report: DiagnosticReport): Record<string, unknown> {
  return { ...report, createdAt: report.createdAt.toISOString() };
}

export function deserializeDiagnosticReport(data: Record<string, unknown>): DiagnosticReport {
  const createdAt = new Date(String(data.createdAt));
  if (typeof data.id !== "string" || typeof data.profileId !== "string" || typeof data.planId !== "string" ||
      (!Number.isFinite(createdAt.getTime()) || createdAt.toISOString() !== data.createdAt) || !Array.isArray(data.plannedConfiguration) || !Array.isArray(data.carrierEvidence) ||
      !Array.isArray(data.observedEvidence) || !Array.isArray(data.operationalEvidence) ||
      !data.acceptance || typeof data.acceptance !== "object") {
    throw new Error("Stored diagnostic report is corrupt or has an unsupported shape.");
  }
  const acceptance = data.acceptance as Record<string, unknown>;
  const statuses = ["pending", "passed", "failed", "partial", "unverified"];
  if (!statuses.includes(String(acceptance.status)) || ["passed", "failed", "pending", "partial", "unverified"].some((key) =>
    !Number.isInteger(acceptance[key]) || Number(acceptance[key]) < 0)) {
    throw new Error("Stored diagnostic report acceptance is corrupt or unsupported.");
  }
  const sections = [
    { key: "plannedConfiguration", fields: ["requirementId", "observable", "evidenceSource"], hasStatus: false },
    { key: "carrierEvidence", fields: ["requirementId", "observable", "evidenceSource"], hasStatus: true },
    { key: "observedEvidence", fields: ["observable", "evidenceSource"], hasStatus: true },
    { key: "operationalEvidence", fields: ["id", "kind", "evidenceSource", "message"], hasStatus: true }
  ];
  for (const section of sections) {
    if ((data[section.key] as unknown[]).some((row) => {
      if (!row || typeof row !== "object") return true;
      const evidence = row as Record<string, unknown>;
      return section.fields.some((key) => typeof evidence[key] !== "string") ||
        (section.hasStatus && !statuses.includes(String(evidence.status)));
    })) {
      throw new Error("Stored diagnostic report evidence is corrupt or unsupported.");
    }
  }
  const report = { ...data, createdAt } as unknown as DiagnosticReport;
  const actual = summarizeAcceptance(report.plannedConfiguration, report.carrierEvidence, report.observedEvidence, report.operationalEvidence);
  if (Object.entries(actual).some(([key, value]) => acceptance[key] !== value)) throw new Error("Stored diagnostic report acceptance contradicts its evidence.");
  return report;
}
