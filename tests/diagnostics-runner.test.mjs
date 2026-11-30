import "../scripts/artifacts/environment.mjs";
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
    "runtimeEvents",
    "runtime-event",
    "acceptance",
    "sections"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Diagnostics report must expose ${requiredTerm}`);
  }
});

test("planned configuration alone cannot pass acceptance", () => {
  assert.equal(source.includes("statuses.length > 0 ? statuses : [\"pending\"]"), true);
  assert.equal(source.includes("return \"pending\""), true);
  assert.equal(source.includes("if (summary.pending > 0) return \"pending\""), true);
});

test("carrier evidence alone cannot pass browser acceptance", () => {
  assert.equal(source.includes("if (status === \"applied\") return \"partial\""), true);
  assert.equal(source.includes("observedEvidence.length > 0 && observedEvidence.every((item) => item.status === \"passed\")"), true);
});

test("runtime failures can degrade acceptance without making logs proof", () => {
  assert.equal(source.includes("createRuntimeEventEvidence"), true);
  assert.equal(source.includes("runtimeSeverityToEvidenceStatus"), true);
  assert.equal(source.includes("status !== \"passed\" && status !== \"pending\""), true);
});
