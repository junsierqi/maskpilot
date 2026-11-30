import "../scripts/artifacts/environment.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:https";
import { createServer as portServer } from "node:net";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { register } from "tsx/esm/api";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
register();
const { openTransferBytes, sealTransferBytes } = await import("../src/persistence/index.ts");

async function freePort() { const server = portServer(); await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); }); const port = server.address().port; await new Promise(done => server.close(done)); return port; }
async function until(predicate) { const end = Date.now() + 10000; while (!await predicate()) { if (Date.now() > end) throw Error("Controlled frame observation unavailable"); await new Promise(done => setTimeout(done, 30)); } }

test("logical Profile API migration preserves supported state and reports incompatible Cookie scope before publication", { timeout: 360000 }, async () => {
  assert.equal(process.env.MASKPILOT_LOGICAL_PROFILE_TRANSFER_ACCEPTANCE, "1");
  assert.ok(process.env.MASKPILOT_CHROMIUM_PATH); assert.ok(process.env.MASKPILOT_PORTABLE_TARGET_PATH);
  const prefix = "maskpilot-logical-profile-", sourceRoot = await mkdtemp(join(tmpdir(), prefix)), targetRoot = await mkdtemp(join(tmpdir(), prefix));
  const report = { validationType: "real product-path Local API; lower Native Cookie setup; controlled HTTPS endpoints", formalDesktopProven: false, publicPrivacyProven: false, crossMachineProven: false, phases: [] };
  const nativeNames = ["", "x".repeat(300), "名", "\u00a0bound\u00a0"];
  const pages = new Set(), sockets = new Set(), requests = [], evidenceErrors = []; let source, target, failure, port;
  const record = async (phase, data) => { report.phases.push({ phase, ...data }); await writeFile(join(targetRoot, "logical-profile-acceptance.json"), JSON.stringify(report, null, 2)); };
  const server = createServer({ key: await readFile("tests/fixtures/proxy-tls/trusted-key.pem"), cert: await readFile("tests/fixtures/proxy-tls/trusted-cert.pem") }, (request, response) => {
    const url = new URL(request.url, "https://fixture.invalid"); requests.push({ path: url.pathname, phase: url.searchParams.get("phase"), cookie: request.headers.cookie ?? "" });
    response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
    const seed = url.searchParams.get("seed") === "1", phase = url.searchParams.get("phase");
    if (url.pathname === "/frame") response.end('<!doctype html><script>' + (seed ? 'localStorage.setItem("frame-value","fixture-frame");' : '') + 'parent.postMessage({kind:"frame",value:localStorage.getItem("frame-value")},"*");</script>');
    else response.end('<!doctype html><script>window.fixtureFrame=undefined;addEventListener("message",e=>{if(e.data?.kind==="frame")window.fixtureFrame=e.data.value});' + (seed ? 'localStorage.setItem("top-value","fixture-top");' : '') + '</script><iframe src="https://127.0.0.1:' + port + '/frame?phase=' + encodeURIComponent(phase) + '&seed=' + (seed ? '1' : '0') + '"></iframe>');
  });
  server.on("connection", socket => { sockets.add(socket); socket.on("error", () => {}); socket.on("close", () => sockets.delete(socket)); }); server.on("tlsClientError", () => {});
  const call = async (api, path, method = "GET", body, expected = 200) => { const result = await api.request(path, { method, body, timeoutMs: 90000 }); await record("api", { path, method, status: result.status, expected, reason: result.body.error?.details?.reason }); assert.equal(result.status, expected, path + ": " + (result.body.error?.message ?? "")); return result.body; };
  async function launch(api, id, settingsId) { const debugPort = await freePort(); await call(api, "/v1/runtime-settings/" + settingsId, "PATCH", { runtimeSettings: { mode: "headless", certificateErrorPolicy: "ignore", launchArgs: { extraArgs: ["--remote-debugging-port=" + debugPort] } } }); await call(api, "/v1/profiles/" + id + "/launch", "POST", {}, 202); const page = await connectChromiumPage(debugPort); pages.add(page); return page; }
  async function stop(api, id, page) { const outcome = await api.request("/v1/profiles/" + id + "/stop", { method: "POST", body: {} }); assertProfileStopAcknowledged(outcome, id); page.close(); pages.delete(page); }
  async function observe(page, phase, partitionExpected, seed = false) {
    for (const kind of ["same", "cross"]) {
      const tag = phase + "-" + kind, host = kind === "same" ? "127.0.0.1" : "localhost";
      await navigateChromiumFixture(page, "https://" + host + ":" + port + "/top?phase=" + tag + "&seed=" + (seed ? "1" : "0"));
      await until(async () => await page.evaluate('typeof window.fixtureFrame !== "undefined"'));
      const observed = await page.evaluate('({top:localStorage.getItem("top-value"),frame:window.fixtureFrame})');
      assert.deepEqual(observed, { top: "fixture-top", frame: "fixture-frame" });
      const frame = requests.findLast(row => row.path === "/frame" && row.phase === tag); assert.ok(frame);
      assert.equal(frame.cookie.includes("partition-" + kind + "="), partitionExpected, "Actual matching partition header " + kind);
      assert.equal(frame.cookie.includes("partition-" + (kind === "same" ? "cross" : "same") + "="), false, "Foreign top-site partition must stay absent");
      if (kind === "same") {
        assert.ok(frame.cookie.includes("ordinary="), "Ordinary session Cookie reaches its same-site endpoint");
        assert.ok(nativeNames.every((_name, index) => frame.cookie.includes("fixture-native-name-" + index)), "Every Native name shape must actually reach the endpoint");
        assert.ok(Buffer.from(frame.cookie, "latin1").includes(Buffer.from("名", "utf8")));
        assert.ok(Buffer.from(frame.cookie, "latin1").includes(Buffer.from("\u00a0bound\u00a0", "utf8")));
      }
    }
    await record("headers-and-storage", { phase, sameSiteAndCrossSiteObserved: true, partitionExpected, localStorageValuesPreserved: true });
  }
  try {
    await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); }); port = server.address().port;
    source = await startLocalApi(sourceRoot, { ipc: true }); target = await startLocalApi(targetRoot, { ipc: true });
    for (const [api, id] of [[source, "logical-source"], [target, "logical-blueprint"]]) await call(api, "/v1/profiles", "POST", { profile: { id, name: id, fingerprintId: id + "-fp", browserStorageId: id + "-bs", proxyId: id + "-proxy", runtimeSettingsId: id + "-rs" } }, 201);
    await call(target, "/v1/runtime-settings/logical-blueprint-rs", "PATCH", { runtimeSettings: { paths: { productExecutablePath: resolve(process.env.MASKPILOT_PORTABLE_TARGET_PATH) } } });
    let page = await launch(source, "logical-source", "logical-source-rs");
    const sourceProduct = (await page.send("Browser.getVersion")).product, major = Number(sourceProduct.split("/")[1].split(".")[0]); assert.ok([122,149].includes(major));
    const cookieUrl = "https://127.0.0.1:" + port + "/";
    await page.send("Storage.setCookies", { cookies: [{ name: "ordinary", value: "fixture-session", url: cookieUrl, secure: true, httpOnly: true, sameSite: "None", priority: "High" }, ...["same", "cross"].map(kind => ({ name: "partition-" + kind, value: "fixture-partition", url: cookieUrl, secure: true, httpOnly: true, sameSite: "None", partitionKey: major === 122 ? "https://" + (kind === "same" ? "127.0.0.1" : "localhost") : { topLevelSite: "https://" + (kind === "same" ? "127.0.0.1" : "localhost"), hasCrossSiteAncestor: kind === "cross" } })), ...nativeNames.map((name, index) => ({ name, value: "fixture-native-name-" + index + (index === 2 ? "-中" : ""), url: cookieUrl, secure: true, httpOnly: true, sameSite: "None" }))] });
    await observe(page, "source-control", true, true);
    const nativeArchive = (await call(source, "/v1/browser-storage/logical-source-bs/export-cookies", "POST", {})).result;
    assert.ok(nativeNames.every(name => nativeArchive.cookies.some(cookie => cookie.name === name)), "Actual Native archive preserves exact producer identities");
    const ordinary = nativeArchive.cookies.find(cookie => cookie.name === "ordinary"); assert.ok(ordinary);
    await call(source, "/v1/browser-storage/logical-source-bs/import-cookies", "POST", { cookies: [{ ...ordinary, sameParty: false }] }, 202);
    const beforeRefusal = (await page.send("Storage.getCookies")).cookies;
    const ordinaryReadback = beforeRefusal.find(cookie => cookie.name === "ordinary"); assert.ok(ordinaryReadback);
    assert.equal(ordinaryReadback.sameParty ?? false, false); assert.equal(ordinaryReadback.value, ordinary.value);
    for (const [policy, unsupported] of [
      ["partition-dimension", { name: "incompatible", value: "fixture", url: cookieUrl, secure: true, partitionKey: { topLevelSite: "https://localhost", ...(major === 122 ? { hasCrossSiteAncestor: false } : {}) } }],
      ["same-party", { name: "unsupported-party", value: "fixture", url: cookieUrl, secure: true, sameSite: "None", sameParty: true }]
    ]) {
      const refused = await call(source, "/v1/browser-storage/logical-source-bs/import-cookies", "POST", { cookies: [
        { name: "must-not-write", value: "fixture", url: cookieUrl, secure: true }, unsupported
      ] }, 503);
      assert.equal(refused.error.details.reason, "native-cookie-policy-unsupported"); assert.equal(refused.error.details.outcome, "not-started");
      assert.deepEqual((await page.send("Storage.getCookies")).cookies, beforeRefusal, "Complete invalid batch refuses before any Cookie write");
      await record("invalid-cookie-batch", { policy, definitiveBeforeMutation: true, existingJarUnchanged: true });
    }
    for (const [kind, patch] of [["priority-array", { priority: ["High"] }], ["same-site-array", { sameSite: ["None"] }],
      ["source-scheme-array", { sourceScheme: ["Secure"] }], ["unpaired-value", { value: "invalid-\ud800" }], ["unpaired-path", { path: "/private/\udfff" }]]) {
      await call(source, "/v1/browser-storage/logical-source-bs/import-cookies", "POST", { cookies: [
        { name: "must-not-write", value: "fixture", url: cookieUrl, secure: true },
        { name: "invalid-scalar", value: "fixture", url: cookieUrl, secure: true, ...patch }
      ] }, 400);
      assert.deepEqual((await page.send("Storage.getCookies")).cookies, beforeRefusal);
      await record("invalid-cookie-scalar", { kind, rejectedBeforeNativeMutation: true });
    }
    await stop(source, "logical-source", page);
    const password = randomBytes(32).toString("hex"), beforeTraffic = requests.length;
    const exported = (await call(source, "/v1/profiles/logical-source/export", "POST", { password, includePortable: true })).result;
    assert.equal(requests.length, beforeTraffic, "Export inspection must not visit origins"); assert.equal(exported.summary.portableCookies, 7); assert.equal(exported.summary.snapshots, 1);
    const input = { data: exported.data, password, targetRuntimeSettingsId: "logical-blueprint-rs", importId: randomUUID() }, { importId: _id, ...previewInput } = input;
    const ownerCounts = async () => {
      const counts = {};
      for (const [path, key] of [["/v1/profiles", "profiles"], ["/v1/fingerprints", "fingerprints"], ["/v1/proxies", "proxies"], ["/v1/runtime-settings", "runtimeSettings"], ["/v1/browser-storage", "browserStorage"]]) {
        const body = await call(target, path); assert.ok(Array.isArray(body[key])); counts[key] = body[key].length;
      }
      return counts;
    };
    const baselineOwners = await ownerCounts(), plaintext = await openTransferBytes(Buffer.from(exported.data, "base64"), password);
    let originalPayload; try { originalPayload = JSON.parse(plaintext.toString()); } finally { plaintext.fill(0); }
    for (const [kind, mutate] of [
      ["format-array", payload => { payload.format = ["maskpilot.profile/v1"]; delete payload.browserStorage.portable; }],
      ["exclusion-array", payload => { payload.operationalRuntimeExclusions = [["--remote-debugging-port"]]; }],
      ["initialization-array", payload => { payload.browserStorage.initialization = { status: ["applied"], cookieCount: 0, cookies: [], createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString() }; }],
      ["snapshot-policy-array", payload => { payload.browserStorage.snapshots[0].cookies[0].priority = ["High"]; }]
    ]) {
      const payload = structuredClone(originalPayload); mutate(payload);
      const data = (await sealTransferBytes(Buffer.from(JSON.stringify(payload)), password)).toString("base64");
      const refused = await call(target, "/v1/profiles/import", "POST", { ...input, data, importId: randomUUID() }, 400);
      assert.equal(refused.error.details.reason, "profile-transfer-invalid"); assert.deepEqual(await ownerCounts(), baselineOwners);
      await record("invalid-package-scalar", { kind, ownersUnchanged: true });
    }
    const preview = (await call(target, "/v1/profiles/import-preview", "POST", previewInput)).result, crossVersion = preview.transferMode === "portable";
    assert.equal(preview.skippedCookies.length, crossVersion ? 2 : 0); assert.ok(preview.skippedCookies.every(issue => issue.reason === "partition-dimension" && issue.area === "cookies"));
    if (crossVersion) { assert.equal(preview.appliedCookies, 5); await call(target, "/v1/profiles/import", "POST", input, 400); await call(target, "/v1/profiles/import", "POST", { ...input, acceptCompatibilityWarnings: true, compatibilityToken: "0".repeat(64) }, 400); }
    const accepted = { ...input, acceptCompatibilityWarnings: true, compatibilityToken: preview.compatibilityToken }, result = (await call(target, "/v1/profiles/import", "POST", accepted, 201)).result;
    const replay = (await call(target, "/v1/profiles/import", "POST", accepted, 201)).result; assert.equal(replay.profile.id, result.profile.id); assert.deepEqual(replay.summary, result.summary);
    const importedStorage = (await call(target, "/v1/browser-storage/" + result.profile.references.browserStorageId)).browserStorage;
    assert.ok(importedStorage.snapshots.some(snapshot => nativeNames.every(name => snapshot.cookies.some(cookie => cookie.name === name))), "Imported Native snapshot metadata retains every exact producer name");
    assert.equal(requests.length, beforeTraffic, "Import must not visit origins");
    for (const phase of ["target-first", "target-reopen"]) { page = await launch(target, result.profile.id, result.profile.references.runtimeSettingsId); await observe(page, phase, !crossVersion); await stop(target, result.profile.id, page); }
    page = await launch(source, "logical-source", "logical-source-rs"); await observe(page, "source-independent-reopen", true); await stop(source, "logical-source", page);
    await record("accepted", { sourceProduct, targetProduct: preview.targetEngineProduct, crossVersion, rejectedRecords: preview.skippedCookies, normalReopen: true, sourceIndependent: true });
  } catch (error) { failure = error; try { await record("failed", { name: error.name, message: error.message }); } catch (evidenceError) { evidenceErrors.push(evidenceError); } }
  finally {
    for (const page of pages) page.close();
    const outcomes = await Promise.allSettled([[source, sourceRoot], [target, targetRoot]].filter(([api]) => api).map(([api, root]) => cleanupNativeApiFixture({ api, root, prefix, failure, retainReason: "logical-profile-transfer-evidence" })));
    for (const socket of sockets) socket.destroy(); await new Promise(done => server.close(done));
    try { await record("cleanup", { confirmed: outcomes.every(outcome => outcome.status === "fulfilled") }); } catch (evidenceError) { evidenceErrors.push(evidenceError); }
    const errors = [...(failure ? [failure] : []), ...outcomes.filter(outcome => outcome.status === "rejected").map(outcome => outcome.reason), ...evidenceErrors];
    if (errors.length === 1) throw errors[0]; if (errors.length) throw new AggregateError(errors, "Logical migration validation, release or evidence failed");
  }
});
