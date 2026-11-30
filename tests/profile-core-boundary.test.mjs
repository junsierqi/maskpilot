import "../scripts/artifacts/environment.mjs";
import { readModuleSource } from "./helpers/module-sources.mjs";
import assert from "node:assert/strict";
import test from "node:test";

test("profile core does not import execution or diagnostics modules", () => {
  const source = readModuleSource("profile-core");
  const forbiddenImports = [
    "@maskpilot/browser-bridge",
    "@maskpilot/browser-carriers",
    "@maskpilot/runtime-adapter",
    "@maskpilot/diagnostics-center",
    "../browser-bridge/",
    "../browser-carriers/",
    "../runtime-adapter/",
    "../diagnostics-center/"
  ];

  for (const forbiddenImport of forbiddenImports) {
    assert.equal(source.includes(forbiddenImport), false, `Profile Core must not import ${forbiddenImport}`);
  }
});

test("profile launch intent stays a product request, not an execution plan", () => {
  const source = readModuleSource("profile-core");

  assert.equal(source.includes("ExecutionPlan"), false, "Profile Core must not own ExecutionPlan");
  assert.equal(source.includes("carrier"), false, "Profile Core must not model carrier details");
});
