import "../scripts/artifacts/environment.mjs";
import { readModuleSource } from "./helpers/module-sources.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const source = readModuleSource("runtime-adapter");

test("runtime adapter consumes bridge and carrier contracts only", () => {
  assert.equal(source.includes("../browser-bridge/"), true, "Runtime Adapter must consume Browser Bridge plans");
  assert.equal(source.includes("../browser-carriers/"), true, "Runtime Adapter must consume Browser Carriers");

  const forbiddenImports = [
    "@maskpilot/profile-core",
    "@maskpilot/fingerprint-core",
    "@maskpilot/proxy-core",
    "@maskpilot/runtime-settings",
    "../profile-core/",
    "../fingerprint-core/",
    "../proxy-core/",
    "../runtime-settings/"
  ];

  for (const forbiddenImport of forbiddenImports) {
    assert.equal(source.includes(forbiddenImport), false, `Runtime Adapter must not import ${forbiddenImport}`);
  }
});

test("runtime adapter does not own product planning", () => {
  const forbiddenTerms = ["createExecutionPlan", "createProfile", "createFingerprint", "toRuntimeSettingsBridgeInput"];

  for (const forbiddenTerm of forbiddenTerms) {
    assert.equal(source.includes(forbiddenTerm), false, `Runtime Adapter must not own ${forbiddenTerm}`);
  }
});

test("runtime adapter records process, cdp, shutdown, crash, timeout, and events", () => {
  const requiredTerms = [
    "processId",
    "cdpEndpoint",
    "normal-stop",
    "failed-start",
    "crash",
    "timeout",
    "RuntimeEvent",
    "CarrierExecutionResult",
    "proxyLaunchArgs",
    "--proxy-server="
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Runtime Adapter must include ${requiredTerm}`);
  }
});
