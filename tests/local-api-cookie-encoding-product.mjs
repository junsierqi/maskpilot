import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomBytes, randomUUID, createHash } from "node:crypto";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";

for (const variant of ["name-value", "path"]) test(`unsupported Native Cookie ${variant} octets refuse logical export while whole Native recovery preserves exact bytes`, { timeout: 240000 }, async () => {
  assert.equal(process.env.MASKPILOT_COOKIE_ENCODING_ACCEPTANCE, "1");
  assert.ok(process.env.MASKPILOT_CHROMIUM_PATH);
  const prefix = "maskpilot-cookie-encoding-", root = await mkdtemp(join(tmpdir(), prefix)), id = "encoding-" + randomUUID();
  const report = { validationType: "real authenticated Local API/Core/Bridge/owned Native; raw controlled HTTP producer and Native-only Profile recovery", variant, formalDesktopProven: false, crossMachineProven: false, phases: [] };
  const received = [], sockets = new Set(); let api, page, failure;
  const hash = value => createHash("sha256").update(value).digest("hex");
  const tokens = header => header.toString("latin1").split(";").map(token => Buffer.from(token.replace(/^ /u, ""), "latin1").toString("base64")).sort();
  const server = createServer((request, response) => {
    received.push({ path: request.url, bytes: Buffer.from(request.headers.cookie ?? "", "latin1") });
    if (request.url === "/set") {
      const body = "<!doctype html><title>Cookie byte control</title>";
      const cookieHeaders = variant === "name-value"
        ? "Set-Cookie: ascii-control=positive; Path=/\r\nSet-Cookie: octet=value-\xff; Path=/; HttpOnly\r\nSet-Cookie: name-\xff=positive; Path=/; HttpOnly\r\n"
        : "Set-Cookie: ascii-control=positive; Path=/\r\nSet-Cookie: ascii-path=positive; Path=/never-; HttpOnly\r\nSet-Cookie: raw-path=positive; Path=/never-\xff; HttpOnly\r\n";
      // Write exact non-UTF8 octets, without ServerResponse string re-encoding.
      response.socket.end(Buffer.from("HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nConnection: close\r\nContent-Length: " + body.length
        + "\r\n" + cookieHeaders + "\r\n" + body, "latin1"));
      return;
    }
    response.setHeader("Content-Type", "text/html"); response.end("<!doctype html><title>Cookie byte control</title>");
  });
  server.on("connection", socket => { sockets.add(socket); socket.on("error", () => {}); socket.on("close", () => sockets.delete(socket)); });
  const record = async (phase, data = {}) => { report.phases.push({ phase, ...data }); await writeFile(join(root, "encoding-acceptance.json"), JSON.stringify(report, null, 2)); };
  const call = async (path, method = "GET", body, expected = 200) => {
    const result = await api.request(path, { method, body, timeoutMs: 120000 });
    await record("api", { path, status: result.status, expected, code: result.body.error?.code, reason: result.body.error?.details?.reason });
    assert.equal(result.status, expected, path); return result.body;
  };
  const freePort = async () => { const listener = createPortServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done)); const port = listener.address().port; await new Promise(done => listener.close(done)); return port; };
  const stop = async profileId => { page?.close(); page = undefined; assertProfileStopAcknowledged(await api.request("/v1/profiles/" + profileId + "/stop", { method: "POST", body: {}, timeoutMs: 120000 }), profileId); };
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done)); const origin = "http://127.0.0.1:" + server.address().port;
    const readPath = variant === "path" ? "/never-/" : "/";
    api = await startLocalApi(root, { ipc: true });
    await call("/v1/profiles", "POST", { profile: { id, name: id, fingerprintId: id + "-fp", browserStorageId: id + "-bs", proxyId: id + "-proxy", runtimeSettingsId: id + "-rs" } }, 201);
    const sourcePort = await freePort();
    await call("/v1/runtime-settings/" + id + "-rs", "PATCH", { runtimeSettings: { mode: "headless", paths: { productExecutablePath: resolve(process.env.MASKPILOT_CHROMIUM_PATH) }, launchArgs: { extraArgs: ["--remote-debugging-port=" + sourcePort] } } });
    await call("/v1/profiles/" + id + "/launch", "POST", {}, 202); page = await connectChromiumPage(sourcePort);
    await navigateChromiumFixture(page, origin + "/set"); await navigateChromiumFixture(page, origin + readPath + "source-positive");
    const original = received.findLast(row => row.path === readPath + "source-positive")?.bytes;
    assert.ok(original); assert.ok(original.toString("latin1").includes("ascii-control=positive"));
    if (variant === "name-value") assert.ok(original.includes(255));
    else { assert.ok(original.toString("latin1").includes("ascii-path=positive")); assert.ok(!original.toString("latin1").includes("raw-path=positive")); }
    await assert.rejects(page.send("Storage.getCookies"), error => error.protocolCode === -32000 && error.protocolMessage === "Cookie encoding cannot be represented losslessly.");
    const beforeArchive = (await call("/v1/browser-storage/" + id + "-bs")).browserStorage.snapshots;
    const liveFailure = await call("/v1/browser-storage/" + id + "-bs/export-cookies", "POST", {}, 503);
    assert.equal(liveFailure.error.details.reason, "native-cookie-encoding-unsupported"); assert.equal(liveFailure.error.details.outcome, "not-started");
    assert.deepEqual((await call("/v1/browser-storage/" + id + "-bs")).browserStorage.snapshots, beforeArchive);
    await stop(id); const beforeTraffic = received.length, password = randomBytes(32).toString("hex");
    const logicalFailure = await call("/v1/profiles/" + id + "/export", "POST", { password, includePortable: true }, 503);
    assert.equal(logicalFailure.error.details.reason, "native-cookie-encoding-unsupported");
    assert.equal(received.length, beforeTraffic, "Inspection must not visit any Cookie origin");
    const exported = (await call("/v1/profiles/" + id + "/export", "POST", { password, includePortable: false })).result;
    assert.equal(exported.summary.portableAvailable, false);
    const input = { data: exported.data, password, targetRuntimeSettingsId: id + "-rs" };
    const preview = (await call("/v1/profiles/import-preview", "POST", input)).result; assert.equal(preview.transferMode, "native");
    const imported = (await call("/v1/profiles/import", "POST", { ...input, importId: randomUUID() }, 201)).result.profile;
    assert.notEqual(imported.id, id); assert.notEqual(imported.references.browserStorageId, id + "-bs");
    assert.equal(imported.references.fingerprintId, id + "-fp");
    const targetPort = await freePort();
    await call("/v1/runtime-settings/" + imported.references.runtimeSettingsId, "PATCH", { runtimeSettings: { launchArgs: { extraArgs: ["--remote-debugging-port=" + targetPort] } } });
    for (const phase of ["target-first", "target-reopen"]) {
      await call("/v1/profiles/" + imported.id + "/launch", "POST", {}, 202); page = await connectChromiumPage(targetPort);
      await navigateChromiumFixture(page, origin + readPath + phase);
      const observed = received.findLast(row => row.path === readPath + phase)?.bytes; assert.ok(observed);
      assert.deepEqual(tokens(observed), tokens(original));
      await assert.rejects(page.send("Storage.getCookies"), error => error.protocolCode === -32000 && error.protocolMessage === "Cookie encoding cannot be represented losslessly.");
      if (phase === "target-reopen") await page.evaluate("document.cookie='target-only=independent; path=/'");
      await record(phase, { rawOctetsPreserved: true, headerHash: hash(observed) }); await stop(imported.id);
    }
    await call("/v1/profiles/" + id + "/launch", "POST", {}, 202); page = await connectChromiumPage(sourcePort);
    await navigateChromiumFixture(page, origin + readPath + "source-independent");
    assert.deepEqual(tokens(received.findLast(row => row.path === readPath + "source-independent").bytes), tokens(original));
    await stop(id); await record("qualified", { logicalRefusedWithoutLoss: true, archiveUnchanged: true, fullNativeBackupPreservesAllCookieBytes: true, normalTargetReopen: true, sourceIndependent: true });
  } catch (error) { failure = error; await record("failed", { name: error.name, message: error.message, code: error.code }); throw error; }
  finally {
    await cleanupNativeApiFixture({ api, root, prefix, failure, retainReason: "cookie-encoding-and-native-recovery-evidence", before: [() => page?.close()], after: [() => { for (const socket of sockets) socket.destroy(); return new Promise(done => server.close(done)); }] });
  }
});
