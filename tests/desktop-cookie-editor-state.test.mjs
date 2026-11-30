import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const source = readFileSync("src/desktop-ui/artifact/cookie-editor-state.js", "utf8");
const plain = value => JSON.parse(JSON.stringify(value));
const snapshot = (id, value, name = id) => ({ id, name, cookies: [{ name: "cookie", value, domain: "example.test", path: "/" }] });

function controllerFunction(name) {
  const source = readFileSync("src/desktop-ui/artifact/app.js", "utf8");
  const file = ts.createSourceFile("app.js", source, ts.ScriptTarget.Latest, true);
  let found;
  function visit(node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node.getText(file);
    ts.forEachChild(node, visit);
  }
  visit(file);
  assert.ok(found, `controller function ${name} must exist`);
  return found;
}

function fixture() {
  const context = { window: {} };
  vm.runInNewContext(source, context);
  let next = 0;
  const editor = context.window.MaskPilotCookieEditorState.createCookieEditorState({
    createSnapshotId: profile => `${profile}:draft:${++next}`,
    defaultSnapshotName: () => "New snapshot"
  });
  const receive = (profile, storage, rows, ticket = editor.beginProjectionRead()) => editor.receiveProjection(profile, storage, rows, ticket);
  editor.activate("profile-a", "storage-a");
  return { editor, receive };
}

