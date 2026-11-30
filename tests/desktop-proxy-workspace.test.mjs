import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

test("Proxies keep every row's operational facts without a selected-detail dependency", () => {
  const scope = { window: {} }; vm.createContext(scope);
  for (const file of ["model", "locales", "views"]) vm.runInContext(readFileSync(`src/desktop-ui/artifact/${file}.js`, "utf8"), scope);
  const model = scope.window.MaskPilotDesktopModel;
  const rows = Array.from({ length: 40 }, (_, i) => ({ id: `proxy-${i}`, name: `Proxy ${i}`, type: "http", host: "example.test", port: 8080,
    statusKey: i % 2 ? "ui.status.failed" : "ui.status.ready", country: "US", lastCheckExitIp: `203.0.113.${i}`,
    updatedAt: "2026-11-13T00:00:00Z", detailText: `Result ${i}: <untrusted>`, credentials: { password: "must-not-render" } }));
  rows[0] = { id: "proxy-0", name: "Direct", type: "direct", statusKey: "ui.status.ready" };
  rows[1] = { id: "proxy-1", name: "Missing endpoint", type: "http", host: "example.test" };
  const before = JSON.stringify(rows);
  for (const locale of model.supportedLocales) {
    const state = { activeView: "proxies", selectedId: "proxy-39", selectedIds: ["proxy-39"], actionFeedback: {}, actionState: {} };
    let status = "ready", projected = rows;
    const dict = scope.window.MaskPilotDesktopLocales[locale];
    const views = scope.window.MaskPilotDesktopViews.createViews({ model, state, t: key => dict[key] ?? key,
      getActiveView: () => model.views.find(v => v.id === "proxies"),
      getViewState: id => id === "profiles" ? { status: "ready", rows: [{ proxyId: "proxy-39" }] } : { status, rows: projected },
      activeSelectedIds: () => state.selectedIds, getLocalApiConnection: () => undefined,
      isDirectProxy: row => row.type === "direct", isCheckableProxy: row => row.type !== "direct" && Boolean(row.host && row.port) });
    for (status of ["ready", "loading", "error", "offline"]) {
      const html = views.renderMainViews();
      assert.ok(html.includes("data-proxy-workspace")); assert.ok(!html.includes("<aside"));
      assert.equal((html.match(/data-proxy-exit-ip/g) || []).length, 40);
      assert.equal((html.match(/data-proxy-check-detail/g) || []).length, 38);
      for (const i of [2, 19, 39]) {
        const row = html.split(`class="row proxy-cols proxy-row" data-row-id="proxy-${i}"`)[1].split('class="row proxy-cols proxy-row"')[0];
        assert.ok(row.includes(`203.0.113.${i}`)); assert.ok(row.includes(`Result ${i}: &lt;untrusted&gt;`));
        for (const action of ["check", "edit", "delete"]) assert.ok(row.includes(`data-inline-action="proxy.${action}"`));
      }
      assert.ok(html.includes(dict["ui.proxy.exitIpUnavailable"])); assert.ok(html.includes(dict["ui.proxy.exitIpUnknown"]));
      assert.ok(!html.includes("must-not-render") && !html.includes("<untrusted>"));
      const directCheck = html.match(/<button[^>]*data-inline-action="proxy.check"[^>]*data-inline-row="proxy-0"[^>]*>/u)[0];
      assert.ok(directCheck.includes("disabled"));
      assert.ok(html.includes('data-proxy-select="proxy-39" checked'));
    }
    projected = []; status = "ready";
    const empty = views.renderMainViews();
    assert.ok(empty.includes(dict["ui.empty.proxies"])); assert.ok(!empty.includes("data-proxy-exit-ip"));
  }
  assert.equal(JSON.stringify(rows), before);
});

