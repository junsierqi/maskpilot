import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const app = ts.createSourceFile("app.js", readFileSync("src/desktop-ui/artifact/app.js", "utf8"), ts.ScriptTarget.Latest, true);
function controller(name) {
  let result;
  function visit(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === name) result = node.getText(app); ts.forEachChild(node, visit); }
  visit(app); assert.ok(result, name); return result;
}
function fixture() {
  const scope = { window: {} }; vm.createContext(scope);
  for (const name of ["model", "locales", "profile-action-state", "cookie-editor-state"]) vm.runInContext(readFileSync(`src/desktop-ui/artifact/${name}.js`, "utf8"), scope);
  const rows = [{ id: "one/手机", name: "Target <one>", configurationActions: { delete: true } }, { id: "two", name: "Other", configurationActions: { delete: true } }];
  const state = { activeView: "proxies", selectedId: rows[0].id, actionState: {}, actionFeedback: {}, drawer: { status: "closed" },
    viewStates: Object.fromEntries(["proxies", "fingerprints", "profiles", "browserStorage", "diagnostics"].map(id => [id, { status: "ready", rows }])) };
  const calls = [], prompts = [], refreshes = [], feedback = [];
  const cookieEditor = scope.window.MaskPilotCookieEditorState.createCookieEditorState({ createSnapshotId: () => "draft", defaultSnapshotName: () => "Draft" });
  cookieEditor.activate("profile-one", "storage-one");
  cookieEditor.receiveProjection("profile-one", "storage-one", [{ id: "saved", name: "Saved snapshot", cookies: [{ name: "session", value: "kept", domain: "example.test", path: "/" }] }], cookieEditor.beginProjectionRead());
  const context = { state, model: scope.window.MaskPilotDesktopModel, window: { confirm: message => { prompts.push(message); return false; } },
    t: key => scope.window.MaskPilotDesktopLocales.en[key] ?? key,
    getActiveView: () => ({ id: state.activeView }), getViewState: id => state.viewStates[id], activeSelectedIds: () => [],
    destructiveWrites: new Set(), profileActions: scope.window.MaskPilotProfileActionState.createProfileActionState(), cookieEditor,
    resolveEndpoint: (endpoint, row) => endpoint.replace(/\{[^}]+\}/gu, encodeURIComponent(row.id)),
    requestJson: async (path, options) => { calls.push({ path, ...options }); return { result: { id: rows[0].id, status: "deleted" } }; },
    loadActiveView: async options => { refreshes.push(options); }, setActionFeedback: (...args) => feedback.push(args),
    render() {}, renderActionStatus() {}, renderCookieActionStatus() {}, syncCookieRowsFromDom() {},
    cookieEditorIsVisible: () => true, activeCookieSnapshot: () => cookieEditor.view().snapshot,
    activeCookieStorage: () => ({ id: "storage-one", name: "Storage one" }), storageActionBody: () => undefined,
    isRequestUncertain: error => error.status === undefined || error.status >= 500,
    isUserEditingControl: () => false, receiveProfileCommand: () => undefined,
    isStartableProfile: () => true, isStoppableProfile: () => false,
    showDiagnosticsRunResults: () => { throw new Error("Delete must not navigate into Diagnostics"); } };
  vm.createContext(context);
  vm.runInContext(["confirmDestructiveAction", "runAction", "runProfileRuntimeAction", "runCookieAction", "runStorageRuntimeAction"].map(controller).join("\n"), context);
  return { context, state, rows, calls, prompts, refreshes, feedback, cookieEditor };
}

