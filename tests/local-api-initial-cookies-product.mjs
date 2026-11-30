import { artifactPath } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeFixture, assertProfileStopAcknowledged, assertNativeProfileAbsent, assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";

test("initial Cookies persist before launch apply only to their owner and do not replay after acknowledgement", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-initial-product-"));
  const received = [];
  const echo = createServer((request, response) => {
    received.push({ path: request.url, cookie: request.headers.cookie ?? "" });
    response.writeHead(200, { "content-type": "text/html" });
    response.end("<!doctype html><title>Initial Cookie acceptance</title>");
  });
  let api, failure;
  const primary = "initial-a-" + basename(root), independent = "initial-b-" + basename(root), observations = [];
  const pages = [];
  const running = new Set();
  const seed = id => ({ id, name: id, fingerprintId: `${id}-fp`, browserStorageId: `${id}-bs`, proxyId: `${id}-proxy`, runtimeSettingsId: `${id}-rs` });
  const secret = "initial-cookie-product-private";
  const descriptor = id => api.request(`/v1/browser-storage/${id}-bs`);
  const operation = (id, action, body = {}) => api.request(`/v1/browser-storage/${id}-bs/${action}`, { method: "POST", body });
  const absence = id => assertNativeProfileAbsent({ profileId: id, executablePath: api.connection.productExecutablePath, userDataRoot: join(root, "profiles") });
  async function launchOwned(id, expectedStatus = 202) {
    const row = { phase: "launch-pending", profileId: id, expectedStatus }; observations.push(row);
    await writeFile(join(root, "observations.json"), JSON.stringify(observations, null, 2));
    running.add(id);
    const response = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
    row.reply = { status: response.status, profileId: response.body.profile?.id, state: response.body.profile?.status };
    await writeFile(join(root, "observations.json"), JSON.stringify(observations, null, 2));
    assert.equal(response.status, expectedStatus, JSON.stringify(response.body));
    if (expectedStatus === 202) { assert.equal(response.body.profile?.id, id); assert.equal(response.body.profile?.status, "running"); }
    else { row.absence = await assertNativeFixtureRootAbsent(root); running.delete(id); }
    return response;
  }
  async function stopOwned(id) {
    const response = await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} });
    assertProfileStopAcknowledged(response, id);
    const nativeAbsence = await absence(id);
    running.delete(id); observations.push({ phase: "stop", profileId: id, state: response.body.profile.status, absence: nativeAbsence });
  }

  try {
    await new Promise(resolve => echo.listen(0, "127.0.0.1", resolve));
    api = await startLocalApi(root);
    const ownerCounts = async () => {
      const counts = {};
      for (const [path, key] of [["/v1/profiles", "profiles"], ["/v1/fingerprints", "fingerprints"], ["/v1/proxies", "proxies"], ["/v1/runtime-settings", "runtimeSettings"], ["/v1/browser-storage", "browserStorage"]]) {
        const response = await api.request(path); assert.equal(response.status, 200); assert.ok(Array.isArray(response.body[key])); counts[key] = response.body[key].length;
      }
      return counts;
    };
    const beforeOwners = await ownerCounts();
    const before = await api.request("/v1/profiles");
    const beforeProxies = await api.request("/v1/proxies");
    assert.equal((await api.request("/v1/profiles", { method: "POST", token: null, body: { profile: { ...seed("denied"), initialCookies: [] } } })).status, 401);
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: { ...seed("invalid"), initialCookies: [{ name: "bad name", value: secret, domain: "127.0.0.1" }], quickProxy: { name: "Must not persist", url: "http://127.0.0.1:1" } } } })).status, 400);
    assert.deepEqual((await api.request("/v1/profiles")).body, before.body);
    assert.deepEqual((await api.request("/v1/proxies")).body, beforeProxies.body);
    for (const unsupported of [{ partitionKeyOpaque: true }, { futureSecurityPolicy: true }]) {
      const response = await api.request("/v1/profiles", { method: "POST", body: { profile: { ...seed("unsupported-policy"), initialCookies: [
        { name: "must-not-stage", value: secret, url: "https://review.invalid/", secure: true },
        { name: "unsupported", value: secret, url: "https://review.invalid/", secure: true, ...unsupported }
      ] } } });
      assert.equal(response.status, 400); assert.deepEqual(await ownerCounts(), beforeOwners);
      observations.push({ phase: "unknown-initial-cookie-policy", status: response.status, ownersUnchanged: true });
    }
    for (const id of [primary, independent]) {
      const initialCookies = id === primary ? [{ name: "initial", value: secret, url: `http://127.0.0.1:${echo.address().port}`, httpOnly: true, expires: Math.floor(Date.now() / 1000) + 86400 }] : undefined;
      const created = await api.request("/v1/profiles", { method: "POST", body: { profile: { ...seed(id), ...(initialCookies ? { initialCookies } : {}) } } });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      assert.ok(!JSON.stringify(created.body).includes(secret));
    }
    assert.deepEqual((await descriptor(primary)).body.browserStorage.initialization, { status: "pending", cookieCount: 1 });
    const pendingBeforeInvalidUpdate = (await descriptor(primary)).body;
    const updateResponse = await api.request(`/v1/profiles/${primary}`, { method: "PATCH", body: { profile: { name: "Must not save", initialCookies: [{ name: "unsupported", value: secret, url: "https://review.invalid/", secure: true, partitionKeyOpaque: true }] } } });
    assert.equal(updateResponse.status, 400);
    assert.deepEqual((await descriptor(primary)).body, pendingBeforeInvalidUpdate);
    assert.equal((await api.request("/v1/profiles")).body.profiles.find(row => row.id === primary).name, primary);
    observations.push({ phase: "unknown-initial-cookie-update", status: updateResponse.status, pendingStateAndNameUnchanged: true });
    assert.ok(!JSON.stringify((await descriptor(primary)).body).includes(secret));
    assert.ok(!JSON.stringify((await api.request("/v1/browser-storage")).body).includes(secret));
    await api.stop(); api = await startLocalApi(root);
    assert.deepEqual((await descriptor(primary)).body.browserStorage.initialization, { status: "pending", cookieCount: 1 });
    const settings = (await api.request("/v1/runtime-settings")).body.runtimeSettings.find(row => row.id === `${primary}-rs`);
    const executable = settings.paths.productExecutablePath;
    assert.ok(executable, "product dependency must be configured rather than skipped");
    assert.equal((await api.request(`/v1/runtime-settings/${primary}-rs`, { method: "PATCH", body: { runtimeSettings: { paths: { productExecutablePath: join(root, "missing.exe") } } } })).status, 200);
    assert.equal((await launchOwned(primary, 503)).status, 503);
    assert.equal((await descriptor(primary)).body.browserStorage.initialization.status, "pending");
    assert.equal((await api.request(`/v1/runtime-settings/${primary}-rs`, { method: "PATCH", body: { runtimeSettings: { paths: { productExecutablePath: executable } } } })).status, 200);
    const diagnosticFile = join(root, "persistence", "diagnosticReports.json");
    const existingDiagnosticData = await readFile(diagnosticFile).catch(error => { if (error.code !== "ENOENT") throw error; });
    await writeFile(diagnosticFile, "{controlled-invalid-data");
    assert.equal((await launchOwned(primary, 503)).status, 503);
    assert.equal((await descriptor(primary)).body.browserStorage.initialization.status, "pending", "diagnostic persistence failure must not acknowledge initial Cookies");
    if (existingDiagnosticData) await writeFile(diagnosticFile, existingDiagnosticData);
    else await rm(diagnosticFile);
    for (const id of [independent, primary]) {
      const listener = createPortServer();
      await new Promise(resolve => listener.listen(0, "127.0.0.1", resolve));
      const port = listener.address().port;
      await new Promise(resolve => listener.close(resolve));
      assert.equal((await api.request(`/v1/runtime-settings/${id}-rs`, { method: "PATCH", body: { runtimeSettings: { mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] } } } })).status, 200);
      const launch = await launchOwned(id);
      assert.equal(launch.status, 202, JSON.stringify(launch.body));
      const page = await connectChromiumPage(port);pages.push(page);
      await page.send("Page.navigate", { url: `http://127.0.0.1:${echo.address().port}/${id}` });
      const deadline = Date.now() + 5000;
      while (!received.some(row => row.path === `/${id}`) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 25));
      assert.equal(received.find(row => row.path === `/${id}`)?.cookie, id === primary ? `initial=${secret}` : "");
      assert.equal(await page.evaluate("document.cookie"), "", "initial HTTP-only value stays hidden from page JavaScript");
    }
    assert.deepEqual((await descriptor(primary)).body.browserStorage.initialization, { status: "applied", cookieCount: 1 });
    assert.ok(!JSON.stringify((await descriptor(primary)).body).includes(secret));
    assert.equal((await api.request(`/v1/profiles/${primary}`, { method: "PATCH", body: { profile: { initialCookies: [] } } })).status, 400);
    assert.equal((await operation(primary, "clear", { areas: ["cookies"] })).status, 202);
    for (const id of [...running]) await stopOwned(id);
    running.clear(); pages.forEach(page => page.close());pages.length = 0;
    await api.stop(); api = await startLocalApi(root);
    assert.equal((await descriptor(primary)).body.browserStorage.initialization.status, "applied");
    const relaunch = await launchOwned(primary);
    assert.equal(relaunch.status, 202, JSON.stringify(relaunch.body));
    assert.deepEqual((await operation(primary, "export-cookies")).body.result.cookies, [], "cleared applied initialization must not replay after actual service/browser restart");
    console.log(JSON.stringify({ validationType: "real product-path", pendingSurvivesApiRestart: true, invalidInputWritesNoProfileOrProxy: true, unavailableLaunchRetainsPending: true, failedDiagnosticWriteRetainsPending: true, cookieHeaderObserved: true, httpOnlyHidden: true, profileIsolation: true, appliedStateSurvivesRestart: true, clearedCookieDoesNotReplay: true, publicValuesRedacted: true }));
  } catch(error){failure=error;throw error;}finally {
    await cleanupNativeFixture({root,prefix:"maskpilot-initial-product-",failure,operations:[
      ...pages.map(page=>()=>page.close()),
      ...[...running].map(id=>()=>stopOwned(id)),
      ()=>writeFile(artifactPath("tests", `mp-078-initial-cookie-observations-${process.pid}.json`),JSON.stringify(observations,null,2)),
      ()=>api?.stop(),()=>new Promise(resolve=>echo.close(resolve))
    ]});
  }
});
