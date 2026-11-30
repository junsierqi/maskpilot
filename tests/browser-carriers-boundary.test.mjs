import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "browser-carriers", "index.ts"), "utf8");

test("browser carriers do not import product data modules directly", () => {
  const forbiddenImports = [
    "@maskpilot/fingerprint-core",
    "@maskpilot/profile-core",
    "@maskpilot/browser-storage",
    "@maskpilot/proxy-core",
    "@maskpilot/runtime-settings",
    "../fingerprint-core/",
    "../profile-core/",
    "../browser-storage/",
    "../proxy-core/",
    "../runtime-settings/"
  ];

  for (const forbiddenImport of forbiddenImports) {
    assert.equal(source.includes(forbiddenImport), false, `Browser Carriers must not import ${forbiddenImport}`);
  }
});

test("browser carriers consume bridge requirements instead of creating plans", () => {
  const forbiddenTerms = ["createExecutionPlan", "FingerprintSchema", "BrowserBridgeInput"];

  for (const forbiddenTerm of forbiddenTerms) {
    assert.equal(source.includes(forbiddenTerm), false, `Browser Carriers must not own ${forbiddenTerm}`);
  }

  assert.equal(source.includes("CarrierRequirement"), true, "Browser Carriers must consume CarrierRequirement");
});
