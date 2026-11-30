import "../scripts/artifacts/environment.mjs";
import { readModuleSource } from "./helpers/module-sources.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readModuleSource("persistence");

test("persistence infrastructure does not import product modules", () => {
  const forbiddenImports = [
    "@maskpilot/profile-core",
    "@maskpilot/fingerprint-core",
    "@maskpilot/browser-storage",
    "@maskpilot/proxy-core",
    "@maskpilot/runtime-settings",
    "@maskpilot/diagnostics-center",
    "../profile-core/",
    "../fingerprint-core/",
    "../browser-storage/",
    "../proxy-core/",
    "../runtime-settings/",
    "../diagnostics-center/"
  ];

  for (const forbiddenImport of forbiddenImports) {
    assert.equal(source.includes(forbiddenImport), false, `Persistence Infrastructure must not import ${forbiddenImport}`);
  }
});

test("persistence infrastructure covers required durable datasets", () => {
  const requiredDatasets = [
    "profiles",
    "fingerprints",
    "browserStorage",
    "proxies",
    "runtimeSettings",
    "diagnosticReports",
    "launchLogs",
    "auditEvents"
  ];

  for (const dataset of requiredDatasets) {
    assert.equal(source.includes(`"${dataset}"`), true, `Persistence baseline must include ${dataset}`);
  }
});

test("persistence infrastructure keeps product semantics outside storage", () => {
  const forbiddenTerms = ["createProfile", "createFingerprint", "markProfileReady", "createExecutionPlan"];

  for (const forbiddenTerm of forbiddenTerms) {
    assert.equal(source.includes(forbiddenTerm), false, `Persistence Infrastructure must not own ${forbiddenTerm}`);
  }

  assert.equal(source.includes("redactPersistenceRecord"), true, "Persistence Infrastructure must define redaction behavior");
});
