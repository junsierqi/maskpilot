import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, readFile, writeFile, lstat, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { register } from "tsx/esm/api";
register();
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged, assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";

async function availablePort() {
  const server = createPortServer();
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const port = server.address().port; await new Promise(done => server.close(done)); return port;
}

test("actual unavailable IndexedDB reports an operation error and closes normally without resetting other browser data", { timeout: 120000 }, async () => {
  assert.equal(process.platform, "win32");
  assert.ok(process.env.MASKPILOT_CHROMIUM_PATH);
  const prefix = "maskpilot-storage-failure-", root = await mkdtemp(join(tmpdir(), prefix));
  const marker = Buffer.from("MaskPilot disposable unavailable backend control");
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
    response.end("<!doctype html><title>Storage failure acceptance</title>");
  });
  let api, page, failure;
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    const origin = `http://127.0.0.1:${server.address().port}`, port = await availablePort();
    api = await startLocalApi(root, { ipc: true });
    const call = async (route, method = "GET", body, status = 200) => {
      const result = await api.request(route, { method, body }); assert.equal(result.status, status, JSON.stringify(result.body)); return result.body;
    };
    await call("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { mode: "headless", launchArgs: {
      allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${port}`]
    } } });
    const launch = async () => {
      await call("/v1/profiles/profile-1/launch", "POST", {}, 202);
      page = await connectChromiumPage(port); await navigateChromiumFixture(page, origin);
    };
    const stop = async () => {
      page.close(); page = undefined;
      assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }), "profile-1");
      await assertNativeFixtureRootAbsent(root);
    };
    const retained = async () => {
      assert.equal(await page.evaluate("localStorage.getItem('retained')"), "before-fault");
      assert.match(await page.evaluate("document.cookie"), /(?:^|; )retained=before-fault(?:;|$)/u);
    };
    await launch();
    await page.evaluate("localStorage.setItem('retained','before-fault');document.cookie='retained=before-fault; Max-Age=86400; Path=/';true");
    await stop();
    const { inspectRuntimeProfileDirectory } = await import("../src/runtime-adapter/profile-directory.ts");
    const directory = await inspectRuntimeProfileDirectory({ profileId: "profile-1", userDataRoot: join(root, "profiles") });
    const collision = join(directory, "Default", "IndexedDB");
    await writeFile(collision, marker, { flag: "wx" });
    assert.ok((await lstat(collision)).isFile());
    await launch(); await retained();
    const operation = await page.evaluate(`new Promise(resolve=>{
      const request=indexedDB.open('unavailable-backend',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('values');
      request.onerror=()=>resolve({ok:false,name:request.error.name});
      request.onsuccess=()=>{request.result.close();resolve({ok:true});};
    })`);
    assert.deepEqual(operation, { ok: false, name: "UnknownError" }, "Unavailable persistent backend cannot report a successful open.");
    await stop();
    assert.deepEqual(await readFile(collision), marker);
    const collisionInfo = await lstat(collision); assert.equal(collisionInfo.nlink, 1); assert.equal(collisionInfo.isFile(), true);
    await unlink(collision);
    await launch(); await retained();
    const recovered = await page.evaluate(`new Promise((resolve,reject)=>{
      const request=indexedDB.open('unavailable-backend',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('values');
      request.onerror=()=>reject(Error(request.error.name));
      request.onsuccess=()=>{const db=request.result,tx=db.transaction('values','readwrite');tx.objectStore('values').put('recovered','state');
        tx.oncomplete=()=>{db.close();resolve(true);};tx.onerror=()=>reject(Error('write failed'));};
    })`);
    assert.equal(recovered, true); await stop();
    await api.shutdown();
    console.log(JSON.stringify({ validationType: "real product-path with explicit disposable filesystem fault", entry: "Local API/Profile -> owned native IndexedDB -> operation error -> normal Stop -> explicit fixture repair -> reopen",
      unavailableOperation: operation, nativeAssertionCrashObserved: false, otherCommittedDataRetained: true, recoveredWrite: true,
      forcedTerminationUsedForAcceptedStop: false, automaticDiskRepairOrFormalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally { await cleanupNativeApiFixture({ root, prefix, api, failure, before: [() => page?.close()], after: [() => new Promise(done => { server.closeAllConnections(); server.close(done); })] }); }
});
