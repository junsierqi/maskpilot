import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "browser-bridge", "index.ts"), "utf8");

test("browser bridge does not import carrier or runtime implementations", () => {
  const forbiddenImports = [
    "@maskpilot/browser-carriers",
    "@maskpilot/runtime-adapter",
    "../browser-carriers/",
    "../runtime-adapter/"
  ];

  for (const forbiddenImport of forbiddenImports) {
    assert.equal(source.includes(forbiddenImport), false, `Browser Bridge must not import ${forbiddenImport}`);
  }
});

test("browser bridge exposes planning only", () => {
  const forbiddenImplementationTerms = ["applyPatch", "installHook", "injectScript", "sendCdpCommand", "launchBrowser"];

  for (const term of forbiddenImplementationTerms) {
    assert.equal(source.includes(term), false, `Browser Bridge must not implement ${term}`);
  }
});
