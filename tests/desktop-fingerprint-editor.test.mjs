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
      assert.deepEqual(results.map(result => result.status), [200, 200, 200]);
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
