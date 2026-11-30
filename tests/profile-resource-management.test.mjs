import "../scripts/artifacts/environment.mjs";
import { cleanupNativeApiFixture } from "./helpers/native-fixture-cleanup.mjs";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

test("independent Local APIs keep Profile/Proxy bindings consistent and serialize deletion against binding", { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-profile-management-"));
  let first, second;
  try {
    first = await startLocalApi(root);second = await startLocalApi(root);
    const profile = async () => (await first.request("/v1/profiles")).body.profiles.find(row => row.id === "profile-1");
    const patch = body => first.request("/v1/profiles/profile-1", { method: "PATCH", body: { profile: body } });
    const create = id => first.request("/v1/proxies", { method: "POST", body: { proxy: { id, name: id, type: "http", host: "127.0.0.1", port: 1 } } });
    const before = await profile();
    const target = "profile-binding-target";
    assert.equal((await create(target)).status, 201);
    const targetBefore = (await first.request("/v1/proxies")).body.proxies.find(row => row.id === target);
    assert.equal((await create(target)).status, 400, "duplicate create cannot overwrite an existing configuration");
    assert.deepEqual((await first.request("/v1/proxies")).body.proxies.find(row => row.id === target), targetBefore);
    assert.equal((await patch({ proxyId: "missing" })).status, 400);
    assert.equal((await patch({ proxyMode: "unsupported" })).status, 400);
    assert.deepEqual(await profile(), before, "invalid binding input must leave Profile bytes and metadata unchanged");
    const absent = await first.request("/v1/profiles/missing/proxy", { method: "POST", body: { proxyId: target } });
    assert.equal(absent.status, 400);
    const proxyFile = join(root, "persistence", "proxies.json");
    const intactProxyFile = await readFile(proxyFile, "utf8");
    await writeFile(proxyFile, 'private-corrupt-proxy-secret');
    try {
      const listUnavailable = await first.request("/v1/proxies");
      assert.equal(listUnavailable.status, 503); assert.equal(listUnavailable.body.error.details.outcome, "not-started");
      assert.equal(listUnavailable.headers.get("x-maskpilot-request-id"), listUnavailable.body.error.requestId);
      assert.equal(JSON.stringify(listUnavailable.body).includes("private-corrupt-proxy-secret"), false);
      const unavailable = await patch({ name: "Must not save" });
      assert.equal(unavailable.status, 503);
      assert.ok(!JSON.stringify(unavailable.body).includes("private-corrupt-proxy-secret"), "unavailable resource errors must not expose malformed private data");
    } finally { await writeFile(proxyFile, intactProxyFile); }
    const lock = `${proxyFile}.lock`; await writeFile(lock, "review-owned-proxy-lock");
    try {
      const blocked = await first.request(`/v1/proxies/${target}`, { method: "PATCH", body: { proxy: { name: "Unconfirmed" } } });
      assert.equal(blocked.status, 503); assert.equal(blocked.body.error.details.outcome, "uncertain");
      assert.equal(JSON.stringify(blocked.body).includes(root), false);
      assert.equal(await readFile(proxyFile, "utf8"), intactProxyFile);
      assert.equal(await readFile(lock, "utf8"), "review-owned-proxy-lock");
    } finally { await rm(lock); }
    assert.deepEqual(await profile(), before, "unavailable resource reads must preserve the current Profile");
    const bound = await first.request("/v1/profiles/profile-1/proxy", { method: "POST", body: { proxyId: target } });
    assert.equal(bound.status, 200, JSON.stringify(bound.body));assert.equal(bound.body.binding.proxyId, target);
    assert.equal((await profile()).references.proxyId, target);
    const records = JSON.parse(await readFile(join(root, "persistence", "proxies.json"), "utf8"));
    assert.equal(records.find(row => row.data.kind === "binding" && row.data.profileId === "profile-1").data.proxyId, target);
    assert.ok(!records.some(row => row.data.kind === "binding" && row.data.profileId === "missing"));
    assert.equal((await second.request(`/v1/proxies/${target}`, { method: "DELETE" })).status, 400);
    assert.equal((await patch({ proxyMode: "direct" })).status, 200);
    const directId = (await profile()).references.proxyId;
    assert.notEqual(directId, target);assert.equal((await profile()).proxyType, "direct");
    const directCount = (await first.request("/v1/proxies")).body.proxies.length;
    assert.equal((await patch({ proxyMode: "direct" })).status, 200);
    assert.equal((await profile()).references.proxyId, directId);
    assert.equal((await first.request("/v1/proxies")).body.proxies.length, directCount, "repeated direct selection reuses its valid configuration");
    const created = await first.request("/v1/profiles", { method: "POST", body: { profile: { id: "other", name: "Other", fingerprintId: "other-fp", proxyId: "other-proxy", browserStorageId: "other-storage", runtimeSettingsId: "other-settings" } } });
    assert.equal(created.status, 201);
    const beforeForeign = await profile();
    for (const body of [{ browserStorageId: "other-storage" }, { runtimeSettingsId: "other-settings" }]) assert.equal((await patch(body)).status, 400);
    assert.deepEqual(await profile(), beforeForeign);
    for (let i = 0; i < 4; i++) {
      const id = `binding-delete-race-${i}`;assert.equal((await create(id)).status, 201);
      const [bind, remove] = await Promise.all([
        first.request("/v1/profiles/profile-1/proxy", { method: "POST", body: { proxyId: id } }),
        second.request(`/v1/proxies/${id}`, { method: "DELETE" })
      ]);
      const current = await profile();const exists = (await first.request("/v1/proxies")).body.proxies.some(row => row.id === id);
      if (bind.status === 200) {
        assert.equal(remove.status, 400);assert.equal(current.references.proxyId, id);assert.equal(exists, true);
        assert.equal((await patch({ proxyId: directId })).status, 200);
        assert.equal((await first.request(`/v1/proxies/${id}`, { method: "DELETE" })).status, 200);
      } else {
        assert.equal(bind.status, 400);assert.equal(remove.status, 200);assert.equal(exists, false);assert.equal(current.references.proxyId, directId);
      }
    }
    await second.stop();second = undefined;await first.stop();first = await startLocalApi(root);
    assert.equal((await profile()).references.proxyId, directId);
    assert.deepEqual((await profile()).configurationActions, { delete: true, edit: true, bindResources: true, initializeCookies: true });
  } finally { await second?.stop();await first?.stop();await rm(root, { recursive: true, force: true }); }
});

