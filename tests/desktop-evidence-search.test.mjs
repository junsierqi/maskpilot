import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = ts.createSourceFile("app.js", readFileSync("src/desktop-ui/artifact/app.js", "utf8"), ts.ScriptTarget.Latest, true);
function controller(name) {
  let result;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) result = node.getText(source);
    ts.forEachChild(node, visit);
  }
  visit(source); assert.ok(result, name); return result;
}
const t = key => ({ failed: "失败", detail: "Default detail", "ui.status.unverified": "Unverified", "ui.logs.launchEvent": "Launch event", "ui.audit.actor": "Actor" })[key] || key;
const rows = [
  { id: "event-122", name: "Native launch", actor: "用户", action: "Start [122]", detailText: "Android <test>", statusKey: "failed", updatedAt: "2026-11-12", secret: "unprojected-secret" },
  { id: "event-149", name: "Native stop", detailKey: "detail", statusKey: "ready" }
];

test("evidence search matches only displayed projected fields with literal text and independent view queries", () => {
  const state = { evidenceSearch: { logs: "", audit: "" } };
  const filter = vm.runInNewContext(`(${controller("filterEvidenceRows")})`, { state, t });
  const before = JSON.stringify(rows);
  for (const viewId of ["logs", "audit"]) {
    for (const query of [" EVENT-122 ", "失败", "2026-11-12"]) {
      state.evidenceSearch[viewId] = query;
      assert.deepEqual(Array.from(filter(viewId, rows), row => row.id), ["event-122"]);
    }
    for (const query of ["unprojected-secret", ".*"]) {
      state.evidenceSearch[viewId] = query; assert.equal(filter(viewId, rows).length, 0);
    }
    for (const query of ["", " \t "]) {
      state.evidenceSearch[viewId] = query; assert.equal(filter(viewId, rows).length, 2);
    }
    assert.equal(filter(viewId, []).length, 0);
  }
  state.evidenceSearch.logs = "<TEST>"; state.evidenceSearch.audit = "用户";
  assert.equal(filter("logs", rows)[0].id, "event-122");
  assert.equal(filter("audit", rows)[0].id, "event-122");
  state.evidenceSearch.audit = "[122]"; assert.equal(filter("audit", rows).length, 1);
  state.evidenceSearch.audit = "Android"; assert.equal(filter("audit", rows).length, 0, "displayed action takes precedence over undisplayed detail");
  state.evidenceSearch.logs = "DEFAULT DETAIL"; assert.equal(filter("logs", rows)[0].id, "event-149");
  for (const [viewId, query] of [["logs", "Launch event"], ["audit", "Actor"], ["logs", "Unverified"], ["audit", "Unverified"]]) {
    state.evidenceSearch[viewId] = query;
    assert.equal(filter(viewId, [{ id: "missing-optional", name: "", statusKey: "" }]).length, 1, "match the same fallback labels the table displays");
  }
  assert.equal(JSON.stringify(rows), before);
});

test("actual event hookup preserves focused evidence search, rendered snapshots and selection across clear", () => {
  for (const viewId of ["logs", "audit"]) {
    const handlers = {};
    const input = { value: "", getAttribute: () => viewId, addEventListener: (type, fn) => { handlers[type] = fn; } };
    const cards = rows.map(row => ({ hidden: false, getAttribute: () => row.id }));
    const count = {}, empty = {};
    const state = { activeView: viewId, evidenceSearch: { logs: "", audit: "" }, selectedId: "event-149", selectedIds: ["event-149"] };
    let projected = rows;
    const document = {
      activeElement: input,
      getElementById: () => undefined,
      querySelector: selector => ({ "[data-evidence-search-status]": count, "[data-evidence-search-empty]": empty })[selector],
      querySelectorAll: selector => selector === "[data-evidence-search]" ? [input] : selector === "[data-evidence-row]" ? cards : []
    };
    vm.runInNewContext(`${controller("filterEvidenceRows")} ${controller("bindEvidenceSearch")} ${controller("bindProfileSearch")} ${controller("bindEvents")} bindEvents();`, {
      state, document, t, getViewState: () => ({ rows: projected }),
      bindFingerprintSearch: () => {}, bindActionButtons: () => {}, bindCookieRowEvents: () => {}, renderEvidenceSearchStatus: (visible, total) => `${visible}/${total}`
    });
    input.value = "122"; handlers.input({ target: input });
    assert.deepEqual(cards.map(card => card.hidden), [false, true]); assert.equal(count.textContent, "1/2");
    assert.equal(document.activeElement, input); assert.equal(state.selectedId, "event-149"); assert.deepEqual(state.selectedIds, ["event-149"]);
    projected = []; input.value = "absent"; handlers.input({ target: input });
    assert.equal(count.textContent, "0/2"); assert.equal(empty.hidden, false);
    input.value = ""; handlers.search({ target: input });
    assert.equal(count.textContent, "2/2"); assert.equal(empty.hidden, true);
    assert.equal(state.evidenceSearch[viewId], "");
  }
});

