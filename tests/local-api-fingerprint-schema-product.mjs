import "../scripts/artifacts/environment.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged, assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { register } from "tsx/esm/api";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { invalidFingerprintSchemaInputs } from "./helpers/fingerprint-schema-inputs.mjs";

register();
const core = await import("../src/fingerprint-core/index.ts");

test("Fingerprint API rejects malformed schema roots groups and leaves without persistent changes", { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-schema-validation-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-schema-validation-"));
  let api;
  let fixtureFailure;
  try {
    api = await startLocalApi(root, { ipc: true });
    const path = join(root, "persistence", "fingerprints.json");
    for (const { tag, schema } of invalidFingerprintSchemaInputs) {
      const before = await readFile(path);
      for (const [endpoint, method, fingerprint] of [
        ["/v1/fingerprints", "POST", { id: `invalid-${tag}`, name: "Schema validation", schema }],
        ["/v1/fingerprints/fingerprint-1", "PATCH", { schema }]
      ]) {
        const response = await api.request(endpoint, { method, body: { fingerprint } });
        assert.equal(response.status, 400, `${tag}/${method}: ${JSON.stringify(response.body)}`);
        assert.equal(response.body.error.code, "MP_AUTOMATION_VALIDATION_FAILED");
        assert.deepEqual(await readFile(path), before, `${tag}/${method} must preserve exact fingerprint bytes`);
      }
    }
    const listed = await api.request("/v1/fingerprints"); assert.equal(listed.status, 200);
    assert.equal(listed.body.fingerprints.length, 1);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API create/update/read/persistence", invalidInputs: invalidFingerprintSchemaInputs.length,
      typedRejection: true, exactByteRollback: true, noGhostRecords: true, nativeBrowserOrFormalDesktopProven: false }));
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-schema-validation-",api,failure:fixtureFailure,before:[

    ],after:[]});
  }
});

