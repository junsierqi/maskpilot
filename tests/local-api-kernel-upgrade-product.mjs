import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { access, mkdtemp, cp, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";

async function availablePort() {
  const server = createPortServer();
  await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); });
  const port = server.address().port;
  await new Promise((done, reject) => server.close(error => error ? reject(error) : done()));
  return port;
}

// Write and read the same native structured-clone value in both kernels.
async function writeNativeState(value) {
  localStorage.setItem("upgrade-state", value);
  const db = await new Promise((done, reject) => {
    const request = indexedDB.open("upgrade-state", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("state");
    request.onsuccess = () => done(request.result); request.onerror = () => reject(request.error);
  });
  try {
    await new Promise((done, reject) => {
      const tx = db.transaction("state", "readwrite");
      tx.oncomplete = done; tx.onabort = tx.onerror = () => reject(tx.error);
      tx.objectStore("state").put({ value, nested: { enabled: true }, bytes: new Uint8Array([0, 149, 255]) }, "record");
    });
  } finally { db.close(); }
  return true;
}

async function readNativeState() {
  const db = await new Promise((done, reject) => {
    const request = indexedDB.open("upgrade-state");
    request.onupgradeneeded = () => { request.transaction.abort(); reject(new Error("Existing IndexedDB is absent")); };
    request.onsuccess = () => done(request.result); request.onerror = () => reject(request.error);
  });
  try {
    const value = await new Promise((done, reject) => {
      const tx = db.transaction("state", "readonly"), read = tx.objectStore("state").get("record");
      tx.oncomplete = () => done(read.result); tx.onabort = tx.onerror = () => reject(tx.error);
    });
    return { local: localStorage.getItem("upgrade-state"), indexed: { ...value, bytes: Array.from(value.bytes) },
      requestCookie: window.requestCookie, documentCookie: document.cookie, platform: navigator.platform };
  } finally { db.close(); }
}

test("owned kernel upgrade preserves native storage and rejects the unsafe reverse transition before startup", { timeout: 180000 }, async () => {
  assert.ok(process.env.MASKPILOT_PREVIOUS_CHROMIUM_PATH, "Explicit owned 122 executable is required for upward migration acceptance");
  const previous = resolve(process.env.MASKPILOT_PREVIOUS_CHROMIUM_PATH); await access(previous);
  const prefix = "maskpilot-kernel-upgrade-", root = await mkdtemp(join(tmpdir(), prefix));
  let reverseStartupRequests=0;
  const server = createServer((request, response) => {
    if(request.url==="/reverse-startup")reverseStartupRequests++;
    response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
    response.end(`<!doctype html><title>Native kernel upgrade</title><script>window.requestCookie=${JSON.stringify(request.headers.cookie ?? "")}</script>`);
  });
  let api, failure, target, origin;
  const running = new Set(), uncertain = new Set(), pages = new Map(), configs = new Map(), initialReferences = new Map();
  const ids = ["profile-1", "control122"];
  const call = async (path, method = "GET", body, status = 200) => {
    const result = await api.request(path, { method, body }); assert.equal(result.status, status, JSON.stringify(result.body)); return result.body;
  };
  const profileFor = async id => { const profile = (await call("/v1/profiles")).profiles.find(profile => profile.id === id); assert.ok(profile, id); return profile; };
  const settings = async id => { const setting = (await call("/v1/runtime-settings")).items.find(setting => setting.id === configs.get(id).settings); assert.ok(setting, id); return setting; };
  const patch = (id, value) => call(`/v1/runtime-settings/${configs.get(id).settings}`, "PATCH", { runtimeSettings: value });
  async function launch(id, major) {
    uncertain.add(id);
    const result = await call(`/v1/profiles/${id}/launch`, "POST", {}, 202);
    assert.equal(result.profile.status, "running"); running.add(id); uncertain.delete(id);
    const page = await connectChromiumPage(configs.get(id).port); pages.set(id, page);
    const product = (await page.send("Browser.getVersion")).product;
    assert.equal(Number(/(?:Chrome|Chromium)\/(\d+)\./u.exec(product)?.[1]), major);
    console.log(JSON.stringify({ kernelUpgradeStage: "launch", id, product }));
    return page;
  }
  async function stop(id) {
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id);
    running.delete(id); uncertain.delete(id); pages.get(id)?.close(); pages.delete(id);
  }
  async function write(id, value) {
    const config = configs.get(id), page = pages.get(id);
    await navigateChromiumFixture(page, origin + "/state");
    assert.equal(await page.evaluate(`(${writeNativeState.toString()})(${JSON.stringify(value)})`), true);
    await call(`/v1/browser-storage/${config.storage}/import-cookies`, "POST", { cookies: [
      { name: "upgrade-state", value, url: origin + "/", path: "/", httpOnly: true, expires: Math.floor(Date.now() / 1000) + 86400 }
    ] }, 202);
  }
  async function check(id, value) {
    const config = configs.get(id), page = pages.get(id);
    await navigateChromiumFixture(page, origin + "/state");
    assert.deepEqual(await page.evaluate(`(${readNativeState.toString()})()`), {
      local: value, indexed: { value, nested: { enabled: true }, bytes: [0, 149, 255] },
      requestCookie: `upgrade-state=${value}`, documentCookie: "", platform: config.platform
    });
    const exported = await call(`/v1/browser-storage/${config.storage}/export-cookies`, "POST", {});
    const cookie = exported.result.cookies.find(cookie => cookie.name === "upgrade-state");
    assert.equal(cookie?.value, value); assert.equal(cookie.httpOnly, true); assert.ok(cookie.expires > Date.now() / 1000);
    assert.deepEqual((await profileFor(id)).references, initialReferences.get(id));
    assert.equal((await settings(id)).paths.userDataRoot, config.userDataRoot);
  }
  try {
    await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); });
    origin = `http://127.0.0.1:${server.address().port}`;
    api = await startLocalApi(root); target = resolve(api.connection.productExecutablePath); await access(target); assert.notEqual(target.toLowerCase(), previous.toLowerCase());
    await call("/v1/profiles", "POST", { profile: { id: "control122", name: "Independent 122 control", fingerprintId: "control-fp", browserStorageId: "control-bs", proxyId: "proxy-1", runtimeSettingsId: "control-rs" } }, 201);
    for (const [index, id] of ids.entries()) {
      const profile = await profileFor(id), refs = profile.references;
      initialReferences.set(id, refs);
      const config = { settings: refs.runtimeSettingsId, storage: refs.browserStorageId, port: await availablePort(), platform: index ? "Independent control" : "Upgrade \u5e73\u53f0 \u{1f680}" };
      configs.set(id, config);
      await patch(id, { mode: "headless", paths: { productExecutablePath: previous }, launchArgs: { extraArgs: [`--remote-debugging-port=${config.port}`] } });
      config.userDataRoot = (await settings(id)).paths.userDataRoot;
      await call(`/v1/fingerprints/${refs.fingerprintId}`, "PATCH", { fingerprint: { schema: { hardware: { platform: config.platform }, locale: { timezone: "UTC" } } } });
      await launch(id, 122); await write(id, index ? "control-v1" : "main-v1"); await check(id, index ? "control-v1" : "main-v1");
    }
    await patch("profile-1", { paths: { productExecutablePath: target } });
    assert.match((await pages.get("profile-1").send("Browser.getVersion")).product, /(?:Chrome|Chromium)\/122\./u);
    await check("profile-1", "main-v1");
    await stop("profile-1"); await launch("profile-1", 149);
    await check("profile-1", "main-v1"); await check("control122", "control-v1");
    await write("profile-1", "main-v2"); await check("profile-1", "main-v2");
    for (const id of ids) await stop(id);
    await api.stop(); api = undefined; api = await startLocalApi(root);
    assert.equal(resolve((await settings("profile-1")).paths.productExecutablePath), target);
    assert.equal(resolve((await settings("control122")).paths.productExecutablePath), previous);
    await launch("profile-1", 149); await launch("control122", 122);
    await check("profile-1", "main-v2"); await check("control122", "control-v1");
    const unchanged = await settings("profile-1");
    for (const invalid of [null, 42, "invalid\u0000path"]) {
      await call(`/v1/runtime-settings/${configs.get("profile-1").settings}`, "PATCH", { runtimeSettings: { paths: { productExecutablePath: invalid } } }, 400);
      assert.deepEqual(await settings("profile-1"), unchanged);
    }
    const denied = await api.request(`/v1/runtime-settings/${configs.get("profile-1").settings}`, { method: "PATCH", token: null, body: { runtimeSettings: { paths: { productExecutablePath: previous } } } });
    assert.equal(denied.status, 401); assert.deepEqual(await settings("profile-1"), unchanged);
    await patch("profile-1", { paths: { productExecutablePath: " " } });
    assert.equal((await settings("profile-1")).paths.productExecutablePath, undefined);
    assert.match((await pages.get("profile-1").send("Browser.getVersion")).product, /(?:Chrome|Chromium)\/149\./u);
    await check("profile-1", "main-v2");
    await patch("profile-1", { paths: { productExecutablePath: target } });
    await stop("profile-1"); await patch("profile-1", { paths: { productExecutablePath: join(root, "missing-kernel", "chrome.exe") } });
    uncertain.add("profile-1"); await call("/v1/profiles/profile-1/launch", "POST", {}, 503);
    assert.equal((await profileFor("profile-1")).status, "failed");
    const inspections = JSON.parse(execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import {createChromiumProcessRuntimeAdapter} from "./tests/helpers/native-runtime-adapter.mjs";
      const adapter=createChromiumProcessRuntimeAdapter({});const results=[],deadline=Date.now()+20000;
      do {
        const observation=await adapter.inspectProfile({profileId:'profile-1',executablePath:process.env.MASKPILOT_UPGRADE_EXECUTABLE,userDataRoot:process.env.MASKPILOT_UPGRADE_DATA_ROOT});results.push(observation);
        if(observation.state==='absent'||['ambiguous-binding','directory-unavailable','unsupported-platform'].includes(observation.reason))break;
        await new Promise(done=>setTimeout(done,100));
      }while(Date.now()<deadline);
      console.log(JSON.stringify(results));
    `], { encoding: "utf8", windowsHide: true, timeout: 30000, env: { ...process.env, MASKPILOT_UPGRADE_EXECUTABLE: target, MASKPILOT_UPGRADE_DATA_ROOT: configs.get("profile-1").userDataRoot } }));
    console.log(JSON.stringify({ kernelUpgradeNativeInspections: inspections }));
    assert.equal(inspections.at(-1)?.state, "absent", JSON.stringify(inspections)); uncertain.delete("profile-1");
    await check("control122", "control-v1");
    await patch("profile-1", { paths: { productExecutablePath: target } }); await launch("profile-1", 149); await check("profile-1", "main-v2");
    for (const id of ids) await stop(id);
    const beforeRoot=join(root,"reverse-before"),sourceRoot=resolve(configs.get("profile-1").userDataRoot);
    const {relative,isAbsolute,sep}=await import("node:path");const child=relative(sourceRoot,resolve(beforeRoot));assert.ok(isAbsolute(child)||child===".."||child.startsWith(".."+sep),"Backup must be outside the native data source");
    await cp(sourceRoot,beforeRoot,{recursive:true,errorOnExist:true,force:false});
    await call("/v1/profiles/profile-1","PATCH",{profile:{startupUrl:origin+"/reverse-startup"}});
    await patch("profile-1",{paths:{productExecutablePath:previous}});
    uncertain.add("profile-1");
    const reverse=await api.request("/v1/profiles/profile-1/launch",{method:"POST",body:{}});
    const record={reverseStatus:reverse.status,reverseProfile:reverse.body.profile,reverseError:reverse.body.error,beforeRoot,reverseStartupRequests};
    console.log(JSON.stringify({kernelReverseAssessment:record}));
    await writeFile(join(root,"reverse-observations.json"),JSON.stringify(record,null,2));
    if(reverse.body.profile?.status==="running")running.add("profile-1");
    if(reverse.body.profile?.status==="running")await stop("profile-1");
    else {
      const {assertNativeProfileAbsent}=await import("./helpers/native-fixture-cleanup.mjs");
      record.nativeAbsence=await assertNativeProfileAbsent({profileId:"profile-1",executablePath:previous,userDataRoot:sourceRoot});
      assert.equal(record.nativeAbsence.at(-1).state,"absent");uncertain.delete("profile-1");
    }
    await patch("profile-1",{paths:{productExecutablePath:target}});
    await launch("profile-1",149);await check("profile-1","main-v2");await stop("profile-1");
    await launch("control122",122);await check("control122","control-v1");await stop("control122");
    record.recovery149=true;record.control122=true;
    await writeFile(join(root,"reverse-observations.json"),JSON.stringify(record,null,2));
    assert.equal(reverse.status,503,"Reverse transition must explicitly reject unsupported future native data");
    assert.equal(record.reverseStartupRequests,0,"Rejected reverse transition must not contact configured startup");

    console.log(JSON.stringify({ validationType: "real product-path", entry: "authenticated Settings API -> same Profile Core -> Browser Bridge -> owned 122 then 149", acceptanceIds: ["KU-A1", "KU-A2", "KU-A3", "KU-A4", "KU-A6"], nativeStorage: ["persistent HttpOnly Cookie and HTTP header", "localStorage", "IndexedDB structured clone"], sameProfileAndReferences: true, immutableLivePathSave: true, concurrent122Isolation: true, apiRestart: true, invalidAndUnauthenticatedAtomic: true, missingKernelFailsWithoutFallback: inspections, recoveryPreservesData: true, reverseUnsupportedBeforeStartupAnd149Recovery: record, arbitraryHistoricalDataOrDownConversionProven: false, formalDesktopKernelSwitchProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix, failure, retainReason: uncertain.size ? "launch-outcome-unconfirmed" : undefined, operations: [
      ...[...new Set([...running, ...uncertain])].map(id => () => stop(id)),
      ...[...pages.values()].map(page => () => page.close()), () => api?.stop(),
      () => new Promise((done, reject) => { server.closeAllConnections(); server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()); })
    ] });
  }
});
