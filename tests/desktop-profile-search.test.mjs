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
  visit(app);
  assert.ok(source, `actual renderer must define ${name}`);
  return source;
}

const rows = [
  { id: "profile-122", name: "工作 Android", fingerprintName: "Pixel 7", fingerprintId: "fp-122", proxyName: "Paris", proxyId: "proxy-a", browserStorageName: "Session A", browserStorageId: "store-a", runtimeName: "Native locale", runtimeSettingsId: "settings-a", notes: "private-note" },
  { id: "profile-149", name: "Desktop <test> [x]", fingerprintName: "Desktop", proxyName: "Direct" },
  { id: "profile-empty", name: "Minimal" }
];

test("Profile Search matches actual identity and resource projections literally without mutating records", () => {
  const state = { profileSearch: "" };
  const filter = vm.runInNewContext(`(${controller("filterProfileRows")})`, { state });
  const before = JSON.stringify(rows);
  for (const query of ["  PIXEL 7 ", "工作", "profile-122", "fp-122", "PARIS", "proxy-a", "session a", "store-a", "native locale", "settings-a"]) {
    state.profileSearch = query;
    assert.deepEqual(Array.from(filter(rows), row => row.id), ["profile-122"], query);
  }
  for (const query of ["<test>", "[x]"]) {
    state.profileSearch = query;
    assert.deepEqual(Array.from(filter(rows), row => row.id), ["profile-149"]);
  }
  for (const query of [".*", "private-note", "absent"]) {
    state.profileSearch = query;
    assert.equal(filter(rows).length, 0);
  }
  for (const query of ["", " \t ", undefined]) {
    state.profileSearch = query;
    assert.deepEqual(Array.from(filter(rows), row => row.id), rows.map(row => row.id));
  }
  state.profileSearch = "missing";
  assert.equal(filter([]).length, 0);
  assert.equal(JSON.stringify(rows), before);
});

test("renderer input/search dispatch updates only list visibility and feedback, retaining selected targets and focus", () => {
  const listeners = {};
  const input = { value: "", addEventListener: (type, handler) => { listeners[type] = handler; } };
  const cards = rows.map(row => ({ hidden: false, getAttribute: () => row.id }));
  const count = { textContent: "" }, empty = { hidden: true };
  const state = { profileSearch: "", selectedId: "profile-149", selectedIds: ["profile-149"], activeView: "profiles" };
  let currentRows = rows;
  const document = {
    activeElement: input,
    querySelector: selector => ({ '[data-search="profiles"]': input, "[data-profile-search-status]": count, "[data-profile-search-empty]": empty })[selector],
    querySelectorAll: selector => selector === "[data-profile-card]" ? cards : [],
    getElementById: () => undefined
  };
  const context = { state, document, bindFingerprintSearch: () => {}, bindEvidenceSearch: () => {}, bindActionButtons: () => {}, bindCookieRowEvents: () => {},
    getViewState: id => { assert.equal(id, "profiles"); return { rows: currentRows }; }, renderProfileSearchStatus: (visible, total) => `${visible}/${total}` };
  vm.runInNewContext(`${controller("filterProfileRows")} ${controller("applyProfileSearch")} ${controller("bindProfileSearch")} ${controller("bindEvents")} bindEvents();`, context);
  assert.equal(typeof listeners.input, "function");
  assert.equal(typeof listeners.search, "function");
  input.value = "工作";
  listeners.input({ target: input });
  assert.deepEqual(cards.map(card => card.hidden), [false, true, true]);
  assert.equal(count.textContent, "1/3"); assert.equal(empty.hidden, true);
  assert.equal(document.activeElement, input); assert.equal(state.selectedId, "profile-149");
  assert.deepEqual(state.selectedIds, ["profile-149"]);
  input.value = "not found"; listeners.input({ target: input });
  assert.equal(count.textContent, "0/3"); assert.equal(empty.hidden, false);
  input.value = ""; listeners.search({ target: input });
  assert.equal(state.profileSearch, ""); assert.equal(count.textContent, "3/3");
  assert.deepEqual(cards.map(card => card.hidden), [false, false, false]);
  currentRows = []; listeners.input({ target: input });
  assert.equal(count.textContent, "3/3", "held focused rendering must not mix a new projection count with old cards");
  vm.runInNewContext(`${controller("filterProfileRows")} ${controller("applyProfileSearch")} ${controller("bindProfileSearch")} ${controller("bindEvents")} bindEvents();`, context);
  listeners.input({ target: input });
  assert.equal(count.textContent, "0/0"); assert.equal(empty.hidden, true);
});

