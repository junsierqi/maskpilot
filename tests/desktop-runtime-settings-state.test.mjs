import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";

function setup() {
  const context = { window: {} }; vm.createContext(context);
  for (const file of ["runtime-settings-state.js", "projection-state.js"]) vm.runInContext(readFileSync(`src/desktop-ui/artifact/${file}`, "utf8"), context);
  return { state: context.window.MaskPilotRuntimeSettingsState.createRuntimeSettingsState(), projection: context.window.MaskPilotProjectionState };
}
const plain = value => JSON.parse(JSON.stringify(value));
const row = (id = "first") => ({ id, validation: { status: "valid", canEdit: true, issues: [] }, mode: "headful", certificateErrorPolicy: "default", paths: { userDataRoot: "owned", downloadRoot: "downloads" }, launchArgs: { extraArgs: ["--enable-features=A,B", "--lang=en-US"] } });

test("Settings drafts retain complete arguments and submit only changed fields across reads and contexts", () => {
  const { state } = setup(); state.receive([row(), row("second")]); state.receive([row()]);
  assert.equal(state.view("first").draft.extraArgs, "--enable-features=A,B\n--lang=en-US");
  assert.equal(state.begin("first"), undefined);
  state.edit("first", "extraArgs", "--enable-features=C,D\n\n--lang=zh-CN\n--lang=zh-CN");
  state.edit("second", "browserUiLocale", "de-DE");
  state.receive([{ ...row(), browserUiLocale: "fr-FR" }]);
  const token = state.begin("first");
  assert.deepEqual(plain(token.patch), { launchArgs: { extraArgs: ["--enable-features=C,D", "--lang=zh-CN", "--lang=zh-CN"] } });
  assert.equal(state.begin("first"), undefined); assert.equal(state.edit("first", "mode", "headless"), false); assert.equal(state.revert("first"), false);
  const ack = { ...row(), browserUiLocale: "fr-FR", launchArgs: token.patch.launchArgs };
  assert.equal(state.settle({ ...token }, ack), false); assert.equal(state.settle(token, ack), true);
  assert.equal(state.view("first").dirty, false); assert.equal(state.view("first").draft.browserUiLocale, "fr-FR");
  assert.equal(state.view("second").draft.browserUiLocale, "de-DE"); assert.equal(state.view("second").dirty, true);
  state.edit("first", "browserUiLocale", ""); assert.deepEqual(plain(state.begin("first").patch), { browserUiLocale: "" });
});

test("Settings failed or mismatched receipts retain drafts, uncertain outcomes and independently editable records", () => {
  const { state } = setup(); state.receive([row(), row("second")]); state.edit("first", "browserUiLocale", "en_US");
  let token = state.begin("first"); state.settle(token, undefined, { status: 400, details: { field: "browserUiLocale" } });
  assert.equal(state.view("first").field, "browserUiLocale"); assert.equal(state.view("first").draft.browserUiLocale, "en_US");
  token = state.begin("first"); state.settle(token, row("second")); assert.equal(state.view("first").feedback, "uncertain");
  token = state.begin("first"); state.settle(token, { id: "first", validation: { status: "valid", canEdit: true } }); assert.equal(state.view("first").feedback, "uncertain");
  token = state.begin("first"); state.settle(token, undefined, { status: 503, details: { outcome: "not-started" } }); assert.equal(state.view("first").feedback, "unavailable");
  token = state.begin("first"); state.settle(token, undefined, { status: 503, details: { outcome: "uncertain" } }); assert.equal(state.view("first").feedback, "uncertain");
  state.receive([{ ...row(), browserUiLocale: "ja-JP" }]); assert.equal(state.view("first").draft.browserUiLocale, "en_US");
  state.revert("first"); assert.equal(state.view("first").draft.browserUiLocale, "ja-JP"); assert.equal(state.view("first").dirty, false);
});

test("Settings repair exposes actual owner draft without defaults and submits explicit corrections only", () => {
  const { state } = setup(); const invalid = { id: "invalid", validation: { status: "invalid", canEdit: true, issues: [{ field: "mode" }] }, repairDraft: { mode: "old-invalid", paths: { userDataRoot: "kept", downloadRoot: "kept" }, allowedCarriers: [] } };
  state.receive([invalid, { id: "unsupported", validation: { status: "unavailable", canEdit: false } }]);
  assert.equal(state.view("invalid").draft.mode, undefined); assert.match(state.view("invalid").draft.repairJson, /old-invalid/);
  state.edit("invalid", "repairJson", "{"); assert.equal(state.begin("invalid"), undefined); assert.equal(state.view("invalid").feedback, "invalidJson");
  state.edit("invalid", "repairJson", JSON.stringify({ ...invalid.repairDraft, mode: "headless" }));
  const token = state.begin("invalid"); assert.deepEqual(plain(token.patch), { mode: "headless" });
  state.settle(token, undefined, { status: 400 });
  const extra = JSON.parse(JSON.stringify(invalid.repairDraft).replace(/}$/, ',"__proto__":{"unexpected":"reject-me"}}'));
  state.edit("invalid", "repairJson", JSON.stringify(extra));
  assert.equal(Object.hasOwn(state.begin("invalid").patch, "__proto__"), true, "Unknown JSON keys must reach the owner for rejection, never disappear through prototype setters");
  assert.equal(state.edit("unsupported", "repairJson", "{}"), false); assert.equal(state.begin("unsupported"), undefined);
});

test("live projection receipts keep successful empty reads and known rows without sample fallback", () => {
  const { projection } = setup(); const known = [{ id: "real" }];
  assert.deepEqual(plain(projection.received([])), { status: "ready", rows: [], errorKey: "ui.state.empty" });
  assert.deepEqual(plain(projection.failed(undefined, {})).rows, []);
  assert.deepEqual(plain(projection.failed({ rows: known }, { status: 503 })), { status: "error", rows: known, errorKey: "ui.state.error" });
  for (const payload of [undefined, null, 3, {}, [3], [{}], { items: {} }, { items: [null] }, { items: [3] }, { items: [{}] }]) assert.throws(() => projection.listPayload(payload));
  assert.deepEqual(plain(projection.listPayload({ items: [] })), []);
  assert.deepEqual(plain(projection.listPayload({ profiles: known })), known);
  for (const row of [
    { reportId: "", id: "secondary" }, { id: "", profileId: "secondary" },
    { id: 42, profileId: "secondary" }, { profileId: false, fingerprintId: "secondary" },
    { fingerprintId: [], proxyId: "secondary" }, { proxyId: " \t " }
  ]) assert.throws(() => projection.listPayload({ items: [row] }), /identity/, JSON.stringify(row));
  const scope = { window: {} };
  vm.runInNewContext(readFileSync("src/desktop-ui/artifact/api-client.js", "utf8"), scope);
  const client = scope.window.MaskPilotDesktopClient.createClient({});
  for (const [row, expected] of [
    [{ reportId: "report", id: "secondary" }, "report"],
    [{ id: null, profileId: "owner" }, "owner"],
    [{ fingerprintId: "fingerprint" }, "fingerprint"], [{ proxyId: "proxy" }, "proxy"],
    [{ id: " Unicode \u4e2d Profile " }, " Unicode \u4e2d Profile "]
  ]) {
    const accepted = projection.listPayload({ items: [row] });
    assert.equal(client.normalizeProjectionRows({ items: accepted })[0].id, expected, "Accepted identity must equal the exact rendered primary ID");
  }
});
