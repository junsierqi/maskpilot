import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const app = ts.createSourceFile("app.js", readFileSync("src/desktop-ui/artifact/app.js", "utf8"), ts.ScriptTarget.Latest, true);
function controller(name) {
  let result;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) result = node.getText(app);
    ts.forEachChild(node, visit);
  }
  visit(app); assert.ok(result, name); return result;
}
const rows = Array.from({ length: 40 }, (_, i) => ({ id: `fp-${i}`, name: `Template ${i}`, schema: {
  browser: { clientHintsPlatform: "Linux", majorVersion: 149 }, mobile: { mode: "native" },
  locale: { locale: "fr-CA", timezone: "America/Toronto" }, display: { width: 1280, height: 720 },
  hardware: { concurrency: 8, deviceMemory: 16 }, privateValue: "must-not-render" } }));
rows[38] = { id: "fp-38", name: "Missing <schema> [x]" };
rows[39].name = "工作 Android";
rows[39].schema.mobile = { mode: "android", model: "Pixel <7>" };
rows[39].schema.browser.clientHintsPlatform = "Android";

function fixture(locale = "en") {
  const scope = { window: {} }; vm.createContext(scope);
  for (const file of ["model", "locales", "views"]) vm.runInContext(readFileSync(`src/desktop-ui/artifact/${file}.js`, "utf8"), scope);
  const model = scope.window.MaskPilotDesktopModel, dict = scope.window.MaskPilotDesktopLocales[locale];
  const state = { activeView: "fingerprints", fingerprintSearch: "", selectedId: "fp-0", selectedTemplateId: "fp-0", selectedIds: [], actionState: {}, actionFeedback: {} };
  let views;
  const filter = vm.runInNewContext(`(${controller("filterFingerprintRows")})`, { state, fingerprintSearchText: row => views.fingerprintSearchText(row) });
  views = scope.window.MaskPilotDesktopViews.createViews({ model, state, t: key => dict[key] ?? key,
    getActiveView: () => model.views.find(v => v.id === state.activeView), getViewState: () => ({ status: "ready", rows }),
    activeSelectedIds: () => state.selectedIds, getLocalApiConnection: () => undefined, filterFingerprintRows: filter });
  return { state, views, filter, dict };
}

test("Fingerprint workspace compares saved facts in full-width rows and searches the same localized projections literally", () => {
  const original = JSON.stringify(rows);
  for (const locale of ["en", "zh-CN"]) {
    const { state, views, filter, dict } = fixture(locale);
    const html = views.renderMainViews();
    assert.ok(html.includes("data-fingerprint-workspace")); assert.ok(!html.includes("<aside"));
    assert.equal((html.match(/data-template-create/g) || []).length, 1);
    assert.ok(!html.includes('data-action="fingerprint.edit"'));
    assert.equal((html.match(/data-template-summary/g) || []).length, 40);
    assert.equal((html.match(/data-inline-action="fingerprint.edit"/g) || []).length, 40);
    for (const text of ["1280×720", "fr-CA", "America/Toronto", "149", "Pixel &lt;7&gt;", "Missing &lt;schema&gt; [x]", dict["ui.fingerprint.templateMutationHelp"], dict["ui.fingerprint.projectionUnavailable"]]) assert.ok(html.includes(text), text);
    assert.ok(!html.includes("must-not-render"));
    for (const query of ["  工作 ", "pixel <7>", "FP-39", "android"]) {
      state.fingerprintSearch = query; assert.deepEqual(Array.from(filter(rows), r => r.id), ["fp-39"], query);
    }
    for (const query of ["<schema>", "[x]"]) {
      state.fingerprintSearch = query; assert.deepEqual(Array.from(filter(rows), r => r.id), ["fp-38"]);
    }
    for (const query of ["LINUX", "fr-ca", "america/toronto", "1280×720", "16 GB"]) {
      state.fingerprintSearch = query; assert.equal(filter(rows).length, query === "LINUX" ? 38 : 39, query);
    }
    for (const query of [".*", "must-not-render"]) { state.fingerprintSearch = query; assert.equal(filter(rows).length, 0); }
    state.fingerprintSearch = '<schema> "';
    assert.ok(views.renderMainViews().includes('value="&lt;schema&gt; &quot;"'));
    for (const query of ["", " \t ", undefined]) { state.fingerprintSearch = query; assert.equal(filter(rows).length, 40); }
    assert.equal(filter([]).length, 0);
    assert.ok(!views.renderMainViews().includes("ui.fingerprint.search"));
  }
  assert.equal(JSON.stringify(rows), original);
});