test("valid partial schema edits preserve native locale snapshots and persisted browser state", { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-schema-runtime-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-schema-runtime-"));
  const server = createServer((_request, response) => { response.writeHead(200, { "Content-Type": "text/html" }); response.end("<!doctype html><title>Schema native state</title>"); });
  let api, connection, running = false;
  const listener = createServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
  const port = listener.address().port; await new Promise(done => listener.close(done));
  async function patch(schema) {
    const result = await api.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { schema } } });
    assert.equal(result.status, 200, JSON.stringify(result.body)); return result.body.fingerprint;
  }
  async function action(body) {
    const result = await api.request("/v1/profiles/profile-1/browser-control", { method: "POST", body });
    assert.equal(result.status, 200, JSON.stringify(result.body)); return result.body;
  }
  async function launch() {
    const result = await api.request("/v1/profiles/profile-1/launch", { method: "POST", body: {} }); running = result.body.profile?.status === "running";
    assert.equal(result.status, 202, JSON.stringify(result.body));
    connection = await connectChromiumPage(port);
    await action({ action: "navigate", url: `http://127.0.0.1:${server.address().port}/` });
  }
  async function observe() {
    return connection.evaluate("({language:navigator.language,languages:Array.from(navigator.languages),timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,cookie:document.cookie,storage:localStorage.getItem('schema-state')})");
  }
  async function stop() { connection?.close(); connection = undefined; assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }), "profile-1"); running = false; }
  let fixtureFailure;
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done)); api = await startLocalApi(root, { ipc: true });
    const baseline = await patch({ locale: { locale: "fr-FR", languages: ["fr-FR", "en-US"], timezone: "Europe/Paris" },
      network: { portAllowlist: [80, 443] }, capabilities: { permissions: [] }, media: { auditMarker: "kept" } });
    const noSchema = await api.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { name: "Schema state" } } });
    assert.equal(noSchema.status, 200); assert.deepEqual(noSchema.body.fingerprint.schema, baseline.schema);
    const emptyGroups = await patch({ locale: {}, media: {} }); assert.deepEqual(emptyGroups.schema, baseline.schema);
    assert.equal((await api.request("/v1/runtime-settings/runtime-settings-1", { method: "PATCH", body: { runtimeSettings: { mode: "headless", launchArgs: {
      allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${port}`]
    } } } })).status, 200);
    await launch();
    const initial = await observe(); assert.equal(initial.language, "fr-FR"); assert.deepEqual(initial.languages, ["fr-FR", "en-US"]); assert.equal(initial.timezone, "Europe/Paris");
    await connection.evaluate("(()=>{document.cookie='schema-state=kept; Path=/; Max-Age=3600';localStorage.setItem('schema-state','kept');return true;})()");
    const path = join(root, "persistence", "fingerprints.json"), before = await readFile(path);
    assert.equal((await api.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { schema: { locale: null } } } })).status, 400);
    assert.deepEqual(await readFile(path), before);
    const updated = await patch({ locale: { timezone: "Asia/Tokyo" } });
    assert.deepEqual(updated.schema.locale.languages, baseline.schema.locale.languages); assert.equal(updated.schema.media.auditMarker, "kept");
    assert.deepEqual(updated.schema.network.portAllowlist, [80, 443]); assert.equal((await observe()).timezone, "Europe/Paris");
    const mismatch = await api.request("/v1/profiles/profile-1/diagnostics", { method: "POST", body: {} }); assert.equal(mismatch.status, 202);
    const row = mismatch.body.report.rows.find(row => row.kind === "observed" && row.requirementId === "locale.timezone");
    assert.equal(row.status, "failed"); assert.equal(row.actual, "Europe/Paris"); assert.equal(row.expected, "Asia/Tokyo");
    await stop(); await api.stop(); api = await startLocalApi(root, { ipc: true });
    const records = await api.request("/v1/fingerprints"); assert.equal(records.status, 200);
    assert.deepEqual(records.body.fingerprints.find(record => record.id === "fingerprint-1").schema, updated.schema);
    await launch(); const persisted = await observe(); assert.equal(persisted.timezone, "Asia/Tokyo");
    assert.equal(persisted.language, "fr-FR"); assert.deepEqual(persisted.languages, ["fr-FR", "en-US"]);
    assert.match(persisted.cookie, /schema-state=kept/u); assert.equal(persisted.storage, "kept");
    const restored = await api.request("/v1/profiles/profile-1/diagnostics", { method: "POST", body: {} }); assert.equal(restored.status, 202);
    assert.equal(restored.body.report.rows.find(row => row.kind === "observed" && row.requirementId === "locale.timezone").status, "passed");
    const cleared = await patch({ network: { portAllowlist: [] }, capabilities: { permissions: [] } });
    assert.deepEqual(cleared.schema.network.portAllowlist, []); assert.deepEqual(cleared.schema.capabilities.permissions, []);
    assert.deepEqual(cleared.schema.locale.languages, baseline.schema.locale.languages); await stop();
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/Core/Profile/native locale/diagnostics", validOmissionAndPartialMerge: true,
      extensionMetadataRetained: true, invalidLiveRollback: true, runningSnapshot: true, explicitAllowedEmptyLists: true,
      persistedApiRestart: true, nativeCookieAndLocalStoragePreserved: true,
      fixtureSupport: "CDP for controlled site state and native reads, not Browser Control query acceptance", formalDesktopProven: false }));
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-schema-runtime-",api,failure:fixtureFailure,before:[
      ()=>connection?.close(),
      ...(running?[async()=>assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop",{method:"POST",body:{}}),"profile-1")]:[])
    ],after:[()=>new Promise(done=>server.close(done))]});
  }
});

test("historical locale conflicts fail before native traffic and coherent repair preserves desktop and Android state", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-locale-repair-"));
  const major = process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR;
  const requests = [], observations = [];
  const server = createServer((request, response) => {
    requests.push({ url: request.url, language: request.headers["accept-language"], cookie: request.headers.cookie });
    response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    response.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Locale repair</title>');
  });
  let api, connection, runningId, failure;
  const call = async (path, method = "GET", body, status = 200) => {
    const result = await api.request(path, { method, body });
    assert.equal(result.status, status, JSON.stringify(result.body)); return result.body;
  };
  const evaluate = async (id, expression) => (await call(`/v1/profiles/${id}/browser-control`, "POST", { action: "evaluateJson", expression })).evaluation.value;
  const launch = async (id, port) => {
    const result = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
    if (result.body.profile?.status === "running") runningId = id;
    assert.equal(result.status, 202, JSON.stringify(result.body));
    connection = await connectChromiumPage(port);
    const engine = (await connection.send("Browser.getVersion")).product;
    assert.match(engine, new RegExp(`^Chrome/${major}\\.`));
    return engine;
  };
  const stop = async id => {
    connection?.close(); connection = undefined;
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id);
    runningId = undefined; await assertNativeFixtureRootAbsent(root);
  };
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    api = await startLocalApi(root, { ipc: true });
    for (const mode of ["native", "android"]) {
      const id = `locale-repair-${major}-${mode}-${Date.now()}`, fp = id + "-fp";
      const portServer = createServer(); await new Promise(done => portServer.listen(0, "127.0.0.1", done));
      const port = portServer.address().port; await new Promise(done => portServer.close(done));
      await call("/v1/profiles", "POST", { profile: { id, name: id, fingerprintId: fp, browserStorageId: id + "-bs", proxyId: id + "-proxy", runtimeSettingsId: id + "-rs", startupUrl: `http://127.0.0.1:${server.address().port}/${mode}` } }, 201);
      if (mode === "android") {
        const generated = core.generateFingerprintFromDeviceProfile({ id: fp, name: id, profileId: id, catalogEntryId: "future_android_chrome" });
        await call(`/v1/fingerprints/${fp}`, "PATCH", { fingerprint: { schema: generated.schema, templateId: generated.templateId } });
      }
      await call(`/v1/proxies/${id}-proxy`, "PATCH", { proxy: { type: "direct" } });
      await call(`/v1/runtime-settings/${id}-rs`, "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${port}`] } } });
      await launch(id, port);
      // Controlled site-state fixture, outside the read-only Browser Control query API.
      await connection.evaluate("(()=>{document.cookie='locale-repair=kept; Path=/; Max-Age=3600';localStorage.setItem('locale-repair','kept');return true;})()");
      await stop(id); requests.length = 0;
      await api.shutdown();
      const path = join(root, "persistence", "fingerprints.json"), records = JSON.parse(await readFile(path, "utf8"));
      // Deliberate historical-record fixture, never an accepted API mutation.
      records.find(record => record.id === fp).data.schema.locale.locale = "fr-CA";
      await writeFile(path, JSON.stringify(records, null, 2) + "\n");
      const invalidBytes = await readFile(path);
      api = await startLocalApi(root, { ipc: true });
      const inspected = (await call("/v1/fingerprints")).fingerprints.find(row => row.id === fp);
      assert.equal(inspected.schema.locale.locale, "fr-CA");
      assert.equal(inspected.schema.locale.languages[0], "en-US");
      assert.deepEqual(await readFile(path), invalidBytes);
      const refused = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
      assert.equal(refused.status, 503, JSON.stringify(refused.body));
      assert.equal(refused.body.error.code, "MP_AUTOMATION_UNAVAILABLE");
      assert.equal(refused.headers.get("x-maskpilot-request-id"), refused.body.error.requestId);
      assert.equal(refused.body.profile.id, id); assert.equal(refused.body.profile.status, "failed");
      assert.deepEqual(requests, []); await assertNativeFixtureRootAbsent(root);
      assert.deepEqual(await readFile(path), invalidBytes);
      const rename = await api.request(`/v1/fingerprints/${fp}`, { method: "PATCH", body: { fingerprint: { name: "Cannot hide historical conflict" } } });
      assert.equal(rename.status, 400); assert.equal(rename.body.error.details.field, "schema.locale.locale");
      assert.deepEqual(await readFile(path), invalidBytes);
      await call(`/v1/fingerprints/${fp}`, "PATCH", { fingerprint: { schema: { locale: { languages: ["fr-CA", "fr"] } } } });
      await api.shutdown(); api = await startLocalApi(root, { ipc: true });
      const engine = await launch(id, port);
      const actual = await evaluate(id, "({primary:navigator.language,languages:navigator.languages})");
      const state = await connection.evaluate("({cookie:document.cookie,storage:localStorage.getItem('locale-repair')})");
      assert.equal(actual.primary, "fr-CA"); assert.deepEqual(actual.languages, ["fr-CA", "fr"]);
      assert.match(state.cookie, /locale-repair=kept/u); assert.equal(state.storage, "kept");
      const first = requests.find(row => row.url === `/${mode}`); assert.ok(first);
      assert.equal(first.language, "fr-CA,fr;q=0.9"); assert.match(first.cookie, /locale-repair=kept/u);
      const report = (await call(`/v1/profiles/${id}/diagnostics`, "POST", {}, 202)).report;
      for (const requirementId of ["locale.primary", "locale.languages"]) assert.equal(report.rows.find(row => row.kind === "observed" && row.requirementId === requirementId)?.status, "passed");
      await stop(id); observations.push({ mode, engine, historicalConflictRefusedBeforeTraffic: true, explicitRepair: true, exactFirstLanguage: true, browserStatePreserved: true });
    }
    console.log(JSON.stringify({ validationType: "real API/Profile/owned native language/normal Stop/restart", fixtureOnlyPreparation: "isolated historical record mutation while API is closed; native CDP controlled Cookie/localStorage setup and reads", observations, formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeApiFixture({ root, prefix: "maskpilot-locale-repair-", api, failure, before: [
      () => connection?.close(),
      ...(runningId ? [async () => assertProfileStopAcknowledged(await api.request(`/v1/profiles/${runningId}/stop`, { method: "POST", body: {} }), runningId)] : [])
    ], after: [() => new Promise(done => server.close(done))] });
  }
});
