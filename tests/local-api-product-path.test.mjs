import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

async function temporaryAppData(prefix) {
  const root = await mkdtemp(join(tmpdir(), prefix));
  assert.equal(dirname(resolve(root)), resolve(tmpdir()));
  assert.ok(basename(root).startsWith(prefix));
  return root;
}

test("real API generated resource IDs remain distinct across concurrent sidecars and restart", async () => {
  const root = await temporaryAppData("maskpilot-api-generated-ids-");
  let first, second;
  try {
    first = await startLocalApi(root);
    second = await startLocalApi(root);
    const cases = [
      { path: "/v1/fingerprints", key: "fingerprint", list: response => response.body.fingerprints,
        body: name => ({ fingerprint: { name } }), invalid: { fingerprint: { name: "" } } },
      { path: "/v1/proxies", key: "proxy", list: response => response.body.proxies,
        body: name => ({ proxy: { name, type: "direct" } }), invalid: { proxy: { type: "http", host: "" } } },
      { path: "/v1/browser-storage/browser-storage-1/snapshots", key: "snapshot",
        read: "/v1/browser-storage/browser-storage-1", list: response => response.body.browserStorage.snapshots,
        body: name => ({ snapshot: { name, cookies: [] } }), invalid: { snapshot: { cookies: null } } }
    ];
    const expected = [];
    for (const item of cases) {
      const responses = await Promise.all(Array.from({ length: 60 }, (_, index) =>
        (index % 2 ? first : second).request(item.path, { method: "POST", body: item.body(`Generated ${item.key} ${index}`) })));
      const rows = responses.map(response => {
        assert.equal(response.status, item.key === "snapshot" ? 200 : 201, JSON.stringify(response.body));
        assert.ok(response.headers.get("x-maskpilot-request-id"));
        return response.body[item.key];
      });
      const ids = new Set(rows.map(row => row.id));
      assert.equal(ids.size, 60, item.key);
      const explicitId = `explicit-${item.key}`;
      const explicitBody = item.body("Explicit resource");
      explicitBody[item.key].id = explicitId;
      const explicit = await first.request(item.path, { method: "POST", body: explicitBody });
      assert.equal(explicit.status, item.key === "snapshot" ? 200 : 201);
      assert.equal(explicit.body[item.key].id, explicitId);
      ids.add(explicitId);
      if (item.key === "snapshot") {
        explicitBody.snapshot.name = "Updated explicit snapshot";
        const updated = await second.request(item.path, { method: "POST", body: explicitBody });
        assert.equal(updated.status, 200);
        assert.equal(updated.body.snapshot.id, explicitId);
        assert.equal(updated.body.snapshot.name, explicitBody.snapshot.name);
        assert.equal(updated.body.snapshot.createdAt, explicit.body.snapshot.createdAt);
      }
      const read = async () => {
        const response = await first.request(item.read ?? item.path);
        assert.equal(response.status, 200);
        return item.list(response).filter(row => ids.has(row.id)).sort((a, b) => a.id.localeCompare(b.id));
      };
      const before = await read();
      assert.equal(before.length, 61);
      for (const row of rows) assert.equal(before.find(value => value.id === row.id)?.name, row.name);
      assert.equal((await first.request(item.path, { method: "POST", token: null, body: item.body("Denied") })).status, 401);
      assert.equal((await second.request(item.path, { method: "POST", body: item.invalid })).status, 400);
      assert.deepEqual(await read(), before);
      expected.push({ item, ids, rows: before });
    }
    await second.stop(); second = undefined;
    await first.stop(); first = await startLocalApi(root);
    for (const { item, ids, rows } of expected) {
      const response = await first.request(item.read ?? item.path);
      assert.equal(response.status, 200);
      const actual = item.list(response).filter(row => ids.has(row.id)).sort((a, b) => a.id.localeCompare(b.id));
      assert.deepEqual(actual, rows, item.key);
      assert.equal(item.list(response).filter(row => row.name.startsWith(`Generated ${item.key} `)).length, 60);
    }
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API metadata", independentSidecars: 2,
      generatedCreates: 180, generatedIdsUnique: true, explicitIdsPreserved: true, invalidAndUnauthorizedRejected: true,
      exactContentsSurviveRestart: true, nativeFingerprintBehaviorProven: false }));
  } finally {
    await Promise.allSettled([first?.stop(), second?.stop()]);
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("real Local API projection reads use the same token boundary as management routes", async () => {
  const root = await temporaryAppData("maskpilot-api-authorization-");
  let api;
  try {
    api = await startLocalApi(root);
    const paths = ["/v1/fingerprint-templates", "/v1/browser-storage", "/v1/diagnostics", "/v1/runtime-settings", "/v1/launch-logs", "/v1/audit-events"];
    for (const path of paths) {
      for (const token of [null, "invalid-token"]) {
        const response = await api.request(path, { token });
        assert.equal(response.status, 401, path);
        assert.equal(response.body.error.code, "MP_AUTOMATION_FORBIDDEN");
        assert.ok(response.headers.get("x-maskpilot-request-id"));
      }
      const response = await api.request(path);
      assert.equal(response.status, 200, path);
      assert.ok(Array.isArray(response.body.items), path);
      assert.ok(response.headers.get("x-maskpilot-request-id"));
    }
    const deniedWrite = await api.request("/v1/runtime-settings", { token: null, method: "PATCH", body: {} });
    assert.notEqual(deniedWrite.status, 200);
    const audit = await api.request("/v1/audit-events");
    const created = audit.body.items.find((row) => row.profileId === "profile-1" && row.action === "create");
    assert.ok(created, "Profile creation must expose its actual operation kind");
    assert.ok(Number.isFinite(Date.parse(created.updatedAt)), "Audit projection must expose the operation timestamp");
    const logs = await api.request("/v1/launch-logs");
    assert.equal(logs.body.items.some((row) => row.operation === "create"), false, "Profile creation belongs in audit rather than runtime logs");
  } finally {
    await api?.stop();
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("real Local API concurrent Profile creates preserve resources across sidecar restart", async () => {
  const root = await temporaryAppData("maskpilot-api-concurrency-");
  let api;
  try {
    api = await startLocalApi(root);
    const profiles = Array.from({ length: 12 }, (_, index) => ({
      id: `concurrent-${index}`,
      name: `Concurrent ${index}`,
      fingerprintId: `concurrent-fingerprint-${index}`,
      browserStorageId: `concurrent-storage-${index}`,
      proxyId: `concurrent-proxy-${index}`,
      runtimeSettingsId: `concurrent-settings-${index}`
    }));
    const created = await Promise.all(profiles.map((profile) => api.request("/v1/profiles", { method: "POST", body: { profile } })));
    for (const [index, response] of created.entries()) {
      if (response.status === 201) continue;
      assert.equal(response.status, 503, JSON.stringify(response.body));
      assert.equal(response.body.error.code, "MP_AUTOMATION_UNAVAILABLE");
      assert.equal(response.body.error.message, "Profile management is busy or unavailable.", "Uncertain writes and other failures are not safe acquisition retries");
      const beforeRetry = await api.request("/v1/profiles");
      assert.equal(beforeRetry.status, 200);
      assert.equal(beforeRetry.body.profiles.some(row => row.id === profiles[index].id), false, "Rejected acquisition cannot create a partial Profile");
      const retried = await api.request("/v1/profiles", { method: "POST", body: { profile: profiles[index] } });
      assert.equal(retried.status, 201, JSON.stringify(retried.body));
    }
    await api.stop();
    api = await startLocalApi(root);
    const listed = await api.request("/v1/profiles");
    assert.equal(listed.status, 200);
    for (const profile of profiles) {
      const persisted = listed.body.profiles.find((row) => row.id === profile.id);
      assert.equal(persisted?.name, profile.name);
      assert.equal(persisted?.references.fingerprintId, profile.fingerprintId);
      const storage = await api.request(`/v1/browser-storage/${profile.browserStorageId}`);
      assert.equal(storage.status, 200);
      assert.equal(storage.body.browserStorage.reference.profileId, profile.id);
    }
    const fingerprints = await api.request("/v1/fingerprints");
    const proxies = await api.request("/v1/proxies");
    const settings = await api.request("/v1/runtime-settings");
    for (const profile of profiles) {
      assert.ok(fingerprints.body.fingerprints.some((row) => row.id === profile.fingerprintId));
      assert.ok(proxies.body.proxies.some((row) => row.id === profile.proxyId));
      assert.ok((settings.body.items ?? settings.body.runtimeSettings).some((row) => row.id === profile.runtimeSettingsId));
    }
  } finally {
    await api?.stop();
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("real API restarts retain edited seeds bound resource contents and snapshot CRUD", async () => {
  const root = await temporaryAppData("maskpilot-api-resource-roundtrip-");
  let api;
  const profile = { id: "roundtrip", name: "Persistent resources", fingerprintId: "roundtrip-fp", browserStorageId: "roundtrip-bs", proxyId: "roundtrip-proxy", runtimeSettingsId: "roundtrip-settings" };
  async function resources() {
    const [profiles, fingerprints, storage, proxies, settings] = await Promise.all([
      api.request("/v1/profiles"), api.request("/v1/fingerprints"), api.request("/v1/browser-storage/roundtrip-bs"), api.request("/v1/proxies"), api.request("/v1/runtime-settings")
    ]);
    for (const response of [profiles, fingerprints, storage, proxies, settings]) assert.equal(response.status, 200);
    return {
      profile: profiles.body.profiles.find(row => row.id === profile.id),
      seed: profiles.body.profiles.find(row => row.id === "profile-1"),
      fingerprint: fingerprints.body.fingerprints.find(row => row.id === profile.fingerprintId),
      storage: storage.body.browserStorage,
      proxy: proxies.body.proxies.find(row => row.id === profile.proxyId),
      settings: settings.body.items.find(row => row.id === profile.runtimeSettingsId)
    };
  }
  try {
    api = await startLocalApi(root);
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile } })).status, 201);
    assert.equal((await api.request("/v1/profiles/profile-1", { method: "PATCH", body: { profile: { name: "Edited seed retained" } } })).status, 200);
    assert.equal((await api.request("/v1/fingerprints/roundtrip-fp", { method: "PATCH", body: { fingerprint: { name: "Edited fingerprint", schema: { hardware: { concurrency: 6 } } } } })).status, 200);
    assert.equal((await api.request("/v1/proxies/roundtrip-proxy", { method: "PATCH", body: { proxy: { name: "Edited direct proxy" } } })).status, 200);
    assert.equal((await api.request("/v1/runtime-settings/roundtrip-settings", { method: "PATCH", body: { runtimeSettings: { mode: "headless", browserUiLocale: "fr-FR", launchArgs: { extraArgs: ["--disable-features=Translate"] } } } })).status, 200);
    const snapshot = { id: "roundtrip-snapshot", name: "Initial", cookies: [{ name: "session", value: "synthetic-value", domain: "example.test", path: "/", httpOnly: true }] };
    const first = await api.request("/v1/browser-storage/roundtrip-bs/snapshots", { method: "POST", body: { snapshot } });
    assert.equal(first.status, 200);
    await new Promise(complete => setTimeout(complete, 25));
    const updated = await api.request("/v1/browser-storage/roundtrip-bs/snapshots", { method: "POST", body: { snapshot: { ...snapshot, name: "Edited snapshot" } } });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.snapshot.createdAt, first.body.snapshot.createdAt);
    const before = await resources();
    assert.equal(before.seed.name, "Edited seed retained");
    assert.equal(before.fingerprint.schema.hardware.concurrency, 6);
    assert.equal(before.proxy.name, "Edited direct proxy");
    assert.equal(before.settings.browserUiLocale, "fr-FR");
    assert.equal(before.storage.snapshots[0].name, "Edited snapshot");
    await api.stop(); api = await startLocalApi(root);
    assert.deepEqual(await resources(), before);
    assert.equal((await api.request("/v1/browser-storage/roundtrip-bs/snapshots/roundtrip-snapshot", { method: "DELETE" })).status, 200);
    await api.stop(); api = await startLocalApi(root);
    const afterDelete = await resources();
    assert.deepEqual(afterDelete.storage.snapshots, []);
    assert.equal(afterDelete.seed.name, "Edited seed retained");
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API metadata", separateProcessRestarts: 2,
      editedSeedPreserved: true, boundResourceContentsPreserved: true, snapshotCrudPersisted: true, nativeCookieMutationProven: false }));
  } finally {
    await api?.stop();
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});

