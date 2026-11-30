import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { chmod, copyFile, mkdir, mkdtemp, open, readdir, readFile, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { readRuntimeSettings, startLocalApi } from "./helpers/local-api-process.mjs";
import { cleanupNativeFixture, assertNativeProfileAbsent, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";

// Deliberate native database faults are confined to independent task-owned fixtures.
const cases = ["malformed", "locked", "unwritable", "crypto", "unsupported-schema", "corrupt-file"].map(fault => ({ fault, upgrade: false }));
cases.push({ fault: "malformed", upgrade: false, deadlineCleanup: true });
if (process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR === "149" && process.env.MASKPILOT_PREVIOUS_CHROMIUM_PATH) {
  cases.push(...["malformed", "locked", "crypto"].map(fault => ({ fault, upgrade: true })));
}
for (const { fault, upgrade, deadlineCleanup = false } of cases) {
  test(`owned native Cookie ${upgrade ? "122-to-149 " : ""}${fault}${deadlineCleanup ? " with native cleanup deadline" : ""} fails before startup traffic, retains data and recovers after repair`, { timeout: 180000 }, async () => {
    const prefix = "maskpilot-cookie-health-", root = await mkdtemp(join(tmpdir(), prefix));
    const id = `cookie-health-${process.pid}-${fault}-${upgrade ? "upgrade" : "same"}${deadlineCleanup ? "-cleanup-deadline" : ""}`;
    const requests = [], server = createServer((request, response) => { requests.push(request.url); response.writeHead(200, { "content-type": "text/html" }); response.end('<!doctype html><link rel="icon" href="data:,"><title>Cookie health</title>'); });
    let api, locked, restoreAccess, failure, selectedExecutable, failedStart = false, running = false, uncertain = false, deadlineArmed = false;
    async function controllerReceipt(name) {
      const deadline = Date.now() + 20000;
      do {
        try { return JSON.parse(await readFile(join(root, name), "utf8")); }
        catch (error) { if (error.code !== "ENOENT") throw error; }
        if (name !== "native-stop-pause-completion.json") {
          try {
            const completion = JSON.parse(await readFile(join(root, "native-stop-pause-completion.json"), "utf8"));
            assert.notEqual(completion.setupError, true, "Controlled native cleanup setup failed at " + completion.phase + ": " + completion.code);
          } catch (error) { if (error.code !== "ENOENT") throw error; }
        }
        await new Promise(done => setTimeout(done, 25));
      } while (Date.now() < deadline);
      assert.fail("Controlled failed-start native cleanup receipt is unavailable.");
    }
    const call = async (path, method = "GET", body, status = 200) => {
      const result = await api.request(path, { method, body }); assert.equal(result.status, status, JSON.stringify(result.body)); return result.body;
    };
    async function stop() {
      assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id);
      running = uncertain = false;
    }
    async function launch() {
      uncertain = true;
      const result = await call(`/v1/profiles/${id}/launch`, "POST", {}, 202);
      assert.equal(result.profile.status, "running"); running = true; uncertain = false;
    }
    try {
      await new Promise(done => server.listen(0, "127.0.0.1", done));
      const priorOptions = process.env.NODE_OPTIONS, priorPauseRoot = process.env.MASKPILOT_STOP_PAUSE_ROOT;
      try {
        if (deadlineCleanup) {
          process.env.NODE_OPTIONS = [priorOptions,
            "--import " + new URL("./helpers/native-network-stop-pause-preload.mjs", import.meta.url).href,
            "--import " + new URL("./helpers/native-exit-observer-preload.mjs", import.meta.url).href].filter(Boolean).join(" ");
          process.env.MASKPILOT_STOP_PAUSE_ROOT = root;
        }
        api = await startLocalApi(root);
      } finally {
        if (priorOptions === undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS = priorOptions;
        if (priorPauseRoot === undefined) delete process.env.MASKPILOT_STOP_PAUSE_ROOT; else process.env.MASKPILOT_STOP_PAUSE_ROOT = priorPauseRoot;
      }
      await createFixtureProfile(api, id);
      const currentExecutable = (await readRuntimeSettings(api.request, `${id}-rs`)).paths.productExecutablePath;
      assert.ok(currentExecutable); selectedExecutable = currentExecutable;
      await call(`/v1/runtime-settings/${id}-rs`, "PATCH", { runtimeSettings: { mode: "headless", ...(upgrade ? { paths: { productExecutablePath: resolve(process.env.MASKPILOT_PREVIOUS_CHROMIUM_PATH) } } : {}) } });
      await launch();
      const empty = await call(`/v1/browser-storage/${id}-bs/export-cookies`, "POST", {});
      assert.deepEqual(empty.result.cookies, []);
      await call(`/v1/browser-storage/${id}-bs/import-cookies`, "POST", { cookies: [{ name: "health", value: "controlled-private-value", url: "https://cookie-health.example.test/", httpOnly: true, expires: Math.floor(Date.now() / 1000) + 86400 }] }, 202);
      await stop();
      const directory = await nativeDirectory(root, id);
      const dbPath = join(directory, "Default", "Network", "Cookies"), original = await readFile(dbPath);
      if (fault === "corrupt-file") await writeFile(dbPath, Buffer.from("controlled-invalid-sqlite-database"));
      else {
        const db = new DatabaseSync(dbPath);
        try {
          if (fault === "malformed") db.exec("ALTER TABLE cookies RENAME COLUMN name TO malformed_name");
          if (fault === "crypto") db.exec("UPDATE cookies SET value='', encrypted_value=X'763130696E76616C69642D636970686572' ");
          if (fault === "unsupported-schema") db.exec("UPDATE meta SET value=1 WHERE key IN ('version','last_compatible_version')");
          if (fault === "locked") { db.exec("BEGIN EXCLUSIVE"); locked = db; }
        } finally { if (locked !== db) db.close(); }
      }
      if (fault === "unwritable") {
        const mode = (await stat(dbPath)).mode & 0o777;
        restoreAccess = async () => { await chmod(dbPath, mode); restoreAccess = undefined; };
        await chmod(dbPath, 0o444);
        await assert.rejects(async () => { const file = await open(dbPath, "r+"); await file.close(); }, error => ["EPERM", "EACCES"].includes(error.code), "controlled native Cookie file must actually reject writes");
      }
      const faulted = fault === "locked" ? undefined : await readFile(dbPath);
      let expectedCipher;
      if (upgrade && fault === "crypto") {
        expectedCipher = withDatabase(dbPath, database => Buffer.from(database.prepare("SELECT encrypted_value FROM cookies").get().encrypted_value));
      }
      if (upgrade) await call(`/v1/runtime-settings/${id}-rs`, "PATCH", { runtimeSettings: { paths: { productExecutablePath: currentExecutable } } });
      const target = `http://127.0.0.1:${server.address().port}/must-wait-for-storage`;
      await call(`/v1/profiles/${id}`, "PATCH", { profile: { startupUrl: target } });
      if (deadlineCleanup) {
        await writeFile(join(root, "native-stop-pause.json"), JSON.stringify({ active: true, profileId: id, executablePath: currentExecutable, holdMs: 11500 }), { flag: "wx" });
        deadlineArmed = true;
      }
      uncertain = true;
      const launchStarted = Date.now();
      const rejected = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
      const failedLaunchMs = Date.now() - launchStarted;
      assert.equal(rejected.status, 503, JSON.stringify(rejected.body)); failedStart = true;
      assert.equal((await call("/v1/profiles")).profiles.find(profile => profile.id === id).status, "failed");
      // Failed-start cleanup must acknowledge native release before modifying its files.
      const inspections = await assertNativeProfileAbsent({ profileId: id, executablePath: currentExecutable, userDataRoot: join(root, "profiles") });
      console.log(JSON.stringify({ cookieFailedStartNativeInspections: inspections })); running = uncertain = false;
      if (deadlineCleanup) {
        const dispatch = await controllerReceipt("native-stop-pause-activation.json"), control = await controllerReceipt("native-stop-pause-completion.json");
        assert.equal(dispatch.actualMethod, "Browser.close"); assert.equal(dispatch.forwarded, true);
        assert.equal(control.forwarded, true); assert.equal(control.completion.code, 0); assert.equal(control.completion.invalid, false);
        const released = control.completion.events.at(-1);
        assert.ok(released.suspended > 0); assert.equal(released.resumed, 0); assert.equal(released.alreadyExited, released.suspended); assert.equal(released.error, null);
        const exits = await Promise.all((await readdir(root)).filter(name => name.startsWith("native-exit-observation-") && name.endsWith(".json")).map(name => readFile(join(root, name), "utf8").then(JSON.parse)));
        const nativeExit = exits.find(value => value.pid === dispatch.activation.mainPid);
        assert.ok(nativeExit); assert.equal(nativeExit.code, 0); assert.equal(nativeExit.signal, null);
        const endpoint = nativeExit.stderr.match(/DevTools listening on (ws:\/\/[^\s]+\/devtools\/browser\/[^\s]+)/u)?.[1];
        assert.ok(endpoint);
        const capability = new URL(endpoint).pathname;
        assert.ok(nativeExit.stderr.includes("MASKPILOT_NATIVE_SHUTDOWN:" + capability));
        assert.ok(nativeExit.stderr.includes("MASKPILOT_NATIVE_SHUTDOWN_RESULT:" + capability + ":incomplete"));
        assert.ok(failedLaunchMs > 10000);
        console.log(JSON.stringify({ validationType: "real product-path with exact owned Network Service pause", failedStartCleanupDeadline: true,
          mainPid: nativeExit.pid, nativeExitCode: nativeExit.code, authenticatedFinalIncomplete: true, failedLaunchMs,
          activation: dispatch.activation, release: released, noProductTimerOrKillOverride: true }));
      }
      const stoppedExport = await api.request(`/v1/browser-storage/${id}-bs/export-cookies`, { method: "POST", body: {} });
      assert.equal(stoppedExport.status, 503); assert.equal(stoppedExport.body.error.details.outcome, "not-started");
      if (locked) { locked.exec("ROLLBACK"); locked.close(); locked = undefined; }
      await restoreAccess?.();
      assert.deepEqual(requests, []);
      if (expectedCipher) {
        withDatabase(dbPath, database => {
          assert.equal(Number(database.prepare("SELECT COUNT(*) AS count FROM cookies").get().count), 1);
          assert.ok(Buffer.from(database.prepare("SELECT encrypted_value FROM cookies").get().encrypted_value).equals(expectedCipher), "failed crypto migration preserves the native row cipher");
        });
      } else if (faulted) assert.deepEqual(await readFile(dbPath), faulted, "failed initialization must preserve the faulted native database");
      const logs = await call(`/v1/profiles/${id}/launch-logs`);
      assert.ok(JSON.stringify(logs).includes("MP_RUNTIME_COOKIE_STORE_UNAVAILABLE"));
      assert.ok(!JSON.stringify(logs).includes("controlled-private-value"));
      await writeFile(dbPath, original);
      await launch();
      assert.deepEqual(requests, ["/must-wait-for-storage"]);
      const exported = await call(`/v1/browser-storage/${id}-bs/export-cookies`, "POST", {});
      assert.equal(exported.result.cookies.find(cookie => cookie.name === "health")?.value, "controlled-private-value");
      await stop();
      console.log(JSON.stringify({ validationType: "real product-path", entry: "Profile launch -> owned native Cookie readiness -> startup navigation -> normal Stop -> repair/relaunch", fault, upgradeFrom122: upgrade, deadlineCleanup, unavailableLaunch: 503, noTrafficBeforeReadiness: true, nativeDatabasePreserved: true, repairRecoveredCookie: true, formalDesktopProven: false }));
    } catch (error) { failure = error; throw error; }
    finally {
      await cleanupNativeFixture({ root, prefix, failure, retainReason: uncertain ? "launch-outcome-unconfirmed" : undefined, operations: [
        async () => { if (deadlineArmed) await controllerReceipt("native-stop-pause-completion.json"); },
        () => restoreAccess?.(),
        () => { if (locked) { locked.exec("ROLLBACK"); locked.close(); locked = undefined; } },
        async () => { if (uncertain && failedStart) await assertNativeProfileAbsent({ profileId: id, executablePath: selectedExecutable, userDataRoot: join(root, "profiles") }); else if (running || uncertain) await stop(); }, () => api?.stop(),
        () => new Promise((done, reject) => { server.closeAllConnections(); server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()); })
      ] });
    }
  });
}


async function nativeDirectory(root, profileId) {
  const base = join(root, "profiles", ".maskpilot-native-v1");
  for (const entry of await readdir(base, { withFileTypes: true })) if (entry.isDirectory()) {
    const directory = join(base, entry.name), owner = JSON.parse(await readFile(join(directory, ".maskpilot-owner.json"), "utf8"));
    if (owner.profileId === profileId) return directory;
  }
  throw new Error("Task-owned native Profile directory was not allocated.");
}

test("native Cookie startup failure retains pending initialization and repair applies it before the first request", { timeout: 180000 }, async () => {
  const prefix = "maskpilot-cookie-pending-health-", root = await mkdtemp(join(tmpdir(), prefix));
  const seedId = `cookie-pending-seed-${process.pid}`, pendingId = `cookie-pending-${process.pid}`;
  const received = [], server = createServer((request, response) => {
    received.push({ path: request.url, cookie: request.headers.cookie ?? "" });
    response.writeHead(200, { "content-type": "text/html" }); response.end('<!doctype html><link rel="icon" href="data:,"><title>Pending Cookie health</title>');
  });
  let api, failure, executable; const active = new Set(), failedStarts = new Set();
  const call = async (path, method = "GET", body, status = 200) => {
    const result = await api.request(path, { method, body }); assert.equal(result.status, status, JSON.stringify(result.body)); return result.body;
  };
  const stop = async id => { assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id); active.delete(id); };
  const launch = async id => { active.add(id); const result = await call(`/v1/profiles/${id}/launch`, "POST", {}, 202); assert.equal(result.profile.status, "running"); };
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done)); api = await startLocalApi(root); await createFixtureProfile(api, seedId);
    executable = (await readRuntimeSettings(api.request, `${seedId}-rs`)).paths.productExecutablePath; assert.ok(executable);
    await call(`/v1/runtime-settings/${seedId}-rs`, "PATCH", { runtimeSettings: { mode: "headless" } });
    await launch(seedId); await stop(seedId);
    const origin = `http://127.0.0.1:${server.address().port}`;
    await call("/v1/profiles", "POST", { profile: { ...profileSeed(pendingId), startupUrl: `${origin}/pending`, initialCookies: [{ name: "staged", value: "prepared", url: origin, httpOnly: true }] } }, 201);
    await call(`/v1/runtime-settings/${pendingId}-rs`, "PATCH", { runtimeSettings: { mode: "headless", paths: { productExecutablePath: process.execPath } } });
    // Incompatible packages must be rejected before allocating a native Profile directory.
    await call(`/v1/profiles/${pendingId}/launch`, "POST", {}, 503);
    assert.ok(JSON.stringify(await call(`/v1/profiles/${pendingId}/launch-logs`)).includes("MP_RUNTIME_ARTIFACT_UNVERIFIED"));
    assert.equal((await call(`/v1/browser-storage/${pendingId}-bs`)).browserStorage.initialization.status, "pending");
    const seed = await nativeDirectory(root, seedId);
    await assert.rejects(nativeDirectory(root, pendingId), /not allocated/);
    const { register } = await import("tsx/esm/api"); register();
    const { resolveRuntimeProfileDirectory } = await import("../src/runtime-adapter/profile-directory.ts");
    // Fixture-only database fault allocation; this is not a successful Profile launch.
    const { path: target } = await resolveRuntimeProfileDirectory({ profileId: pendingId, userDataRoot: join(root, "profiles") });
    await mkdir(join(target, "Default", "Network"), { recursive: true });
    await copyFile(join(seed, "Local State"), join(target, "Local State"));
    const databasePath = join(target, "Default", "Network", "Cookies"), original = await readFile(join(seed, "Default", "Network", "Cookies"));
    await writeFile(databasePath, original);
    withDatabase(databasePath, database => database.exec("ALTER TABLE cookies RENAME COLUMN name TO malformed_name"));
    await call(`/v1/runtime-settings/${pendingId}-rs`, "PATCH", { runtimeSettings: { paths: { productExecutablePath: executable } } });
    active.add(pendingId); await call(`/v1/profiles/${pendingId}/launch`, "POST", {}, 503); failedStarts.add(pendingId);
    const inspections = await assertNativeProfileAbsent({ profileId: pendingId, executablePath: executable, userDataRoot: join(root, "profiles") });
    console.log(JSON.stringify({ pendingCookieFailedStartNativeInspections: inspections })); active.delete(pendingId); failedStarts.delete(pendingId);
    const descriptor = (await call(`/v1/browser-storage/${pendingId}-bs`)).browserStorage;
    assert.equal(descriptor.initialization.status, "pending"); assert.equal(descriptor.initialization.cookieCount, 1);
    assert.deepEqual(received, []);
    await writeFile(databasePath, original); await launch(pendingId);
    assert.deepEqual(received, [{ path: "/pending", cookie: "staged=prepared" }]);
    assert.equal((await call(`/v1/browser-storage/${pendingId}-bs`)).browserStorage.initialization.status, "applied");
    await stop(pendingId);
    await launch(seedId); assert.deepEqual((await call(`/v1/browser-storage/${seedId}-bs/export-cookies`, "POST", {})).result.cookies, []); await stop(seedId);
    console.log(JSON.stringify({ validationType: "real product-path with controlled task-owned native database fault", entry: "Profile initial Cookies -> incompatible package rejection -> native storage failure -> repair -> first request -> normal Stop", pendingRetainedAcrossBothFailures: true, nativeFailureNoTraffic: true, initializationAppliedBeforeTraffic: true, independentProfileEmpty: true, formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally { await cleanupNativeFixture({ root, prefix, failure, operations: [...active].map(id => () => failedStarts.has(id) ? assertNativeProfileAbsent({ profileId: id, executablePath: executable, userDataRoot: join(root, "profiles") }) : stop(id)).concat([() => api?.stop(), () => new Promise((done, reject) => { server.closeAllConnections(); server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()); })]) }); }
});

function withDatabase(path, operation) {
  const database = new DatabaseSync(path);
  try { return operation(database); } finally { database.close(); }
}

function profileSeed(id) { return { id, name: id, fingerprintId: `${id}-fp`, browserStorageId: `${id}-bs`, proxyId: `${id}-proxy`, runtimeSettingsId: `${id}-rs` }; }
async function createFixtureProfile(api, id) {
  const response = await api.request("/v1/profiles", { method: "POST", body: { profile: profileSeed(id) } });
  assert.equal(response.status, 201, JSON.stringify(response.body));
}
