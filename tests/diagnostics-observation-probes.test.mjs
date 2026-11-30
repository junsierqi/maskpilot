import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "diagnostics-center", "index.ts"), "utf8");

test("diagnostics center defines browser observation probe records", () => {
  const requiredTerms = [
    "BrowserObservationProbe",
    "buildBrowserObservationProbes",
    "createBrowserObservation",
    "DiagnosticProbeCategory",
    "BrowserObservationComparison",
    "classifyProbeCategory"
  ];

  for (const term of requiredTerms) {
    assert.equal(source.includes(term), true, `Diagnostics Center must define ${term}`);
  }
});

test("diagnostics probes cover current desktop fingerprint categories", () => {
  const categories = [
    "identity",
    "client-hints",
    "language",
    "timezone",
    "screen-dpr",
    "hardware",
    "webgl-webgpu",
    "canvas-audio",
    "fonts-text",
    "media-capability",
    "webrtc-network",
    "workers",
    "automation"
  ];

  for (const category of categories) {
    assert.equal(source.includes(`"${category}"`), true, `Diagnostics probes must classify ${category}`);
  }
});

test("diagnostics observation comparison keeps outcomes explainable", () => {
  const comparisonTerms = [
    "match",
    "mismatch",
    "missing",
    "diagnostic-only",
    "unsupported",
    "Observed browser value matches the planned configuration.",
    "Observed browser value does not match the planned configuration.",
    "Browser observation is missing an actual value."
  ];

  for (const term of comparisonTerms) {
    assert.equal(source.includes(`"${term}"`) || source.includes(term), true, `Diagnostics comparison must include ${term}`);
  }
});

test("diagnostics report preserves separate evidence sections", () => {
  const sectionTerms = [
    "plannedConfiguration",
    "carrierEvidence",
    "observedEvidence",
    "operationalEvidence",
    "normalizeBrowserObservations",
    "summarizeAcceptance"
  ];

  for (const term of sectionTerms) {
    assert.equal(source.includes(term), true, `Diagnostics report must preserve ${term}`);
  }
});
