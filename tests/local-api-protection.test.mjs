import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, readFile, writeFile, readdir, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

test("actual Local API protects secrets, migrates before readiness and refuses unavailable or tampered data", { skip: process.platform !== "win32", timeout: 60000 }, async () => {
  const parent = await realpath(tmpdir()), root = await mkdtemp(join(parent, "maskpilot-api-protection-"));
  const password = "SYNTHETIC_ONLY_api_password", cookie = "SYNTHETIC_ONLY_api_cookie";
  const persistence = join(root, "persistence"), files = ["proxies.json", "browserStorage.json"].map(name => join(persistence, name));
  const storage = "/v1/browser-storage/browser-storage-1", proxy = "/v1/proxies/protected-proxy";
  let api;
  const assertProtected = async () => {
    for (const name of await readdir(persistence)) {
      const raw = await readFile(join(persistence, name), "utf8");
      assert.equal(raw.includes(password) || raw.includes(cookie), false, name);
    }
    for (const file of files) assert.ok(JSON.parse(await readFile(file, "utf8")).some(record => record.protectedData?.scheme === "windows-dpapi-current-user"));
  };
  const normalShutdown = async () => {
    const exited = new Promise(resolve => api.child.once("exit", (code, signal) => resolve({ code, signal })));
    await api.shutdown(); assert.deepEqual(await exited, { code: 0, signal: null }); api = undefined;
  };
  try {
    api = await startLocalApi(root, { ipc: true });
    const created = await api.request("/v1/proxies", { method: "POST", body: { proxy: { id: "protected-proxy", type: "http", host: "127.0.0.1", port: 3128, credentials: { username: "synthetic", password } } } });
    assert.equal(created.status, 201); assert.equal(JSON.stringify(created.body).includes(password), false);
    const saved = await api.request(storage + "/snapshots", { method: "POST", body: { snapshot: { id: "protected-cookies", name: "Protected", cookies: [{ name: "session", value: cookie, domain: "example.test", path: "/", httpOnly: true }] } } });
    assert.equal(saved.status, 200);
    const concurrently = await Promise.all(Array.from({ length: 4 }, (_, index) => api.request(proxy, { method: "PATCH", body: { proxy: { name: "Protected " + index } } })));
    assert.ok(concurrently.every(response => response.status === 200 && response.body.proxy.hasPassword));
    for (const path of ["/v1/profiles", "/v1/proxies", "/v1/browser-storage"]) {
      const response = await api.request(path); assert.equal(response.status, 200);
      assert.equal(JSON.stringify(response.body).includes(password) || JSON.stringify(response.body).includes(cookie), false);
    }
    assert.equal((await api.request(storage, { token: "invalid-token" })).status, 401);
    await assertProtected(); await normalShutdown();

    // Synthetic historical-data setup uses authorized persistence reads, not ciphertext editing.
    await promisify(execFile)(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import {createFileStorePersistenceRepository} from './src/persistence/index.ts';
      import {writeFile} from 'node:fs/promises';import {join} from 'node:path';
      for(const dataset of ['proxies','browserStorage']) {
        const repository=createFileStorePersistenceRepository(dataset,process.env.MASKPILOT_PROTECTION_FIXTURE_ROOT);
        await writeFile(join(process.env.MASKPILOT_PROTECTION_FIXTURE_ROOT,dataset+'.json'),JSON.stringify((await repository.list()).records));
      }
    `], { env: { ...process.env, MASKPILOT_PROTECTION_FIXTURE_ROOT: persistence }, windowsHide: true, timeout: 15000 });
    const historical = await Promise.all(files.map(file => readFile(file)));
    const missingSystemRoot = join(root, "missing-system-dependency");
    const unavailableEnvironment = Object.fromEntries(Object.entries(process.env).filter(([key]) => key.toLowerCase() !== "systemroot"));
    Object.assign(unavailableEnvironment, { MASKPILOT_APP_DATA: root, MASKPILOT_LOCAL_API_PORT: "0", SystemRoot: process.env.SystemRoot,
      MASKPILOT_TEST_EXPECTED_SYSTEMROOT: missingSystemRoot });
    await assert.rejects(promisify(execFile)(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import assert from 'node:assert/strict';
      import {windowsPersistenceHostFiles} from './src/persistence/index.ts';
      windowsPersistenceHostFiles();
      // Load the source toolchain before failing the product's native dependency.
      assert.notEqual(process.env.SystemRoot,process.env.MASKPILOT_TEST_EXPECTED_SYSTEMROOT);
      process.env.SystemRoot=process.env.MASKPILOT_TEST_EXPECTED_SYSTEMROOT;
      assert.equal(process.env.SystemRoot,process.env.MASKPILOT_TEST_EXPECTED_SYSTEMROOT);
      console.log('MASKPILOT_DEPENDENCY_FAULT_ACTIVE');
      await import('./scripts/local-api/start-local-api.ts');
    `], {
      env: unavailableEnvironment, windowsHide: true, encoding: "utf8", timeout: 15000
    }), error => {
      assert.equal(error.stdout.includes("MASKPILOT_DEPENDENCY_FAULT_ACTIVE"), true);
      assert.equal(error.stdout.includes("MASKPILOT_LOCAL_API "), false);
      assert.equal(error.stderr.includes(password) || error.stderr.includes(cookie), false); return true;
    });
    assert.deepEqual(await Promise.all(files.map(file => readFile(file))), historical);
    api = await startLocalApi(root, { ipc: true }); await assertProtected();
    const restoredProxy = await api.request("/v1/proxies"); assert.equal(restoredProxy.status, 200); assert.equal(restoredProxy.body.proxies.find(row => row.id === "protected-proxy").hasPassword, true);
    const restored = await api.request(storage); assert.equal(restored.status, 200);
    assert.equal(restored.body.browserStorage.snapshots.find(row => row.id === "protected-cookies").cookies[0].value, cookie, "Authorized Cookie editor reads remain available.");
    const protectedBytes = await readFile(files[0]);
    const tampered = JSON.parse(protectedBytes.toString("utf8"));
    tampered.find(row => row.protectedData).protectedData.ciphertext = Buffer.alloc(48, 7).toString("base64");
    const corruptBytes = JSON.stringify(tampered); await writeFile(files[0], corruptBytes);
    const unavailable = await api.request("/v1/proxies"); assert.equal(unavailable.status, 503);
    assert.equal(JSON.stringify(unavailable.body).includes(password), false); assert.equal(await readFile(files[0], "utf8"), corruptBytes);
    await writeFile(files[0], protectedBytes);
    await normalShutdown();
    await writeFile(files[0], corruptBytes);
    await assert.rejects(startLocalApi(root), /Protected persistence/u);
    assert.equal(await readFile(files[0], "utf8"), corruptBytes); await writeFile(files[0], protectedBytes);
    api = await startLocalApi(root, { ipc: true }); assert.equal((await api.request("/v1/proxies")).status, 200); await normalShutdown();
    console.log(JSON.stringify({ validationType: "real product-path", entry: "actual Local API HTTP, startup maintenance and private IPC", proxyCreate: 201, snapshotSave: 200, concurrentUpdates: 4, publicListsRedacted: true, unauthorizedRead: 401, diskProtected: true, migrationBeforeReady: true, failedDependencyPreservesBytes: true, authorizedCookieEditorRestored: true, normalExit: 0, formalDesktopOrNativeCookieUseProven: false }));
  } finally {
    await api?.stop(); const actual = await realpath(root); assert.equal(dirname(actual), parent); assert.ok(basename(actual).startsWith("maskpilot-api-protection-"));
    await rm(actual, { recursive: true, force: true });
  }
});
