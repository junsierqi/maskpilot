import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { withMediaPolicyFixture } from "./helpers/media-policy-fixture.mjs";

async function pdfPolicy(f, profile, hidden, checkPlan = true) {
  const value = await f.getConnection(profile).evaluate("({plugins:navigator.plugins.length,mimes:navigator.mimeTypes.length,pdf:navigator.pdfViewerEnabled})");
  assert.deepEqual(value, { plugins: hidden ? 0 : 5, mimes: hidden ? 0 : 2, pdf: !hidden });
  if (checkPlan) {
    const report = await f.request(`/v1/profiles/${profile.id}/diagnostics`, { method: "POST", body: {} }); assert.equal(report.status, 202);
    for (const id of ["media.plugins", "media.pdfViewer"]) assert.equal(report.body.report.rows.find(row => row.kind === "planned" && row.requirementId === id)?.expected, hidden ? "hidden" : "real");
  }
}

async function voices(f, profile, empty) {
  const value = await f.getConnection(profile).evaluate(`(async()=>{const synthesis=speechSynthesis;let events=0;const listener=()=>events++;
    synthesis.addEventListener('voiceschanged',listener);try{synthesis.getVoices();const deadline=Date.now()+4000;while((!events||(${!empty}&&!synthesis.getVoices().length))&&Date.now()<deadline)await new Promise(done=>setTimeout(done,50));
    return {events,count:synthesis.getVoices().length}}finally{synthesis.removeEventListener('voiceschanged',listener)}})()`);
  assert.ok(value.events > 0); if (empty) assert.equal(value.count, 0); else assert.ok(value.count > 0);
}

test("API plugin and PDF booleans normalize through Core and retain explicit policy and runtime snapshots", { timeout: 180000 }, async () => {
  await withMediaPolicyFixture(async f => {
    const candidate = await f.create("capability-boolean", { pluginsEnabled: false });
    assert.equal((await f.fingerprint(candidate)).schema.media.plugins, "hidden");
    const control = await f.create("capability-control", {});
    await f.launch(control); await voices(f, control, false); await pdfPolicy(f, control, false);
    await f.launch(candidate); await pdfPolicy(f, candidate, true);
    assert.equal((await f.patch(candidate, { pluginsEnabled: true, pdfViewerEnabled: true })).status, 200);
    await pdfPolicy(f, candidate, true, false); await pdfPolicy(f, control, false); await f.stop(candidate);
    const cases = [
      [{ pluginsEnabled: false, pdfViewerEnabled: true }, "hidden", "real", true],
      [{ pluginsEnabled: true, pdfViewerEnabled: false }, "real", "hidden", true],
      [{ pluginsEnabled: false, pdfViewerEnabled: false }, "hidden", "hidden", true],
      [{ pluginsEnabled: true, pdfViewerEnabled: true }, "real", "real", false],
      [{ pluginsEnabled: false, pdfViewerEnabled: false, plugins: "real", pdfViewer: "real" }, "real", "real", false],
      [{ pluginsEnabled: true, pdfViewerEnabled: true, plugins: "hidden" }, "hidden", "real", true]
    ];
    for (const [media, plugins, pdfViewer, hidden] of cases) {
      const result = await f.patch(candidate, media); assert.equal(result.status, 200);
      assert.equal(result.body.fingerprint.schema.media.plugins, plugins); assert.equal(result.body.fingerprint.schema.media.pdfViewer, pdfViewer);
      await f.launch(candidate); await pdfPolicy(f, candidate, hidden); await f.observe(candidate, "real"); await f.stop(candidate); await pdfPolicy(f, control, false);
    }
    const before = await f.fingerprint(candidate), bytes = await readFile(f.fingerprintPath);
    for (const key of ["pluginsEnabled", "pdfViewerEnabled"]) for (const invalid of [null, "false", 0, 1, [], {}]) {
      assert.equal((await f.patch(candidate, { [key]: invalid })).status, 400);
      assert.equal((await f.request("/v1/fingerprints", { method: "POST", body: { fingerprint: { id: "invalid-capability", name: "Invalid capability", schema: { media: { [key]: invalid } } } } })).status, 400);
      assert.deepEqual(await f.fingerprint(candidate), before); assert.deepEqual(await readFile(f.fingerprintPath), bytes);
    }
    for (const key of ["plugins", "pdfViewer"]) for (const invalid of [null, "HIDDEN", false, []]) {
      assert.equal((await f.patch(candidate, { pluginsEnabled: false, pdfViewerEnabled: false, [key]: invalid })).status, 400);
      assert.deepEqual(await f.fingerprint(candidate), before); assert.deepEqual(await readFile(f.fingerprintPath), bytes);
    }
    assert.equal((await f.patch(candidate, { pluginsEnabled: false, pdfViewerEnabled: false, mediaDevicesEnabled: false, speechVoices: "empty" })).status, 200);
    await f.launch(candidate); await voices(f, candidate, true); await pdfPolicy(f, candidate, true); await f.observe(candidate, "empty"); await f.stop(candidate);
    await f.stop(control); await f.restart(); await f.launch(candidate); await voices(f, candidate, true); await pdfPolicy(f, candidate, true); await f.observe(candidate, "empty"); await f.stop(candidate);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/Core/Profile -> owned Chromium", nativePdfPositiveControl: true,
      syntheticDeviceBackendOnly: true, separateJointBooleanInputs: true, explicitPrecedenceAndSnapshots: true, invalidInputByteRollback: true,
      independentProfile: true, combinedSpeechDevicesAndPdf: true, persistedRelaunch: true, physicalMediaOrFormalDesktopProven: false }));
  });
});

