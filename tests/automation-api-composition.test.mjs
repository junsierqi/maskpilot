import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "automation-api", "composition.ts"), "utf8");

test("application composition root wires approved services", () => {
  const requiredTerms = [
    "createMaskPilotApplication",
    "MaskPilotApplication",
    "createProfileApplicationService",
    "createExecutionPlan",
    "createRuntimeExecutionBridge",
    "createDiagnosticsRunner",
    "createBrowserStorageService",
    "createProxyManagementService"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Composition root must include ${requiredTerm}`);
  }
});

test("application composition root does not create a new module or import desktop ui", () => {
  const forbiddenTerms = [
    "../desktop-ui/",
    "@maskpilot/desktop-ui",
    "Application Core",
    "Composition Core",
    "Service Layer"
  ];

  for (const forbiddenTerm of forbiddenTerms) {
    assert.equal(source.includes(forbiddenTerm), false, `Composition root must not introduce ${forbiddenTerm}`);
  }
});

test("application composition root preserves profile driven workflow", () => {
  const requiredTerms = [
    "seedProfileResources",
    "ProfileRuntimePort",
    "launch(intent)",
    "diagnosticsForProfile",
    "runtimeSettingsId",
    "browserStorageId",
    "proxyId",
    "fingerprintId"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Composition root must preserve ${requiredTerm}`);
  }
});

test("application composition reconciles live runtime status", () => {
  const requiredTerms = [
    "const live = await runtime.status(active.id)",
    "live.status === \"stopped\"",
    "live.status === \"crashed\"",
    "live.status === \"failed\" || live.status === \"timeout\""
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Composition status reconciliation must include ${requiredTerm}`);
  }
});