test("actual Fingerprint input binding preserves focus, selection and rendered snapshot during sequential typing, clear and no-match", () => {
  const { state, filter, views } = fixture();
  const handlers = {}, input = { value: "", addEventListener: (type, fn) => { handlers[type] = fn; } };
  const cards = rows.map(row => ({ hidden: false, getAttribute: () => row.id }));
  const count = {}, empty = { hidden: true }; let currentRows = rows;
  const document = { activeElement: input, getElementById() {},
    querySelector: s => ({ '[data-search="fingerprints"]': input, "[data-fingerprint-search-status]": count, "[data-fingerprint-search-empty]": empty })[s],
    querySelectorAll: s => s === "[data-template-list] .template-card" ? cards : [] };
  vm.runInNewContext(`${controller("bindFingerprintSearch")} ${controller("bindEvents")} bindEvents();`, {
    document, state, filterFingerprintRows: filter, renderFingerprintSearchStatus: views.renderFingerprintSearchStatus,
    getViewState: () => ({ rows: currentRows }), bindProfileSearch() {}, bindEvidenceSearch() {}, bindActionButtons() {}, bindCookieRowEvents() {} });
  for (const value of ["工", "工作", "工作 Android"]) {
    input.value = value; handlers.input({ target: input });
    assert.equal(cards.filter(c => !c.hidden).length, 1); assert.equal(empty.hidden, true);
    assert.equal(document.activeElement, input); assert.equal(state.selectedId, "fp-0");
  }
  input.value = "no-match"; handlers.input({ target: input }); assert.equal(empty.hidden, false);
  currentRows = [];
  input.value = ""; handlers.search({ target: input });
  assert.equal(cards.filter(c => !c.hidden).length, 40); assert.equal(count.textContent, views.renderFingerprintSearchStatus(40, 40));
  assert.deepEqual(state.selectedIds, []); assert.equal(state.selectedTemplateId, "fp-0");
});

test("actual name and row Edit target the exact record, while Copy creates only an independent unsaved draft", () => {
  const { state } = fixture(), handlers = {}, opened = [], actions = [];
  function button(key, attributes) { return { getAttribute: name => attributes[name], addEventListener: (type, fn) => { handlers[key] = fn; } }; }
  const name = button("name", { "data-template-select": "fp-39" });
  const edit = button("edit", { "data-inline-row": "fp-39", "data-inline-action": "fingerprint.edit" });
  const copy = button("copy", { "data-template-duplicate": "fp-39" });
  const context = { state, resourceNavigationSequence: 0,
    document: { getElementById() {}, querySelector() {}, querySelectorAll: s => ({ "[data-template-select]": [name], "[data-inline-action]": [edit], "[data-template-duplicate]": [copy] })[s] || [] },
    getViewState: () => ({ rows }), runAction: id => actions.push([id, state.selectedId]), openDrawer: (kind, draft) => opened.push({ kind, draft }),
    bindFingerprintSearch() {}, bindProfileSearch() {}, bindEvidenceSearch() {}, bindActionButtons() {}, bindCookieRowEvents() {},
    window: { MaskPilotFingerprintEditor: { hasSavedSchema: schema => Boolean(schema?.browser) } } };
  vm.runInNewContext(`${controller("bindEvents")} bindEvents();`, context);
  let stopped = 0; const event = { stopPropagation() { stopped++; } };
  handlers.name(event); state.selectedId = "fp-0"; handlers.edit(event);
  assert.deepEqual(actions, [["fingerprint.edit", "fp-39"], ["fingerprint.edit", "fp-39"]]); assert.equal(stopped, 2);
  const original = JSON.stringify(rows); handlers.copy(event);
  assert.equal(opened.length, 1); assert.equal(opened[0].kind, "fingerprint"); assert.equal(opened[0].draft.id, "");
  assert.equal(opened[0].draft.name, "工作 Android Copy"); assert.equal(opened[0].draft.schema, rows[39].schema);
  assert.equal(JSON.stringify(rows), original); assert.equal(actions.length, 2);
});
