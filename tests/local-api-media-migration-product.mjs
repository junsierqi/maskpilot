import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";

async function withMigrationFixture(run) {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-media-migration-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-media-migration-product-"));
  const server = createServer((_request, response) => { response.writeHead(200, { "Content-Type": "text/html" }); response.end("<!doctype html><title>Native media migration</title>"); });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${server.address().port}`, fingerprintPath = join(root, "persistence", "fingerprints.json");
  let api; const running = new Set(), connections = new Map();
  const request = async (...args) => {
    const result = await api.request(...args);
    if (args[0].endsWith("/launch") && result.body.profile?.status === "running") running.add(result.body.profile.id);
    return result;
  };
  async function restart() { await api?.stop(); api = await startLocalApi(root); }
  async function fingerprint(profile) {
    const result = await request("/v1/fingerprints"); assert.equal(result.status, 200);
    return result.body.fingerprints.find(value => value.id === profile.fp);
  }
  async function create(id, media) {
    const profile = { id, fp: `${id}-fp`, settings: `${id}-settings` };
    const created = await request("/v1/fingerprints", { method: "POST", body: { fingerprint: { id: profile.fp, name: "Media migration", schema: { media } } } });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal((await request("/v1/profiles", { method: "POST", body: { profile: { id, name: "Media migration", fingerprintId: profile.fp,
      browserStorageId: `${id}-storage`, proxyId: `${id}-proxy`, runtimeSettingsId: profile.settings } } })).status, 201);
    const listener = createServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done)); profile.port = listener.address().port; await new Promise(done => listener.close(done));
    assert.equal((await request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: { mode: "headless", launchArgs: {
      allowlist: ["--remote-debugging-port=*", "--use-fake-device-for-media-stream"], extraArgs: [`--remote-debugging-port=${profile.port}`, "--use-fake-device-for-media-stream"]
    } } } })).status, 200);
    return profile;
  }
  async function launch(profile) {
    const result = await request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    if (result.body.profile?.status === "running") running.add(profile.id);
    assert.equal(result.status, 202, JSON.stringify(result.body));
    const cdp = await connectChromiumPage(profile.port); connections.set(profile.id, cdp); await cdp.send("Page.navigate", { url: origin });
    for (let i = 0; i < 40 && !(await cdp.evaluate('document.title === "Native media migration"')); i++) await new Promise(done => setTimeout(done, 50));
    assert.equal(await cdp.evaluate("document.title"), "Native media migration"); return cdp;
  }
  async function observe(profile, policy, checkPlan = true) {
    const actual = await connections.get(profile.id).evaluate("(async()=>{const devices=await navigator.mediaDevices.enumerateDevices();return {count:devices.length,kinds:devices.map(device=>device.kind)}})()");
    if (policy === "empty") assert.equal(actual.count, 0); else { assert.ok(actual.count > 0); assert.ok(actual.kinds.includes("videoinput")); }
    if (checkPlan) {
      const result = await request(`/v1/profiles/${profile.id}/diagnostics`, { method: "POST", body: {} }); assert.equal(result.status, 202);
      assert.equal(result.body.report.rows.find(row => row.kind === "planned" && row.requirementId === "media.mediaDevices")?.expected, policy);
    }
  }
  async function stop(profile) {
    connections.get(profile.id)?.close(); connections.delete(profile.id);
    assert.equal((await request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} })).status, 202); running.delete(profile.id);
  }
  async function patch(profile, media) {
    return request(`/v1/fingerprints/${profile.fp}`, { method: "PATCH", body: { fingerprint: { schema: { media } } } });
  }
  try {
    await restart();
    await run({ root, fingerprintPath, request, restart, fingerprint, create, launch, observe, stop, patch,
      stopApi: () => api.stop(), getConnection: profile => connections.get(profile.id) });
  } finally {
    for (const connection of connections.values()) connection.close();
    for (const id of running) await api?.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }).catch(() => {});
    await api?.stop(); await new Promise(done => server.close(done)); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}

test("API boolean media input reaches canonical native policy with explicit precedence and persistent rollback", { timeout: 150000 }, async () => {
  await withMigrationFixture(async f => {
    const candidate = await f.create("media-boolean", { mediaDevicesEnabled: false });
    assert.equal((await f.fingerprint(candidate)).schema.media.mediaDevices, "empty");
    const control = await f.create("media-control", {});
    await f.launch(control); await f.observe(control, "real");
    const cdp = await f.launch(candidate); await f.observe(candidate, "empty");
    await cdp.evaluate('document.cookie="migration=retained;path=/;max-age=3600";localStorage.setItem("migration","retained")');
    assert.equal((await f.patch(candidate, { mediaDevicesEnabled: true })).status, 200);
    assert.equal((await f.fingerprint(candidate)).schema.media.mediaDevices, "real");
    await f.observe(candidate, "empty", false); await f.observe(control, "real"); await f.stop(candidate);
    await f.launch(candidate); await f.observe(candidate, "real");
    assert.match(await f.getConnection(candidate).evaluate("document.cookie"), /migration=retained/);
    assert.equal(await f.getConnection(candidate).evaluate('localStorage.getItem("migration")'), "retained"); await f.stop(candidate);
    for (const [mediaDevicesEnabled, mediaDevices] of [[true, "empty"], [false, "real"], [false, "metadata"]]) {
      const result = await f.patch(candidate, { mediaDevicesEnabled, mediaDevices }); assert.equal(result.status, 200);
      assert.equal(result.body.fingerprint.schema.media.mediaDevices, mediaDevices);
      if (mediaDevices !== "metadata") { await f.launch(candidate); await f.observe(candidate, mediaDevices); await f.stop(candidate); }
    }
    assert.equal((await f.patch(candidate, { mediaDevicesEnabled: false })).status, 200);
    const before = await f.fingerprint(candidate), bytes = await readFile(f.fingerprintPath);
    for (const mediaDevicesEnabled of [null, "false", 0, 1, [], {}]) {
      const update = await f.patch(candidate, { mediaDevicesEnabled }); assert.equal(update.status, 400);
      assert.equal((await f.request("/v1/fingerprints", { method: "POST", body: { fingerprint: { id: "invalid-media", name: "Invalid media", schema: { media: { mediaDevicesEnabled } } } } })).status, 400);
      assert.deepEqual(await f.fingerprint(candidate), before); assert.deepEqual(await readFile(f.fingerprintPath), bytes);
    }
    for (const mediaDevices of [null, "EMPTY", false, []]) {
      assert.equal((await f.patch(candidate, { mediaDevicesEnabled: false, mediaDevices })).status, 400);
      assert.deepEqual(await f.fingerprint(candidate), before); assert.deepEqual(await readFile(f.fingerprintPath), bytes);
    }
    assert.equal((await f.request(`/v1/fingerprints/${candidate.fp}`, { method: "PATCH", body: { fingerprint: { name: "Preserved policy" } } })).status, 200);
    assert.equal((await f.fingerprint(candidate)).schema.media.mediaDevices, "empty");
    await f.stop(control); await f.restart(); await f.launch(candidate); await f.observe(candidate, "empty"); await f.stop(candidate);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API -> Fingerprint Core -> Profile -> owned Chromium", nativeSyntheticBackend: true,
      booleanInputsAndExplicitPrecedence: true, invalidInputCompleteRollback: true, independentRunningSnapshots: true, nativeStorageRetained: true, persistentRelaunch: true,
      metadataFeatureOrPhysicalHardwareProven: false, formalDesktopWorkflowProven: false }));
  });
});

test("stored missing media policy restores through API and native launch without rewriting records or guessing explicit choices", { timeout: 180000 }, async () => {
  await withMigrationFixture(async f => {
    const definitions = [["false", false, "empty"], ["true", true, "real"], ["absent", undefined, "real"],
      ["explicit", false, "real"], ["invalid-boolean", "false", undefined], ["invalid-policy", false, "invalid"], ["invalid-timezone", true, "real"]];
    const profiles = [];
    for (const [suffix, enabled, policy] of definitions) profiles.push({ ...await f.create(`stored-media-${suffix}`, {}), suffix, enabled, policy });
    await f.stopApi();
    const records = JSON.parse(await readFile(f.fingerprintPath, "utf8"));
    for (const profile of profiles) {
      const record = records.find(value => value.id === profile.fp), media = record.data.schema.media;
      delete media.mediaDevices;
      if (profile.enabled === undefined) delete media.mediaDevicesEnabled; else media.mediaDevicesEnabled = profile.enabled;
      if (["explicit", "invalid-policy"].includes(profile.suffix)) media.mediaDevices = profile.policy;
      if (profile.suffix === "invalid-timezone") record.data.schema.locale.timezone = "";
      media.auditMarker = "preserved";
    }
    await writeFile(f.fingerprintPath, JSON.stringify(records, null, 2) + "\n");
    const prepared = await readFile(f.fingerprintPath); await f.restart();
    for (const profile of profiles) {
      const stored = await f.fingerprint(profile), raw = records.find(value => value.id === profile.fp).data;
      assert.equal(stored.schema.media.mediaDevices, profile.policy);
      for (const key of ["id", "name", "status", "schemaVersion", "createdAt", "updatedAt"]) assert.deepEqual(stored[key], raw[key]);
      assert.deepEqual(stored.schema.browser, raw.schema.browser); assert.deepEqual(stored.schema.locale, raw.schema.locale); assert.equal(stored.schema.media.auditMarker, "preserved");
      if (profile.suffix.startsWith("invalid")) {
        const rejected = await f.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
        assert.equal(rejected.status, 503, JSON.stringify(rejected.body));
        assert.equal(rejected.body.profile.status, "failed"); assert.equal(rejected.body.error.code, "MP_AUTOMATION_UNAVAILABLE");
      } else { await f.launch(profile); await f.observe(profile, profile.policy); await f.stop(profile); }
      assert.deepEqual(await readFile(f.fingerprintPath), prepared, "Read/list/launch migration must not rewrite the fingerprint dataset");
    }
    const configs = await readdir(join(f.root, "runtime-configs")).catch(error => { if (error.code === "ENOENT") return []; throw error; }); assert.deepEqual(configs, []);
    for (const profile of profiles.filter(value => value.suffix.startsWith("invalid"))) {
      const expectedPolicy = profile.suffix === "invalid-timezone" ? "real" : "empty";
      const corrected = profile.suffix === "invalid-timezone"
        ? await f.request(`/v1/fingerprints/${profile.fp}`, { method: "PATCH", body: { fingerprint: { schema: { locale: { timezone: "UTC" } } } } })
        : await f.patch(profile, { mediaDevicesEnabled: false });
      assert.equal(corrected.status, 200); assert.equal(corrected.body.fingerprint.schema.media.mediaDevices, expectedPolicy);
      await f.launch(profile); await f.observe(profile, expectedPolicy); await f.stop(profile);
    }
    const beforeOwnerEdit = JSON.parse(await readFile(f.fingerprintPath, "utf8"));
    const candidate = profiles[0];
    assert.equal((await f.request(`/v1/fingerprints/${candidate.fp}`, { method: "PATCH", body: { fingerprint: { name: "Canonical owner edit" } } })).status, 200);
    const saved = JSON.parse(await readFile(f.fingerprintPath, "utf8"));
    const savedCandidate = saved.find(value => value.id === candidate.fp);
    assert.equal(savedCandidate.data.schema.media.mediaDevices, "empty"); assert.equal(savedCandidate.data.schema.media.auditMarker, "preserved");
    assert.equal(savedCandidate.data.createdAt, beforeOwnerEdit.find(value => value.id === candidate.fp).data.createdAt);
    for (const record of beforeOwnerEdit.filter(value => value.id !== candidate.fp)) assert.deepEqual(saved.find(value => value.id === record.id), record);
    await f.restart(); await f.launch(candidate); await f.observe(candidate, "empty"); await f.stop(candidate);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API reads and Profile native launch", fixtureOnlyPreparation: "Stopped task-owned records omit policy or contain malformed boolean, policy or timezone",
      nativeSyntheticBackend: true, missingPolicyDefaultsAndExplicitPrecedence: true, invalidValuesNotCoerced: true, originalBytesAndMetadataPreserved: true,
      ownerEditPersistsCanonicalPolicy: true, genericCoreValidationBeforeBridge: true, ownerCorrectionAndRetry: true, failedLaunchConfigCleanup: true, physicalHardwareOrFormalDesktopProven: false }));
  });
});
