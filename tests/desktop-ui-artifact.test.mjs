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
  assert.equal(appSource.includes("fetch("), false, "Static artifact must not require a dev server fetch path");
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
  assert.equal(css.includes("@media (max-width: 900px)"), true);
  assert.equal(css.includes("@media (max-width: 620px)"), true);
  assert.equal(css.includes("contentGrid"), true);
  assert.equal(appSource.includes("data-status-poll"), true);
  assert.equal(appSource.includes("data-action"), true);
  assert.equal(appSource.includes("data-row-id"), true);
});