test("actual destructive callers fail closed on cancellation or missing confirmation and preserve Cookie drafts", async () => {
  for (const mode of ["cancel", "missing", "throw"]) {
    const f = fixture(), { context: c, state, cookieEditor } = f;
    if (mode === "missing") c.window.confirm = undefined;
    if (mode === "throw") c.window.confirm = () => { throw Error("Unavailable"); };
    await c.runAction("proxy.delete");
    state.activeView = "fingerprints"; await c.runAction("fingerprint.delete");
    state.activeView = "profiles"; await c.runAction("profile.delete");
    state.activeView = "browserStorage";
    cookieEditor.editBuffer("{unsaved"); const original = JSON.stringify(cookieEditor.view());
    await c.runCookieAction("deleteSnapshot"); await c.runStorageRuntimeAction("browserStorage.clear", "storage-one");
    assert.equal(f.calls.length, 0); assert.equal(f.refreshes.length, 0);
    assert.equal(JSON.stringify(cookieEditor.view()), original); assert.equal(c.destructiveWrites.size, 0);
    assert.equal(c.profileActions.isPending(), false);
    if (mode === "cancel") {
      assert.equal(f.prompts.length, 5);
      for (const target of ["one/手机", "Saved snapshot", "storage-one"]) assert.ok(f.prompts.some(text => text.includes(target)));
    } else assert.equal(state.actionState.messageKey, "ui.confirm.unavailable");
  }
});

test("confirmed Proxy deletion captures its target, excludes duplicates and refreshes its originating view", async () => {
  const f = fixture(), { context: c, state } = f;
  let release; const pending = new Promise(done => { release = done; });
  c.window.confirm = message => { f.prompts.push(message); return true; };
  c.requestJson = async (path, options) => { f.calls.push({ path, ...options }); await pending; return {}; };
  const first = c.runAction("proxy.delete"); await c.runAction("proxy.delete");
  assert.equal(f.calls.length, 1); assert.equal(f.prompts.length, 1);
  state.selectedId = "two"; state.activeView = "fingerprints"; state.drawer.status = "open";
  release(); await first;
  assert.equal(f.calls[0].path, "/v1/proxies/one%2F%E6%89%8B%E6%9C%BA"); assert.equal(f.calls[0].method, "DELETE");
  assert.equal(f.refreshes[0].viewId, "proxies"); assert.equal(state.selectedId, "two"); assert.equal(state.activeView, "fingerprints");
  assert.equal(c.destructiveWrites.size, 0);
});

test("confirmation preserves literal target punctuation and unavailable projections cannot dispatch destructive requests", async () => {
  const f = fixture(); f.rows[0].name = 'Literal $& {id} <target>';
  await f.context.runAction("proxy.delete");
  assert.ok(f.prompts[0].includes('Literal $& {id} <target>')); assert.ok(f.prompts[0].includes('(one/手机)'));
  for (const status of ["loading", "error", "offline"]) for (const view of ["proxies", "profiles", "browserStorage"]) {
    const next = fixture(), c = next.context; next.state.activeView = view; next.state.viewStates[view].status = status;
    c.window.confirm = () => { throw Error("Must not prompt against an unavailable projection"); };
    if (view === "browserStorage") { await c.runCookieAction("deleteSnapshot"); await c.runStorageRuntimeAction("browserStorage.clear", "storage-one"); }
    else await c.runAction(view === "proxies" ? "proxy.delete" : "profile.delete");
    assert.equal(next.calls.length, 0); assert.equal(next.state.actionState.messageKey, undefined);
  }
});

test("Proxy rejection and uncertainty retain rows, exact error feedback and retry availability", async () => {
  for (const error of [{ status: 409, details: { reason: "resource-in-use" } }, { status: 503 }]) {
    const f = fixture(), { context: c, state } = f; const original = JSON.stringify(f.rows);
    c.window.confirm = () => true; c.requestJson = async () => { throw error; };
    await c.runAction("proxy.delete");
    assert.equal(JSON.stringify(f.rows), original); assert.equal(c.destructiveWrites.size, 0);
    assert.equal(state.actionState.messageKey, error.status === 409 ? "ui.editor.resourceInUse" : "ui.state.actionUnconfirmed");
  }
});