test("Cookie projection row editing Save and captured operations retain partition and source metadata", () => {
  const { editor, receive } = fixture();
  const original = { name: "partitioned", value: "fixture", url: "https://example.test/", path: "/", secure: true, httpOnly: true, sameSite: "None",
    partitionKey: { topLevelSite: "https://top.test", hasCrossSiteAncestor: false }, priority: "High", sameParty: false, sourceScheme: "Secure", sourcePort: 443 };
  const functions = ["cookieExtendedFields", "cookieFromApi", "cookieToApi", "syncCookieRowsFromDom"].map(controllerFunction).join("\n");
  const values = { name: original.name, value: "edited", domain: original.url, path: "/", expires: "session", flags: "Secure; HttpOnly; SameSite=None" };
  const row = { getAttribute: () => "0", querySelector: selector => ({ value: values[selector.match(/name="([^"]+)"/)[1]] }) };
  const context = { cookieEditor: editor, document: { querySelectorAll: () => [row] } };
  vm.runInNewContext(functions, context);
  const projected = context.cookieFromApi(original);
  receive("profile-a", "storage-a", [{ id: "extended", name: "extended", cookies: [projected] }]);
  original.partitionKey.topLevelSite = "https://outside.test";
  projected.partitionKey.topLevelSite = "https://also-outside.test";
  assert.equal(editor.view().rows[0].partitionKey.topLevelSite, "https://top.test");
  const outside = editor.view().rows; outside[0].partitionKey.hasCrossSiteAncestor = true;
  context.syncCookieRowsFromDom();
  const saved = plain(context.cookieToApi(editor.view().rows[0]));
  assert.equal(saved.value, "edited");
  for (const key of ["partitionKey", "priority", "sameParty", "sourceScheme", "sourcePort"]) assert.deepEqual(saved[key], key === "partitionKey" ? { topLevelSite: "https://top.test", hasCrossSiteAncestor: false } : original[key]);
  const operation = editor.beginSave();
  assert.equal(operation.snapshot.cookies[0].partitionKey.topLevelSite, "https://top.test");
  assert.ok(Object.isFrozen(operation.snapshot.cookies[0].partitionKey));
  assert.equal(JSON.parse(JSON.stringify(saved)).partitionKey.topLevelSite, "https://top.test");
});

test("editor hydrates a late projection without exposing mutable state or synthetic saved data", () => {
  const { editor, receive } = fixture();
  assert.equal(editor.view().dirty, true, "an untouched local placeholder is not persisted success");
  const input = snapshot("saved", "server");
  receive("profile-a", "storage-a", [input]);
  input.cookies[0].value = "outside mutation";
  assert.equal(editor.view().snapshot.id, "saved");
  assert.equal(editor.view().rows[0].value, "server");
  assert.equal(editor.view().dirty, false);
  assert.equal(editor.view().snapshots[0].cookieCount, 1);
  assert.equal("cookies" in editor.view().snapshots[0], false, "history options expose summaries rather than copying all archived Cookie values");
  const before = plain(editor.view());
  const view = editor.view();
  view.rows[0].value = "view mutation";
  view.snapshots.length = 0;
  assert.deepEqual(plain(editor.view()), before, "render projections are detached reads");
});

test("editor contexts isolate exact Profile and Storage keys and preserve each snapshot draft", () => {
  const { editor, receive } = fixture();
  receive("profile-a", "storage-a", [snapshot("one", "a"), snapshot("two", "b")]);
  editor.editRows(snapshot("one", "draft-a").cookies);
  editor.selectSnapshot("two");
  editor.editBuffer("{unfinished");
  editor.activate("profile-a", "storage-b");
  receive("profile-a", "storage-b", [snapshot("one", "other storage")]);
  assert.equal(editor.view().rows[0].value, "other storage");
  editor.activate("PROFILE-A", "storage-a");
  assert.equal(editor.view().rows.length, 0);
  editor.activate("profile-a", "storage-a");
  assert.equal(editor.view().bufferText, "{unfinished");
  editor.selectSnapshot("one");
  assert.equal(editor.view().rows[0].value, "draft-a");
  assert.equal(editor.view().dirty, true);
  assert.throws(() => editor.selectSnapshot("foreign"), /not in the active editor context/);
});

test("projection refresh preserves edited snapshots and updates or removes clean records", () => {
  const { editor, receive } = fixture();
  receive("profile-a", "storage-a", [snapshot("one", "old"), snapshot("two", "old"), snapshot("gone", "old")]);
  editor.editRows(snapshot("one", "draft").cookies);
  receive("profile-a", "storage-a", [snapshot("one", "new server"), snapshot("two", "updated"), snapshot("added", "new")]);
  assert.equal(editor.view().rows[0].value, "draft");
  assert.deepEqual(plain(editor.view().snapshots.map(row => row.id)), ["one", "two", "added"]);
  editor.revert();
  assert.equal(editor.view().rows[0].value, "new server", "revert uses independent authoritative data");
  assert.equal(editor.view().dirty, false);
  editor.selectSnapshot("two");
  assert.equal(editor.view().rows[0].value, "updated");
});

test("row editing outranks a stale raw buffer and Save candidates contain current rows", () => {
  const { editor, receive } = fixture();
  receive("profile-a", "storage-a", [snapshot("one", "server")]);
  editor.editBuffer('[{"value":"old buffer"}]');
  editor.editRows(snapshot("one", "typed row").cookies);
  assert.equal(editor.view().bufferDirty, false);
  const token = editor.beginSave();
  assert.equal(token.snapshot.cookies[0].value, "typed row");
  assert.throws(() => { token.snapshot.cookies[0].value = "mutated operation"; }, TypeError);
  assert.equal(editor.view().dirty, true, "request dispatch is not a saved acknowledgement");
  editor.failSave(token);
  assert.equal(editor.view().rows[0].value, "typed row");
  assert.equal(editor.view().dirty, true);
  editor.revert();
  assert.equal(editor.view().rows[0].value, "server");
});

test("failed or malformed Save acknowledgements preserve editable input and base records", () => {
  const { editor, receive } = fixture();
  receive("profile-a", "storage-a", [snapshot("one", "server")]);
  editor.editBuffer("{invalid");
  let token = editor.beginSave();
  editor.failSave(token);
  assert.equal(editor.view().bufferText, "{invalid");
  assert.equal(editor.view().dirty, true);
  token = editor.beginSave();
  assert.throws(() => editor.completeSave(token, snapshot("foreign", "wrong")), /different snapshot ID/);
  assert.equal(editor.view().snapshot.id, "one");
  assert.equal(editor.view().bufferText, "{invalid");
  editor.revert();
  assert.equal(editor.view().rows[0].value, "server");
});

test("Save acknowledgement clears only unchanged drafts and cannot erase later edits", () => {
  const { editor, receive } = fixture();
  receive("profile-a", "storage-a", [snapshot("one", "server")]);
  editor.editRows(snapshot("one", "submitted").cookies);
  const token = editor.beginSave();
  receive("profile-a", "storage-a", [snapshot("one", "old projection")]);
  assert.equal(editor.view().rows[0].value, "submitted");
  editor.editRows(snapshot("one", "later edit").cookies);
  editor.completeSave(token, snapshot("one", "submitted"));
  assert.equal(editor.view().rows[0].value, "later edit");
  assert.equal(editor.view().dirty, true);
  editor.revert();
  assert.equal(editor.view().rows[0].value, "submitted");
  const unchanged = editor.beginSave();
  editor.completeSave(unchanged, snapshot("one", "acknowledged"));
  assert.equal(editor.view().dirty, false);
  assert.equal(editor.view().rows[0].value, "acknowledged");
  editor.editRows(snapshot("one", "already submitted").cookies);
  const revertedWhilePending = editor.beginSave();
  editor.revert();
  editor.completeSave(revertedWhilePending, snapshot("one", "already submitted"));
  assert.equal(editor.view().rows[0].value, "acknowledged", "pending acknowledgement preserves the later revert intent");
  assert.equal(editor.view().dirty, true, "preserved local values now differ from the acknowledged server value");
});

test("older acknowledgements and reads cannot roll back newer accepted writes", () => {
  const { editor, receive } = fixture();
  receive("profile-a", "storage-a", [snapshot("one", "initial")]);
  const oldRead = editor.beginProjectionRead();
  editor.editRows(snapshot("one", "first").cookies);
  const first = editor.beginSave();
  editor.editRows(snapshot("one", "second").cookies);
  const second = editor.beginSave();
  editor.completeSave(second, snapshot("one", "second"));
  editor.completeSave(first, snapshot("one", "first"));
  receive("profile-a", "storage-a", [snapshot("one", "stale read")], oldRead);
  assert.equal(editor.view().rows[0].value, "second");
  editor.editRows(snapshot("one", "third draft").cookies);
  editor.revert();
  assert.equal(editor.view().rows[0].value, "second");
  receive("profile-a", "storage-a", [snapshot("one", "fresh read")]);
  assert.equal(editor.view().rows[0].value, "fresh read");
  assert.throws(() => receive("profile-a", "storage-a", [], {}), /read ticket is missing/);
});

test("pending completion updates its original context without retargeting the active editor", () => {
  const { editor, receive } = fixture();
  receive("profile-a", "storage-a", [snapshot("one", "a")]);
  editor.editRows(snapshot("one", "saved-a").cookies);
  const token = editor.beginSave();
  editor.activate("profile-b", "storage-b");
  receive("profile-b", "storage-b", [snapshot("one", "b")]);
  editor.editBuffer("draft-b");
  const before = plain(editor.view());
  editor.completeSave(token, snapshot("one", "saved-a"));
  assert.deepEqual(plain(editor.view()), before);
  editor.activate("profile-a", "storage-a");
  assert.equal(editor.view().rows[0].value, "saved-a");
  assert.equal(editor.view().dirty, false);
});

test("new snapshots stay drafts until success and failed Delete leaves data intact", () => {
  const { editor, receive } = fixture();
  receive("profile-a", "storage-a", [snapshot("one", "persisted")]);
  const failed = editor.beginDelete();
  editor.failDelete(failed);
  assert.equal(editor.view().snapshot.id, "one");
  editor.newSnapshot();
  editor.renameSnapshot("Draft name");
  assert.equal(editor.view().dirty, true);
  const saved = editor.beginSave();
  editor.completeSave(saved, saved.snapshot);
  assert.equal(editor.view().dirty, false);
  const removed = editor.beginDelete();
  editor.activate("profile-b", "storage-b");
  const other = plain(editor.view());
  editor.completeDelete(removed);
  assert.deepEqual(plain(editor.view()), other);
  editor.activate("profile-a", "storage-a");
  assert.equal(editor.view().snapshot.id, "one");
});

test("runtime export owns its origin and does not replace a later explicit selection", () => {
  const { editor, receive } = fixture();
  receive("profile-a", "storage-a", [snapshot("one", "a"), snapshot("two", "b")]);
  editor.editRows(snapshot("one", "unsaved").cookies);
  const token = editor.beginRuntime();
  assert.equal(editor.view().pending, true);
  assert.throws(() => editor.beginRuntime(), /already pending/);
  receive("profile-a", "storage-a", [snapshot("one", "late projection")]);
  editor.selectSnapshot("two");
  editor.acceptExport(token, snapshot("export", "native"));
  assert.equal(editor.view().activeSnapshotId, "two");
  editor.activate("profile-b", "storage-b");
  assert.equal(editor.view().pending, false);
  editor.finishRuntime(token);
  editor.activate("profile-a", "storage-a");
  assert.equal(editor.view().pending, false);
  editor.selectSnapshot("one");
  assert.equal(editor.view().rows[0].value, "unsaved");
  editor.selectSnapshot("export");
  assert.equal(editor.view().rows[0].value, "native");
  assert.equal(editor.view().dirty, false);
  editor.acceptExport(token, snapshot("late", "ignored"));
  assert.equal(editor.view().snapshots.some(row => row.id === "late"), false);
});

test("renderer views cannot write state or dispatch editor and API transitions", () => {
  const views = readFileSync("src/desktop-ui/artifact/views.js", "utf8");
  const file = ts.createSourceFile("views.js", views, ts.ScriptTarget.Latest, true);
  const issues = [];
  function visit(node) {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment && /^(state|model|context)\b/.test(node.left.getText(file))) issues.push(node.getText(file));
    if (ts.isCallExpression(node) && /^(fetch|requestJson|ensureCookieStore|persistActiveCookieRows)$|\.(receiveProjection|beginSave|editRows|editBuffer|activate)$/.test(node.expression.getText(file))) issues.push(node.getText(file));
    ts.forEachChild(node, visit);
  }
  visit(file);
  assert.deepEqual(issues, [], "rendering must consume prepared data rather than initialize, save or edit it");
  const html = readFileSync("src/desktop-ui/artifact/index.html", "utf8");
  assert.ok(html.indexOf('src="./cookie-editor-state.js"') < html.indexOf('src="./app.js"'));
});

test("local Cookie structural commands update existing editor regions and keep the root view intact", async () => {
  const { editor, receive } = fixture();
  receive("profile-a", "storage-a", [snapshot("saved", "server")]);
  const updates = [];
  const context = {
    state: { activeView: "browserStorage" }, cookieEditor: editor, getViewState: () => ({ status: "ready" }),
    syncCookieRowsFromDom: () => {}, renderCookieActionStatus: options => updates.push(options),
    render: () => assert.fail("a local row command must not replace the root or its scroll context")
  };
  const run = vm.runInNewContext(`(${controllerFunction("runCookieAction")})`, context);
  await run("add"); assert.equal(editor.view().rows.length, 2); assert.equal(editor.view().rows[1].value, "server");
  await run("revert"); assert.equal(editor.view().rows.length, 1); assert.equal(editor.view().rows[0].value, "server");
  await run("add");
  let remove;
  const button = { getAttribute: () => "0", addEventListener: (type, handler) => { assert.equal(type, "click"); remove = handler; } };
  const root = { querySelectorAll: selector => selector === "[data-cookie-remove]" ? [button] : [] };
  vm.runInNewContext(`${controllerFunction("bindCookieRowEvents")} bindCookieRowEvents(root);`, { ...context, root });
  remove(); assert.equal(editor.view().rows.length, 1); assert.equal(editor.view().rows[0].value, "server");
  assert.equal(updates.length, 4); assert.ok(updates.every(options => options.replaceRows === true));
});

test("explicit Cookie row replacement bypasses focused-row protection without weakening ordinary edits", () => {
  const { editor } = fixture();
  const rows = { innerHTML: "original" }, rebound = [];
  const context = {
    state: { activeView: "browserStorage" }, cookieEditor: editor,
    document: { activeElement: { closest: () => ({}) }, querySelectorAll: () => [], querySelector: selector => selector === ".view.active #cookie-row-list" ? rows : undefined, getElementById: () => undefined },
    renderCookieSummary: () => "", renderCookieCurrentPill: () => "", renderCookieSteps: () => "",
    renderCookieRowList: () => "replacement", bindCookieRowEvents: root => rebound.push(root), renderActionStatus: () => {}
  };
  const update = vm.runInNewContext(`(${controllerFunction("renderCookieActionStatus")})`, context);
  update(); assert.equal(rows.innerHTML, "original"); assert.equal(rebound.length, 0);
  update({ preserveRows: true }); assert.equal(rows.innerHTML, "original");
  update({ replaceRows: true }); assert.equal(rows.innerHTML, "replacement"); assert.deepEqual(rebound, [rows]);
});

test("Cookie rows expose localized field, session, default and removal labels without changing wire values", () => {
  const scope = { window: {} }; vm.createContext(scope);
  for (const file of ["locales", "views"]) vm.runInContext(readFileSync(`src/desktop-ui/artifact/${file}.js`, "utf8"), scope);
  for (const locale of ["en", "zh-CN"]) {
    const dictionary = scope.window.MaskPilotDesktopLocales[locale];
    const views = scope.window.MaskPilotDesktopViews.createViews({ state: { cookieSearch: "" }, t: key => dictionary[key] ?? key,
      getCookieEditorView: () => ({ rows: [{ name: "<name>", value: "saved", domain: "example.test", path: "/", expires: "", flags: "" }], bufferDirty: false, pending: false }) });
    const html = views.renderCookieRowList();
    for (const field of ["name", "value", "domain", "path", "expires", "flags"]) assert.ok(html.includes(`aria-label="${dictionary[`ui.cookie.column.${field}`]} 1"`), `${locale}/${field}`);
    assert.ok(html.includes(`placeholder="${dictionary["ui.cookie.session"]}"`));
    assert.ok(html.includes(dictionary["ui.cookie.removeRow"].replace("{row}", "1")));
    assert.ok(html.includes(dictionary["ui.cookie.defaultFlags"]));
    assert.ok(html.includes('value="Secure; SameSite=None"'));
    assert.ok(html.includes('value="&lt;name&gt;"')); assert.ok(!html.includes("ui.cookie."));
  }
});

test("controller binds both text and select input changes to the editor synchronization path", () => {
  const handlers = new Map();
  let synchronizations = 0;
  const field = { addEventListener(type, callback) { handlers.set(type, callback); } };
  const document = {
    getElementById: () => undefined,
    querySelector: () => undefined,
    querySelectorAll: selector => selector === "[data-cookie-row] input, [data-cookie-row] select" ? [field] : []
  };
  vm.runInNewContext(`${controllerFunction("bindFingerprintSearch")}\n${controllerFunction("bindEvidenceSearch")}\n${controllerFunction("bindProfileSearch")}\n${controllerFunction("bindActionButtons")}\n${controllerFunction("bindCookieRowEvents")}\n(${controllerFunction("bindEvents")})()`, { document, syncCookieRowsFromDom: () => { synchronizations++; }, renderCookieActionStatus: () => {} });
  assert.equal(typeof handlers.get("input"), "function");
  assert.equal(typeof handlers.get("change"), "function");
  handlers.get("input")();
  handlers.get("change")();
  assert.equal(synchronizations, 2, "actual controller registration must feed both user-input paths");
});

test("selected Cookie projection reads only its bound resource and propagates unavailable detail", async () => {
  const rows = [{ id: "storage-a", profileId: "profile-a" }, { id: "storage-b", profileId: "profile-b" }];
  const calls = [];
  const read = vm.runInNewContext(`(${controllerFunction("enrichProjectionRows")})`, {
    requestJson: async url => { calls.push(url); return { browserStorage: { snapshots: [snapshot("one", "selected only")] } }; }
  });
  const result = await read({ id: "browserStorage" }, rows, { profileId: "profile-a", storageId: "storage-a" });
  assert.deepEqual(calls, ["/v1/browser-storage/storage-a"]);
  assert.equal(result[0].snapshots[0].id, "one");
  assert.equal(result[1], rows[1], "unselected resource details are neither fetched nor synthesized");
  await read({ id: "browserStorage" }, rows, { profileId: "foreign", storageId: "storage-a" });
  assert.equal(calls.length, 1, "foreign binding cannot select another Profile's projection");
  const malformed = vm.runInNewContext(`(${controllerFunction("enrichProjectionRows")})`, { requestJson: async () => ({}) });
  await assert.rejects(malformed({ id: "browserStorage" }, rows, { profileId: "profile-a", storageId: "storage-a" }), /snapshots are unavailable/);
  const denied = vm.runInNewContext(`(${controllerFunction("enrichProjectionRows")})`, { requestJson: async () => { throw new Error("denied"); } });
  await assert.rejects(denied({ id: "browserStorage" }, rows, { profileId: "profile-a", storageId: "storage-a" }), /denied/);
});

test("background Cookie completion does not repaint another view or overwrite its newer action", async () => {
  const { editor, receive } = fixture();
  receive("profile-a", "storage-a", [snapshot("one", "local")]);
  let finish;
  const response = new Promise(resolve => { finish = resolve; });
  let renders = 0;
  let requests = 0;
  const feedback = [];
  const state = { activeView: "browserStorage", actionState: {}, viewStates: { browserStorage: { status: "ready" } } };
  const run = vm.runInNewContext(`(() => {
    ${controllerFunction("cookieEditorIsVisible")}
    ${controllerFunction("runStorageRuntimeAction")}
    return runStorageRuntimeAction;
  })()`, {
    cookieEditor: editor, state,
    model: { actions: [{ id: "browserStorage.exportCookies", status: "active", endpoint: "/export" }] },
    activeCookieStorage: () => ({ id: "storage-a" }), syncCookieRowsFromDom: () => {},
    setActionFeedback: (...args) => feedback.push(args), render: () => { renders++; },
    t: key => key, storageActionBody: () => ({}), resolveEndpoint: path => path,
    requestJson: () => { requests++; return response; }, snapshotFromApi: value => value,
    activeCookieSnapshot: () => editor.view().snapshot,
    getViewState: id => state.viewStates[id]
  });
  const pending = run("browserStorage.exportCookies", "storage-a");
  state.activeView = "profiles";
  state.actionState = { status: "loading", operationId: "new-profile-action" };
  finish({ result: snapshot("export", "native") });
  await pending;
  assert.equal(renders, 1, "only the initiating Cookie view was painted");
  assert.equal(feedback.length, 1, "another active view receives no Cookie completion feedback");
  assert.deepEqual(state.actionState, { status: "loading", operationId: "new-profile-action" });
  assert.equal(editor.view().pending, false);
  assert.equal(editor.view().snapshot.id, "export", "origin data still accepts the acknowledged result");
  assert.equal(state.viewStates.browserStorage.status, "idle", "return navigation refreshes changed metadata");
  await run("browserStorage.exportCookies", "storage-a");
  assert.equal(requests, 1, "a detached view event cannot start another Cookie command");
  state.activeView = "browserStorage";
  state.viewStates.browserStorage.status = "loading";
  await run("browserStorage.exportCookies", "storage-a");
  assert.equal(requests, 1, "a projection read must finish before a new Cookie command");
});

test("Profile initialization modes distinguish preserving existing intent from explicit empty replacement", () => {
  const state = { drawer: { rowId: "" }, selectedCookieMode: "clean" };
  const form = new Map([["initialCookies", '[{"name":"session","value":"controlled","domain":"example.test"}]']]);
  const read = vm.runInNewContext(`(${controllerFunction("initialCookiesFromForm")})`, { state });
  assert.equal(read(form), undefined, "new clean Profile has no initialization request");
  state.drawer.rowId = "existing";
  state.selectedCookieMode = "unchanged";
  assert.equal(read(form), undefined, "ordinary edits must preserve pending or applied intent");
  state.selectedCookieMode = "clean";
  assert.deepEqual(plain(read(form)), [], "explicit no-import selection replaces pending input with an empty batch");
  state.selectedCookieMode = "json";
  assert.equal(read(form)[0].name, "session");
  form.set("initialCookies", "{invalid");
  assert.throws(() => read(form));
  state.selectedCookieMode = "unchanged";
  assert.equal(read(form), undefined, "unselected raw text must not change an existing task");
});

test("metadata Rename preserves dirty raw text, newer names and row edits independently", () => {
  const { editor, receive } = fixture();
  receive("profile-a", "storage-a", [snapshot("one", "stored", "Original")]);
  editor.editBuffer("not yet valid JSON");
  editor.renameSnapshot("Requested name");
  const token = editor.beginRename();
  assert.equal(editor.view().writePending, true);
  assert.equal(editor.view().actions.rename, false);
  assert.equal(editor.view().actions.save, false);
  editor.editBuffer("newer raw text");
  editor.renameSnapshot("Newer local name");
  editor.completeRename(token, snapshot("one", "stored", "Requested name"));
  assert.equal(editor.view().snapshot.name, "Newer local name");
  assert.equal(editor.view().bufferText, "newer raw text");
  assert.equal(editor.view().bufferDirty, true);
  assert.equal(editor.view().dirty, true);
  assert.equal(editor.view().writePending, false);
  editor.revert();
  assert.equal(editor.view().snapshot.name, "Requested name");
  assert.equal(editor.view().rows[0].value, "stored");
  editor.renameSnapshot("Second name");
  const second = editor.beginRename();
  editor.editRows(snapshot("one", "newer local rows").cookies);
  editor.completeRename(second, snapshot("one", "stored", "Second name"));
  assert.equal(editor.view().rows[0].value, "newer local rows");
  assert.equal(editor.view().dirty, true);
});

test("transfer format, origin and raw drafts stay scoped to each snapshot and context", () => {
  const { editor, receive } = fixture();
  receive("profile-a", "storage-a", [snapshot("one", "stored"), snapshot("two", "second")]);
  editor.editOrigin("https://example.test/account/login");
  const convert = editor.beginConvert();
  assert.equal(editor.view().actions.convert, false);
  assert.equal(editor.completeConvert(convert, { format: "netscape", text: "converted jar\n", rows: snapshot("one", "stored").cookies }), true);
  assert.equal(editor.view().format, "netscape");
  assert.equal(editor.view().dirty, false, "presentation conversion does not pretend the archive changed");
  editor.editBuffer("unfinished Netscape text");
  assert.equal(editor.view().actions.add, false, "raw edits must be acknowledged or explicitly discarded before row editing");
  const beforeRead = plain(editor.view());
  receive("profile-a", "storage-a", [snapshot("one", "stored"), snapshot("two", "second")]);
  assert.equal(editor.view().format, beforeRead.format);
  assert.equal(editor.view().bufferText, beforeRead.bufferText);
  editor.selectSnapshot("two"); assert.equal(editor.view().format, "json"); assert.equal(editor.view().origin, "");
  editor.activate("profile-b", "storage-b"); assert.equal(editor.view().format, "json");
  editor.activate("profile-a", "storage-a"); editor.selectSnapshot("one");
  assert.equal(editor.view().format, "netscape"); assert.equal(editor.view().origin, "https://example.test/account/login");
  assert.equal(editor.view().bufferText, "unfinished Netscape text");
  editor.revert(); assert.equal(editor.view().bufferDirty, false); assert.equal(editor.view().format, "netscape"); assert.equal(editor.view().previewStale, true);
});

test("conversion rejects stale acknowledgements and does not retarget another selected snapshot", () => {
  const { editor, receive } = fixture();
  receive("profile-a", "storage-a", [snapshot("one", "stored"), snapshot("two", "second")]);
  editor.editBuffer("first raw draft"); const token = editor.beginConvert();
  editor.editBuffer("newer raw draft");
  assert.equal(editor.completeConvert(token, { format: "netscape", text: "old result", rows: snapshot("one", "old").cookies }), false);
  assert.equal(editor.view().format, "json"); assert.equal(editor.view().bufferText, "newer raw draft"); assert.equal(editor.view().writePending, false);
  const rejected = editor.beginConvert(); const before = plain(editor.view()); editor.failConvert(rejected);
  assert.equal(editor.view().bufferText, before.bufferText); assert.equal(editor.view().format, before.format);
  const other = editor.beginConvert(); editor.selectSnapshot("two");
  editor.completeConvert(other, { format: "set-cookie", text: "Set-Cookie: cookie=first\n", rows: snapshot("one", "first").cookies });
  assert.equal(editor.view().activeSnapshotId, "two"); assert.equal(editor.view().format, "json");
  editor.selectSnapshot("one"); assert.equal(editor.view().format, "set-cookie"); assert.equal(editor.view().bufferDirty, true);
});

test("validated live import updates only its captured local draft and never claims archive persistence", () => {
  const { editor, receive } = fixture();
  receive("profile-a", "storage-a", [snapshot("one", "stored")]);
  editor.editBuffer("Set-Cookie draft"); const imported = editor.beginRuntime();
  assert.equal(imported.transfer.text, "Set-Cookie draft"); assert.equal(Object.isFrozen(imported.transfer), true);
  editor.acceptImport(imported, snapshot("one", "actual native import").cookies); editor.finishRuntime(imported);
  assert.equal(editor.view().rows[0].value, "actual native import"); assert.equal(editor.view().dirty, true); assert.equal(editor.view().bufferDirty, false);
  editor.revert(); assert.equal(editor.view().rows[0].value, "stored", "import is not an archive save");
  editor.editBuffer("captured raw"); const pending = editor.beginRuntime(); editor.editBuffer("newer raw");
  editor.acceptImport(pending, snapshot("one", "older reply").cookies); editor.finishRuntime(pending);
  assert.equal(editor.view().bufferText, "newer raw"); assert.equal(editor.view().rows[0].value, "stored");
});

test("Rename acknowledges clean server content without retargeting another context", () => {
  const { editor, receive } = fixture();
  receive("profile-a", "storage-a", [snapshot("one", "stored", "Original")]);
  editor.renameSnapshot("Renamed");
  const token = editor.beginRename();
  editor.activate("profile-b", "storage-b");
  receive("profile-b", "storage-b", [snapshot("one", "other")]);
  editor.editBuffer("other context draft");
  const before = plain(editor.view());
  editor.completeRename(token, snapshot("one", "concurrent stored value", "Renamed"));
  assert.deepEqual(plain(editor.view()), before);
  editor.activate("profile-a", "storage-a");
  assert.equal(editor.view().snapshot.name, "Renamed");
  assert.equal(editor.view().rows[0].value, "concurrent stored value");
  assert.equal(editor.view().dirty, false);
  editor.renameSnapshot("Rejected name");
  editor.editBuffer("retained on error");
  const rejected = editor.beginRename();
  editor.failRename(rejected);
  assert.equal(editor.view().snapshot.name, "Rejected name");
  assert.equal(editor.view().bufferText, "retained on error");
  assert.equal(editor.view().actions.rename, true);
  editor.newSnapshot();
  assert.equal(editor.view().actions.rename, false);
  assert.throws(() => editor.beginRename(), /Save the new/);
});
