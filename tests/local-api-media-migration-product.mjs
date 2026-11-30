import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { withMediaPolicyFixture } from "./helpers/media-policy-fixture.mjs";

test("API boolean media input reaches canonical native policy with explicit precedence and persistent rollback", { timeout: 150000 }, async () => {
  await withMediaPolicyFixture(async f => {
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
      if (mediaDevices === "metadata") {
        const beforeMissing = await readFile(f.fingerprintPath);
        assert.equal((await f.patch(candidate, { mediaDevicesEnabled, mediaDevices })).status, 400);
        assert.deepEqual(await readFile(f.fingerprintPath), beforeMissing);
      }
      const result = await f.request(`/v1/fingerprints/${candidate.fp}`, { method: "PATCH", body: { fingerprint: { schema: {
        media: { mediaDevicesEnabled, mediaDevices },
        ...(mediaDevices === "metadata" ? { mediaMetadata: { deviceLabels: { audioinput: "Native microphone alias" } } } : {})
      } } } }); assert.equal(result.status, 200);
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
  await withMediaPolicyFixture(async f => {
    const definitions = [["false", false, "empty"], ["true", true, "real"], ["absent", undefined, "real"],
      ["explicit", false, "real"], ["invalid-boolean", "false", undefined], ["invalid-policy", false, "invalid"], ["invalid-timezone", true, "real"]];
    const profiles = [];
    for (const [suffix, enabled, policy] of definitions) profiles.push({ ...await f.create(`stored-media-${suffix}`, {}), suffix, enabled, policy });
    // Establish owned directories through a valid native launch before corrupting stopped records.
    for (const profile of profiles.filter(value => value.suffix.startsWith("invalid"))) { await f.launch(profile); await f.stop(profile); }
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