test("Profile checkbox changes retain the active list position and exact keyboard target", () => {
  const handlers = {}, focused = [], view = { scrollTop: 520, scrollLeft: 28, scrollHeight: 2000, clientHeight: 600, scrollWidth: 1200, clientWidth: 800 };
  const checkbox = { checked: true, getAttribute: () => "profile-149", addEventListener: (type, handler) => { handlers[type] = handler; }, focus: options => focused.push(options) };
  const state = { activeView: "profiles", selectedId: "profile-122", selectedIds: ["profile-122"], selectedIdsView: "profiles", profileSearch: "Desktop" };
  const document = {
    querySelector: selector => selector.startsWith(".view.active") ? view : undefined,
    querySelectorAll: selector => selector === "[data-profile-select]" ? [checkbox] : [], getElementById: () => undefined
  };
  let renders = 0;
  const scope = { state, document, resourceNavigationSequence: 0, cssEscapeValue: value => value,
    bindFingerprintSearch() {}, bindEvidenceSearch() {}, bindProfileSearch() {}, bindActionButtons() {}, bindCookieRowEvents() {},
    render() { renders++; view.scrollTop = 0; view.scrollLeft = 0; } };
  vm.runInNewContext(`${controller("captureActiveViewScroll")} ${controller("restoreActiveViewScroll")} ${controller("bindEvents")} bindEvents();`, scope);
  for (const checked of [true, false]) {
    checkbox.checked = checked;
    handlers.change({ stopPropagation() {} });
    assert.equal(view.scrollTop, 520); assert.equal(view.scrollLeft, 28);
    assert.equal(state.selectedId, "profile-149"); assert.equal(state.profileSearch, "Desktop");
    assert.deepEqual(Array.from(state.selectedIds), checked ? ["profile-122", "profile-149"] : ["profile-122"]);
    assert.equal(focused.at(-1).preventScroll, true);
  }
  assert.equal(renders, 2);
});

test("ordinary actual view rendering restores the query and escaped localized filter state", () => {
  const scope = { window: {} }; vm.createContext(scope);
  for (const file of ["model.js", "locales.js", "views.js"]) vm.runInContext(readFileSync(`src/desktop-ui/artifact/${file}`, "utf8"), scope);
  const model = scope.window.MaskPilotDesktopModel;
  for (const locale of model.supportedLocales) {
    const state = { activeView: "profiles", profileSearch: '<test> "', selectedId: "profile-149", selectedIds: [], actionState: {}, actionFeedback: {} };
    const filter = vm.runInNewContext(`(${controller("filterProfileRows")})`, { state });
    const views = scope.window.MaskPilotDesktopViews.createViews({
      state, model, t: key => scope.window.MaskPilotDesktopLocales[locale][key] ?? key,
      getActiveView: () => model.views.find(view => view.id === "profiles"),
      getViewState: () => ({ status: "ready", rows }), activeSelectedIds: () => [],
      getLocalApiConnection: () => ({}), getProfileActionView: () => undefined,
      isProfileActionPending: () => false, isStartableProfile: () => true, isStoppableProfile: () => false,
      resolveViewEndpoint: () => "/v1/profiles",
      filterProfileRows: filter
    });
    const html = views.renderMainViews();
    assert.ok(html.includes('value="&lt;test&gt; &quot;"'));
    assert.ok(html.includes("data-profile-search-status"));
    assert.ok(!html.includes("ui.profile.search"), "both languages must resolve search text");
    assert.equal((html.match(/data-profile-card hidden/g) || []).length, 3);
    state.profileSearch = "Desktop";
    const refreshed = views.renderMainViews();
    assert.equal((refreshed.match(/data-profile-card hidden/g) || []).length, 2);
    assert.ok(refreshed.includes('value="Desktop"'));
  }
});
