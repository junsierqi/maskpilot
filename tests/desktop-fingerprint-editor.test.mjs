import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import test from "node:test";
import { mkdtemp, mkdir, readFile, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { startLocalApi } from "./helpers/local-api-process.mjs";

const scope = { window: {} };
vm.runInNewContext(readFileSync("src/desktop-ui/artifact/fingerprint-editor-state.js", "utf8"), scope);
const editor = scope.window.MaskPilotFingerprintEditor;
const plain = value => JSON.parse(JSON.stringify(value));

const saved = {
  mobile: { mode: "native" },
  graphicsConstraints: { webglLimits: {}, webglDisabledExtensions: [], webgpuLimits: {}, webgpuDisabledFeatures: [] },
  privacy: { doNotTrack: "native" },
  mediaMetadata: { deviceLabels: {}, voiceNames: [] },
  browser: { browserFamily: "chromium", majorVersion: 126, userAgent: "Saved UA", clientHintsPlatform: "Windows", clientHintsMobile: false,
    clientHintsArchitecture: "x86", clientHintsBitness: "64", clientHintsBrands: [{ brand: "Chromium", version: "126" }] },
  locale: { locale: "fr-FR", languages: ["fr-FR", "fr"], timezone: "Europe/Paris" },
  location: { mode: "native" },
  display: { width: 1440, height: 900, deviceScaleFactor: 1.25 },
  hardware: { concurrency: 12, deviceMemory: 16, platform: "Win32" },
  graphics: { webglVendor: "Saved vendor", webglRenderer: "Saved renderer", canvasNoiseSeed: "saved-seed", canvasNoise: "stable", audioNoise: "off", webgpu: "disabled" },
  fontText: { expectedFamilies: ["Family, with comma", "Arial"], clientRects: "native" },
  media: { plugins: "real", pdfViewer: "hidden", mediaDevices: "empty", speechVoices: "empty", highSignalApis: "hidden" },
  network: { webRtc: "block", portGuard: "block-localhost", portAllowlist: [8080, 9090] },
  capabilities: { permissions: [{ name: "geolocation", state: "denied", origin: "https://example.test" }] }
};

test("saved Fingerprint form projects exact values, and untouched/metadata-only submits no schema", () => {
  const fields = editor.project(saved);
  assert.equal(editor.hasSavedSchema(saved), true); assert.equal(editor.hasSavedSchema(undefined), false);
  assert.equal(editor.hasSavedSchema({ ...saved, graphics: [] }), false);
  assert.equal(fields.assetBrowserMajor, "126"); assert.equal(fields.assetTimezone, "Europe/Paris");
  assert.equal(fields.clientHintsMobile, "false"); assert.equal(fields.assetDeviceScale, "1.25");
  assert.deepEqual(JSON.parse(fields.fonts), saved.fontText.expectedFamilies);
  assert.deepEqual(JSON.parse(fields.permissionsJson), saved.capabilities.permissions);
  const request = editor.submission({ id: "fp", name: "Renamed", sourceSchema: saved, initialInputs: fields, formData: new Map(Object.entries(fields)), existing: true });
  assert.deepEqual(plain(request), { name: "Renamed" });
  const initialInputs = { ...fields, name: "Saved name" };
  assert.deepEqual(plain(editor.submission({ name: "Saved name", initialInputs, formData: new Map(Object.entries(initialInputs)), existing: true })), {});
  assert.deepEqual(plain(editor.submission({ name: "", initialInputs, formData: new Map(Object.entries(initialInputs)), existing: true })), { name: "" });
  assert.deepEqual(plain(editor.submission({ id: "new", name: "New", initialInputs: editor.project(), formData: new Map(), existing: false })), { id: "new", name: "New" });
  assert.equal(editor.submission({ id: "copy-empty", name: "Copy", sourceTemplateId: "", sourceSchema: saved, initialInputs: fields, formData: new Map(), existing: false }).templateId, "");
  const clientScope = { window: {} };
  vm.runInNewContext(readFileSync("src/desktop-ui/artifact/api-client.js", "utf8"), clientScope);
  const rows = clientScope.window.MaskPilotDesktopClient.createClient({}).normalizeProjectionRows({ fingerprints: [{ id: "fp", schema: saved, templateId: "", schemaMetadataFields: ["schema.media.auditMarker"] }] });
  assert.deepEqual(plain(rows[0].schemaMetadataFields), ["schema.media.auditMarker"]);
  assert.equal(rows[0].templateId, "");
  const absent = editor.project({ ...saved, browser: { ...saved.browser, clientHintsArchitecture: undefined } });
  assert.equal(absent.clientHintsArchitecture, editor.unsetValue);
  assert.deepEqual(plain(editor.patch(new Map([["clientHintsArchitecture", ""]]), absent)), { browser: { clientHintsArchitecture: "" } });
  assert.deepEqual(plain(editor.patch(new Map([["clientHintsArchitecture", editor.unsetValue]]), absent)), {});
  assert.throws(() => editor.patch(new Map([["clientHintsArchitecture", editor.unsetValue]]), fields), error => error.field === "clientHintsArchitecture");
  for (const [name, group, key] of [["clientHintsPlatformVersion", "browser", "clientHintsPlatformVersion"], ["canvasNoiseSeed", "graphics", "canvasNoiseSeed"]]) {
    const unset = { ...saved, [group]: { ...saved[group], [key]: undefined } };
    const initial = editor.project(unset), blank = new Map(Object.entries(initial));
    assert.deepEqual(plain(editor.patch(blank, initial)), {});
    blank.set(`${name}Empty`, "true");
    assert.deepEqual(plain(editor.patch(blank, initial)), { [group]: { [key]: "" } });
    const copied = editor.submission({ id: "explicit-empty-copy", name: "Copy", sourceSchema: unset, initialInputs: initial, formData: blank, existing: false });
    assert.equal(copied.schemaPatch[group][key], ""); assert.equal(copied.schema[group][key], undefined); assert.equal(unset[group][key], undefined);
    blank.set(name, "typed"); assert.deepEqual(plain(editor.patch(blank, initial)), { [group]: { [key]: "typed" } });
    const emptyInitial = editor.project({ ...unset, [group]: { ...unset[group], [key]: "" } });
    assert.deepEqual(plain(editor.patch(new Map(Object.entries(emptyInitial)), emptyInitial)), {});
  }
});

test("one changed field creates a sparse typed patch; copying preserves all other saved data", () => {
  const original = JSON.stringify(saved), fields = editor.project(saved), form = new Map(Object.entries(fields));
  form.set("screenWidth", "1600");
  assert.deepEqual(plain(editor.patch(form, fields)), { display: { width: 1600 } });
  const request = editor.submission({ id: "copy", name: "Copy", sourceSchema: saved, initialInputs: fields, formData: form, existing: false });
  assert.equal(request.schema.display.width, saved.display.width); assert.equal(request.schema.display.height, 900);
  assert.deepEqual(plain(request.schemaPatch), { display: { width: 1600 } });
  assert.equal(JSON.stringify(request.schema.locale), JSON.stringify(saved.locale));
  assert.equal(request.schema.graphics.canvasNoiseSeed, "saved-seed");
  assert.deepEqual(plain(request.schema.capabilities), saved.capabilities);
  request.schema.capabilities.permissions[0].state = "granted";
  assert.equal(JSON.stringify(saved), original, "Submission must not mutate the saved source projection");
});

test("mobile controls preserve sparse intent, exact model text and Core-owned reset/error mapping", () => {
  const native = editor.project(saved), activate = new Map(Object.entries(native));
  activate.set("mobileMode", "android"); activate.set("mobileModel", 'Device "Q" \\ model');
  activate.set("mobileOrientation", "portrait"); activate.set("mobileMaxTouchPoints", "5");
  const mobile = { mode: "android", model: 'Device "Q" \\ model', orientation: "portrait", maxTouchPoints: 5 };
  assert.deepEqual(plain(editor.patch(activate, native)), { mobile });
  const configured = { ...saved, mobile }, initial = editor.project(configured), reset = new Map(Object.entries(initial));
  assert.deepEqual(plain(editor.patch(reset, initial)), {});
  reset.set("mobileMode", "native");
  assert.deepEqual(plain(editor.patch(reset, initial)), { mobile: { mode: "native" } });
  const copy = editor.submission({ id: "mobile-copy", name: "Mobile copy", sourceSchema: configured, initialInputs: initial, formData: reset, existing: false });
  assert.deepEqual(plain(copy.schema.mobile), mobile); assert.deepEqual(plain(copy.schemaPatch), { mobile: { mode: "native" } });
  assert.deepEqual(configured.mobile, mobile);
  for (const raw of ["", "NaN", "Infinity"]) assert.throws(() => editor.patch(new Map([["mobileMaxTouchPoints", raw]]), initial), error => error.field === "mobileMaxTouchPoints");
  for (const maxTouchPoints of [0, 17, 1.5]) assert.equal(editor.patch(new Map([["mobileMaxTouchPoints", String(maxTouchPoints)]]), initial).mobile.maxTouchPoints, maxTouchPoints, "Core owns the accepted range; UI must not clamp it");
  for (const [path, field] of [["schema.mobile", "mobileMode"], ["schema.mobile.model", "mobileModel"], ["schema.mobile.orientation", "mobileOrientation"], ["schema.mobile.maxTouchPoints", "mobileMaxTouchPoints"]]) {
    assert.equal(editor.errorField({ status: 400, details: { issues: [{ path }] } }), field);
  }
  const locales = { window: {} }; vm.runInNewContext(readFileSync("src/desktop-ui/artifact/locales.js", "utf8"), locales);
  for (const [locale, texts] of Object.entries(locales.window.MaskPilotDesktopLocales)) {
    for (const key of ["field.mobileMode", "field.mobileModel", "field.mobileOrientation", "field.mobileMaxTouchPoints", "mobileOption.native", "mobileOption.android", "mobileOption.portrait", "mobileOption.landscape", "mobileHelp"]) {
      assert.equal(typeof texts[`ui.fingerprint.${key}`], "string", `${locale} ${key}`);
      assert.ok(texts[`ui.fingerprint.${key}`].length > 0); assert.doesNotMatch(texts[`ui.fingerprint.${key}`], /\?{2}|\ufffd/u);
    }
  }
});

test("Fingerprint list and modal render saved schema projections and never substitute sample platform or device values", () => {
  const scope = { window: {} };
  for (const file of ["model", "locales", "api-client", "fingerprint-editor-state", "views"]) vm.runInNewContext(readFileSync(`src/desktop-ui/artifact/${file}.js`, "utf8"), scope);
  const model = scope.window.MaskPilotDesktopModel, client = scope.window.MaskPilotDesktopClient.createClient(model), view = model.views.find(row => row.id === "fingerprints");
  const state = { activeView: view.id, selectedId: "fp", selectedIds: [], actionFeedback: {}, validationErrors: {}, drawer: { status: "closed" } };
  let viewState;
  const views = scope.window.MaskPilotDesktopViews.createViews({ model, state, getActiveView: () => view, getViewState: () => viewState,
    getLocalApiConnection: () => undefined, activeSelectedIds: () => [], isProfileActionPending: () => false,
    filterFingerprintRows: rows => rows, isEditorReadOnly: () => false, isEditorBusy: () => false, isEditorSaving: () => false, canSaveEditor: () => true,
    resolveViewEndpoint: () => "/v1/fingerprints", t: key => scope.window.MaskPilotDesktopLocales.en[key] ?? key });
  const render = schema => { viewState = { status: "ready", rows: client.normalizeProjectionRows({ fingerprints: [{ id: "fp", name: "Saved record", schema }] }) }; return views.renderMainViews(); };
  const modal = schema => {
    state.drawer = { status: "open", kind: "fingerprint", rowId: "fp", originalFingerprintSchema: schema,
      fields: { id: "fp", name: "Saved record", ...scope.window.MaskPilotFingerprintEditor.project(schema) } };
    return views.renderAssetDrawer();
  };
  const configured = { ...saved, browser: { ...saved.browser, majorVersion: 149, clientHintsPlatform: "Android" },
    locale: { locale: "ar-EG", timezone: "Africa/Cairo" }, display: { width: 390, height: 844, deviceScaleFactor: 2.625 },
    hardware: { concurrency: 6, deviceMemory: 4 }, graphics: { webglVendor: "<Saved vendor>", webglRenderer: "Actual renderer", canvasNoise: "off", audioNoise: "stable" },
    fontText: { expectedFamilies: ["Configured family"] }, network: { webRtc: "block" } };
  const actual = render(configured) + modal(configured);
  for (const value of ["Android", "390×844", "149", "ar-EG", "Africa/Cairo", "6 cores", "4 GB", "&lt;Saved vendor&gt;", "Actual renderer", "Configured family", "block"]) assert.ok(actual.includes(value), value);
  assert.doesNotMatch(actual, /<Saved vendor>|1920x1080|America\/Denver|Google Inc\. \/ ANGLE/u);
  for (const schema of [undefined, null, {}, { browser: [], display: {} }]) {
    const missing = render(schema); assert.match(missing, /Saved configuration is unavailable/u);
    assert.doesNotMatch(missing, /Windows|1920x1080|America\/Denver|8 cores|16 GB|Arial/u);
  }
  const emptySchema = { ...configured, fontText: { expectedFamilies: [] }, graphics: { ...configured.graphics, webglVendor: "" }, hardware: { concurrency: 0, deviceMemory: 0 } };
  const empty = render(emptySchema) + modal(emptySchema);
  assert.ok(empty.includes("[]")); assert.ok(empty.includes("Empty string")); assert.ok(empty.includes("0 cores")); assert.ok(empty.includes("0 GB"));
  assert.match(empty, /name="assetWebglVendor"[^>]*value=""/u);
  assert.match(empty, /name="fonts"[^>]*>\[\]<\/textarea>/u);
});

test("runtime mode discloses only applicable mobile inputs without inventing platform support", () => {
  const context = { window: {} };
  for (const file of ["model", "locales", "fingerprint-editor-state", "views"]) vm.runInNewContext(readFileSync(`src/desktop-ui/artifact/${file}.js`, "utf8"), context);
  for (const locale of ["en", "zh-CN"]) for (const mode of ["native", "android", "", "unsupported-mode"]) for (const saving of [false, true]) {
    const state = { validationErrors: {}, drawer: { kind: "fingerprint", status: "open", rowId: "fp", originalFingerprintSchema: saved,
      fields: { ...editor.project(saved), mobileMode: mode, mobileModel: 'Keep "draft"', name: "Saved" } } };
    const views = context.window.MaskPilotDesktopViews.createViews({ model: context.window.MaskPilotDesktopModel, state,
      t: key => context.window.MaskPilotDesktopLocales[locale][key] ?? key,
      isEditorBusy: () => false, isEditorReadOnly: () => false, isEditorSaving: () => saving, canSaveEditor: () => !saving });
    const html = views.renderAssetDrawer();
    assert.equal(/data-android-fields hidden/.test(html), mode !== "android");
    for (const name of ["mobileModel", "mobileOrientation", "mobileMaxTouchPoints"]) {
      const tag = html.match(new RegExp(`<[^>]+name="${name}"[^>]*>`))[0];
      assert.equal(/\bdisabled\b/.test(tag), saving || mode !== "android");
      assert.match(tag, /aria-required="true"/);
    }
    assert.ok(html.indexOf('name="mobileMode"') < html.indexOf('data-fingerprint-section="identity"'));
    assert.match(html, /Keep &quot;draft&quot;/);
    assert.equal((html.match(/data-fingerprint-gpu-help/g) ?? []).length, 1);
    for (const name of ["webglLimits", "webglDisabledExtensions", "webgpuLimits", "webgpuDisabledFeatures"]) assert.ok(html.includes(`name="${name}"`));
    assert.ok(html.includes(context.window.MaskPilotDesktopLocales[locale]["ui.fingerprint.androidRequired"]));
    assert.ok(!html.includes(context.window.MaskPilotDesktopLocales[locale]["ui.fingerprint.nativeDefault"]), "saved unspecified mode must not claim a default");
    state.drawer.originalFingerprintSchema = undefined;
    state.drawer.fields.mobileMode = "";
    assert.ok(views.renderAssetDrawer().includes(context.window.MaskPilotDesktopLocales[locale]["ui.fingerprint.nativeDefault"]));
    assert.doesNotMatch(html, /<option value="(?:ios|safari|firefox)"/i);
    assert.match(readFileSync("src/desktop-ui/artifact/styles.css", "utf8"), /\.android-fields\[hidden\]\s*\{\s*display:\s*none/);
  }
});

test("mode disclosure preserves draft, focus and DOM while disabled fields stay out of a Native submission", () => {
  const source = readFileSync("src/desktop-ui/artifact/app.js", "utf8");
  const start = source.indexOf("  function syncFingerprintMode(");
  const end = source.indexOf("\n  function ", start + 3);
  const fields = [{ name: "mobileModel", value: "Unsaved Device" }, { name: "mobileOrientation", value: "portrait" }, { name: "mobileMaxTouchPoints", value: "5" }];
  const group = { hidden: false, querySelectorAll: () => fields };
  const mode = { value: "android" }, state = { drawer: { fields: { mobileMode: "android", assetLanguage: "fr-CA" } } };
  const document = { activeElement: mode, querySelector: () => group };
  const scope = { state, document, isEditorSaving: () => false, syncDrawerFieldsFromDom() {
    state.drawer.fields.mobileMode = mode.value;
    for (const field of fields) if (!field.disabled) state.drawer.fields[field.name] = field.value;
  } };
  vm.createContext(scope); vm.runInContext(source.slice(start, end), scope);
  for (const value of ["native", "android", "native"]) {
    mode.value = value; scope.syncFingerprintMode();
    assert.equal(group.hidden, value !== "android");
    assert.equal(document.activeElement, mode);
    assert.equal(state.drawer.fields.mobileModel, "Unsaved Device");
    assert.equal(state.drawer.fields.assetLanguage, "fr-CA");
    assert.equal(state.dirtyEditor, true);
  }
  const initial = { ...editor.project({ ...saved, mobile: { mode: "android", model: "Saved Device", orientation: "portrait", maxTouchPoints: 5 } }) };
  const submitted = new Map([["mobileMode", mode.value], ...fields.filter(field => !field.disabled).map(field => [field.name, field.value])]);
  assert.deepEqual(plain(editor.patch(submitted, initial)), { mobile: { mode: "native" } });
});

test("actual mobile editor submissions retain invalid drafts and owner focus paths, copy independently and reset through Core", { timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-mobile-editor-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-mobile-editor-"));
  let api;
  try {
    api = await startLocalApi(root);
    const rows = async () => { const response = await api.request("/v1/fingerprints"); assert.equal(response.status, 200); return response.body.fingerprints; };
    const original = (await rows()).find(row => row.id === "fingerprint-1"), initial = editor.project(original.schema), form = new Map(Object.entries(initial));
    for (const [key, value] of Object.entries({ mobileMode: "android", mobileModel: "Editor Android Device", mobileOrientation: "portrait", mobileMaxTouchPoints: "5", screenWidth: "390", screenHeight: "844", assetDeviceScale: "2.625", assetBrowserMajor: "149", userAgent: "Mozilla/5.0 (Linux; Android 14; K) Chrome/149.0.0.0 Mobile Safari/537.36", clientHintsPlatform: "Android", clientHintsMobile: "true", hardwarePlatform: "Linux armv8l" })) form.set(key, value);
    const submit = (data, source = original, fields = initial) => plain(editor.submission({ name: source.name, sourceSchema: source.schema, initialInputs: { ...fields, name: source.name }, formData: data, existing: true }));
    const update = fingerprint => api.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint } });
    const created = await update(submit(form)); assert.equal(created.status, 200, JSON.stringify(created.body));
    const configured = created.body.fingerprint, configuredInputs = editor.project(configured.schema), bytes = await readFile(join(root, "persistence", "fingerprints.json"));
    for (const [field, raw] of [["mobileModel", ""], ["mobileOrientation", "landscape"], ["mobileMaxTouchPoints", "17"], ["mobileMaxTouchPoints", "0"], ["mobileMaxTouchPoints", "1.5"]]) {
      const draft = new Map(Object.entries(configuredInputs)); draft.set(field, raw);
      const response = await update(submit(draft, configured, configuredInputs)); assert.equal(response.status, 400, JSON.stringify(response.body));
      assert.equal(editor.errorField({ status: response.status, details: response.body.error.details }), field);
      assert.equal(draft.get(field), raw); assert.deepEqual(await readFile(join(root, "persistence", "fingerprints.json")), bytes);
    }
    const copyForm = new Map(Object.entries(configuredInputs)); copyForm.set("mobileModel", "Independent copied model");
    const copied = plain(editor.submission({ id: "mobile-editor-copy", name: "Mobile copy", sourceSchema: configured.schema, initialInputs: configuredInputs, formData: copyForm, existing: false }));
    const copyResponse = await api.request("/v1/fingerprints", { method: "POST", body: { fingerprint: copied } }); assert.equal(copyResponse.status, 201);
    assert.equal(copyResponse.body.fingerprint.schema.mobile.model, "Independent copied model");
    assert.deepEqual((await rows()).find(row => row.id === original.id), configured);
    const reset = new Map(Object.entries(configuredInputs)); reset.set("mobileMode", "native");
    const native = await update(submit(reset, configured, configuredInputs)); assert.equal(native.status, 200); assert.deepEqual(native.body.fingerprint.schema.mobile, { mode: "native" });
    await api.stop(); api = await startLocalApi(root);
    const reopened = await rows(); assert.deepEqual(reopened.find(row => row.id === original.id).schema.mobile, { mode: "native" });
    assert.equal(reopened.find(row => row.id === "mobile-editor-copy").schema.mobile.model, "Independent copied model");
  } finally { await api?.stop(); await rm(root, { recursive: true }); }
});

