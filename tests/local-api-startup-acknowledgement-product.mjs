import { artifactPath, artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged, assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";
import { publishAcceptanceJson } from "../scripts/testing/archive-remote-network.mjs";

assert.equal(process.env.MASKPILOT_STARTUP_ACK_RUN, "1", "Startup acknowledgement acceptance requires explicit opt-in");

for (const major of [122, 149]) test(`owned${major} separates page execution from completed headful startup`, { timeout: 240000 }, async () => {
  const executable = process.env[`MASKPILOT_CAPACITY_CHROMIUM_${major}`];
  assert.ok(executable, "Select the existing owned kernel");
  const prefix = "maskpilot-startup-ack-", root = await mkdtemp(join(tmpdir(), prefix)), attempt = randomUUID();
  const report = { major, validationType: "real product-path", entry: "Local API -> Profile Core -> Browser Bridge -> owned headful Chromium", formalDesktopProven: false,
    originalFailureReconstructed: false, observations: [], receipts: [], status: "running" };
  let api, failure, serial = 0;
  const held = new Set();
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname === "/receipt") {
      report.receipts.push({ at: new Date().toISOString(), phase: url.searchParams.get("phase"), cookie: request.headers.cookie ?? "", before: url.searchParams.get("before") });
      response.end("ok"); return;
    }
    const phase = url.searchParams.get("phase"), hold = url.pathname === "/held";
    response.writeHead(200, { "content-type": "text/html" });
    response.write(`<!doctype html><title>Startup acknowledgement</title><script>const before=localStorage.getItem('owner');localStorage.setItem('owner','profile-1');document.cookie='owner=profile-1; Max-Age=86400; Path=/';fetch('/receipt?phase='+encodeURIComponent(${JSON.stringify(phase)})+'&before='+encodeURIComponent(before??'<null>'));</script>`);
    if (hold) { held.add(response); response.once("close", () => held.delete(response)); }
    else response.end("<p>Ready</p>");
  });
  const save = async phase => {
    await publishAcceptanceJson(artifactPath("tests", `product-startup-ack-${major}-${attempt}-${++serial}.json`), { ...report, phase }, artifactDirectory("tests"));
  };
  const call = async (path, method = "GET", body, expected = 200) => {
    const response = await api.request(path, { method, body });
    assert.equal(response.status, expected, JSON.stringify({ path, status: response.status, body: response.body }));
    return response.body;
  };
  const stop = async () => assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }), "profile-1");
  const waitReceipt = async phase => {
    const deadline = Date.now() + 60000;
    while (!report.receipts.some(row => row.phase === phase) && Date.now() < deadline) await new Promise(done => setTimeout(done, 25));
    assert.ok(report.receipts.some(row => row.phase === phase), "The actual page must execute its receipt script");
  };
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    const origin = `http://127.0.0.1:${server.address().port}`;
    api = await startLocalApi(root, { ipc: true });
    await call("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { mode: "headful", paths: { productExecutablePath: executable } } });
    for (const phase of ["ready-1", "ready-2", "ready-3", "held", "recovery"]) {
      await call("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { startupUrl: `${origin}/${phase === "held" ? "held" : "ready"}?phase=${phase}` } });
      const started = Date.now();
      const launch = api.request("/v1/profiles/profile-1/launch", { method: "POST", body: {} });
      // Observe the actual injected loading fault before interpreting the launch response.
      const receipt = waitReceipt(phase);
      const [response] = await Promise.all([launch, receipt]);
      const profiles = await call("/v1/profiles");
      const profile = profiles.profiles.find(row => row.id === "profile-1");
      const diagnostics = await call("/v1/profiles/profile-1/diagnostics");
      const latest = [...diagnostics.reports].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
      report.observations.push({ phase, elapsedMs: Date.now() - started, httpStatus: response.status, profileStatus: profile.status,
        operationalRows: latest?.rows.filter(row => row.kind === "operational"), error: response.body.error });
      await save(phase);
      if (phase === "held") {
        assert.equal(response.status, 503, "A script receipt cannot acknowledge an incomplete document");
        assert.ok(["failed", "crashed"].includes(profile.status));
        assert.ok(latest.rows.some(row => row.kind === "operational" && row.status === "failed" && row.message.includes("startup-navigation")));
        await assertNativeFixtureRootAbsent(root);
        for (const response of held) response.end();
        held.clear();
      } else {
        assert.equal(response.status, 202);
        assert.equal(profile.status, "running");
        assert.ok(latest.rows.some(row => row.kind === "operational" && row.status === "passed" && row.message.includes("startup-navigation")));
        const own = report.receipts.find(row => row.phase === phase);
        assert.equal(own.cookie, "owner=profile-1");
        assert.equal(own.before, phase === "ready-1" ? "<null>" : "profile-1");
        await stop();
        const container = join(root, "profiles", ".maskpilot-native-v1");
        const children = await readdir(container, { withFileTypes: true });
        const versions = await Promise.all(children.filter(row => row.isDirectory()).map(row => readFile(join(container, row.name, "Last Version"), "utf8")));
        assert.equal(versions.length, 1);
        assert.match(versions[0].trim(), new RegExp(`^${major}\\.`));
        report.nativeVersion = versions[0].trim();
      }
    }
    report.status = "behavior-passed-pending-cleanup"; await save("behavior-complete");
  } catch (error) {
    failure = error; report.status = "failed"; report.error = { name: error.name, message: error.message };
    await save("failed"); throw error;
  } finally {
    await cleanupNativeApiFixture({ root, prefix, api, failure, after: [async () => {
      for (const response of held) response.end();
      server.closeAllConnections();
      if (server.listening) await new Promise((done, reject) => server.close(error => error ? reject(error) : done()));
    }] });
  }
  report.status = "passed";
  report.cleanupConfirmed = true;
  await save("accepted");
});
