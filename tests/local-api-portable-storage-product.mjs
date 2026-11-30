import "../scripts/artifacts/environment.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { register } from "tsx/esm/api";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
register();
const { captureNativeProfile, capturePortableProfileStorage, restorePortableProfileStorage, discardNativeProfileTransfer, validatePortableStorageCompatibility, inspectPortableStorageCompatibility } = await import("../src/runtime-adapter/index.ts");
const { transformWindowsProtectedData, protectWindowsDirectory } = await import("../src/persistence/index.ts");
const { parsePortableBrowserStorage, preparePortableBrowserStorage } = await import("../src/browser-storage/index.ts");
const { createProfileStorageInspectionPlan, createProfileStorageTransferPlan, createPortableProfileStorageImportPlan } = await import("../src/browser-bridge/index.ts");
const { createFingerprint } = await import("../src/fingerprint-core/index.ts");
const { createProxyConfig, toProxyBridgeInput } = await import("../src/proxy-core/index.ts");
const { createRuntimeSettings, toRuntimeSettingsBridgeInput } = await import("../src/runtime-settings/index.ts");
const protection = { protect: value => transformWindowsProtectedData("protect", value, Buffer.alloc(0)), unprotect: value => transformWindowsProtectedData("unprotect", value, Buffer.alloc(0)), secureDirectory: protectWindowsDirectory };
const plan = (id, direction, transactionId) => {
  const configuration = { profileId: id, fingerprint: createFingerprint({ id: id + "-fp", name: id }), browserStorage: { id: id + "-bs" }, proxy: toProxyBridgeInput(createProxyConfig({ id: id + "-proxy", name: id + " proxy", type: "direct", host: "", port: 0 })), runtimeSettings: toRuntimeSettingsBridgeInput(createRuntimeSettings({ id: id + "-rs", profileId: id, paths: { userDataRoot: ".", downloadRoot: "." } })), requestedAt: new Date() };
  return direction === "import" ? createPortableProfileStorageImportPlan(configuration, transactionId) : createProfileStorageTransferPlan(configuration, "export");
};
const withInspection = request => ({ ...request, inspectionPlan: createProfileStorageInspectionPlan(request.plan, randomUUID()) });
function canonical(data) {
  return {
    cookies: data.cookies.map(cookie => ({ ...cookie, sameParty: cookie.sameParty ?? false,
      ...(cookie.partitionKey ? { partitionKey: { topLevelSite: cookie.partitionKey.topLevelSite, hasCrossSiteAncestor: cookie.partitionKey.hasCrossSiteAncestor } } : {}) })).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    localStorage: data.localStorage.map(area => ({ ...area, entries: [...area.entries].sort((a, b) => a[0].localeCompare(b[0])) })).sort((a, b) => a.storageKey.localeCompare(b.storageKey))
  };
}
async function freePort() { const server = createPortServer(); await new Promise(done => server.listen(0, "127.0.0.1", done)); const port = server.address().port; await new Promise(done => server.close(done)); return port; }