test("GPU controls project whole maps/lists and correlate local and owner errors without precision editing", () => {
  const fields = editor.project(saved), form = new Map(Object.entries(fields));
  form.set("webglLimits", '{"MAX_TEXTURE_SIZE":2048}'); form.set("webglDisabledExtensions", '["OES_texture_float"]');
  form.set("webgpuLimits", '{"maxBufferSize":268435456}'); form.set("webgpuDisabledFeatures", '["timestamp-query"]');
  assert.deepEqual(plain(editor.patch(form, fields)), { graphicsConstraints: { webglLimits: { MAX_TEXTURE_SIZE: 2048 },
    webglDisabledExtensions: ["OES_texture_float"], webgpuLimits: { maxBufferSize: 268435456 }, webgpuDisabledFeatures: ["timestamp-query"] } });
  for (const name of ["webglLimits", "webglDisabledExtensions", "webgpuLimits", "webgpuDisabledFeatures"]) {
    assert.throws(() => editor.patch(new Map([[name, "{invalid"]]), fields), error => error.field === name);
    assert.equal(editor.errorField({ status: 400, details: { issues: [{ path: `schema.graphicsConstraints.${name}[0]` }] } }), name);
  }
  assert.equal(editor.errorField({ status: 400, details: { field: "schema.graphicsConstraints.webglLimits.MAX_TEXTURE_SIZE" } }), "webglLimits");
  assert.equal(editor.errorField({ status: 400, details: { field: "schema.graphicsConstraints" } }), "webglLimits");
  assert.equal(editor.fields.some(field => /precision/iu.test(field.path)), false);
});

