import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";

const app = readFileSync("src/desktop-ui/artifact/app.js", "utf8");
function controller(name) {
  const start = app.search(new RegExp(`  (?:async )?function ${name}\\(`));
  assert.ok(start >= 0);
  const end = app.indexOf("\n  function ", start + 3);
  const asyncEnd = app.indexOf("\n  async function ", start + 3);
  return app.slice(start, Math.min(...[end, asyncEnd].filter(value => value >= 0)));
}

test("asset Save rejects empty and whitespace names before dispatch and focuses the retained draft", async () => {
  for (const kind of ["fingerprint", "proxy"]) for (const name of ["", " \t\n "]) {
    let calls = 0, focused = 0, scrolled = 0, renders = 0;
    const draft = { name, host: "kept.example", assetTimezone: "Europe/Paris" };
    const state = { drawer: { status: "open", kind, fields: draft }, validationErrors: {} };
    const context = { state, canSaveEditor: () => true, syncDrawerFieldsFromDom() {},
      render: () => renders++, requestJson: () => calls++,
      document: { querySelector: selector => { assert.equal(selector, '#asset-drawer.open [name="name"]'); return { focus: () => focused++, scrollIntoView: () => scrolled++ }; } } };
    vm.createContext(context); vm.runInContext(controller("validateAssetName") + controller("saveEditor"), context);
    await context.saveEditor(new Map([["name", name]]));
    assert.equal(calls, 0); assert.equal(focused, 1); assert.equal(scrolled, 1); assert.equal(renders, 1);
    assert.equal(state.validationErrors.name, "ui.validation.assetNameRequired");
    assert.equal(state.drawer.fields, draft); assert.equal(state.drawer.status, "open");
    assert.equal(state.actionState, undefined, "no pending or failed remote command was invented");
  }
});

test("corrected Unicode asset names pass admission without normalization or draft mutation", () => {
  const context = { state: { validationErrors: {} }, render() { throw Error("Unexpected rerender"); } };
  vm.createContext(context); vm.runInContext(controller("validateAssetName"), context);
  for (const name of ["Proxy 01", "验收 Café 🧪", "  saved name  "]) {
    const data = new Map([["name", name]]);
    assert.equal(context.validateAssetName(data), true); assert.equal(data.get("name"), name);
  }
});

test("both asset editors associate localized name errors and escape retained input", () => {
  const scope = { window: {} };
  for (const file of ["model", "locales", "views"]) vm.runInNewContext(readFileSync(`src/desktop-ui/artifact/${file}.js`, "utf8"), scope);
  for (const locale of ["en", "zh-CN"]) for (const kind of ["fingerprint", "proxy"]) {
    const state = { activeView: kind === "proxy" ? "proxies" : "fingerprints", validationErrors: { name: "ui.validation.assetNameRequired" }, drawer: { status: "open", kind, fields: { name: '<draft "&>' } } };
    const viewSource = readFileSync("src/desktop-ui/artifact/views.js", "utf8");
    const start = viewSource.indexOf("    function renderAssetNameField(");
    const end = viewSource.indexOf("\n    function ", start + 5);
    const context = { state, isEditorSaving: () => false, t: key => scope.window.MaskPilotDesktopLocales[locale][key], escapeHtml: value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;") };
    vm.createContext(context); vm.runInContext(viewSource.slice(start, end), context);
    const html = context.renderAssetNameField(state.drawer.fields);
    assert.match(html, /aria-invalid="true"/); assert.match(html, /aria-describedby="editor-name-error"/);
    assert.match(html, /id="editor-name-error"[^>]*role="alert"/); assert.ok(html.includes(context.t("ui.validation.assetNameRequired")));
    assert.ok(!html.includes('<draft "&>')); assert.match(html, /&lt;draft &quot;&amp;>/);
    assert.ok(viewSource.includes('renderAssetNameField(fields),')); assert.ok(viewSource.includes('${renderAssetNameField(fields)}'));
  }
});
