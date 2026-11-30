import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const app = ts.createSourceFile("app.js", readFileSync("src/desktop-ui/artifact/app.js", "utf8"), ts.ScriptTarget.Latest, true);
function controller(name) {
  let source;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) source = node.getText(app);
    ts.forEachChild(node, visit);
  }
  visit(app); assert.ok(source, name); return source;
}
function fixture(locale = "en") {
  const scope = { window: {} };
  for (const file of ["model", "locales", "views"]) vm.runInNewContext(readFileSync(`src/desktop-ui/artifact/${file}.js`, "utf8"), scope);
  const state = { wizardStep: "account", validationErrors: {}, selectedCookieMode: "unchanged", drawer: {
    kind: "profile", status: "open", rowId: "profile", resourceStatus: "ready",
    fields: { name: "Saved profile", fingerprintId: "fp", proxyId: "proxy" } } };
  const rows = { proxies: [{ id: "proxy", name: "Saved proxy", type: "direct" }], fingerprints: [{ id: "fp", name: "Saved fingerprint", schema: { browser: {} } }] };
  const t = key => scope.window.MaskPilotDesktopLocales[locale][key] ?? key;
  let saving = false;
  const views = scope.window.MaskPilotDesktopViews.createViews({ model: scope.window.MaskPilotDesktopModel, state, t,
    getViewState: id => ({ status: "ready", rows: rows[id] ?? [] }),
    isEditorBusy: () => saving, isEditorSaving: () => saving, canSaveEditor: () => !saving });
  return { state, views, t, setSaving: value => { saving = value; } };
}

test("wizard boundary buttons reflect actual navigation and quick-proxy disclosure survives view reconstruction", () => {
  for (const locale of ["en", "zh-CN"]) for (const saving of [false, true]) {
    const { state, views, setSaving } = fixture(locale); setSaving(saving);
    for (const step of ["account", "proxy", "fingerprint", "cookies", "review"]) {
      state.wizardStep = step;
      const html = views.renderProfileDrawer();
      assert.equal(/\bdisabled\b/.test(html.match(/<button id="wizard-prev"[^>]*>/)[0]), saving || step === "account");
      assert.equal(/\bdisabled\b/.test(html.match(/<button id="wizard-next"[^>]*>/)[0]), saving || step === "review");
      assert.match(html, /aria-controls="quick-proxy-box" aria-expanded="false"/);
      assert.match(html, /class="quick-add " id="quick-proxy-box"/);
    }
    state.drawer.quickProxyExpanded = true; state.drawer.fields.quickProxyName = 'Draft "kept"';
    const html = views.renderProfileDrawer();
    assert.match(html, /aria-expanded="true"/); assert.match(html, /class="quick-add open"/);
    assert.match(html, /Draft &quot;kept&quot;/);
  }
});

test("actual bound quick-proxy toggle preserves inputs and focus, with no request or root rerender", () => {
  const handlers = {}, classes = new Set(), group = { classList: { toggle(name, enabled) { enabled ? classes.add(name) : classes.delete(name); } } };
  const button = { attributes: {}, addEventListener: (type, fn) => { handlers[type] = fn; }, setAttribute(name, value) { this.attributes[name] = value; } };
  const form = { entries: [["quickProxyName", "Unsaved proxy"], ["quickProxyUrl", "http://127.0.0.1:1080"]], addEventListener() {} };
  const state = { drawer: { kind: "profile", status: "open", fields: {} } };
  const document = { activeElement: button, getElementById() {}, querySelectorAll: () => [],
    querySelector: selector => ({ "[data-toggle-quick-proxy]": button, "#quick-proxy-box": group, "[data-editor-form]": form })[selector] };
  let busy = false;
  const context = { state, document, isEditorBusy: () => busy, t: key => key,
    FormData: function (form) { return new Map(form.entries); },
    bindFingerprintSearch() {}, bindProfileSearch() {}, bindEvidenceSearch() {}, bindActionButtons() {}, bindCookieRowEvents() {} };
  vm.createContext(context); vm.runInContext(["syncDrawerFieldsFromDom", "toggleQuickProxy", "bindEvents"].map(controller).join("\n") + "\nbindEvents();", context);
  for (const expanded of [true, false, true]) {
    handlers.click(); assert.equal(state.drawer.quickProxyExpanded, expanded);
    assert.equal(classes.has("open"), expanded); assert.equal(button.attributes["aria-expanded"], String(expanded));
    assert.equal(document.activeElement, button); assert.equal(state.drawer.fields.quickProxyName, "Unsaved proxy");
    assert.equal(state.drawer.fields.quickProxyUrl, "http://127.0.0.1:1080"); assert.equal(state.dirtyEditor, undefined);
  }
  busy = true; handlers.click(); assert.equal(state.drawer.quickProxyExpanded, true);
  busy = false; state.drawer.fields.configurationActions = { bindResources: false }; handlers.click(); assert.equal(state.drawer.quickProxyExpanded, true);
});

test("quick-proxy invalid-field navigation reveals collapsed inputs before focusing them", () => {
  const state = { drawer: { quickProxyExpanded: false }, validationErrors: {} }; let focused = 0, renderedExpanded;
  const field = { value: "bad-url", getAttribute: () => "quickProxyUrl", hasAttribute: () => false,
    classList: { add() {} }, scrollIntoView() {}, focus: () => focused++ };
  const context = { state, render: () => { renderedExpanded = state.drawer.quickProxyExpanded; },
    window: { setTimeout: fn => fn() }, document: { querySelector: selector => selector.startsWith("[name=") ? field : { classList: { add() {} } } } };
  vm.createContext(context); vm.runInContext(controller("showInvalidField"), context);
  context.showInvalidField(field, "proxy");
  assert.equal(renderedExpanded, true); assert.equal(focused, 1); assert.equal(state.wizardStep, "proxy");
  assert.equal(field.value, "bad-url"); assert.equal(state.validationErrors.quickProxyUrl, "ui.validation.fieldInvalid");
});

test("Review describes selected resource names and new-proxy intent without revealing proxy credentials", () => {
  for (const locale of ["en", "zh-CN"]) {
    const { state, views, t } = fixture(locale); state.wizardStep = "review";
    let html = views.renderProfileDrawer();
    assert.match(html, /Saved proxy · proxy/); assert.match(html, /Saved fingerprint · fp/);
    state.drawer.fields.quickProxyName = "New <proxy>";
    state.drawer.fields.quickProxyUrl = "http://private-user:private-password@127.0.0.1:1080";
    state.drawer.fields.startupUrl = "https://example.test/?a=1&b=2";
    html = views.renderProfileDrawer();
    const review = html.slice(html.indexOf('id="profile-review"'));
    assert.ok(review.includes(t("ui.profileWizard.quickProxyPending"))); assert.match(review, /New &lt;proxy&gt;/);
    assert.doesNotMatch(review, /private-password|private-user|Saved proxy · proxy/);
    assert.match(review, /https:\/\/example.test\/\?a=1&amp;b=2/);
    state.drawer.fields.quickProxyName = " \t "; state.drawer.fields.quickProxyUrl = " "; state.drawer.fields.proxyId = "missing";
    assert.ok(views.renderProfileDrawer().includes("missing"));
  }
});
