import "../scripts/artifacts/environment.mjs";
import { readModuleSource } from "./helpers/module-sources.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const source = readModuleSource("profile-core");

test("profile application service defines lifecycle orchestration ports", () => {
  const requiredTerms = [
    "ProfileApplicationService",
    "ProfileRuntimePort",
    "ProfileOperationSink",
    "createProfileApplicationService",
    "reconcileStatus",
    "createProfileLaunchIntent",
    "createProfileStopIntent",
    "createProfileOperationRecord"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Profile Core must define ${requiredTerm}`);
  }
});

test("profile application service preserves module boundaries", () => {
  const forbiddenImports = [
    "../browser-bridge/",
    "../browser-carriers/",
    "../runtime-adapter/",
    "../diagnostics-center/"
  ];

  for (const forbiddenImport of forbiddenImports) {
    assert.equal(source.includes(forbiddenImport), false, `Profile Core must not import ${forbiddenImport}`);
  }

  assert.equal(source.includes("ExecutionPlan"), false, "Profile Core must not own execution plans");
});
