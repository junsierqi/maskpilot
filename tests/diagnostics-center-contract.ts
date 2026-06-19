import { createExecutionPlan } from "../src/browser-bridge/index.js";
import { createCarrierResult, type CarrierExecutionResult } from "../src/browser-carriers/index.js";
import {
  buildDiagnosticReport,
  buildBrowserObservationProbes,
  createBrowserObservation,
  type BrowserObservation,
  type BrowserObservationProbe,
  type DiagnosticReport,
  type DiagnosticViewModel,
  toDiagnosticViewModel
} from "../src/diagnostics-center/index.js";
import { createFingerprint } from "../src/fingerprint-core/index.js";

const fingerprint = createFingerprint({
  id: "fingerprint-1",
  name: "Desktop"
});

const plan = createExecutionPlan({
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
  requestedAt: new Date("2026-01-01T00:00:00.000Z")
});

const firstRequirement = plan.requirements[0];

if (!firstRequirement) {
  throw new Error("expected at least one requirement");
}

const carrierResults: readonly CarrierExecutionResult[] = [
  createCarrierResult(firstRequirement, "applied", {
    actualValue: firstRequirement.expectedValue
  })
];
const probes = buildBrowserObservationProbes(plan);
const firstProbe = probes[0];

if (!firstProbe) {
  throw new Error("expected at least one probe");
}

const generatedObservation = createBrowserObservation(firstProbe, {
  actualValue: firstProbe.expectedValue
});

probes satisfies readonly BrowserObservationProbe[];
generatedObservation satisfies BrowserObservation;

const observations: readonly BrowserObservation[] = [
  {
    requirementId: firstRequirement.id,
    observable: firstRequirement.diagnostic.observable,
    evidenceSource: "browser probe",
    actualValue: firstRequirement.expectedValue,
    status: "passed"
  }
];

const report = buildDiagnosticReport({
  plan,
  carrierResults,
  observations,
  createdAt: new Date("2026-01-02T00:00:00.000Z")
});

const viewModel = toDiagnosticViewModel(report);

report satisfies DiagnosticReport;
viewModel satisfies DiagnosticViewModel;
