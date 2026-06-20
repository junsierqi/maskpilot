import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import vm from "node:vm";
import test from "node:test";

const artifactDir = join(process.cwd(), "src", "desktop-ui", "artifact");
const html = readFileSync(join(artifactDir, "index.html"), "utf8");
const css = readFileSync(join(artifactDir, "styles.css"), "utf8");
const appSource = readFileSync(join(artifactDir, "app.js"), "utf8");
const modelSource = readFileSync(join(artifactDir, "model.js"), "utf8");
const localesSource = readFileSync(join(artifactDir, "locales.js"), "utf8");

function loadArtifactData() {
  const context = { window: {} };
  vm.createContext(context);
  vm.runInContext(modelSource, context);
  vm.runInContext(localesSource, context);
  return {
    model: context.window.MaskPilotDesktopModel,
    locales: context.window.MaskPilotDesktopLocales
  };
}

test("desktop ui artifact is directly runnable as static files", () => {
  assert.equal(html.includes('<main id="app"'), true);
  assert.equal(html.includes("./model.js"), true);
  assert.equal(html.includes("./locales.js"), true);
  assert.equal(html.includes("./app.js"), true);
  assert.equal(appSource.includes("fetch("), true, "Desktop artifact must support live Automation API projections");
});

test("desktop ui artifact renders from projection model and localization keys", () => {
  const { model, locales } = loadArtifactData();
  const textKeys = [
    ...model.navigation.map((item) => item.labelKey),
    ...model.views.flatMap((view) => [view.titleKey, view.emptyKey]),
    ...model.actions.map((action) => action.labelKey),
    ...model.statusPolls.map((poll) => poll.labelKey)
  ];

  for (const locale of model.supportedLocales) {
    for (const key of textKeys) {
      assert.equal(typeof locales[locale][key], "string", `${locale} must define ${key}`);
    }
  }

  assert.equal(model.source, "automation-api-projections");
  assert.equal(model.projectionEndpoints.profiles, "/v1/profiles");
  assert.equal(model.projectionEndpoints.auditEvents, "/v1/audit-events");
  assert.equal(model.profileWorkspace.columns.length >= 8, true);
  assert.equal(appSource.includes("ui.views.profiles"), false, "Renderer should consume keys from the model instead of hardcoding view labels");
});

test("desktop ui artifact covers required workflows and views", () => {
  const { model } = loadArtifactData();
  const viewIds = model.views.map((view) => view.id);
  const actionIds = model.actions.map((action) => action.id);
  const pollIds = model.statusPolls.map((poll) => poll.id);

  for (const viewId of ["profiles", "proxies", "browserStorage", "diagnostics", "settings", "logs", "audit"]) {
    assert.equal(viewIds.includes(viewId), true, `Artifact must render ${viewId}`);
  }

  for (const actionId of ["profile.start", "profile.stop", "profile.diagnose", "proxy.check", "browserStorage.importCookies", "browserStorage.exportCookies", "browserStorage.clear"]) {
    assert.equal(actionIds.includes(actionId), true, `Artifact must expose ${actionId}`);
  }

  assert.equal(pollIds.includes("profiles.runtime"), true);
  assert.equal(pollIds.includes("diagnostics.reports"), true);
});

