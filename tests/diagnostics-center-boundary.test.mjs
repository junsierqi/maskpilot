import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "diagnostics-center", "index.ts"), "utf8");

test("diagnostics center does not import product configuration modules", () => {
  const forbiddenImports = [
    "@maskpilot/profile-core",
    "@maskpilot/fingerprint-core",
    "@maskpilot/browser-storage",
    "@maskpilot/proxy-core",
    "@maskpilot/runtime-settings",
    "../profile-core/",
    "../fingerprint-core/",
    "../browser-storage/",
    "../proxy-core/",
    "../runtime-settings/"
  ];

  for (const forbiddenImport of forbiddenImports) {
    assert.equal(source.includes(forbiddenImport), false, `Diagnostics Center must not import ${forbiddenImport}`);
  }
});

test("diagnostics center owns evidence and acceptance only", () => {
  const forbiddenTerms = ["createProfile", "createFingerprint", "createExecutionPlan", "executeCarrierRequirement"];

  for (const forbiddenTerm of forbiddenTerms) {
    assert.equal(source.includes(forbiddenTerm), false, `Diagnostics Center must not own ${forbiddenTerm}`);
  }

  assert.equal(source.includes("DiagnosticAcceptance"), true, "Diagnostics Center must define acceptance output");
});