test("JSON/optional/boolean input retains explicit intent and rejects invalid representation without defaults", () => {
  const fields = editor.project(saved), form = new Map(Object.entries(fields));
  form.set("fonts", JSON.stringify(saved.fontText.expectedFamilies, null, 2));
  assert.deepEqual(plain(editor.patch(form, fields)), {});
  form.set("portGuardAllowlist", "[]"); form.set("clientHintsArchitecture", ""); form.set("clientHintsMobile", "true");
  assert.deepEqual(plain(editor.patch(form, fields)), { browser: { clientHintsArchitecture: "", clientHintsMobile: true }, network: { portAllowlist: [] } });
  for (const [name, raw] of [["permissionsJson", "{invalid"], ["screenWidth", ""], ["screenWidth", "NaN"], ["clientHintsMobile", "yes"]]) {
    assert.throws(() => editor.patch(new Map([[name, raw]]), fields), error => error.name === "FingerprintEditorInputError" && error.field === name);
  }
  const field = editor.errorField({ status: 400, details: { field: "schema.display.width" } });
  assert.equal(field, "screenWidth");
  assert.equal(editor.errorField({ status: 400, details: { issues: [{ path: "schema.mediaMetadata.voiceNames[0].voiceURI" }] } }), "voiceNames");
  assert.equal(editor.errorField({ status: 400, details: { issues: [{ path: "schema.mediaMetadata.voiceNamesUnexpected[0]" }] } }), undefined);
  assert.equal(editor.errorField({ status: 503, details: { field: "schema.display.width" } }), undefined);
});