test("Profile deletion consumes Core availability and the captured command manager without diagnostic navigation", async () => {
  const f = fixture(), { context: c, state, rows } = f;
  state.activeView = "profiles"; c.window.confirm = message => { f.prompts.push(message); return true; };
  rows[0].configurationActions.delete = false; await c.runAction("profile.delete"); assert.equal(f.prompts.length, 0);
  rows[0].configurationActions.delete = true;
  let release; const pending = new Promise(done => { release = done; });
  c.requestJson = async (path, options) => { f.calls.push({ path, ...options }); await pending; return { result: { id: rows[0].id, status: "deleted" } }; };
  const first = c.runAction("profile.delete"); await c.runAction("profile.delete");
  assert.equal(f.calls.length, 1); state.selectedId = "two"; release(); await first;
  assert.equal(f.calls[0].method, "DELETE"); assert.equal(c.profileActions.isPending(), false);
  assert.equal(c.profileActions.view().items[0].status, "succeeded"); assert.equal(state.activeView, "profiles"); assert.equal(state.selectedId, "two");
  assert.equal(f.refreshes.at(-1).viewId, "profiles");
});

test("Fingerprint deletion captures its target, guards unavailable reads and isolates pending resource kinds", async () => {
  const f = fixture(), { context: c, state } = f;
  state.activeView = "fingerprints";
  for (const status of ["loading", "error", "offline"]) {
    state.viewStates.fingerprints.status = status;
    await c.runAction("fingerprint.delete");
  }
  assert.equal(f.prompts.length, 0); assert.equal(f.calls.length, 0);
  state.viewStates.fingerprints.status = "ready";
  let release;
  const pending = new Promise(done => release = done);
  c.window.confirm = message => { f.prompts.push(message); return true; };
  c.requestJson = async (path, options) => { f.calls.push({path, ...options}); await pending; return {}; };
  const first = c.runAction("fingerprint.delete");
  await c.runAction("fingerprint.delete");
  assert.equal(f.calls.length, 1);
  assert.ok(f.prompts[0].includes("fingerprint template"));
  state.activeView = "proxies";
  const second = c.runAction("proxy.delete");
  assert.equal(f.calls.length, 2, "same resource IDs in different modules do not collide");
  state.selectedId = "two"; state.drawer.status = "open";
  release(); await Promise.all([first, second]);
  assert.equal(f.calls[0].path, "/v1/fingerprints/one%2F%E6%89%8B%E6%9C%BA");
  assert.equal(f.refreshes[0].viewId, "fingerprints");
  assert.equal(state.selectedId, "two"); assert.equal(c.destructiveWrites.size, 0);
  for (const error of [{status:400, details:{reason:"resource-in-use"}}, {status:503}]) {
    c.requestJson = async () => { throw error; };
    state.activeView = "fingerprints";
    state.viewStates.fingerprints.status = "ready";
    await c.runAction("fingerprint.delete");
    assert.equal(state.actionState.messageKey, error.status === 400 ? "ui.editor.resourceInUse" : "ui.state.actionUnconfirmed");
  }
});

test("confirmed archived-snapshot deletion and live Clear keep their owning contexts distinct", async () => {
  const f = fixture(), { context: c, state, cookieEditor } = f; state.activeView = "browserStorage";
  c.window.confirm = message => { f.prompts.push(message); return true; }; const deleted = [];
  c.deleteActiveCookieSnapshot = async snapshot => deleted.push(snapshot.id);
  await c.runCookieAction("deleteSnapshot"); assert.deepEqual(deleted, ["saved"]); assert.equal(f.calls.length, 0);
  cookieEditor.editBuffer("{draft preserved"); const original = cookieEditor.view().bufferText;
  state.viewStates.profiles.rows = [{ id: "profile-one", name: "Actual Profile name" }];
  await c.runStorageRuntimeAction("browserStorage.clear", "storage-one");
  assert.equal(f.calls.length, 1); assert.equal(f.calls[0].path, "/v1/browser-storage/storage-one/clear");
  assert.equal(cookieEditor.view().bufferText, original); assert.equal(cookieEditor.view().pending, false);
  assert.ok(f.prompts.at(-1).includes("Actual Profile name (profile-one)"));
  assert.ok(!f.prompts.at(-1).includes("Storage one"));
});

