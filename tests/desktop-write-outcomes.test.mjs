import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import ts from "typescript";

function controller(name, scope) {
  const source = readFileSync("src/desktop-ui/artifact/app.js", "utf8");
  const file = ts.createSourceFile("app.js", source, ts.ScriptTarget.Latest, true);
  let found;
  function visit(node) { if (ts.isFunctionDeclaration(node) && node.name?.text === name) found = node.getText(file); ts.forEachChild(node, visit); }
  visit(file); assert.ok(found);
  return vm.runInNewContext(`(${found})`, scope);
}

test("canonical fingerprint metadata edits cannot regenerate unrelated schema defaults", () => {
  const initial = { name: "Old", fingerprintId: "fp", userAgent: "" };
  const state = { drawer: { rowId: "fp", fields: { id: "fp" }, initialFingerprintInputs: initial } };
  let schemaCalls = 0;
  const body = controller("editorBody", { state, fingerprintSchemaFromForm: () => { schemaCalls++; return { browser: { userAgent: "changed" } }; } });
  const values = new Map(Object.entries({ ...initial, name: "Renamed" }));
  assert.equal(JSON.stringify(body("fingerprint", values)), '{"fingerprint":{"name":"Renamed"}}');
  values.set("name", "");
  assert.equal(JSON.stringify(body("fingerprint", values)), '{"fingerprint":{"name":""}}', "An invalid empty name must reach owner validation without an alias fallback");
  assert.equal(schemaCalls, 0);
  values.set("userAgent", "changed");
  assert.equal(body("fingerprint", values).fingerprint.schema.browser.userAgent, "changed"); assert.equal(schemaCalls, 1);
  state.drawer.rowId = ""; values.set("name", "Created");
  assert.equal(body("fingerprint", values).fingerprint.id, "fp"); assert.equal(schemaCalls, 2);
  const sourceSchema = { locale: { locale: "fr-FR", languages: ["fr-FR"], timezone: "Europe/Paris" } };
  const projectionScope = { window: {} };
  vm.runInNewContext(readFileSync("src/desktop-ui/artifact/api-client.js", "utf8"), projectionScope);
  const client = projectionScope.window.MaskPilotDesktopClient.createClient({});
  const projected = client.normalizeProjectionRows({ fingerprints: [{ id: "fp", name: "Source", schema: sourceSchema }] })[0];
  state.drawer.originalFingerprintSchema = projected.schema; values.set("userAgent", "");
  assert.equal(body("fingerprint", values).fingerprint.schema, sourceSchema, "A name-only duplicate must retain the actual source schema");
  assert.equal(schemaCalls, 2);
  assert.equal(initial.name, "Old");
});

test("archive acknowledgement errors stay uncertain while local validation leaves no request outcome", async () => {
  const scope = { window: {} };
  for (const file of ["api-client", "cookie-editor-state"]) vm.runInNewContext(readFileSync(`src/desktop-ui/artifact/${file}.js`, "utf8"), scope);
  const client = scope.window.MaskPilotDesktopClient.createClient({});
  const editor = scope.window.MaskPilotCookieEditorState.createCookieEditorState({ createSnapshotId: () => "draft", defaultSnapshotName: () => "Draft" });
  editor.activate("profile", "storage");
  editor.receiveProjection("profile", "storage", [{ id: "saved", name: "Saved", cookies: [] }], editor.beginProjectionRead());
  editor.editBuffer('[{"name":"kept","value":"local"}]');
  let requestCalls = 0;
  const saveScope = { cookieEditor: editor, activeCookieStorage: () => ({ id: "storage" }), setActionFeedback() {}, renderCookieActionStatus() {},
    requestJson: async () => { requestCalls++; return {}; }, capturedCookiePayload: () => ({ cookies: [] }), snapshotFromApi: () => undefined,
    unconfirmedReplyError: client.unconfirmedReplyError };
  await assert.rejects(controller("saveActiveCookieSnapshot", saveScope)(), error => client.isRequestUncertain(error));
  assert.equal(requestCalls, 1); assert.equal(editor.view().writePending, false); assert.equal(editor.view().bufferText, '[{"name":"kept","value":"local"}]');
  const localError = new SyntaxError("local invalid JSON");
  saveScope.capturedCookiePayload = () => { throw localError; };
  await assert.rejects(controller("saveActiveCookieSnapshot", saveScope)(), error => error === localError && !client.isRequestUncertain(error));
  assert.equal(requestCalls, 1); assert.equal(editor.view().writePending, false);
});