test("actual Logs and Audit views render escaped session queries, match counts and no-match states in both languages", () => {
  const scope = { window: {} }; vm.createContext(scope);
  for (const file of ["model", "locales", "views"]) vm.runInContext(readFileSync(`src/desktop-ui/artifact/${file}.js`, "utf8"), scope);
  const model = scope.window.MaskPilotDesktopModel;
  for (const locale of model.supportedLocales) for (const viewId of ["logs", "audit"]) {
    const state = { activeView: viewId, selectedId: "", selectedIds: [], evidenceSearch: { logs: '<test> "', audit: '<test> "' } };
    const translate = key => scope.window.MaskPilotDesktopLocales[locale][key] || key;
    const filter = vm.runInNewContext(`(${controller("filterEvidenceRows")})`, { state, t: translate });
    const view = model.views.find(view => view.id === viewId);
    let viewRows = rows;
    const views = scope.window.MaskPilotDesktopViews.createViews({ model, state, t: translate,
      getActiveView: () => view, getViewState: () => ({ status: "ready", rows: viewRows }), activeSelectedIds: () => [], getLocalApiConnection: () => undefined,
      filterEvidenceRows: filter
    });
    let html = views.renderMainViews();
    assert.ok(html.includes('value="&lt;test&gt; &quot;"'));
    assert.equal((html.match(/data-evidence-row hidden/g) || []).length, 2);
    assert.ok(!html.includes("ui.workspace.searchResults") && !html.includes("ui.workspace.searchEmpty"));
    state.evidenceSearch[viewId] = "122"; html = views.renderMainViews();
    assert.equal((html.match(/data-evidence-row hidden/g) || []).length, 1);
    assert.ok(html.includes('value="122"'));
    viewRows = []; html = views.renderMainViews();
    assert.ok(html.includes("data-evidence-search-empty hidden"));
  }
});

test("Cookie search changes only its row list and rebinds editing without rendering away the focused input", () => {
  const handlers = {}, input = { value: "", addEventListener: (type, fn) => { handlers[type] = fn; } }, list = { innerHTML: "" };
  const state = { cookieSearch: "", selectedIds: ["known"] }, writes = [];
  const document = {
    activeElement: input,
    querySelector: selector => selector === "[data-cookie-search]" ? input : undefined,
    querySelectorAll: () => [], getElementById: id => id === "cookie-row-list" ? list : undefined
  };
  vm.runInNewContext(`${controller("bindEvents")} bindEvents();`, {
    state, document, bindFingerprintSearch: () => {}, bindProfileSearch: () => {}, bindEvidenceSearch: () => {}, bindActionButtons: () => {},
    bindCookieRowEvents: root => { if (root) writes.push(root); }, renderCookieRowList: () => `rows:${state.cookieSearch}`,
    render: () => assert.fail("search must not replace focused controls")
  });
  for (const value of ["会", "会话", "not found", ""]) {
    input.value = value; handlers.input({ target: input });
    assert.equal(state.cookieSearch, value); assert.equal(list.innerHTML, `rows:${value}`);
    assert.equal(document.activeElement, input); assert.equal(writes.at(-1), list);
  }
  assert.deepEqual(state.selectedIds, ["known"]);
});
