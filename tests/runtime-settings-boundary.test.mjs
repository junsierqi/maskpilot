import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "runtime-settings", "index.ts"), "utf8");

test("runtime settings does not import bridge, carrier, runtime adapter, or fingerprint modules", () => {
  const forbiddenImports = [
    "@maskpilot/browser-bridge",
    "@maskpilot/browser-carriers",
    "@maskpilot/runtime-adapter",
    "@maskpilot/fingerprint-core",
    "../browser-bridge/",
    "../browser-carriers/",
    "../runtime-adapter/",
    "../fingerprint-core/"
  ];

  for (const forbiddenImport of forbiddenImports) {
    assert.equal(source.includes(forbiddenImport), false, `Runtime Settings must not import ${forbiddenImport}`);
  }
});

test("runtime settings owns launch policy without launching browsers", () => {
  const requiredTerms = [
    "BrowserTarget",
    "RuntimePathPolicy",
    "chromiumSourceRoot",
    "chromiumBuildOutputRoot",
    "productExecutablePath",
    "RuntimeLaunchArgsPolicy",
    "RuntimeExtensionPolicy",
    "CertificateErrorPolicy",
    "browserUiLocale",
    "allowedCarriers",
    "filterRuntimeArgs"
  ];

  for (const term of requiredTerms) {
    assert.equal(source.includes(term), true, `Runtime Settings must include ${term}`);
  }
});

test("runtime settings filters startup args and avoids execution ownership", () => {
  const forbiddenTerms = ["launchBrowser", "createExecutionPlan", "executeCarrierRequirement", "startProcess"];

  for (const forbiddenTerm of forbiddenTerms) {
    assert.equal(source.includes(forbiddenTerm), false, `Runtime Settings must not own ${forbiddenTerm}`);
  }

  assert.equal(source.includes("--no-sandbox"), true, "Runtime Settings must define blocked startup args");
});
