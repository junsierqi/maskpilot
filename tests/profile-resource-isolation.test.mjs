import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

test("conditional insertion preserves one owner and direct proxy configuration does not claim endpoint evidence", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { mkdtemp, rm } from "node:fs/promises";
    import { tmpdir } from "node:os";
    import { join } from "node:path";
    import { createFileStorePersistenceRepository, createInMemoryPersistenceRepository } from "./src/persistence/index.ts";
    import { createProxyConfig, toProxyBridgeInput, createProxyManagementService, createInMemoryProxyRepository } from "./src/proxy-core/index.ts";
    import { createRuntimeSettings } from "./src/runtime-settings/index.ts";
    import { createMaskPilotApplication } from "./src/automation-api/composition.ts";
    const root = await mkdtemp(join(tmpdir(), "maskpilot-conditional-record-"));
    try {
      for (const repository of [createInMemoryPersistenceRepository("profiles"), createFileStorePersistenceRepository("profiles", root)]) {
        const result = await Promise.allSettled(Array.from({ length: 20 }, (_, n) => repository.put({ dataset: "profiles", id: "owned", version: 1, data: { profileId: String(n) }, createdAt: new Date(), updatedAt: new Date() }, { ifAbsent: true })));
        assert.equal(result.filter(r => r.status === "fulfilled").length, 1);
        const original = await repository.get("owned");
        await assert.rejects(repository.put({ ...original, data: { profileId: "foreign" } }, { ifAbsent: true }), /already exists/);
        assert.deepEqual(await repository.get("owned"), original);
      }
      const direct = createProxyConfig({ id: "direct", type: "direct", host: "", port: 0 });
      assert.equal(toProxyBridgeInput(direct).mode, "none");
      assert.equal(toProxyBridgeInput(direct).endpoint, "");
      assert.throws(() => createProxyConfig({ id: "invalid", type: "direct", host: "proxy.test", port: 8080 }));
      assert.throws(() => createProxyConfig({ id: "invalid", type: "http", host: "", port: 0 }));
      let called = false;
      const proxies = createProxyManagementService({ repository: createInMemoryProxyRepository(), checker: { async check() { called = true; throw new Error("must not run"); } } });
      await proxies.create({ id: "direct", type: "direct", host: "", port: 0 });
      assert.equal((await proxies.check({ proxyId: "direct", kind: "tcp-connectivity" })).status, "unverified");
      assert.equal(called, false);
      const defaultsRoot = join(root, "defaults");
      const defaultsRepository = createFileStorePersistenceRepository("runtimeSettings", defaultsRoot);
      const settings = createRuntimeSettings({ id: "shared-defaults", paths: { userDataRoot: "runtime/profiles", downloadRoot: "runtime/downloads" } });
      await defaultsRepository.put({ dataset: "runtimeSettings", id: "settings:shared-defaults", version: 1,
        data: { kind: "settings", ...settings, createdAt: settings.createdAt.toISOString(), updatedAt: settings.updatedAt.toISOString() }, createdAt: settings.createdAt, updatedAt: settings.updatedAt });
      const app = createMaskPilotApplication({ persistenceRoot: defaultsRoot });
      for (const id of ["defaults-a", "defaults-b"]) {
        const result = await app.seedProfileResources({ profileId: id, profileName: id, fingerprintId: "shared-fp", proxyId: "shared-proxy", browserStorageId: id + "-bs", runtimeSettingsId: "shared-defaults" });
        assert.equal(result.runtimeSettings.profileId, undefined);
      }
      assert.deepEqual((await defaultsRepository.get("settings:shared-defaults")).data, JSON.parse(JSON.stringify({ kind: "settings", ...settings, createdAt: settings.createdAt.toISOString(), updatedAt: settings.updatedAt.toISOString() })));
    } finally { await rm(root, { recursive: true, force: true }); }
  `], { stdio: "pipe" });
});

test("Local API Profile creation retains selected resources and rejects owned-resource collisions", async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-profile-resources-"));
  let api;
  try {
    api = await startLocalApi(root);
    const before = {
      fingerprints: (await api.request("/v1/fingerprints")).body,
      proxies: (await api.request("/v1/proxies")).body,
      storage: (await api.request("/v1/browser-storage/browser-storage-1")).body,
      settings: (await api.request("/v1/runtime-settings")).body,
      profile: (await api.request("/v1/profiles")).body.profiles.find(p => p.id === "profile-1")
    };
    const make = (id, storage = id + "-bs", settings = id + "-rs") => ({ profile: { id, name: id, fingerprintId: "fingerprint-1", proxyId: "proxy-1", browserStorageId: storage, runtimeSettingsId: settings } });
    for (const body of [make("foreign-storage", "browser-storage-1"), make("foreign-settings", "new-bs", "runtime-settings-1"), make("profile-1")]) {
      assert.equal((await api.request("/v1/profiles", { method: "POST", body })).status, 400);
    }
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: make("second") })).status, 201);
    assert.deepEqual((await api.request("/v1/fingerprints")).body, before.fingerprints);
    assert.deepEqual((await api.request("/v1/proxies")).body, before.proxies);
    assert.deepEqual((await api.request("/v1/browser-storage/browser-storage-1")).body, before.storage);
    assert.deepEqual((await api.request("/v1/profiles")).body.profiles.find(p => p.id === "profile-1"), before.profile);
    const concurrent = await Promise.all(["race-a", "race-b"].map(id => api.request("/v1/profiles", { method: "POST", body: make(id, "race-storage") })));
    assert.deepEqual(concurrent.map(r => r.status).sort(), [201, 400]);
    const winner = concurrent.find(r => r.status === 201).body.profile;
    assert.equal((await api.request("/v1/browser-storage/race-storage")).body.browserStorage.reference.profileId, winner.id);
    const profiles = (await api.request("/v1/profiles")).body.profiles;
    assert.equal(profiles.filter(p => p.id.startsWith("race-")).length, 1);
    console.log(JSON.stringify({ status: "ok", path: "Local API -> Profile Core -> bound resources -> Persistence Infrastructure", originalProfileRetained: true, selectedResourcesRetained: true, concurrentOwnershipWinner: winner.id }));
  } finally {
    await api?.stop();
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});
