import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "browser-storage", "index.ts"), "utf8");

test("browser storage does not import fingerprint or execution modules", () => {
  const forbiddenImports = [
    "@maskpilot/fingerprint-core",
    "@maskpilot/browser-bridge",
    "@maskpilot/browser-carriers",
    "@maskpilot/runtime-adapter",
    "../fingerprint-core/",
    "../browser-bridge/",
    "../browser-carriers/",
    "../runtime-adapter/"
  ];

  for (const forbiddenImport of forbiddenImports) {
    assert.equal(source.includes(forbiddenImport), false, `Browser Storage must not import ${forbiddenImport}`);
  }
});

test("browser storage owns required storage areas", () => {
  const requiredAreas = ["cookies", "localStorage", "indexedDB", "cache", "serviceWorkers", "sessionData"];

  for (const area of requiredAreas) {
    assert.equal(source.includes(`"${area}"`), true, `Browser Storage must include ${area}`);
  }
});

test("browser storage represents import export clear isolation and sensitive handling", () => {
  const requiredTerms = ["import", "export", "clear", "isolationKey", "redactCookieSnapshot", "encrypt"];

  for (const term of requiredTerms) {
    assert.equal(source.includes(term), true, `Browser Storage must represent ${term}`);
  }

  assert.equal(source.includes("Fingerprint"), false, "Browser Storage must not define fingerprint concepts");
});