test("owned portable storage transfers all Cookie fields and every LocalStorage origin offline between selected kernels", { timeout: 300000 }, async () => {
  assert.equal(process.env.MASKPILOT_PORTABLE_STORAGE_ACCEPTANCE, "1", "Explicitly enable this owned Native acceptance");
  assert.ok(process.env.MASKPILOT_CHROMIUM_PATH); assert.ok(process.env.MASKPILOT_PORTABLE_TARGET_PATH);
  const prefix = "maskpilot-portable-storage-", sourceRoot = await mkdtemp(join(tmpdir(), prefix)), targetRoot = await mkdtemp(join(tmpdir(), prefix));
  const sourceId = "portable-source-" + randomUUID(), targetId = `portable-target-${randomUUID()}`, token = randomUUID();
  let sourceRequest, targetRequest;
  const report = { validationType: "real owned Native storage carrier/Adapter with real product API fixture setup; not complete Profile API or Desktop migration", crossMachineProven: false, phases: [] };
  let api, targetApi, page, failure, currentPhase = "setup", requests = 0; const servers = [], observedRequests = [];
  const nativeNames = ["", "x".repeat(300), "名", "\u00a0bound\u00a0"];
  const headerTokens = header => header.split(";").map((token, index) => Buffer.from(index ? token.replace(/^ /u, "") : token, "latin1").toString("base64")).sort();
  const unicodeKey = "unicode-\u4e2d\ud83d\ude80", unicodeValue = "\u0000\ud800value";
  const record = async (phase, result) => { report.phases.push({ phase, ...result }); await writeFile(join(targetRoot, "portable-storage-acceptance.json"), JSON.stringify(report, null, 2)); };
  const details = error => ({ name: error?.name, message: error?.message, code: error?.code, reason: error?.reason, stack: typeof error?.stack === "string" ? error.stack.split("\n").slice(0, 8) : [] });
  const phase = async operation => { currentPhase = operation; await record("entered", { operation }); };
  const call = async (path, method = "GET", body, expected = 200) => { const response = await api.request(path, { method, body, timeoutMs: 60000 }); assert.equal(response.status, expected, `${path}: ${response.body.error?.code}`); return response.body; };
  try {
    await protectWindowsDirectory(targetRoot);
    sourceRequest = { plan: plan(sourceId, "export"), executablePath: resolve(process.env.MASKPILOT_CHROMIUM_PATH), userDataRoot: join(sourceRoot, "profiles"), protection };
    targetRequest = { plan: plan(targetId, "import", token), executablePath: resolve(process.env.MASKPILOT_PORTABLE_TARGET_PATH), userDataRoot: join(targetRoot, "profiles"), protection };
    const origins = [];
    for (let i = 0; i < 3; i++) {
      const server = createServer((request, response) => { requests++; observedRequests.push({ originIndex: i, path: request.url, cookie: request.headers.cookie ?? "" }); response.writeHead(200, { "content-type": "text/html" }); response.end("<!doctype html><title>Owned portable origin</title>"); });
      servers.push(server); await new Promise(done => server.listen(0, "127.0.0.1", done)); origins.push(`http://${i === 2 ? "localhost" : "127.0.0.1"}:${server.address().port}`);
    }
    api = await startLocalApi(sourceRoot, { ipc: true });
    await call("/v1/profiles", "POST", { profile: { id: sourceId, name: sourceId, fingerprintId: `${sourceId}-fp`, proxyId: `${sourceId}-proxy`, browserStorageId: `${sourceId}-bs`, runtimeSettingsId: `${sourceId}-rs` } }, 201);
    const port = await freePort();
    await call(`/v1/runtime-settings/${sourceId}-rs`, "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] } } });
    await call(`/v1/profiles/${sourceId}/launch`, "POST", {}, 202); page = await connectChromiumPage(port);
    const major = Number((await page.send("Browser.getVersion")).product.split("/")[1].split(".")[0]);
    for (const [i, origin] of origins.entries()) { await navigateChromiumFixture(page, origin); assert.equal(await page.evaluate(`localStorage.setItem("plain",${JSON.stringify(`origin-${i}`)});localStorage.setItem(${JSON.stringify(unicodeKey)},${JSON.stringify(unicodeValue)});true`), true); }
    await page.send("Storage.setCookies", { cookies: [
      { name: "persistent", value: "fixture-persistent", url: origins[0] + "/", httpOnly: true, priority: "High", expires: Math.floor(Date.now() / 1000) + 86400 },
      { name: "session", value: "fixture-session", url: origins[1] + "/", httpOnly: true },
      { name: "partitioned", value: "fixture-partitioned", url: "https://partitioned.example/", secure: true, sameSite: "None", partitionKey: major === 122 ? "https://top.example" : { topLevelSite: "https://top.example", hasCrossSiteAncestor: false } },
      ...nativeNames.map((name, index) => ({ name, value: "fixture-native-name-" + index + (index === 2 ? "-中" : ""), url: origins[0] + "/", httpOnly: true }))
    ] });
    await navigateChromiumFixture(page, origins[0] + "/cookie-probe?phase=source");
    await navigateChromiumFixture(page, origins[2] + "/cookie-probe?phase=source");
    const sourceHeader = observedRequests.findLast(row => row.originIndex === 0 && row.path === "/cookie-probe?phase=source")?.cookie;
    assert.ok(typeof sourceHeader === "string" && sourceHeader.includes("persistent=") && sourceHeader.includes("fixture-native-name-0"));
    assert.ok(Buffer.from(sourceHeader, "latin1").includes(Buffer.from("名", "utf8")));
    assert.equal(observedRequests.findLast(row => row.originIndex === 2 && row.path === "/cookie-probe?phase=source")?.cookie, "", "A different hostname, not another port alone, establishes the Cookie-free origin");
    const archive = (await call("/v1/browser-storage/" + sourceId + "-bs/export-cookies", "POST", {})).result;
    assert.ok(nativeNames.every(name => archive.cookies.some(cookie => cookie.name === name)), "Native snapshot export must preserve every exact Cookie name");
    await phase("native-invalid-inputs");
    const frameId = (await page.send("Page.getFrameTree")).frameTree.frame.id;
    const { storageKey } = await page.send("Storage.getStorageKeyForFrame", { frameId });
    const nativeAreaBefore = (await page.send("Storage.getMaskPilotLocalStorage", { storageKey })).items;
    assert.equal(nativeAreaBefore.length, 2, "Actual populated Native area is the positive parser control");
    await assert.rejects(page.send("Storage.getMaskPilotLocalStorage", { storageKey: "null" }), /Invalid owned storage key/u);
    await assert.rejects(page.send("Storage.getMaskPilotLocalStorage", { storageKey: "x".repeat(8193) }), /Invalid owned storage key/u);
    await assert.rejects(page.send("Storage.setMaskPilotLocalStorageItem", { storageKey, key: "!!!!", value: "AQ==" }), /Invalid owned storage item/u);
    for (const key of ["Ag==", "AEE="]) await assert.rejects(page.send("Storage.setMaskPilotLocalStorageItem", { storageKey, key, value: "AQ==" }), /Invalid storage encoding/u);
    const nativeAreaAfter = (await page.send("Storage.getMaskPilotLocalStorage", { storageKey })).items;
    const ordered = items => [...items].sort((left, right) => left.key.localeCompare(right.key));
    assert.deepEqual(ordered(nativeAreaAfter), ordered(nativeAreaBefore), "Invalid Native commands must not mutate the positive populated area");
    await record("native-invalid-inputs", { specificNativeErrors: 5, populatedAreaUnchanged: true, timeoutAcceptedAsRejection: false });
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${sourceId}/stop`, { method: "POST", body: {} }), sourceId); page.close(); page = undefined;
    await phase("source-capture");
    const original = await captureNativeProfile(sourceRequest), beforeTraffic = requests;
    await phase("source-logical-capture");
    const portable = parsePortableBrowserStorage(await capturePortableProfileStorage(withInspection(sourceRequest), original));
    assert.equal(portable.cookies.length, 7); assert.equal(portable.localStorage.length, 3);
    assert.ok(portable.localStorage.every(area => area.entries.length === 2));
    assert.ok(portable.localStorage.every(area => area.entries.some(([key, value]) => key === unicodeKey && value === unicodeValue)));
    await record("source", { major, cookieCount: portable.cookies.length, originCount: portable.localStorage.length, cookieFreeOriginIncluded: true });
    await phase("target-compatibility");
    const compatibility = await inspectPortableStorageCompatibility(portable, targetRequest.executablePath);
    const targetMajor = Number(compatibility.engineProduct.split("/")[1].split(".")[0]);
    assert.equal(compatibility.unsupportedCookies.length, major === targetMajor ? 0 : 1);
    if (major !== targetMajor) assert.equal(compatibility.unsupportedCookies[0].reason, "partition-dimension");
    const prepared = preparePortableBrowserStorage({ portable }, compatibility.unsupportedCookies.map(issue => ({ ...issue, area: "cookies" })));
    if (major !== targetMajor) await assert.rejects(validatePortableStorageCompatibility(portable, targetRequest.executablePath));
    await validatePortableStorageCompatibility(prepared.portable, targetRequest.executablePath);
    await phase("target-logical-restore");
    await restorePortableProfileStorage(targetRequest, prepared.portable);
    await phase("target-native-readback");
    const reopenedNative = await captureNativeProfile({ ...targetRequest, plan: { ...targetRequest.plan, storageTransfer: { ...targetRequest.plan.storageTransfer, direction: "export" } } });
    await phase("target-logical-readback");
    const reopened = parsePortableBrowserStorage(await capturePortableProfileStorage(withInspection({ ...targetRequest, plan: plan(targetId, "export") }), reopenedNative));
    assert.deepEqual(canonical(reopened), canonical(prepared.portable));
    const transferOriginRequests = requests - beforeTraffic;
    assert.equal(transferOriginRequests, 0, "Storage transfer must not visit any origin");
    await phase("source-independence");
    const unchanged = await captureNativeProfile(sourceRequest);
    assert.deepEqual(unchanged.files.map(file => [file.path, file.sha256]), original.files.map(file => [file.path, file.sha256]));
    await phase("target-renderer-setup");
    targetApi = await startLocalApi(targetRoot, { ipc: true });
    const targetCall = async (path, method = "GET", body, expected = 200) => { const response = await targetApi.request(path, { method, body, timeoutMs: 60000 }); assert.equal(response.status, expected, path + ": " + (response.body.error?.message ?? "")); return response.body; };
    await targetCall("/v1/profiles", "POST", { profile: { id: targetId, name: targetId, fingerprintId: targetId + "-fp", browserStorageId: targetId + "-bs", proxyId: targetId + "-proxy", runtimeSettingsId: targetId + "-rs" } }, 201);
    for (const phase of ["renderer-mutate", "renderer-reopen"]) {
      const targetPort = await freePort();
      await targetCall("/v1/runtime-settings/" + targetId + "-rs", "PATCH", { runtimeSettings: { mode: "headless", paths: { productExecutablePath: targetRequest.executablePath }, launchArgs: { extraArgs: ["--remote-debugging-port=" + targetPort] } } });
      await targetCall("/v1/profiles/" + targetId + "/launch", "POST", {}, 202); page = await connectChromiumPage(targetPort);
      if (phase === "renderer-mutate") {
        await navigateChromiumFixture(page, origins[0] + "/cookie-probe?phase=target");
        await navigateChromiumFixture(page, origins[2] + "/cookie-probe?phase=target");
        const targetHeader = observedRequests.findLast(row => row.originIndex === 0 && row.path === "/cookie-probe?phase=target")?.cookie;
        assert.ok(typeof targetHeader === "string" && JSON.stringify(headerTokens(targetHeader)) === JSON.stringify(headerTokens(sourceHeader)), "Every source Cookie token byte must reach the target endpoint without assuming creation-order preservation");
        assert.equal(observedRequests.findLast(row => row.originIndex === 2 && row.path === "/cookie-probe?phase=target")?.cookie, "");
        await record("native-cookie-headers", { exactTokenBytesPreserved: true, nativeNamesPreserved: true, independentCookieFreeHostObserved: true });
      }
      for (const origin of origins) {
        await navigateChromiumFixture(page, origin);
        if (phase === "renderer-mutate") {
          assert.equal(await page.evaluate('localStorage.getItem("plain") !== null'), true);
          assert.equal(await page.evaluate('localStorage.setItem("plain","changed");localStorage.removeItem("plain");localStorage.removeItem(' + JSON.stringify(unicodeKey) + ');localStorage.length'), 0);
        } else assert.equal(await page.evaluate('localStorage.length'), 0, "Removed logical keys must not reappear after native renderer reopen");
      }
      assertProfileStopAcknowledged(await targetApi.request("/v1/profiles/" + targetId + "/stop", { method: "POST", body: {} }), targetId); page.close(); page = undefined;
      await record(phase, { everyOriginChecked: true, intentionalOriginTrafficAfterOfflineTransferCheck: true });
    }
    await record("accepted", { targetProduct: reopenedNative.engineProduct, sourceCookieCount: portable.cookies.length, appliedCookieCount: reopened.cookies.length, rejectedRecords: prepared.skippedCookies, logicalEqualityForCompatibleRecords: true, normalNativeShutdownAndStoredReopen: true, sourceNativeHashesUnchanged: true, originRequestsDuringTransfer: transferOriginRequests, intentionalRendererOriginRequestsAfterTransfer: requests - beforeTraffic - transferOriginRequests });
  } catch (error) { failure = error; }
  finally {
    const errors = [];
    if (failure) try { await record("failed", { operation: currentPhase, ...details(failure) }); } catch (error) { errors.push(error); }
    const outcomes = await Promise.allSettled([
      Promise.resolve().then(() => page?.close()),
      ...(api ? [cleanupNativeApiFixture({ api, root: sourceRoot, prefix, failure, retainReason: "portable-storage-carrier-evidence" })] : []),
      ...(targetApi ? [cleanupNativeApiFixture({ api: targetApi, root: targetRoot, prefix, failure, retainReason: "portable-storage-mutable-target-evidence" })] : targetRequest ? [discardNativeProfileTransfer(targetRequest)] : []),
      ...servers.map(server => new Promise((done, reject) => server.close(error => error ? reject(error) : done())))
    ]);
    for (const outcome of outcomes) if (outcome.status === "rejected") errors.push(outcome.reason);
    try { await record("cleanup", { confirmed: outcomes.every(outcome => outcome.status === "fulfilled"), originalFailure: failure ? details(failure) : undefined, cleanupErrors: errors.map(details) }); }
    catch (error) { errors.push(error); }
    if (failure) errors.unshift(failure);
    if (errors.length === 1) throw errors[0];
    if (errors.length) throw new AggregateError(errors, "Portable Native validation and cleanup failed; original data retained.");
  }
});
