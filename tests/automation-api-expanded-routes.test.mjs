import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "automation-api", "index.ts"), "utf8");

test("local automation service exposes expanded module ports", () => {
  const requiredTerms = [
    "AutomationProxyPort",
    "AutomationBrowserStoragePort",
    "AutomationDiagnosticsPort",
    "AutomationRuntimePort",
    "AutomationOperationalEvidencePort",
    "proxyPort",
    "browserStoragePort",
    "diagnosticsPort",
    "runtimePort",
    "operationalEvidencePort"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Automation API must define ${requiredTerm}`);
  }
});

test("local automation service routes proxy storage diagnostics runtime and evidence paths", () => {
  const requiredRoutes = [
    "/profiles/{profileId}/launch",
    "/profiles/{profileId}/stop",
    "/profiles/{profileId}/runtime-status",
    "/profiles/{profileId}/browser-control",
    "/profiles/{profileId}/diagnostics",
    "/profiles/{profileId}/launch-logs",
    "/profiles/{profileId}/audit-events",
    "/profiles/{profileId}/proxy",
    "/proxies/{proxyId}",
    "/proxies/{proxyId}/check",
    "/browser-storage/{browserStorageId}/import-cookies",
    "/browser-storage/{browserStorageId}/export-cookies",
    "/browser-storage/{browserStorageId}/clear"
  ];

  for (const requiredRoute of requiredRoutes) {
    assert.equal(source.includes(requiredRoute), true, `Automation API must route ${requiredRoute}`);
  }
});

test("expanded local automation routes preserve shared auth error and idempotency behavior", () => {
  assert.equal(source.includes("MP_AUTOMATION_UNAVAILABLE"), true);
  assert.equal(source.includes("AutomationRouteUnavailableError"), true);
  assert.equal(source.includes("requirePort"), true);
  assert.equal(source.includes("matchPath"), true);
  assert.equal(source.includes("idempotencyCache"), true);
  assert.equal(source.includes("Missing required scope"), true);
});

test("expanded local automation routes do not import runtime or carrier implementations", () => {
  assert.equal(source.includes("../browser-carriers/"), false);
  assert.equal(source.includes("../runtime-adapter/"), false);
  assert.equal(source.includes("rawCdpCommand"), false);
  assert.equal(source.includes("launchExternalChrome"), false);
});
