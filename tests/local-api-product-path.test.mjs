import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

test("real Local API projection reads use the same token boundary as management routes", async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-api-authorization-"));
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
  const root = await mkdtemp(join(tmpdir(), "maskpilot-api-concurrency-"));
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
    for (const response of created) assert.equal(response.status, 201, JSON.stringify(response.body));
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
