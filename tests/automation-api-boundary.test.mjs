import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "automation-api", "index.ts"), "utf8");

test("automation api does not import execution modules directly", () => {
  const forbiddenImports = [
    "@maskpilot/browser-carriers",
    "@maskpilot/runtime-adapter",
    "../browser-carriers/",
    "../runtime-adapter/"
  ];

  for (const forbiddenImport of forbiddenImports) {
    assert.equal(source.includes(forbiddenImport), false, `Automation API must not import ${forbiddenImport}`);
  }
});

test("automation api routes product actions through official modules", () => {
  const requiredRoutes = ["Profile Core", "Fingerprint Core", "Browser Bridge", "Diagnostics Center", "Desktop UI"];

  for (const requiredRoute of requiredRoutes) {
    assert.equal(source.includes(requiredRoute), true, `Automation API must route through ${requiredRoute}`);
  }

  assert.equal(source.includes("routes-through-product-modules"), true, "Automation API must document shared behavior routing");
});

test("automation api does not expose carrier or raw browser shortcuts as stable actions", () => {
  const forbiddenStableTerms = ["patchProfile", "hookProfile", "injectScript", "runCdpCommand", "launchExternalChrome"];

  for (const forbiddenStableTerm of forbiddenStableTerms) {
    assert.equal(source.includes(forbiddenStableTerm), false, `Automation API must not expose ${forbiddenStableTerm}`);
  }

  assert.equal(source.includes("rawCdpPublicContract: false"), true, "Raw CDP must not be a public contract");
  assert.equal(
    source.includes("externalBrowserLauncherContract: false"),
    true,
    "External browser launch must not be the Automation API product path"
  );
});