test("duplicate drafts use Core creation merge atomically, preserve their source and reject invalid copy edits", { timeout: 45000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-fingerprint-copy-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-fingerprint-copy-"));
  const path = join(root, "persistence", "fingerprints.json"), backup = path + ".owned-backup";
  let api, fault = false;
  try {
    api = await startLocalApi(root);
    const configured = await api.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { schema: {
      location: { mode: "override", latitude: 1.25, longitude: -2.5, accuracy: 3 },
      media: { auditMarker: "retained-copy-metadata" }, browser: { clientHintsArchitecture: "" }
    } } } });
    assert.equal(configured.status, 200); const original = configured.body.fingerprint;
    const fields = editor.project(original.schema), form = new Map(Object.entries(fields)); form.set("geolocationMode", "native");
    const fingerprint = plain(editor.submission({ id: "native-copy", name: "Native copy", sourceSchema: original.schema,
      sourceTemplateId: original.templateId, initialInputs: fields, formData: form, existing: false }));
    assert.deepEqual(fingerprint.schema.location, original.schema.location);
    assert.deepEqual(fingerprint.schemaPatch, { location: { mode: "native" } });
    const create = (value, options = {}) => api.request("/v1/fingerprints", { method: "POST", body: { fingerprint: value }, ...options });
    const created = await create(fingerprint); assert.equal(created.status, 201, JSON.stringify(created.body));
    const expected = { ...original.schema, location: { mode: "native" } };
    assert.deepEqual(created.body.fingerprint.schema, expected);
    assert.deepEqual(created.body.fingerprint.schemaMetadataFields, ["schema.media.auditMarker"]);
    const rows = async () => { const response = await api.request("/v1/fingerprints"); assert.equal(response.status, 200); return response.body.fingerprints; };
    assert.deepEqual((await rows()).find(row => row.id === original.id), original);
    const bytes = await readFile(path);
    for (const schemaPatch of [null, [], false, { unsupported: {} }, { location: null }, { location: { mode: "native", latitude: 0 } }]) {
      const result = await create({ ...fingerprint, id: "rejected-copy", schemaPatch });
      assert.equal(result.status, 400, JSON.stringify(result.body)); assert.deepEqual(await readFile(path), bytes);
    }
    assert.equal((await api.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { schemaPatch: {} } } })).status, 400);
    assert.equal((await create({ ...fingerprint, id: "unauthorized-copy" }, { token: null })).status, 401);
    assert.equal((await create(fingerprint)).status, 400, "An existing copy ID must not replace the saved resource");
    assert.deepEqual(await readFile(path), bytes);
    await rename(path, backup); fault = true; await mkdir(path);
    assert.equal((await create({ ...fingerprint, id: "unavailable-copy" })).status, 503);
    assert.deepEqual(await readFile(backup), bytes);
    await rm(path, { recursive: true }); await rename(backup, path); fault = false;
    await api.stop(); api = await startLocalApi(root);
    const restored = await rows(); assert.deepEqual(restored.find(row => row.id === "native-copy").schema, expected);
    assert.deepEqual(restored.find(row => row.id === original.id), original);
    assert.equal(restored.some(row => ["rejected-copy", "unauthorized-copy", "unavailable-copy"].includes(row.id)), false);
    const defaults = await create({ id: "patch-default", name: "Default with edits", schemaPatch: { display: { width: 1440 } } });
    assert.equal(defaults.status, 201); assert.equal(defaults.body.fingerprint.schema.display.width, 1440);
    assert.deepEqual(defaults.body.fingerprint.schema.location, { mode: "native" });
  } finally {
    if (fault) { await rm(path, { recursive: true }); await rename(backup, path); }
    await api?.stop(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});

