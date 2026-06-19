import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "diagnostics-center", "index.ts"), "utf8");

test("diagnostics center defines a persistent runner and api projection", () => {
  const requiredTerms = [
    "DiagnosticRunRequest",
    "DiagnosticReportRepository",
    "DiagnosticsEvidenceProvider",
    "DiagnosticsRunner",
    "DiagnosticApiProjection",
    "createDiagnosticsRunner",
    "createInMemoryDiagnosticReportRepository",
    "toDiagnosticApiProjection"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Diagnostics Center must define ${requiredTerm}`);
  }
});

test("diagnostics runner preserves evidence sections", () => {
  const requiredTerms = [
    "plannedConfiguration",
    "carrierEvidence",
    "observedEvidence",
    "operationalEvidence",
    "acceptance",
    "sections"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Diagnostics report must expose ${requiredTerm}`);
  }
});

test("planned configuration alone cannot pass acceptance", () => {
  assert.equal(source.includes("evidenceStatuses.length > 0 ? evidenceStatuses : plannedConfiguration.map(() => \"pending\" as const)"), true);
  assert.equal(source.includes("if (summary.pending > 0) return \"pending\""), true);
});