test("a missing configured Proxy fails the actual launch path without preparing a browser directory", { timeout: 45000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-missing-proxy-"));let api;let fixtureFailure;
  try {
    api = await startLocalApi(root, { ipc: true });
    const profile = (await api.request("/v1/profiles")).body.profiles.find(row => row.id === "profile-1");
    const settings = (await api.request("/v1/runtime-settings")).body.runtimeSettings.find(row => row.id === profile.references.runtimeSettingsId);
    const file = join(root, "persistence", "proxies.json");
    const records = JSON.parse(await readFile(file, "utf8"));
    await writeFile(file, JSON.stringify(records.filter(row => !(row.data.kind === "proxy" && row.data.id === profile.references.proxyId))));
    assert.equal((await api.request("/v1/profiles/profile-1/launch", { method: "POST", body: {} })).status, 503);
    assert.equal((await api.request("/v1/profiles")).body.profiles.find(row => row.id === "profile-1").status, "failed");
    assert.equal(await access(settings.paths.userDataRoot).then(() => true, () => false), false, "resource resolution must fail before Native runtime setup");
    assert.equal((await api.request("/v1/profiles/profile-1", { method: "PATCH", body: { profile: { proxyMode: "direct" } } })).status, 200);
    assert.equal((await api.request("/v1/profiles")).body.profiles.find(row => row.id === "profile-1").proxyType, "direct");
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-missing-proxy-",api,failure:fixtureFailure});
  }
});
