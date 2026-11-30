import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeApiFixture, assertNativeFixtureRootAbsent, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";

async function availablePort() {
  const server = createPortServer();
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const port = server.address().port; await new Promise(done => server.close(done)); return port;
}
async function filesUnder(root) {
  let entries;
  try { entries = await readdir(root, { withFileTypes: true }); }
  catch (error) { if (error.code === "ENOENT") return []; throw error; }
  const files = [];
  for (const entry of entries) {
    const path = join(root, entry.name);
    if (entry.isDirectory()) files.push(...await filesUnder(path)); else files.push(path);
  }
  return files;
}

test("actual native proxy input refuses bad ciphertext and validly protected foreign metadata before configured navigation", { timeout: 240000 }, async () => {
  assert.equal(process.platform, "win32", "This acceptance requires the actual Windows protector.");
  assert.ok(process.env.MASKPILOT_CHROMIUM_PATH, "Select the exact owned native package explicitly.");
  const prefix = "maskpilot-proxy-protection-";
  const padding = "x".repeat(Math.max(0, 210 - tmpdir().length - 1 - prefix.length - 6));
  const root = await mkdtemp(join(tmpdir(), prefix + padding));
  const password = "synthetic-private-password", username = "synthetic-private-user";
  const authorization = `Basic ${Buffer.from(username + ":" + password).toString("base64")}`;
  const visits = [], evidence = [];
  const server = createServer((request, response) => {
    const path = new URL(request.url, "http://private-input.invalid").pathname;
    if (path.startsWith("/configured-")) visits.push({ path, authenticated: request.headers["proxy-authorization"] === authorization });
    if (request.headers["proxy-authorization"] !== authorization) {
      response.writeHead(407, { "proxy-authenticate": 'Basic realm="Private input acceptance"' }); response.end(); return;
    }
    response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
    response.end("<!doctype html><title>Protected proxy input</title><body>Authenticated native proxy</body>");
  });
  let api, page, failure;
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    const originalOptions = process.env.NODE_OPTIONS, originalRoot = process.env.MASKPILOT_PROXY_INPUT_FIXTURE_ROOT;
    try {
      process.env.NODE_OPTIONS = `${originalOptions ?? ""} --import tsx --import ${pathToFileURL(fileURLToPath(new URL("./helpers/proxy-input-fault-preload.mjs", import.meta.url))).href}`;
      process.env.MASKPILOT_PROXY_INPUT_FIXTURE_ROOT = root;
      api = await startLocalApi(root, { ipc: true });
    } finally {
      if (originalOptions === undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS = originalOptions;
      if (originalRoot === undefined) delete process.env.MASKPILOT_PROXY_INPUT_FIXTURE_ROOT; else process.env.MASKPILOT_PROXY_INPUT_FIXTURE_ROOT = originalRoot;
    }
    const call = async (route, method, body, status = 200) => {
      const response = await api.request(route, { method, body });
      assert.equal(response.status, status, JSON.stringify(response.body)); return response.body;
    };
    const port = await availablePort();
    await call("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { mode: "headless", launchArgs: {
      allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${port}`]
    } } });
    await call("/v1/proxies/proxy-1", "PATCH", { proxy: { type: "http", host: "127.0.0.1", port: server.address().port, credentials: { username, password } } });
    const modes = ["unchanged", "ciphertext", "binding", "missing-binding", "metadata-plan", "metadata-profile", "metadata-proxy", "metadata-endpoint", "empty-credentials", "scheme", "missing", "previous-format", "oversized", "recovered"];
    for (const mode of modes) {
      const positive = mode === "unchanged" || mode === "recovered", before = visits.length;
      const previousLogs = new Set((await call("/v1/profiles/profile-1/launch-logs", "GET")).launchLogs.map(row => row.id));
      await writeFile(join(root, "private-input-case.json"), JSON.stringify({ mode }));
      await call("/v1/profiles/profile-1", "PATCH", { profile: { startupUrl: `http://private-input.invalid/configured-${mode}` } });
      const result = await call("/v1/profiles/profile-1/launch", "POST", {}, positive ? 202 : 503);
      const proof = JSON.parse(await readFile(join(root, `private-input-proof-${mode}.json`), "utf8"));
      assert.equal(proof.mode, mode); assert.equal(proof.actualProducerPasswordAbsent, true);
      assert.ok(proof.configurationPathLength > 260); assert.ok(proof.privateInputPathLength > 260);
      if (mode.startsWith("metadata-")) assert.equal(proof.metadataReprotectedWithOriginalEntropy, true);
      if (positive) {
        assert.equal(result.profile.status, "running"); page = await connectChromiumPage(port);
        const state = await page.send("Browser.getMaskPilotCapabilities");
        assert.ok(state.contracts.includes("proxy-credentials-dpapi/v1")); assert.equal(state.proxyAuthenticationState, "configured");
        const deadline = Date.now() + 5000;
        while (await page.evaluate("document.title") !== "Protected proxy input" && Date.now() < deadline) await new Promise(done => setTimeout(done, 25));
        assert.equal(await page.evaluate("document.title"), "Protected proxy input");
        assert.ok(visits.slice(before).some(visit => visit.path === `/configured-${mode}` && visit.authenticated));
        page.close(); page = undefined;
        assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }), "profile-1");
      } else {
        assert.equal(result.profile.status, "failed"); assert.equal(visits.length, before, "Rejected native input must precede configured navigation.");
        const logs = (await call("/v1/profiles/profile-1/launch-logs", "GET")).launchLogs;
        const currentLogs = logs.filter(row => !previousLogs.has(row.id));
        assert.ok(currentLogs.some(row => row.errorCode === "MP_RUNTIME_PROXY_AUTH_UNAVAILABLE"), JSON.stringify(currentLogs));
        assert.equal(JSON.stringify(logs).includes(password), false);
      }
      await assertNativeFixtureRootAbsent(root);
      assert.deepEqual(await filesUnder(join(root, "runtime-configs")), []);
      assert.deepEqual((await filesUnder(join(root, "profiles"))).filter(path => path.includes("maskpilot-auth")), []);
      evidence.push({ mode, status: positive ? 202 : 503, nativeState: positive ? "configured" : "rejected before configured navigation", proof });
    }
    await api.shutdown();
    await writeFile(join(root, "acceptance.json"), JSON.stringify(evidence, null, 2));
    console.log(JSON.stringify({ validationType: "real product-path with explicit private-input fault interventions", entry: "authenticated Local API -> Profile -> verified owned native -> protected proxy readiness -> controlled HTTP endpoint", cases: evidence,
      normalPositiveStop: true, actualFaultedStartupResourcesReleased: true, formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeApiFixture({ root, prefix, api, failure, before: [() => page?.close()], after: [() => new Promise(done => { server.closeAllConnections(); server.close(done); })] });
  }
});
