import "../scripts/artifacts/environment.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import { randomBytes, randomUUID } from "node:crypto";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";

test("actual interrupted complete import recovers its tagged unpublished data before retry", { timeout: 150000 }, async () => {
  assert.equal(process.env.MASKPILOT_PROFILE_TRANSFER_ACCEPTANCE, "1"); assert.ok(process.env.MASKPILOT_CHROMIUM_PATH);
  const prefix = "maskpilot-transfer-recovery-", sourceRoot = await mkdtemp(join(tmpdir(), prefix)), targetRoot = await mkdtemp(join(tmpdir(), prefix));
  const phases = []; let source, target, failure;
  const record = async (phase, value = {}) => { phases.push({ phase, ...value }); await writeFile(join(targetRoot, "transfer-recovery-acceptance.json"), JSON.stringify({ validationType: "real product API and intentional target-service death negative fixture", formalDesktopProven: false, crossMachineProven: false, phases }, null, 2)); };
  async function call(api, path, method = "GET", body, expected = 200) { const r = await api.request(path, { method, body, timeoutMs: 60000 }); await record("api", { path, status: r.status, expected, reason: r.body.error?.details?.reason }); assert.equal(r.status, expected); return r.body; }
  async function inventory(api) {
    const result = {};
    for (const [resource, key] of [["profiles", "profiles"], ["fingerprints", "fingerprints"], ["proxies", "proxies"], ["browser-storage", "items"], ["runtime-settings", "items"]]) {
      const body = await call(api, "/v1/" + resource); assert.ok(Array.isArray(body[key]), resource); result[resource] = body[key].map(x => x.id).sort();
    }
    return result;
  }
  try {
    source = await startLocalApi(sourceRoot, { ipc: true }); target = await startLocalApi(targetRoot, { ipc: true });
    await call(source, "/v1/profiles", "POST", { profile: { id: "recovery-source", name: "Recovery source", fingerprintId: "recovery-fp", browserStorageId: "recovery-bs", proxyId: "recovery-proxy", runtimeSettingsId: "recovery-rs" } }, 201);
    await call(source, "/v1/runtime-settings/recovery-rs", "PATCH", { runtimeSettings: { mode: "headless" } });
    await call(source, "/v1/profiles/recovery-source/launch", "POST", {}, 202);
    await call(source, "/v1/browser-storage/recovery-bs/import-cookies", "POST", { cookies: [{ name: "recovery", value: "fixture-state", url: "https://recovery.example/", httpOnly: true, expires: Math.floor(Date.now() / 1000) + 86400 }] }, 202);
    assertProfileStopAcknowledged(await source.request("/v1/profiles/recovery-source/stop", { method: "POST", body: {} }), "recovery-source");
    const password = randomBytes(32).toString("hex"), exported = (await call(source, "/v1/profiles/recovery-source/export", "POST", { password })).result;
    const baseline = await inventory(target), input = { data: exported.data, password, targetRuntimeSettingsId: "runtime-settings-1", importId: randomUUID() };
    const importing = target.request("/v1/profiles/import", { method: "POST", body: input, timeoutMs: 60000 }).then(r => ({ status: r.status }), e => ({ transportFailure: true, name: e.name }));
    const container = join(targetRoot, "profiles", ".maskpilot-native-v1"), deadline = Date.now() + 15000;
    let observed;
    while (Date.now() < deadline && !observed) {
      for (const name of await readdir(container).catch(e => e.code === "ENOENT" ? [] : Promise.reject(e))) {
        if (!/^\.import-[a-f0-9-]{36}$/u.test(name)) continue;
        try { const marker = JSON.parse(await readFile(join(container, name, ".maskpilot-owner.json"), "utf8")); if (marker.transferToken && marker.profileId.startsWith("imported-")) { observed = { name, profileId: marker.profileId, token: marker.transferToken }; break; } } catch (e) { if (!["ENOENT", "EBUSY", "EPERM"].includes(e.code) && !(e instanceof SyntaxError)) throw e; }
      }
      if (!observed) await new Promise(done => setTimeout(done, 10));
    }
    assert.ok(observed, "Positively observe a tagged Native import stage before inducing process death");
    await record("fault-setup-acknowledged", { servicePid: target.child.pid, profileId: observed.profileId, taggedStage: true });
    const exited = once(target.child, "exit"); assert.equal(target.child.kill("SIGKILL"), true); await exited;
    await record("intentional-negative-service-exit", { transport: await importing }); target = undefined;
    target = await startLocalApi(targetRoot, { ipc: true });
    assert.deepEqual(await inventory(target), baseline, "Startup recovery restores baseline resource ownership");
    assert.ok(!(await readdir(container)).some(name => name.startsWith(".import-")));
    await record("startup-recovery", { baselineRetained: true, taggedStageRemoved: true });
    const imported = (await call(target, "/v1/profiles/import", "POST", input, 201)).result.profile;
    assert.equal((await call(target, "/v1/profiles/import", "POST", input, 201)).result.profile.id, imported.id);
    assert.equal((await call(target, "/v1/profiles")).profiles.length, baseline.profiles.length + 1);
    await call(target, `/v1/runtime-settings/${imported.references.runtimeSettingsId}`, "PATCH", { runtimeSettings: { mode: "headless" } });
    await call(target, `/v1/profiles/${imported.id}/launch`, "POST", {}, 202);
    const cookies = (await call(target, `/v1/browser-storage/${imported.references.browserStorageId}/export-cookies`, "POST", {})).result.cookies;
    assert.equal(cookies.find(x => x.name === "recovery")?.value, "fixture-state");
    assertProfileStopAcknowledged(await target.request(`/v1/profiles/${imported.id}/stop`, { method: "POST", body: {} }), imported.id);
    await record("accepted", { actualNativeCookieRetained: true, oneRetryTarget: true, normalTargetStop: true });
  } catch (error) { failure = error; await record("failed", { name: error.name, message: error.message }); throw error; }
  finally {
    const results = await Promise.allSettled([[source, sourceRoot], [target, targetRoot]].filter(([api]) => api).map(([api, root]) => cleanupNativeApiFixture({ api, root, prefix, failure, retainReason: "complete-transfer-recovery-evidence" })));
    await record("cleanup", { confirmed: results.every(x => x.status === "fulfilled") });
    for (const result of results) if (result.status === "rejected") throw result.reason;
  }
});