test("actual Proxies and Settings renders restore existing scroll without retaining another view's position", () => {
  const app = ts.createSourceFile("app.js", readFileSync("src/desktop-ui/artifact/app.js", "utf8"), ts.ScriptTarget.Latest, true);
  let renderSource;
  function visit(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === "render") renderSource = node.getText(app); ts.forEachChild(node, visit); }
  visit(app); assert.ok(renderSource);
  const snapshot = { viewId: "proxies", scrollTop: 4000, scrollLeft: 0 }, restored = [], captures = [];
  const state = { activeView: "proxies", selectedId: "last", selectedIds: ["last"], locale: "en" };
  const root = { innerHTML: "" };
  const context = { state, document: { getElementById: () => root, documentElement: {} }, t: key => key,
    viewRefresh: { clearDeferred() {} }, getActiveView: () => ({ id: state.activeView }),
    getViewState: () => ({ rows: [{ id: "last" }] }), activeSelectedIds: () => state.selectedIds,
    captureActiveViewScroll: id => { captures.push(id); return snapshot; },
    restoreActiveViewScroll: value => { assert.ok(root.innerHTML.includes('class="app"')); restored.push(value); },
    settingsEditor: { receive() {} }, bindEvents() {}, syncStatusPolling() {}, syncEvidenceDialog() {} };
  for (const name of ["renderSidebar", "renderTopbar", "renderMainViews", "renderStatusStrip", "renderProfileDrawer", "renderAssetDrawer", "renderEvidenceDialog"]) context[name] = () => "";
  const render = vm.runInNewContext(`(${renderSource})`, context);
  render(); assert.equal(restored[0], snapshot); assert.deepEqual(captures, ["proxies"]);
  assert.deepEqual(state.selectedIds, ["last"]);
  state.activeView = "profiles"; render(); assert.equal(restored[1], undefined); assert.equal(captures.length, 1);
  state.activeView = "settings"; snapshot.viewId = "settings"; render();
  assert.equal(restored[2], snapshot); assert.deepEqual(captures, ["proxies", "settings"]);
});

test("actual scroll helpers retain the Proxies table axis and clamp changed or missing content", () => {
  const app = ts.createSourceFile("app.js", readFileSync("src/desktop-ui/artifact/app.js", "utf8"), ts.ScriptTarget.Latest, true);
  const functions = [];
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && ["captureActiveViewScroll", "restoreActiveViewScroll"].includes(node.name?.text)) functions.push(node.getText(app));
    ts.forEachChild(node, visit);
  }
  visit(app); assert.equal(functions.length, 2);
  let table = { scrollLeft: 220, scrollWidth: 840, clientWidth: 620 };
  let view = { scrollTop: 4000, scrollLeft: 0, scrollHeight: 5000, clientHeight: 600, scrollWidth: 620, clientWidth: 620, querySelector: () => table };
  const scope = { document: { querySelector: () => view }, cssEscapeValue: value => value };
  vm.createContext(scope); vm.runInContext(functions.join("\n"), scope);
  const snapshot = scope.captureActiveViewScroll("proxies");
  view.scrollTop = 0; table.scrollLeft = 0;
  scope.restoreActiveViewScroll(snapshot); assert.equal(view.scrollTop, 4000); assert.equal(table.scrollLeft, 220);
  table.clientWidth = 800; view.scrollHeight = 700;
  scope.restoreActiveViewScroll(snapshot); assert.equal(table.scrollLeft, 40); assert.equal(view.scrollTop, 100);
  table.clientWidth = 900; scope.restoreActiveViewScroll(snapshot); assert.equal(table.scrollLeft, 0);
  table = undefined; assert.doesNotThrow(() => scope.restoreActiveViewScroll(snapshot));
  assert.equal(scope.captureActiveViewScroll("profiles").tableScrollLeft, undefined);
  view = undefined; assert.equal(scope.captureActiveViewScroll("proxies"), undefined);
  assert.doesNotThrow(() => scope.restoreActiveViewScroll(snapshot));
});
