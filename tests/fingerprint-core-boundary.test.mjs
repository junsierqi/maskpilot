import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "fingerprint-core", "index.ts"), "utf8");

test("fingerprint core does not import execution modules", () => {
  const forbiddenImports = [
    "@maskpilot/browser-bridge",
    "@maskpilot/browser-carriers",
    "@maskpilot/runtime-adapter",
    "../browser-bridge/",
    "../browser-carriers/",
    "../runtime-adapter/"
  ];

  for (const forbiddenImport of forbiddenImports) {
    assert.equal(source.includes(forbiddenImport), false, `Fingerprint Core must not import ${forbiddenImport}`);
  }
});

test("fingerprint schema does not model execution mechanisms", () => {
  const forbiddenTerms = ["ExecutionPlan", "carrier", "patch", "hook", "inject", "CDP", "args", "proxy"];
  const schemaBlock = source.slice(source.indexOf("export interface FingerprintSchema"), source.indexOf("export interface DeviceProfileCatalogEntry"));

  for (const forbiddenTerm of forbiddenTerms) {
    assert.equal(schemaBlock.includes(forbiddenTerm), false, `Fingerprint schema must not model ${forbiddenTerm}`);
  }
});