test("governance requires captured destructive confirmation and independent negative-path acceptance", () => {
  const development = readFileSync("docs/engineering/03-development-rules.md", "utf8");
  const acceptance = readFileSync("docs/engineering/04-testing-and-acceptance.md", "utf8");
  assert.match(development, /Destructive Desktop commands.*explicit localized confirmation/u);
  assert.match(development, /Declining, dismissing or lacking confirmation support.*no destructive request/u);
  assert.match(development, /changed selection cannot retarget.*pending commands must exclude duplicate dispatch/u);
  assert.match(acceptance, /Destructive-control acceptance must inventory persisted Delete and live Clear callers/u);
  assert.match(acceptance, /Cancel, Escape, dialog close and unavailable confirmation support.*no request/u);
  assert.match(acceptance, /retained shared resources and drafts.*uncertain replies and normal reopen/u);
});

test("editor Escape delegates to guarded close and leaves composition and unrelated keys intact", () => {
  const state={drawer:{status:"open"}}; let closes=0, prevented=0;
  const handle=vm.runInNewContext(`(${controller("handleEditorEscape")})`,{state,closeDrawer:()=>closes++});
  const event={key:"Escape",preventDefault:()=>prevented++};
  for (const extra of [{key:"Enter"},{isComposing:true},{keyCode:229},{defaultPrevented:true}]) handle({...event,...extra});
  assert.equal(closes,0); assert.equal(prevented,0);
  handle(event); assert.equal(closes,1); assert.equal(prevented,1);
  state.drawer.status="closed"; handle(event); assert.equal(closes,1);
  assert.ok(readFileSync("src/desktop-ui/artifact/app.js","utf8").includes('window.addEventListener("keydown", handleEditorEscape)'));
});

test("resource creation titles and diagnostic actions reflect one clear task in both locales", () => {
  const scope = { window: {} }; vm.createContext(scope);
  for (const name of ["model", "locales", "fingerprint-editor-state", "views"]) vm.runInContext(readFileSync(`src/desktop-ui/artifact/${name}.js`, "utf8"), scope);
  const model = scope.window.MaskPilotDesktopModel;
  for (const locale of model.supportedLocales) {
    const dict = scope.window.MaskPilotDesktopLocales[locale];
    const state = { activeView: "diagnostics", selectedIds: [], selectedId: "", actionFeedback: {}, validationErrors: {},
      diagnosticsCompareRows: [], diagnosticsFilter: "", drawer: { status: "open", kind: "proxy", rowId: "", fields: { name: "New" } } };
    const views = scope.window.MaskPilotDesktopViews.createViews({ model, state, t: key => dict[key] ?? key,
      getActiveView: () => model.views.find(v => v.id === state.activeView), getViewState: () => ({ status: "ready", rows: [] }),
      activeSelectedIds: () => [], getLocalApiConnection: () => undefined, filterDiagnosticsRows: rows => rows,
      canSaveSettings: () => false,
      isProfileActionPending: () => false, isEditorReadOnly: () => false, isEditorBusy: () => false,
      isEditorSaving: () => false, canSaveEditor: () => true });
    for (const kind of ["proxy", "fingerprint"]) {
      state.drawer.kind = kind; state.drawer.rowId = "";
      assert.ok(views.renderAssetDrawer().includes(dict[`ui.editor.${kind}.createTitle`]));
      state.drawer.rowId = "saved"; assert.ok(views.renderAssetDrawer().includes(dict[`ui.editor.${kind}.title`]));
    }
    const html = views.renderMainViews();
    for (const action of ["diagnostics.export", "diagnostics.compare"]) assert.equal((html.match(new RegExp(`data-action="${action}"`, "gu")) || []).length, 1);
    state.activeView = "settings";
    const settings = views.renderMainViews();
    assert.ok(!settings.includes('data-action="settings.update"'));
    assert.equal((settings.match(/data-settings-save/gu) || []).length, 1);
    assert.ok(!settings.includes(dict["ui.app.selected"] + ":"));
    assert.ok(!dict["ui.profileWizard.step.fingerprintHelp"].includes(locale === "en" ? "overrides" : "覆盖"));
  }
});
