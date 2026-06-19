import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "automation-api", "index.ts"), "utf8");

test("local management api covers durable product resources", () => {
  const resources = [
    "profiles",
    "fingerprints",
    "fingerprintTemplates",
    "browserStorage",
    "proxies",
    "runtimeSettings",
    "diagnostics",
    "launchLogs",
    "auditEvents"
  ];

  for (const resource of resources) {
    assert.equal(source.includes(`"${resource}"`), true, `Local Management API must include ${resource}`);
  }
});

test("local management api defines request, auth, error, compatibility, and idempotency metadata", () => {
  const requiredTerms = [
    "x-maskpilot-request-id",
    "x-maskpilot-token",
    "structured-json",
    "coarse-grained-local-token-scopes",
    "Idempotency-Key",
    "x-maskpilot-idempotency-replay",
    "breakingChangesRequireNamespaceChange",
    "additiveFieldsAllowed",
    "rawCarrierActionsExposed: false"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Local Management API must define ${requiredTerm}`);
  }
});

test("local management api preserves product module ownership", () => {
  const requiredRoutes = [
    "Profile Core",
    "Fingerprint Core",
    "Browser Storage",
    "Proxy Core",
    "Runtime Settings",
    "Diagnostics Center",
    "Persistence Infrastructure"
  ];

  for (const requiredRoute of requiredRoutes) {
    assert.equal(source.includes(requiredRoute), true, `Local Management API must route through ${requiredRoute}`);
  }

  assert.equal(source.includes("renders-api-projections"), true, "Desktop UI must render API projections");
  assert.equal(source.includes("routes-through-product-modules"), true, "Automation API must route through product modules");
});

test("local management api does not expose browser carrier shortcuts", () => {
  const forbiddenTerms = ["patchProfile", "hookProfile", "injectScript", "runCdpCommand", "carrierShortcut"];

  for (const forbiddenTerm of forbiddenTerms) {
    assert.equal(source.includes(forbiddenTerm), false, `Local Management API must not expose ${forbiddenTerm}`);
  }
});