test("desktop profiles view is a multi-profile workspace", () => {
  const { model, locales } = loadArtifactData();
  const profileView = model.views.find((view) => view.id === "profiles");
  const actionIds = model.actions.map((action) => action.id);
  const profileEdit = model.actions.find((action) => action.id === "profile.edit");
  const batchActions = model.actions.filter((action) => action.batch).map((action) => action.id);

  assert.deepEqual(Array.from(profileView.actions), ["profile.create", "profile.batchStart", "profile.batchStop", "profile.batchDiagnose"]);
  for (const actionId of ["profile.edit", "profile.start", "profile.stop", "profile.diagnose"]) {
    assert.equal(profileView.actions.includes(actionId), false, `${actionId} must stay row-bound instead of rendering as an ambiguous toolbar action`);
  }
  assert.equal(profileView.actions.includes("profile.batchStart"), true);
  assert.equal(profileView.actions.includes("profile.batchStop"), true);
  assert.equal(profileView.actions.includes("profile.batchDiagnose"), true);
  assert.equal(profileEdit.status, "active");
  assert.equal(profileEdit.endpoint, "/v1/profiles/{profileId}");

  for (const actionId of ["profile.batchStart", "profile.batchStop", "profile.batchDiagnose"]) {
    assert.equal(actionIds.includes(actionId), true, `Artifact must expose ${actionId}`);
    assert.equal(batchActions.includes(actionId), true, `${actionId} must be marked as a batch action`);
  }

  for (const columnId of ["fingerprint", "proxy", "storage", "runtime", "diagnostics"]) {
    assert.equal(model.profileWorkspace.columns.some((column) => column.id === columnId), true, `Profile workspace must include ${columnId}`);
  }
  assert.equal(model.profileWorkspace.columns.some((column) => column.id === "actions"), true, "Profile workspace must include an actions header");

  for (const locale of model.supportedLocales) {
    assert.equal(typeof locales[locale]["ui.profile.workspace"], "string");
    assert.equal(typeof locales[locale]["ui.actions.profile.batchStart"], "string");
  }

  assert.equal(appSource.includes("data-profile-workspace"), true);
  assert.equal(appSource.includes("data-profile-select"), true);
  assert.equal(appSource.includes("state.selectedIds"), true);
  assert.equal(appSource.includes("action.batch"), true);
  assert.equal(appSource.includes("data-inline-action"), true);
  assert.equal(appSource.includes("data-resource-action"), true);
  assert.equal(appSource.includes("renderBoundResource"), true);
  assert.equal(appSource.includes("renderCompactResource"), true);
  assert.equal(appSource.includes("profileSelectionBar"), false);
  assert.equal(appSource.includes("profileDetail"), false);
  assert.equal(appSource.includes("renderProfileDrawer"), true);
  assert.equal(appSource.includes("renderAssetDrawer"), true);
  assert.equal(css.includes("profile-workspace"), true);
  assert.equal(css.includes("position: sticky"), true);
  assert.equal(css.includes("profileSelectionBar"), false);
  assert.equal(css.includes("#profile-drawer"), true);
  assert.equal(css.includes("#asset-drawer"), true);
});

test("desktop profile row runtime action is state driven", () => {
  assert.equal(appSource.includes("runtimeActionFor(row)"), true);
  assert.equal(appSource.includes("row.statusKey === \"ui.status.running\" ? \"profile.stop\" : \"profile.start\""), true);
  assert.equal(appSource.includes("isActionDisabled(action)"), true);
  assert.equal(appSource.includes("isStartableProfile"), true);
  assert.equal(appSource.includes("isRunningProfile"), true);
  assert.equal(appSource.includes("[\"profile.start\", \"profile.stop\", \"profile.diagnose\"].map"), false);
  assert.equal(appSource.includes("renderInlineAction(\"profile.edit\", row, \"secondary\")"), true);
  assert.equal(appSource.includes("renderInlineAction(\"profile.diagnose\", row, \"secondary\")"), true);
  assert.equal(appSource.includes("data-action-tone=\"${escapeHtml(tone)}\""), true);
  assert.equal(css.includes('.icon-button[data-action-tone="runtime"]'), true);
});

