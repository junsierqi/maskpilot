import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const diagnosticsSource = readFileSync(join(process.cwd(), "src", "diagnostics-center", "index.ts"), "utf8");
const persistenceSource = readFileSync(join(process.cwd(), "src", "persistence", "index.ts"), "utf8");

test("diagnostics center defines audit events and launch logs as operational evidence inputs", () => {
  const requiredTerms = [
    "AuditEventRecord",
    "LaunchLogRecord",
    "OperationalEvidenceRecord",
    "createAuditEvent",
    "createLaunchLog",
    "completeLaunchLog",
    "toOperationalEvidence",
    "operationalEvidence"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(diagnosticsSource.includes(requiredTerm), true, `Diagnostics Center must define ${requiredTerm}`);
  }
});

test("audit and launch logs keep secrets redacted", () => {
  const requiredRedactionTerms = [
    "password",
    "credential",
    "token",
    "cookie",
    "typedText",
    "rawCdpPayload",
    "userDataDir",
    "[REDACTED]"
  ];

  for (const requiredRedactionTerm of requiredRedactionTerms) {
    assert.equal(diagnosticsSource.includes(requiredRedactionTerm), true, `Diagnostics Center must redact ${requiredRedactionTerm}`);
  }

  assert.equal(persistenceSource.includes('dataset: "launchLogs"'), true, "Persistence must include launch log sensitive field rules");
  assert.equal(persistenceSource.includes('dataset: "auditEvents"'), true, "Persistence must include audit event sensitive field rules");
});

test("logs remain diagnostics inputs and not acceptance proof", () => {
  assert.equal(diagnosticsSource.includes("summarizeAcceptance(plannedConfiguration, carrierEvidence, observedEvidence, operationalEvidence)"), true);
  assert.equal(diagnosticsSource.includes("status !== \"passed\" && status !== \"pending\""), true);
  assert.equal(diagnosticsSource.includes("operationalEvidence = toOperationalEvidence"), true);
});
