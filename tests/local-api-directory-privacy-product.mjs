import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, open, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { register } from "tsx/esm/api";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeApiFixture, assertNativeFixtureRootAbsent, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import { directorySecurityFixture, nativeDirectoryHashes } from "./helpers/native-directory-security.mjs";
import { writeSiteState, readSiteState } from "./helpers/native-storage-state.mjs";
register();
const { inspectRuntimeProfileDirectory } = await import("../src/runtime-adapter/profile-directory.ts");

test("first private maintenance preserves populated native storage and refuses busy migration before admission", { timeout: 180000 }, async () => {
  assert.equal(process.platform, "win32");
  const prefix = "maskpilot-directory-privacy-", root = await mkdtemp(join(tmpdir(), prefix));
  let api, page, held, failure; const evidence = [];
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://fixture.invalid");
    response.writeHead(200, { "content-type": url.pathname === "/sw.js" ? "text/javascript" : "text/html", "cache-control": "no-store",
      ...(url.pathname === "/seed" ? { "set-cookie": "http-owner=existing-owner; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly" } : {}) });
    if (url.pathname === "/sw.js") response.end(`const owner=${JSON.stringify(url.searchParams.get("owner"))}; self.addEventListener('install',e=>e.waitUntil(self.skipWaiting())); self.addEventListener('activate',e=>e.waitUntil(self.clients.claim())); self.addEventListener('message',e=>{if(e.data==='read-owner')e.ports[0].postMessage(owner);});`);
    else response.end(`<!doctype html><title>Existing private storage</title><link rel="icon" href="data:,"><script>window.requestCookie=${JSON.stringify(request.headers.cookie ?? "")}</script>`);
  });
  const call = async (path, method = "GET", body, expected = 200) => {
    const response = await api.request(path, { method, body }); assert.equal(response.status, expected, JSON.stringify(response.body)); return response.body;
  };
  async function stop() {
    page?.close(); page = undefined;
    assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }), "profile-1");
    await assertNativeFixtureRootAbsent(root);
  }
  function retained(state, session) {
    assert.equal(state.local, "existing-owner"); assert.equal(state.session, session);
    assert.deepEqual(state.indexed, { owner: "existing-owner", bytes: [0, 127, 255] });
    assert.equal(state.cached, "existing-owner"); assert.equal(state.worker, "existing-owner");
    assert.match(state.documentCookie, /script-owner=existing-owner/u); assert.ok(!state.documentCookie.includes("http-owner="));
    assert.match(state.requestCookie, /http-owner=existing-owner/u); assert.match(state.requestCookie, /script-owner=existing-owner/u);
  }
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const listener = createPortServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
    const port = listener.address().port; await new Promise(done => listener.close(done));
    api = await startLocalApi(root, { ipc: true });
    await call("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] } } });
    await call("/v1/profiles/profile-1/launch", "POST", {}, 202); page = await connectChromiumPage(port);
    await navigateChromiumFixture(page, origin + "/seed");
    assert.equal(await page.evaluate(`(${writeSiteState.toString()})('existing-owner')`), true);
    await navigateChromiumFixture(page, origin + "/state"); retained(await page.evaluate(`(${readSiteState.toString()})()`), "existing-owner");
    await stop(); await api.shutdown(); api = undefined;
    const native = await inspectRuntimeProfileDirectory({ profileId: "profile-1", userDataRoot: join(root, "profiles") });
    const cookie = join(native, "Default", "Network", "Cookies"), original = await nativeDirectoryHashes(native);
    // Fixture-only legacy permission state, applied only after confirmed normal shutdown.
    await directorySecurityFixture(root, [root, cookie], "broaden");
    const [beforeCookie] = await directorySecurityFixture(root, [cookie]);
    assert.equal(beforeCookie.protected, true); assert.ok(beforeCookie.rules.some(rule => rule.sid === "S-1-5-11"));
    held = await open(cookie, "r"); let admitted = false;
    try { api = await startLocalApi(root, { ipc: true }); admitted = true; }
    catch (error) { assert.match(error.message, /exited before readiness|ownership is unavailable|timed out/iu); }
    finally { await held.close(); held = undefined; if (admitted) { await api.shutdown(); api = undefined; } }
    assert.equal(admitted, false, "Busy existing native files must prevent first maintenance/readiness.");
    assert.deepEqual((await directorySecurityFixture(root, [cookie]))[0], beforeCookie, "Failed maintenance must not change descendant ACLs.");
    assert.deepEqual(await nativeDirectoryHashes(native), original);
    api = await startLocalApi(root, { ipc: true });
    assert.deepEqual(await nativeDirectoryHashes(native), original, "Maintenance changes only permission/cache metadata, never native business bytes.");
    const [privateCookie] = await directorySecurityFixture(root, [cookie]);
    assert.equal(privateCookie.protected, false); assert.ok(privateCookie.rules.every(rule => rule.inherited));
    const principals = new Set([privateCookie.user, "S-1-5-18", "S-1-5-32-544"]);
    assert.equal(privateCookie.rules.length, principals.size);
    for (const rule of privateCookie.rules) { assert.equal(principals.delete(rule.sid), true); assert.equal(rule.rights, 0x1f01ff); }
    await call("/v1/profiles/profile-1/launch", "POST", {}, 202); page = await connectChromiumPage(port);
    await navigateChromiumFixture(page, origin + "/state"); retained(await page.evaluate(`(${readSiteState.toString()})()`), null);
    await stop();
    // A prior-format cache cannot bypass repair, including after a failed busy attempt.
    const marker = join(native, ".maskpilot-private-directory-v1"), value = await readFile(marker, "utf8");
    assert.ok(value.startsWith("maskpilot.private-directory/v2:"));
    await writeFile(marker, value.replace("maskpilot.private-directory/v2:", "maskpilot.private-directory/v1:"));
    held = await open(cookie, "r");
    try { await call("/v1/profiles/profile-1/launch", "POST", {}, 503); }
    finally { await held.close(); held = undefined; }
    await assertNativeFixtureRootAbsent(root); assert.equal((await readFile(marker)).length, 0);
    await call("/v1/profiles/profile-1/launch", "POST", {}, 202); page = await connectChromiumPage(port);
    await navigateChromiumFixture(page, origin + "/state"); retained(await page.evaluate(`(${readSiteState.toString()})()`), null);
    await stop(); await api.shutdown();
    evidence.push({ validationType: "real product-path with scoped permission/cache/busy-file interventions", major: process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR,
      preserved: ["native Cookie bytes before restart", "persistent HTTP-only/script Cookies", "localStorage", "IndexedDB", "Cache Storage", "service worker"],
      busyStartupRefusedBeforeAdmission: true, busyLaunchRefusedBeforeNativeExecution: true, descendantAclUnchangedOnBusy: true,
      populatedNativeBytesUnchangedByMaintenance: true, priorCacheCannotSkipRepair: true, serviceExitCode: api.child.exitCode, formalDesktopProven: false });
    assert.equal(api.child.exitCode, 0); console.log(JSON.stringify(evidence[0]));
  } catch (error) { failure = error; throw error; }
  finally {
    let evidenceError;
    try {
      await writeFile(join(artifactDirectory("tests", "directory-privacy"), `directory-private-native-${process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR}-${Date.now()}.json`), JSON.stringify(evidence, null, 2));
    } catch (error) { evidenceError = error; }
    await cleanupNativeApiFixture({ root, prefix, api, failure: failure ?? evidenceError, before: [() => held?.close(), () => page?.close()],
      after: [() => { server.closeAllConnections(); return new Promise((done, reject) => server.close(error => error ? reject(error) : done())); }] });
    if (evidenceError) throw failure ? new AggregateError([failure, evidenceError], "Native validation and evidence publication failed.") : evidenceError;
  }
});