test("actual Fingerprint API sparse updates retain source values and project owner errors without supplied values", { timeout: 30000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-fingerprint-editor-"));
  assert.equal(dirname(root), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-fingerprint-editor-"));
  let api;
  try {
    api = await startLocalApi(root);
    const read = async () => {
      const response = await api.request("/v1/fingerprints"); assert.equal(response.status, 200);
      return response.body.fingerprints.find(row => row.id === "fingerprint-1");
    };
    const before = await read(), fields = { ...editor.project(before.schema), name: before.name }, formData = new Map(Object.entries(fields));
    formData.set("screenWidth", "1600");
    const fingerprint = editor.submission({ name: before.name, sourceSchema: before.schema, initialInputs: fields, formData, existing: true });
    assert.deepEqual(plain(fingerprint.schema), { display: { width: 1600 } });
    assert.equal(Object.hasOwn(fingerprint, "name"), false);
    assert.equal((await api.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint } })).status, 200);
    const after = await read(); assert.deepEqual(after.schema, { ...before.schema, display: { ...before.schema.display, width: 1600 } });
    assert.equal(after.id, before.id); assert.equal(after.createdAt, before.createdAt);
    const invalid = await api.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { schema: { display: { width: 0 }, browser: { userAgent: "private-value-not-for-errors" } } } } });
    assert.equal(invalid.status, 400); assert.equal(invalid.body.error.details.field, "schema.display.width");
    assert.equal(invalid.body.error.details.reason, "fingerprint-invalid");
    assert.equal(editor.errorField({ status: invalid.status, details: invalid.body.error.details }), "screenWidth");
    assert.equal(JSON.stringify(invalid).includes("private-value-not-for-errors"), false);
    assert.deepEqual(await read(), after);
    await api.stop(); api = await startLocalApi(root); assert.deepEqual(await read(), after);
  } finally { await api?.stop(); await rm(root, { recursive: true, force: true }); }
});

