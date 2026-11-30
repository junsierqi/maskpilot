import "../scripts/artifacts/environment.mjs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, stat, mkdir, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import test from "node:test";
import { startLocalApi, readRuntimeSettings } from "./helpers/local-api-process.mjs";
import { cleanupNativeApiFixture, assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";

const android = () => ({
  mobile: { mode: "android", model: "API Android device", orientation: "portrait", maxTouchPoints: 5 },
  browser: { majorVersion: 149, userAgent: "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0 Mobile Safari/537.36", clientHintsPlatform: "Android", clientHintsMobile: true },
  hardware: { platform: "Linux armv8l", maxTouchPoints: "opaque" },
  display: { width: 390, height: 844, deviceScaleFactor: 2.625 }
});

test("mobile intent API preserves owner updates and history while refusing a fixture without the required native mobile contract", { timeout: 90000 }, async () => {
  const prefix = "maskpilot-mobile-core-", root = await mkdtemp(join(tmpdir(), prefix));
  const id = `mobile-e1-${process.pid}`, fp = `${id}-fp`, path = join(root, "persistence", "fingerprints.json");
  let api, failure;
  let requests = 0;
  const server = createServer((_request, response) => { requests++; response.end("mobile preflight must prevent this request"); });
  const call = async (route, method = "GET", body, status = 200) => {
    const result = await api.request(route, { method, body });
    assert.equal(result.status, status, JSON.stringify(result.body)); return result.body;
  };
  const list = async () => (await call("/v1/fingerprints")).fingerprints;
  const patch = schema => call(`/v1/fingerprints/${fp}`, "PATCH", { fingerprint: { schema } });
  const restart = async () => { await api.shutdown(); api = await startLocalApi(root, { ipc: true }); };
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    api = await startLocalApi(root, { ipc: true });
    await call("/v1/profiles", "POST", { profile: { id, name: id, fingerprintId: fp, browserStorageId: `${id}-bs`, proxyId: `${id}-proxy`, runtimeSettingsId: `${id}-rs`, startupUrl: `http://127.0.0.1:${server.address().port}/` } }, 201);
    const saved = (await patch(android())).fingerprint;
    assert.deepEqual(saved.schema.mobile, android().mobile);
    let bytes = await readFile(path);
    for (const schema of [{ mobile: { mode: "android" } }, { ...android(), mobile: { ...android().mobile, maxTouchPoints: 0 } }, { mobile: { mode: "native", model: "incompatible" } }]) {
      await call("/v1/fingerprints", "POST", { fingerprint: { id: "invalid-mobile-create", name: "Invalid mobile", schema } }, 400);
      assert.deepEqual(await readFile(path), bytes);
    }
    const unauthorized = await api.request(`/v1/fingerprints/${fp}`, { method: "PATCH", token: "invalid", body: { fingerprint: { schema: { mobile: { model: "Unauthorized" } } } } });
    assert.equal(unauthorized.status, 401); assert.deepEqual(await readFile(path), bytes);
    for (const mobile of [null, [], {}, { mode: "android", model: "" }, { maxTouchPoints: 0 }, { maxTouchPoints: 17 }, { orientation: "landscape" }, { model: "private\ntext" }, { unknown: true }]) {
      // An empty sparse edit is intentionally valid and must retain all intent.
      if (mobile && !Array.isArray(mobile) && Object.keys(mobile).length === 0) {
        assert.deepEqual((await patch({ mobile })).fingerprint.schema.mobile, saved.schema.mobile); bytes = await readFile(path); continue;
      }
      const rejected = await api.request(`/v1/fingerprints/${fp}`, { method: "PATCH", body: { fingerprint: { schema: { mobile } } } });
      assert.equal(rejected.status, 400, JSON.stringify(rejected.body));
      assert.equal(rejected.body.error.code, "MP_AUTOMATION_VALIDATION_FAILED");
      assert.ok(JSON.stringify(rejected.body).includes("schema.mobile"));
      assert.ok(!JSON.stringify(rejected.body).includes("private"));
      assert.deepEqual(await readFile(path), bytes);
      assert.equal(requests, 0);
    }
    const [model, touch] = await Promise.all([
      patch({ mobile: { model: "Concurrent model" } }), patch({ mobile: { maxTouchPoints: 16 } })
    ]);
    assert.equal(model.fingerprint.id, fp); assert.equal(touch.fingerprint.id, fp);
    const concurrent = (await list()).find(row => row.id === fp);
    assert.deepEqual(concurrent.schema.mobile, { ...saved.schema.mobile, model: "Concurrent model", maxTouchPoints: 16 });
    const copied = (await call("/v1/fingerprints", "POST", { fingerprint: { id: `${fp}-copy`, name: "Native reset copy", schema: concurrent.schema, schemaPatch: { mobile: { mode: "native" } } } }, 201)).fingerprint;
    assert.deepEqual(copied.schema.mobile, { mode: "native" });
    assert.deepEqual(copied.schema.browser, concurrent.schema.browser);
    assert.equal(copied.schema.hardware.maxTouchPoints, "opaque");
    bytes = await readFile(path); await restart();
    assert.deepEqual((await list()).find(row => row.id === fp), concurrent);
    assert.deepEqual(await readFile(path), bytes);
    const settings = await readRuntimeSettings(api.request, `${id}-rs`);
    // A non-executable fixture proves contract refusal only; it is not a product browser.
    const packageRoot = join(root, "incompatible-runtime-fixture"), executable = join(packageRoot, "chrome.exe"), executableBytes = Buffer.from("not a browser executable");
    await mkdir(packageRoot); await writeFile(executable, executableBytes);
    await writeFile(join(packageRoot, "maskpilot-runtime.json"), JSON.stringify({ schemaVersion: 1, product: "MaskPilot", executable: "chrome.exe", engineProduct: "Chrome/149.0.0.0",
      contracts: ["cookie-store-state/v1", "media-metadata/v1", "gpu-constraints/v2", "runtime-config-ownership/v1", "windows-storage-path/v1", "windows-profile-directory/v1", "windows-network-sandbox/v1", "private-debugger-capability/v1", "native-shutdown-ack/v2"], files: { "chrome.exe": createHash("sha256").update(executableBytes).digest("hex") } }));
    await call(`/v1/runtime-settings/${id}-rs`, "PATCH", { runtimeSettings: { paths: { productExecutablePath: executable } } });
    await assert.rejects(stat(settings.paths.userDataRoot), { code: "ENOENT" });
    for (let attempt = 0; attempt < 2; attempt++) {
      const rejected = await call(`/v1/profiles/${id}/launch`, "POST", {}, 503);
      assert.equal(rejected.profile.status, "failed");
      await assertNativeFixtureRootAbsent(root);
      await assert.rejects(readdir(join(root, "runtime-configs")), { code: "ENOENT" });
      await assert.rejects(stat(settings.paths.userDataRoot), { code: "ENOENT" });
      assert.deepEqual(await readFile(executable), executableBytes);
      assert.equal(requests, 0);
      assert.deepEqual(await readFile(path), bytes);
      const logs = (await call(`/v1/profiles/${id}/launch-logs`)).launchLogs;
      assert.ok(logs.some(row => row.errorCode === "MP_RUNTIME_ARTIFACT_UNVERIFIED"));
      const audit = (await call(`/v1/profiles/${id}/audit-events`)).auditEvents;
      assert.ok(audit.some(row => row.errorCode === "MP_RUNTIME_ARTIFACT_UNVERIFIED"));
    }
    await restart();
    assert.ok((await call(`/v1/profiles/${id}/launch-logs`)).launchLogs.some(row => row.errorCode === "MP_RUNTIME_ARTIFACT_UNVERIFIED"));
    // Direct historical-file mutation is a migration fixture, not a user operation.
    await api.shutdown();
    const historical = JSON.parse(await readFile(path, "utf8"));
    assert.ok(Array.isArray(historical), "persistence uses a serialized record array");
    const rows = historical.map(row => row.data);
    delete rows.find(row => row.id === fp).schema.mobile;
    rows.find(row => row.id === `${fp}-copy`).schema.mobile = null;
    await writeFile(path, JSON.stringify(historical)); bytes = await readFile(path);
    api = await startLocalApi(root, { ipc: true });
    const restored = await list();
    assert.deepEqual(restored.find(row => row.id === fp).schema.mobile, { mode: "native" });
    assert.equal(restored.find(row => row.id === `${fp}-copy`).schema.mobile, null);
    assert.deepEqual(await readFile(path), bytes);
    await call(`/v1/fingerprints/${fp}-copy`, "PATCH", { fingerprint: { schema: { mobile: { mode: "native" } } } });
    await restart(); assert.deepEqual((await list()).find(row => row.id === `${fp}-copy`).schema.mobile, { mode: "native" });
    console.log(JSON.stringify({ validationType: "real product-path", entry: "authenticated Local API -> Core -> persistence / Profile -> required package contract refusal", migrationSetup: "fixture-only", browserRuntime: "incompatible non-executable fixture only", noNativeAndroidClaim: true, concurrentSparseUpdates: true, rejectedLaunchRetries: 2, formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally { await cleanupNativeApiFixture({ root, prefix, api, failure, before: [], after: [() => new Promise((done, reject) => { server.closeAllConnections(); server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()); })] }); }
});
