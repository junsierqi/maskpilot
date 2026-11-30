import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { tsImport } from "tsx/esm/api";

const source = readFileSync(join(process.cwd(), "src", "desktop-ui", "index.ts"), "utf8");

test("complete environment actions expose available maintained management projections", async () => {
  const { buildDesktopUiModel } = await tsImport("../src/desktop-ui/index.ts", import.meta.url);
  const model = buildDesktopUiModel();
  for (const id of ["profile.export", "profile.import"]) {
    const action = model.actions.find(x => x.id === id);
    assert.equal(action.status, "available"); assert.equal(action.resource, "profiles"); assert.ok(action.routeThrough.includes("Profile Core"));
    assert.equal(action.endpointPath, id === "profile.export" ? "/v1/profiles/{profileId}/export" : "/v1/profiles/import");
  }
});

test("desktop ui imports automation projections only", () => {
  const forbiddenImports = [
    "../profile-core/",
    "../fingerprint-core/",
    "../browser-bridge/",
    "../browser-carriers/",
    "../runtime-adapter/",
    "../diagnostics-center/",
    "../persistence/"
  ];

  for (const forbiddenImport of forbiddenImports) {
    assert.equal(source.includes(forbiddenImport), false, `Desktop UI must not import ${forbiddenImport}`);
  }

  assert.equal(source.includes("../automation-api/index.js"), true, "Desktop UI must use Automation API projections");
});

test("desktop ui defines profile, proxy, settings, storage, diagnostics, and status workflows", () => {
  const requiredTerms = [
    "profile.create",
    "profile.edit",
    "profile.start",
    "profile.stop",
    "profile.diagnose",
    "proxy.create",
    "proxy.delete",
    "proxy.check",
    "proxy.batchCheck",
    "browserStorage.importCookies",
    "browserStorage.exportCookies",
    "browserStorage.clear",
    "settings.update",
    "diagnostics.export",
    "diagnostics.compare",
    "auditEvents",
    "profiles.runtime",
    "diagnostics.reports"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Desktop UI must define ${requiredTerm}`);
  }
});

test("desktop ui uses localization keys instead of committed user-facing labels", () => {
  assert.equal(source.includes("requiredTextKeys"), true, "Desktop UI must expose required text keys");
  assert.equal(source.includes("renderDesktopShell"), true, "Desktop UI must expose a renderer shell");
  assert.equal(source.includes("data-i18n"), true, "Desktop UI shell must render i18n references");
  assert.equal(source.includes("ui.actions.profile.create"), true, "Desktop UI must use localization keys");
  assert.equal(source.includes("label: \"Create profile\""), false, "Desktop UI must not hardcode user-facing action labels");
  assert.equal(source.includes("title: \"Diagnostics\""), false, "Desktop UI must not hardcode user-facing view labels");
  assert.equal(source.includes(">Profiles<"), false, "Desktop UI shell must not render hardcoded view labels");
});

test("desktop ui is rendering and projection state, not business logic", () => {
  const forbiddenBusinessFunctions = [
    "validateFingerprint",
    "generateExecutionPlan",
    "launchBrowser",
    "runCdpCommand",
    "injectScript",
    "applyPatchset",
    "saveProfileRecord"
  ];

  for (const forbiddenBusinessFunction of forbiddenBusinessFunctions) {
    assert.equal(source.includes(forbiddenBusinessFunction), false, `Desktop UI must not own ${forbiddenBusinessFunction}`);
  }

  assert.equal(source.includes("source: \"automation-api-projections\""), true, "Desktop UI must declare projection source");
  assert.equal(source.includes("dataSource: \"api-projection\""), true, "Desktop UI views must use API projections");
  assert.equal(source.includes("dataBindings"), true, "Desktop UI shell must expose API projection bindings");
});