test("real API snapshot owner checks remain atomic across independent sidecars", async () => {
  const root = await temporaryAppData("maskpilot-api-snapshot-owners-");
  let first, second;
  const snapshot = (id, value) => ({ id, name: id, cookies: [{ name: "session", value, domain: "example.test" }] });
  const save = (api, owner, id, value) => api.request(`/v1/browser-storage/${owner}-bs/snapshots`, { method: "POST", body: { snapshot: snapshot(id, value) } });
  const read = async (api, owner) => {
    const response = await api.request(`/v1/browser-storage/${owner}-bs`);
    assert.equal(response.status, 200);
    return response.body.browserStorage.snapshots.slice().sort((a, b) => a.id.localeCompare(b.id));
  };
  try {
    first = await startLocalApi(root);
    for (const owner of ["owner-a", "owner-b"]) {
      assert.equal((await first.request("/v1/profiles", { method: "POST", body: { profile: {
        id: owner, name: owner, fingerprintId: `${owner}-fp`, browserStorageId: `${owner}-bs`, proxyId: `${owner}-proxy`, runtimeSettingsId: `${owner}-settings`
      } } })).status, 201);
    }
    second = await startLocalApi(root);
    const secret = "synthetic-owner-a-value";
    assert.equal((await save(first, "owner-a", "shared", secret)).status, 200);
    const before = await read(first, "owner-a");
    const beforeRejected = await readFile(join(root, "persistence", "browserStorage.json"), "utf8");
    const replacement = await save(second, "owner-b", "shared", "foreign");
    const deletion = await second.request("/v1/browser-storage/owner-b-bs/snapshots/shared", { method: "DELETE" });
    for (const response of [replacement, deletion]) {
      assert.equal(response.status, 400, JSON.stringify(response.body));
      assert.ok(response.headers.get("x-maskpilot-request-id"));
      assert.ok(!JSON.stringify(response.body).includes(secret));
    }
    assert.deepEqual(await read(first, "owner-a"), before);
    assert.deepEqual(await read(second, "owner-b"), []);
    assert.equal(await readFile(join(root, "persistence", "browserStorage.json"), "utf8"), beforeRejected);
    // Fixture preparation adds a second valid reference for the same Profile.
    execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import {createMaskPilotApplication} from "./src/automation-api/composition.ts";
      import {createBrowserStorageReference,createCookieSnapshot} from "./src/browser-storage/index.ts";
      const app=createMaskPilotApplication({persistenceRoot:${JSON.stringify(join(root, "persistence"))}});
      await app.browserStorage.saveReference(createBrowserStorageReference({id:"owner-a-extra-bs",profileId:"owner-a"}));
      await app.browserStorage.saveSnapshot(createCookieSnapshot({id:"extra-snapshot",name:"Extra reference",browserStorageId:"owner-a-extra-bs",profileId:"owner-a",cookies:[]}));
    `], { stdio: "pipe" });
    assert.deepEqual(await read(first, "owner-a"), before);
    const extra = await first.request("/v1/browser-storage/owner-a-extra-bs");
    assert.deepEqual(extra.body.browserStorage.snapshots.map(row => row.id), ["extra-snapshot"]);
    const projection = await first.request("/v1/browser-storage");
    assert.equal(projection.body.items.find(row => row.id === "owner-a-bs").snapshotCount, 1);
    assert.equal(projection.body.items.find(row => row.id === "owner-a-extra-bs").snapshotCount, 1);
    for (let index = 0; index < 8; index++) {
      const id = `race-${index}`;
      const results = await Promise.all([save(first, "owner-a", id, "a"), save(second, "owner-b", id, "b")]);
      assert.deepEqual(results.map(result => result.status).sort(), [200, 400]);
    }
    const a = await read(first, "owner-a"), b = await read(second, "owner-b");
    assert.equal(a.length + b.length, 9);
    for (const row of a) assert.equal(row.browserStorageId, "owner-a-bs");
    for (const row of b) assert.equal(row.browserStorageId, "owner-b-bs");
    assert.equal((await first.request("/v1/browser-storage/owner-a-bs/snapshots/shared", { method: "DELETE" })).status, 200);
    assert.equal((await save(second, "owner-b", "shared", "new-owner")).status, 200);
    assert.equal((await save(first, "owner-a", "shared", "late-write")).status, 400);
    const expectedA = await read(first, "owner-a"), expectedB = await read(second, "owner-b");
    await second.stop(); second = undefined;
    await first.stop(); first = await startLocalApi(root);
    assert.deepEqual(await read(first, "owner-a"), expectedA);
    assert.deepEqual(await read(first, "owner-b"), expectedB);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API metadata", independentSidecars: 2,
      foreignSaveAndDeleteRejected: true, concurrentOwnerRaces: 8, lateFormerOwnerRejected: true, parentScopedReads: true,
      extraReferenceSetup: "service fixture", recordsPreservedAfterRestart: true, nativeCookieMutationProven: false }));
  } finally {
    await second?.stop(); await first?.stop();
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