test("desktop ui enables only actions with bounded product paths", () => {
  const { model } = loadArtifactData();
  const activeActions = [
    "profile.create",
    "proxy.create",
    "proxy.check"
  ];

  for (const actionId of activeActions) {
    const action = model.actions.find((entry) => entry.id === actionId);
    assert.equal(action?.status, "active", `${actionId} must render as active because its bounded Local API path exists`);
  }

  for (const actionId of ["profile.edit", "fingerprint.edit", "proxy.edit"]) {
    const action = model.actions.find((entry) => entry.id === actionId);
    assert.equal(action?.status, "active", `${actionId} must render as active because its bounded update path is implemented`);
    assert.equal(action?.method, "PATCH", `${actionId} must save through a bounded PATCH route`);
  }

  const settingsUpdate = model.actions.find((entry) => entry.id === "settings.update");
  const storageActions = ["browserStorage.importCookies", "browserStorage.exportCookies", "browserStorage.clear"].map((actionId) => model.actions.find((entry) => entry.id === actionId));
  for (const action of storageActions) {
    assert.equal(action?.status, "planned", `${action?.id} must stay planned until a running Browser Storage runtime path is wired`);
  }
  assert.equal(settingsUpdate?.status, "planned", "settings.update must remain planned until runtime settings write support exists");
  assert.equal(appSource.includes('action.status !== "active"'), true);
  assert.equal(appSource.includes("data-action-status"), true);
  assert.equal(appSource.includes("disabled ? \"disabled\""), true);
});

test("desktop ui covers complete edit and management workflows", () => {
  for (const requiredTerm of [
    "renderProfileWizard",
    "validationErrors",
    "syncDrawerFieldsFromDom",
    "findInvalidField",
    "showInvalidField",
    "options.silent && state.drawer.status === \"open\"",
    "renderTemplateEditor",
    "template-card-actions",
    "renderDrawerCloseButton",
    "renderStorageView",
    "syncCookieRowsFromDom",
    "storageActionBody",
    "maybeCreateQuickProxy",
    "maybeImportInitialCookies",
    "fingerprintSchemaFromForm",
    "validateAllWizardSteps",
    "renderSettingsCard",
    "renderOperationsView",
    "data-cookie-profile-select",
    "data-template-duplicate",
    "data-profile-randomize",
    "data-diagnostics-filter"
  ]) {
    assert.equal(appSource.includes(requiredTerm), true, `Desktop UI must include ${requiredTerm}`);
  }
  assert.equal(appSource.includes("novalidate"), true, "Profile wizard must route invalid submit through the renderer validation flow");
  assert.equal(css.includes(".field-error"), true, "Profile wizard must provide visible field-level errors");
});

test("desktop profile rows carry bound resource projections", () => {
  const { model } = loadArtifactData();
  const sampleProfile = model.sampleRows.profiles[0];

  for (const field of ["fingerprintId", "fingerprintName", "proxyId", "proxyName", "browserStorageId", "browserStorageName", "runtimeSettingsId", "runtimeName", "diagnosticsKey"]) {
    assert.equal(typeof sampleProfile[field], "string", `Profile row must carry ${field}`);
  }

  for (const projectionTerm of ["fingerprintId", "fingerprintName", "proxyId", "proxyName", "browserStorageId", "browserStorageName", "runtimeSettingsId", "runtimeName", "diagnosticsKey"]) {
    assert.equal(appSource.includes(projectionTerm), true, `Renderer must normalize ${projectionTerm}`);
  }

  for (const referenceTerm of ["payload?.profiles", "item.references?.fingerprintId", "item.references?.proxyId", "item.references?.browserStorageId", "item.references?.runtimeSettingsId"]) {
    assert.equal(appSource.includes(referenceTerm), true, `Renderer must normalize real Local API term ${referenceTerm}`);
  }
});

test("desktop profile workspace refreshes live status and exposes resource entry points", () => {
  const { model, locales } = loadArtifactData();
  const profileRuntimePoll = model.statusPolls.find((poll) => poll.id === "profiles.runtime");

  assert.equal(profileRuntimePoll?.intervalMs, 1000, "Profile runtime status must refresh quickly after user-visible lifecycle changes");

  for (const requiredTerm of [
    "syncStatusPolling",
    "window.setInterval",
    "loadActiveView({ force: true, silent: true })",
    "data-resource-view",
    "data-resource-id",
    "ui.actions.resource.fingerprint",
    "ui.actions.resource.proxy",
    "ui.actions.resource.storage",
    "ui.actions.resource.runtime"
  ]) {
    assert.equal(appSource.includes(requiredTerm) || localesSource.includes(requiredTerm), true, `Desktop UI must include ${requiredTerm}`);
  }

  for (const locale of ["en", "zh-CN"]) {
    assert.equal(typeof locales[locale]["ui.actions.resource.fingerprint"], "string");
    assert.equal(typeof locales[locale]["ui.actions.resource.proxy"], "string");
    assert.equal(typeof locales[locale]["ui.actions.resource.storage"], "string");
    assert.equal(typeof locales[locale]["ui.actions.resource.runtime"], "string");
  }

  assert.equal(css.includes(".resource-link"), true);
  assert.equal(css.includes(".resource-chip"), true);
});

