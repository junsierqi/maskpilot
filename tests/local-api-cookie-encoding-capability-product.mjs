import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createServer as portServer } from "node:net";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";

test("older owned runtime refuses unchecked logical Cookie export while import clear and complete Native recovery remain available", { timeout: 240000 }, async () => {
  assert.equal(process.env.MASKPILOT_COOKIE_ENCODING_CAPABILITY_ACCEPTANCE, "1");
  assert.ok(process.env.MASKPILOT_CHROMIUM_PATH);
  const prefix = "maskpilot-cookie-capability-", root = await mkdtemp(join(tmpdir(), prefix)), id = "capability-" + randomUUID();
  const report = { validationType: "real authenticated Local API/Core/Bridge/owned older Native with controlled raw HTTP receipts", phases: [] };
  const received = [], sockets = new Set(), pages = new Set(); let api, failure;
  const server = createServer((request, response) => {
    received.push({ path: request.url, bytes: Buffer.from(request.headers.cookie ?? "", "latin1") });
    if (request.url === "/set") {
      const body = "<!doctype html><title>Cookie capability control</title>";
      response.socket.end(Buffer.from("HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nConnection: close\r\nContent-Length: " + body.length
        + "\r\nSet-Cookie: ascii-control=positive; Path=/\r\nSet-Cookie: octet=value-\xff; Path=/; HttpOnly\r\n\r\n" + body, "latin1"));
    } else response.end("<!doctype html><title>Cookie capability echo</title>");
  });
  server.on("connection", socket => { sockets.add(socket); socket.on("error", () => {}); socket.on("close", () => sockets.delete(socket)); });
  const record = async (phase, data = {}) => { report.phases.push({ phase, ...data }); await writeFile(join(root, "cookie-capability-acceptance.json"), JSON.stringify(report, null, 2)); };
  const call = async (path, method = "GET", body, expected = 200) => {
    const result = await api.request(path, { method, body, timeoutMs: 90000 });
    await record("api", { path, status: result.status, expected, reason: result.body.error?.details?.reason });
    assert.equal(result.status, expected, path); return result.body;
  };
  async function launch(profileId, settingsId) {
    const listener = portServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done)); const port = listener.address().port; await new Promise(done => listener.close(done));
    await call("/v1/runtime-settings/" + settingsId, "PATCH", { runtimeSettings: { mode: "headless", paths: { productExecutablePath: resolve(process.env.MASKPILOT_CHROMIUM_PATH) }, launchArgs: { extraArgs: ["--remote-debugging-port=" + port] } } });
    await call("/v1/profiles/" + profileId + "/launch", "POST", {}, 202); const page = await connectChromiumPage(port); pages.add(page); return page;
  }
  async function stop(profileId, page) { assertProfileStopAcknowledged(await api.request("/v1/profiles/" + profileId + "/stop", { method: "POST", body: {} }), profileId); page.close(); pages.delete(page); }
  let origin;
  async function observe(page, path, rawExpected) {
    await navigateChromiumFixture(page, origin + path); const bytes = received.findLast(row => row.path === path)?.bytes; assert.ok(bytes);
    assert.equal(bytes.includes(255), rawExpected); assert.equal(bytes.toString("latin1").includes("ascii-control=positive"), rawExpected); return bytes;
  }
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done)); origin = "http://127.0.0.1:" + server.address().port;
    api = await startLocalApi(root, { ipc: true });
    await call("/v1/profiles", "POST", { profile: { id, name: id, fingerprintId: id + "-fp", browserStorageId: id + "-bs", proxyId: id + "-proxy", runtimeSettingsId: id + "-rs" } }, 201);
    let page = await launch(id, id + "-rs");
    const capabilities = await page.send("Browser.getMaskPilotCapabilities"); assert.equal(capabilities.contracts.includes("cookie-encoding-validation/v1"), false);
    await navigateChromiumFixture(page, origin + "/set"); await observe(page, "/source-positive", true);
    const before = (await call("/v1/browser-storage/" + id + "-bs")).browserStorage.snapshots;
    const refusal = await call("/v1/browser-storage/" + id + "-bs/export-cookies", "POST", {}, 503);
    assert.equal(refusal.error.details.reason, "native-cookie-encoding-runtime-unsupported"); assert.equal(refusal.error.details.outcome, "not-started");
    assert.deepEqual((await call("/v1/browser-storage/" + id + "-bs")).browserStorage.snapshots, before);
    await call("/v1/browser-storage/" + id + "-bs/import-cookies", "POST", { cookies: [{ name: "manual-control", value: "positive", url: origin + "/" }] }, 202);
    assert.ok((await observe(page, "/source-after-import", true)).toString("latin1").includes("manual-control=positive"));
    await stop(id, page); const password = randomBytes(32).toString("hex");
    const exported = (await call("/v1/profiles/" + id + "/export", "POST", { password, includePortable: false })).result;
    const input = { data: exported.data, password, targetRuntimeSettingsId: id + "-rs", importId: randomUUID() };
    const imported = (await call("/v1/profiles/import", "POST", input, 201)).result.profile;
    page = await launch(imported.id, imported.references.runtimeSettingsId); await observe(page, "/native-restored", true);
    await call("/v1/browser-storage/" + imported.references.browserStorageId + "/clear", "POST", { areas: ["cookies"] }, 202);
    assert.equal((await observe(page, "/target-cleared", false)).length, 0); await stop(imported.id, page);
    page = await launch(id, id + "-rs"); await observe(page, "/source-independent", true); await stop(id, page);
    await record("accepted", { uncheckedExportRefused: true, noArchiveWrite: true, manualImportAvailable: true, clearAvailable: true, nativeBackupRestorePreservesOctets: true, normalReopenAndSourceIndependence: true });
  } catch (error) { failure = error; await record("failed", { name: error.name, code: error.code }); throw error; }
  finally { await cleanupNativeApiFixture({ api, root, prefix, failure, retainReason: "cookie-capability-capability-and-native-recovery", before: [...pages].map(page => () => page.close()), after: [() => { for (const socket of sockets) socket.destroy(); return new Promise(done => server.close(done)); }] }); }
});