test("independent real API sidecars atomically preserve disjoint Fingerprint patches and reject without mutation", { timeout: 45000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-fingerprint-atomic-"));
  assert.equal(dirname(root), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-fingerprint-atomic-"));
  let a, b;
  try {
    a = await startLocalApi(root); b = await startLocalApi(root);
    const read = async service => {
      const response = await service.request("/v1/fingerprints"); assert.equal(response.status, 200);
      return response.body.fingerprints.find(row => row.id === "fingerprint-1");
    };
    const before = await read(a);
    let expected = before;
    for (let round = 0; round < 8; round++) {
      const name = `Concurrent name ${round}`, width = 1600 + round, height = 950 + round;
      const results = await Promise.all([
        a.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { name } } }),
        b.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { schema: { display: { width } } } } }),
        a.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { schema: { display: { height } } } } })
      ]);
      assert.deepEqual(results.map(result => result.status), [200, 200, 200], JSON.stringify({ round, responses: results.map(result => ({ status: result.status, body: result.body })) }));
      expected = await read(b);
      assert.equal(expected.name, name);
      assert.deepEqual(expected.schema, { ...before.schema, display: { ...before.schema.display, width, height } });
      assert.equal(expected.id, before.id); assert.equal(expected.createdAt, before.createdAt);
    }
    const rejected = await b.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { name: "Invalid transaction", schema: { display: { width: 0 } } } } });
    assert.equal(rejected.status, 400); assert.deepEqual(await read(a), expected);
    const missing = await a.request("/v1/fingerprints/missing-record", { method: "PATCH", body: { fingerprint: { name: "Must not create" } } });
    assert.equal(missing.status, 400);
    assert.equal((await b.request("/v1/fingerprints")).body.fingerprints.some(row => row.id === "missing-record"), false);
    await b.stop(); b = undefined; await a.stop(); a = await startLocalApi(root);
    assert.deepEqual(await read(a), expected);
  } finally { await b?.stop(); await a?.stop(); await rm(root, { recursive: true, force: true }); }
});