test("desktop profile actions use icon-only controls instead of placeholder glyphs", () => {
  assert.equal(appSource.includes("iconSvg("), true);
  assert.equal(appSource.includes("aria-label=\"${escapeHtml(t(action.labelKey))}\""), true);
  assert.equal(appSource.includes("escapeHtml(icon(action.icon))"), false);
  assert.equal(appSource.includes("play: \">\""), false);
  assert.equal(appSource.includes("stop: \"[]\""), false);
  assert.equal(appSource.includes("activity: \"~\""), false);
  assert.equal(css.includes(".icon-button svg"), true);
});

test("desktop drawer close controls use one component pattern", () => {
  assert.equal(appSource.includes("renderDrawerCloseButton"), true, "Drawers must render close controls through one helper");
  assert.equal(appSource.includes('class="button secondary drawer-close"'), true, "Drawer close controls must use the shared text button close component");
  assert.equal(appSource.includes('${escapeHtml(t("ui.editor.close"))}'), true, "Drawer close controls must render the localized Close label");
  assert.equal(appSource.includes('icon("close")'), false, "Drawer close controls must not mix text Close with a separate close icon treatment");
  assert.equal(appSource.includes(">x</button>"), false, "Asset drawer must not use a raw x text close control");
});

test("desktop ui artifact does not import product modules or own business logic", () => {
  const combined = [html, css, appSource, modelSource, localesSource].join("\n");
  const forbiddenTerms = [
    "../profile-core/",
    "../fingerprint-core/",
    "../browser-bridge/",
    "../browser-carriers/",
    "../runtime-adapter/",
    "../diagnostics-center/",
    "../persistence/",
    "createExecutionPlan",
    "validateFingerprint",
    "runCdpCommand",
    "applyPatchset"
  ];

  for (const forbiddenTerm of forbiddenTerms) {
    assert.equal(combined.includes(forbiddenTerm), false, `Desktop artifact must not include ${forbiddenTerm}`);
  }
});

test("desktop ui artifact includes responsive layout and inspection targets", () => {
  assert.equal(css.includes("@media (max-width: 1100px)"), true);
  assert.equal(css.includes("@media (max-width: 760px)"), true);
  assert.equal(css.includes("workspace-grid"), true);
  assert.equal(appSource.includes("data-status-poll"), true);
  assert.equal(appSource.includes("data-action"), true);
  assert.equal(appSource.includes("data-row-id"), true);
});

test("desktop ui artifact supports live loading error and offline fallback states", () => {
  const requiredTerms = [
    "loadActiveView",
    "readProjectionRows",
    "requestJson",
    "normalizeProjectionRows",
    "resolveEndpoint",
    "state.viewStates",
    "ui.state.loading",
    "ui.state.error",
    "ui.state.offline",
    "model.sampleRows"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(appSource.includes(requiredTerm) || modelSource.includes(requiredTerm) || localesSource.includes(requiredTerm), true, `Desktop UI artifact must include ${requiredTerm}`);
  }
});

test("desktop ui artifact keeps live adapter bounded to automation api projections", () => {
  const forbiddenTerms = ["validateFingerprint", "createExecutionPlan", "executeCarrierRequirement", "applyExecutionPlanWithCarriers"];

  for (const forbiddenTerm of forbiddenTerms) {
    assert.equal(appSource.includes(forbiddenTerm), false, `Desktop UI live adapter must not own ${forbiddenTerm}`);
  }

  assert.equal(appSource.includes("Bearer "), false, "Renderer must not hardcode secret tokens");
  assert.equal(appSource.includes("model.api.requestIdHeader"), true);
});
