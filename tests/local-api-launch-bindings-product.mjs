import "../scripts/artifacts/environment.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";

async function temporaryRoot() {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-launch-bindings-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir()));
  assert.ok(basename(root).startsWith("maskpilot-launch-bindings-"));
  return root;
}

async function createProfile(api, id) {
  let response;
  try { response = await api.request("/v1/profiles", { method: "POST", body: { profile: {
    id, name: id, fingerprintId: `${id}-fp`, browserStorageId: `${id}-bs`, proxyId: `${id}-proxy`, runtimeSettingsId: `${id}-settings`
  } } }); }
  catch (error) { throw new Error(`Actual Profile creation transport failed for ${id}.`, { cause: error }); }
  assert.equal(response.status, 201, JSON.stringify({ profileId: id, response: response.body }));
}

test("Local API rejects native binding overrides before writing supplied paths or leaking configurations", { timeout: 60000 }, async () => {
  const root = await temporaryRoot();
  let api;
  const running = new Set();
  let fixtureFailure;
  try {
    api = await startLocalApi(root, { ipc: true });
    const replacement = join(root, "replacement.json");
    const bytes = JSON.stringify({ schemaVersion: 1, profileId: "replacement", fingerprint: { userAgent: "Controlled-Alternate/1.0" } });
    await writeFile(replacement, bytes);
    let count = 0;
    for (const key of ["user-data-dir", "maskpilot-profile-id", "maskpilot-runtime-config", "maskpilot-renderer-config"]) {
      const value = key === "user-data-dir" ? join(root, "must-not-be-used") : key === "maskpilot-runtime-config" ? replacement
        : key === "maskpilot-renderer-config" ? bytes : "replacement-profile";
      const variants = [`--${key}=${value}`, `-${key}=${value}`, ` \t--${key}=${value}\t`, `--${key}`];
      if (process.platform === "win32") variants.push(`/${key.toUpperCase()}=${value}`, `\u0085--${key.toUpperCase()}=${value}\u0085`);
      for (const flag of variants) {
        const id = `binding-${count++}`;
        await createProfile(api, id);
        const stored = join(root, "persistence", "runtimeSettings.json"), before = await readFile(stored);
        const patched = await api.request(`/v1/runtime-settings/${id}-settings`, { method: "PATCH", body: { runtimeSettings: {
          mode: "headless", launchArgs: { allowlist: ["*"], extraArgs: [flag, ...(flag === `--${key}` ? [value] : [])] }
        } } });
        if (flag === `--${key}`) {
          assert.equal(patched.status, 400, JSON.stringify(patched.body));
          assert.equal(patched.body.error.details.field, "launchArgs.extraArgs[1]");
          assert.deepEqual(await readFile(stored), before);
          await assert.rejects(readdir(join(root, "runtime-configs")), { code: "ENOENT" });
          await assert.rejects(readdir(join(root, "profiles")), { code: "ENOENT" });
          assert.equal(await readFile(replacement, "utf8"), bytes);
          continue;
        }
        assert.equal(patched.status, 200, JSON.stringify(patched.body));
        const launch = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
        if (launch.body.profile?.status === "running") running.add(id);
        assert.equal(launch.status, 503, JSON.stringify({ key, response: launch.body }));
        assert.equal(launch.body.profile.status, "failed");
        assert.ok(launch.headers.get("x-maskpilot-request-id"));
        const logs = await api.request(`/v1/profiles/${id}/launch-logs`);
        assert.equal(logs.status, 200);
        const failure = logs.body.launchLogs.find(log => log.operation === "failure");
        assert.ok(failure);
        assert.match(failure.detail, /Runtime-owned Profile binding .*Remove this extra launch argument/iu);
        assert.ok(failure.detail.includes(`--${key}`));
        assert.ok(!failure.detail.includes(value), "Launch-log failure must not expose the supplied value");
        await assert.rejects(readdir(join(root, "runtime-configs")), { code: "ENOENT" });
        await assert.rejects(readdir(join(root, "profiles")), { code: "ENOENT" });
        assert.equal(await readFile(replacement, "utf8"), bytes);
        assert.equal(await readdir(join(root, "must-not-be-used")).then(() => true, error => { assert.equal(error.code, "ENOENT"); return false; }), false);
      }
    }
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API", rejectedNativeBindingVariants: count, generatedConfigurationsReleased: true, suppliedPathsUntouched: true }));
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-launch-bindings-",api,failure:fixtureFailure,before:[
      ...[...running].map(id=>async()=>assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}}),id))
    ],after:[]});
  }
});

test("owned native bindings preserve independent Cookies and requested debugging ports across restart", { timeout: 90000 }, async () => {
  const root = await temporaryRoot();
  let api, page;
  const running = new Set();
  const ids = ["owned-a", "owned-b"];
  const storage = (id, action, body = {}) => api.request(`/v1/browser-storage/${id}-bs/${action}`, { method: "POST", body });
  async function launch(id) {
    const listener = createServer();
    await new Promise(complete => listener.listen(0, "127.0.0.1", complete));
    const port = listener.address().port;
    await new Promise(complete => listener.close(complete));
    assert.equal((await api.request(`/v1/runtime-settings/${id}-settings`, { method: "PATCH", body: { runtimeSettings: {
      mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${port}`, "--disable-features=Translate"] }
    } } })).status, 200);
    const result = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
    if (result.body.profile?.status === "running") running.add(id);
    assert.equal(result.status, 202, JSON.stringify(result.body));
    page = await connectChromiumPage(port);
    assert.equal(typeof await page.evaluate("navigator.userAgent"), "string");
    page.close(); page = undefined;
  }
  let fixtureFailure;
  try {
    api = await startLocalApi(root, { ipc: true });
    for (const id of ids) {
      await createProfile(api, id);
      await launch(id);
      assert.equal((await storage(id, "import-cookies", { cookies: [{ name: "owned-persistent", value: id,
        url: "https://owned.example.test/", expires: Math.floor(Date.now() / 1000) + 86400 }] })).status, 202);
    }
    for (const id of ids) {
      assert.equal((await storage(id, "export-cookies")).body.result.cookies.find(cookie => cookie.name === "owned-persistent")?.value, id);
      assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id);
      running.delete(id);
    }
    await api.stop(); api = await startLocalApi(root, { ipc: true });
    for (const id of ids) {
      await launch(id);
      assert.equal((await storage(id, "export-cookies")).body.result.cookies.find(cookie => cookie.name === "owned-persistent")?.value, id);
    }
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API", independentNativeCookiePersistence: true, apiRestart: true, requestedDebuggingPort: true, unrelatedExtraArgument: true }));
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-launch-bindings-",api,failure:fixtureFailure,before:[
      ()=>page?.close(),
      ...[...running].map(id=>async()=>assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}}),id))
    ],after:[]});
  }
});
