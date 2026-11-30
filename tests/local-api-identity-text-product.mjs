import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi, readRuntimeSettings } from "./helpers/local-api-process.mjs";
import { cleanupNativeFixture, assertNativeProfileAbsent, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";

test("owned Chromium rejects unrepresentable identity text before traffic, preserves repairable records and recovers coherent native headers", { timeout: 180000 }, async () => {
  const prefix = "maskpilot-identity-text-product-", root = await mkdtemp(join(tmpdir(), prefix));
  const id = `identity-text-${process.pid}`, received = [];
  const server = createServer((request, response) => {
    received.push({ userAgent: request.headers["user-agent"], brands: request.headers["sec-ch-ua"], platform: request.headers["sec-ch-ua-platform"] });
    response.writeHead(200, { "content-type": "text/html" }); response.end('<!doctype html><link rel="icon" href="data:,"><title>Identity text</title>');
  });
  const valid = { userAgent: "Controlled Chrome/126.0.0.0", clientHintsPlatform: "Windows", clientHintsBrands: [{ brand: 'Controlled "Brand\\', version: "126" }], clientHintsPlatformVersion: "", clientHintsArchitecture: "", clientHintsBitness: "" };
  const invalid = [
    ...["\0", "\r", "\n", "\ud800", "\udfff"].map(text => ["browser.userAgent", { userAgent: `Controlled private${text} Chrome/126.0.0.0` }]),
    ["browser.clientHintsPlatform", { clientHintsPlatform: "平台" }],
    ["browser.clientHintsBrands", { clientHintsBrands: [{ brand: "品牌", version: "126" }] }],
    ["browser.clientHintsBrands", { clientHintsBrands: [{ brand: "Controlled\tprivate", version: "126" }] }],
    ["browser.clientHintsBrands", { clientHintsBrands: [{ brand: "Controlled", version: "版本" }] }]
  ];
  let api, failure, settings, uncertain = false, failedStart = false;
  const call = async (path, method = "GET", body, status = 200) => {
    const response = await api.request(path, { method, body }); assert.equal(response.status, status, JSON.stringify(response.body)); return response.body;
  };
  const stop = async () => { assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id); uncertain = false; };
  const launch = async () => { uncertain = true; failedStart = false; return call(`/v1/profiles/${id}/launch`, "POST", {}, 202); };
  const update = browser => call(`/v1/fingerprints/${id}-fp`, "PATCH", { fingerprint: { schema: { browser } } });
  const inspectAbsent = () => assertNativeProfileAbsent({ profileId: id, executablePath: settings.paths.productExecutablePath, userDataRoot: settings.paths.userDataRoot });
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done)); api = await startLocalApi(root);
    await call("/v1/profiles", "POST", { profile: { id, name: id, fingerprintId: `${id}-fp`, browserStorageId: `${id}-bs`, proxyId: `${id}-proxy`, runtimeSettingsId: `${id}-rs`, startupUrl: `http://127.0.0.1:${server.address().port}/identity` } }, 201);
    settings = await readRuntimeSettings(api.request, `${id}-rs`);
    await call(`/v1/runtime-settings/${id}-rs`, "PATCH", { runtimeSettings: { mode: "headless" } });
    await update(valid); await launch(); await stop(); received.length = 0;
    const base = join(settings.paths.userDataRoot, ".maskpilot-native-v1"); let cookieFile;
    for (const entry of await readdir(base, { withFileTypes: true })) if (entry.isDirectory()) {
      const directory = join(base, entry.name), owner = JSON.parse(await readFile(join(directory, ".maskpilot-owner.json"), "utf8"));
      if (owner.profileId === id) cookieFile = join(directory, "Default", "Network", "Cookies");
    }
    assert.ok(cookieFile); const originalCookie = await readFile(cookieFile);
    for (const [index, [field, patch]] of invalid.entries()) {
      const browser = { ...valid, ...patch }; await update(browser);
      if (index === 0) { await api.stop(); api = await startLocalApi(root); }
      const stored = (await call("/v1/fingerprints")).fingerprints.find(value => value.id === `${id}-fp`);
      for (const [key, value] of Object.entries(browser)) assert.deepEqual(stored.schema.browser[key], value);
      uncertain = true; failedStart = false;
      const rejected = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
      assert.equal(rejected.status, 503, JSON.stringify(rejected.body)); failedStart = true;
      assert.equal(rejected.body.profile.status, "failed");
      await inspectAbsent(); uncertain = false;
      assert.deepEqual(received, []); assert.deepEqual(await readFile(cookieFile), originalCookie);
      const logs = await call(`/v1/profiles/${id}/launch-logs`);
      const rows = logs.launchLogs;
      assert.ok(Array.isArray(rows), "declared launch log collection must be returned");
      assert.ok(rows.some(row => row.errorCode === "MP_BRIDGE_IDENTITY_TEXT_UNSUPPORTED" && row.context?.field === field && row.detail.includes(field)));
      assert.ok(!JSON.stringify(logs).includes("private"));
    }
    for (const userAgent of [valid.userAgent, "Controlled café 😀 Chrome/126.0.0.0"]) {
      await update({ ...valid, userAgent }); const launched = await launch(); assert.equal(launched.profile.status, "running");
      assert.equal(received.length, 1);
      assert.equal(Buffer.from(received[0].userAgent, "latin1").toString("utf8"), userAgent);
      assert.equal(received[0].brands, valid.clientHintsBrands.map(brand => `${JSON.stringify(brand.brand)};v=${JSON.stringify(brand.version)}`).join(", "));
      assert.equal(received[0].platform, JSON.stringify(valid.clientHintsPlatform));
      const actual = await call(`/v1/profiles/${id}/browser-control`, "POST", { action: "evaluateJson", expression: "({ua:navigator.userAgent,brands:navigator.userAgentData.brands})" });
      assert.deepEqual(actual.evaluation.value, { ua: userAgent, brands: valid.clientHintsBrands });
      await stop(); received.length = 0;
    }
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Profile -> Bridge text validation -> owned native headers/navigator -> normal Stop", kernel: process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR, rejectedCases: invalid.length, safeFieldFeedback: true, invalidRecordsSurviveApiRestart: true, noTrafficOrDatabaseMutationOnFailure: true, quotedBrandsAndUnicodeUaCoherentAfterRepair: true, formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix, failure, operations: [async () => { if (uncertain) { if (failedStart) await inspectAbsent(); else await stop(); } }, () => api?.stop(), () => new Promise((done, reject) => { server.closeAllConnections(); server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()); })] });
  }
});