test("stored capability boolean migration preserves bytes explicit choices and recoverable invalid records", { timeout: 210000 }, async () => {
  await withMediaPolicyFixture(async f => {
    const definitions = [
      ["plugins-false", { pluginsEnabled: false }, ["plugins"], "hidden", "real", "real"],
      ["pdf-false", { pdfViewerEnabled: false }, ["pdfViewer"], "real", "hidden", "real"],
      ["plugins-true", { pluginsEnabled: true }, ["plugins"], "real", "real", "real"],
      ["pdf-true", { pdfViewerEnabled: true }, ["pdfViewer"], "real", "real", "real"],
      ["absent", {}, ["plugins", "pdfViewer", "pluginsEnabled", "pdfViewerEnabled"], "real", "real", "real"],
      ["explicit", { pluginsEnabled: false, pdfViewerEnabled: false, plugins: "real", pdfViewer: "real" }, [], "real", "real", "real"],
      ["mixed", { pluginsEnabled: false, plugins: "real", pdfViewerEnabled: false }, ["pdfViewer"], "real", "hidden", "real"],
      ["invalid-boolean", { pluginsEnabled: "false" }, ["plugins"], undefined, "real", "real"],
      ["invalid-policy", { pdfViewerEnabled: false, pdfViewer: "invalid" }, [], "real", "invalid", "real"],
      ["combined", { pluginsEnabled: false, pdfViewerEnabled: false, mediaDevicesEnabled: false }, ["plugins", "pdfViewer", "mediaDevices"], "hidden", "hidden", "empty"]
    ];
    const profiles = [];
    for (const [suffix, input, omitted, plugins, pdfViewer, devices] of definitions) profiles.push({ ...await f.create(`stored-capability-${suffix}`, {}), suffix, input, omitted, plugins, pdfViewer, devices });
    // Establish owned directories through a valid native launch before corrupting stopped records.
    for (const profile of profiles.filter(value => value.suffix.startsWith("invalid"))) { await f.launch(profile); await f.stop(profile); }
    await f.stopApi(); const records = JSON.parse(await readFile(f.fingerprintPath, "utf8"));
    for (const profile of profiles) {
      const media = records.find(value => value.id === profile.fp).data.schema.media;
      Object.assign(media, profile.input); for (const key of profile.omitted) delete media[key]; media.auditMarker = "preserved";
    }
    await writeFile(f.fingerprintPath, JSON.stringify(records, null, 2) + "\n"); const prepared = await readFile(f.fingerprintPath); await f.restart();
    for (const profile of profiles) {
      const stored = await f.fingerprint(profile), original = records.find(value => value.id === profile.fp).data;
      assert.equal(stored.schema.media.plugins, profile.plugins); assert.equal(stored.schema.media.pdfViewer, profile.pdfViewer); assert.equal(stored.schema.media.mediaDevices, profile.devices);
      for (const key of ["id", "name", "status", "schemaVersion", "createdAt", "updatedAt"]) assert.deepEqual(stored[key], original[key]);
      assert.equal(stored.schema.media.auditMarker, "preserved"); assert.deepEqual(stored.schema.browser, original.schema.browser);
      if (profile.suffix.startsWith("invalid")) {
        const rejected = await f.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
        assert.equal(rejected.status, 503); assert.equal(rejected.body.profile.status, "failed");
      } else {
        await f.launch(profile); await pdfPolicy(f, profile, profile.plugins === "hidden" || profile.pdfViewer === "hidden"); await f.observe(profile, profile.devices); await f.stop(profile);
      }
      assert.deepEqual(await readFile(f.fingerprintPath), prepared, "Read/list/launch must not rewrite stored capability values");
    }
    assert.deepEqual(await readdir(join(f.root, "runtime-configs")), []);
    for (const profile of profiles.filter(value => value.suffix.startsWith("invalid"))) {
      assert.equal((await f.patch(profile, { pluginsEnabled: false, pdfViewerEnabled: false })).status, 200);
      await f.launch(profile); await pdfPolicy(f, profile, true); await f.stop(profile);
    }
    const candidate = profiles[0], beforeOwnerEdit = JSON.parse(await readFile(f.fingerprintPath, "utf8"));
    assert.equal((await f.request(`/v1/fingerprints/${candidate.fp}`, { method: "PATCH", body: { fingerprint: { name: "Canonical capability edit" } } })).status, 200);
    const saved = JSON.parse(await readFile(f.fingerprintPath, "utf8")), target = saved.find(value => value.id === candidate.fp);
    assert.equal(target.data.schema.media.plugins, "hidden"); assert.equal(target.data.schema.media.auditMarker, "preserved");
    assert.equal(target.data.createdAt, beforeOwnerEdit.find(value => value.id === candidate.fp).data.createdAt);
    for (const record of beforeOwnerEdit.filter(value => value.id !== candidate.fp)) assert.deepEqual(saved.find(value => value.id === record.id), record);
    await f.restart(); await f.launch(candidate); await pdfPolicy(f, candidate, true); await f.stop(candidate);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API read/list/Profile native launch", fixtureOnlyPreparation: "Stopped task-owned capability records omit policies or contain malformed inputs",
      syntheticDeviceBackendOnly: true, nativePdfControl: true, storedShapes: definitions.length, explicitValuesAndMetadataPreserved: true, noReadTimeWrites: true,
      invalidExecutionBlocked: true, validOwnerCorrectionAndRetry: true, otherRecordsUnchanged: true, formalDesktopOrPhysicalMediaProven: false }));
  });
});
