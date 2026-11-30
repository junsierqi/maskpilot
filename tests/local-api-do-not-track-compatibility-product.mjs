import { artifactPath } from "../scripts/artifacts/paths.mjs";
import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { access, mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { assertNativeProfileAbsent, assertProfileStopAcknowledged, cleanupNativeFixture } from "./helpers/native-fixture-cleanup.mjs";

test("an owned package without DNT override cannot access configured startup before a verified repair", { timeout: 120000 }, async () => {
  assert.ok(process.env.MASKPILOT_DNT_PREVIOUS_CHROMIUM_PATH, "An intact owned pre-DNT package is required; missing dependency is not a successful skip");
  const previous = resolve(process.env.MASKPILOT_DNT_PREVIOUS_CHROMIUM_PATH); await access(previous);
  const prefix = "maskpilot-dnt-compat-", root = await mkdtemp(join(tmpdir(), prefix)), id = "dnt-" + basename(root);
  const visits = [], evidence = []; let api, page, failure, uncertain = false, running = false;
  const server = createServer((request, response) => { visits.push({ header: request.headers.dnt ?? null, cookie: request.headers.cookie ?? "" }); response.end("<!doctype html><title>DNT compatibility</title>"); });
  async function call(path, method = "GET", body, expected = 200) {
    const response = await api.request(path, { method, body }); assert.equal(response.status, expected, JSON.stringify(response.body)); return response.body;
  }
  async function stop() {
    if (!running && !uncertain) return;
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id);
    running = false; uncertain = false;
  }
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done)); const origin = `http://127.0.0.1:${server.address().port}`;
    const listener = createPortServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done)); const port = listener.address().port; await new Promise(done => listener.close(done));
    api = await startLocalApi(root); const current = resolve(api.connection.productExecutablePath); assert.notEqual(current.toLowerCase(), previous.toLowerCase());
    await call("/v1/profiles", "POST", { profile: { id, name: "DNT package compatibility", fingerprintId: id + "-fp", browserStorageId: id + "-bs", runtimeSettingsId: id + "-rs", proxyId: id + "-proxy", startupUrl: origin + "/first",
      initialCookies: [{ name: "dnt_compat", value: "retained-pending", url: origin, httpOnly: true, expires: Math.floor(Date.now() / 1000) + 3600 }] } }, 201);
    await call(`/v1/fingerprints/${id}-fp`, "PATCH", { fingerprint: { schema: { privacy: { doNotTrack: "enabled" } } } });
    await call(`/v1/runtime-settings/${id}-rs`, "PATCH", { runtimeSettings: { mode: "headless", paths: { productExecutablePath: previous }, launchArgs: { allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${port}`] } } });
    uncertain = true;
    const failed = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} }); evidence.push({ phase: "before", status: failed.status, body: failed.body });
    await writeFile(join(root, "evidence.json"), JSON.stringify({ evidence, visits }, null, 2));
    assert.equal(failed.status, 503); assert.equal(failed.body.profile?.id, id); assert.equal(failed.body.profile?.status, "failed");
    await assertNativeProfileAbsent({ profileId: id, executablePath: previous, userDataRoot: join(root, "profiles") }); uncertain = false;
    assert.equal(visits.length, 0, "Unapplied DNT must fail before the first configured request");
    assert.equal((await call(`/v1/browser-storage/${id}-bs`)).browserStorage.initialization.status, "pending");
    const logs = (await call(`/v1/profiles/${id}/launch-logs`)).launchLogs;
    assert.ok(logs.some(row => row.errorCode === "MP_RUNTIME_DNT_MISMATCH" && /Do Not Track/.test(row.detail)), JSON.stringify(logs));
    await call(`/v1/runtime-settings/${id}-rs`, "PATCH", { runtimeSettings: { paths: { productExecutablePath: current } } });
    uncertain = true;
    const repaired = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
    running = repaired.status === 202 && repaired.body.profile?.id === id && repaired.body.profile.status === "running";
    assert.equal(running, true, JSON.stringify(repaired.body)); uncertain = false;
    page = await connectChromiumPage(port); assert.equal(await page.evaluate("navigator.doNotTrack"), "1");
    assert.equal(visits[0]?.header, "1"); assert.match(visits[0]?.cookie, /dnt_compat=retained-pending/u);
    assert.equal((await call(`/v1/browser-storage/${id}-bs`)).browserStorage.initialization.status, "applied");
    evidence.push({ phase: "repair", product: (await page.send("Browser.getVersion")).product, status: repaired.status, noStartupBeforeRepair: true });
    await stop();
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/Profile/Bridge/intact owned pre-DNT and current package", oldNativeMismatch: true,
      noConfiguredTrafficOrInitialCookieAcknowledgementBeforeRepair: true, sameProfileRecovery: true, firstHeaderAndCookie: true, formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix, failure, retainReason: uncertain ? "launch-outcome-unconfirmed" : undefined, operations: [
      async () => { await mkdir(resolve(artifactDirectory("tests"), "mp-078-do-not-track"), { recursive: true }); await writeFile(artifactPath("tests", `mp-078-do-not-track/compatibility-${process.pid}.json`), JSON.stringify({ evidence, visits }, null, 2)); },
      () => page?.close(), stop, () => api?.stop(),
      () => new Promise((done, reject) => { server.closeAllConnections(); server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()); })
    ] });
  }
});
