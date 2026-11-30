import { artifactPath } from "../scripts/artifacts/paths.mjs";
import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { access, mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { nativeGraphicsBackendArgs, assertNativeGraphicsBackend } from "./helpers/native-graphics-backend.mjs";
import { assertNativeProfileAbsent, assertProfileStopAcknowledged, cleanupNativeFixture } from "./helpers/native-fixture-cleanup.mjs";

test("an owned package without the current GPU contract is rejected before startup and permits same-Profile repair", { timeout: 120000 }, async () => {
  assert.ok(process.env.MASKPILOT_GPU_PREVIOUS_CHROMIUM_PATH, "An intact owned package without the required GPU contract is required; a missing dependency cannot pass");
  const previous = resolve(process.env.MASKPILOT_GPU_PREVIOUS_CHROMIUM_PATH); await access(previous);
  const prefix = "maskpilot-gpu-compat-", root = await mkdtemp(join(tmpdir(), prefix)), id = "gpu-" + basename(root);
  const visits = [], evidence = []; let api, page, failure, uncertain = false, running = false;
  const server = createServer((request, response) => { visits.push({ url: request.url, cookie: request.headers.cookie ?? "" }); response.end("<!doctype html><title>GPU package compatibility</title>"); });
  async function call(path, method = "GET", body, status = 200) { const reply = await api.request(path, { method, body }); assert.equal(reply.status, status, JSON.stringify(reply.body)); return reply.body; }
  async function stop() {
    if (!running && !uncertain) return;
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id); running = false; uncertain = false;
  }
  try {
    await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); }); const origin = `http://127.0.0.1:${server.address().port}`;
    const listener = createPortServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done)); const port = listener.address().port; await new Promise(done => listener.close(done));
    api = await startLocalApi(root); const current = resolve(api.connection.productExecutablePath); assert.notEqual(current.toLowerCase(), previous.toLowerCase());
    await call("/v1/profiles", "POST", { profile: { id, name: "GPU package compatibility", fingerprintId: id + "-fp", browserStorageId: id + "-storage", runtimeSettingsId: id + "-settings", proxyId: id + "-proxy",
      startupUrl: origin + "/first", initialCookies: [{ name: "gpu_compat", value: "retained-pending", url: origin, httpOnly: true, expires: Math.floor(Date.now() / 1000) + 3600 }] } }, 201);
    await call(`/v1/fingerprints/${id}-fp`, "PATCH", { fingerprint: { schema: { graphicsConstraints: { webglLimits: { MAX_TEXTURE_SIZE: 2048 } } } } });
    const flags = [...nativeGraphicsBackendArgs];
    await call(`/v1/runtime-settings/${id}-settings`, "PATCH", { runtimeSettings: { mode: "headless", paths: { productExecutablePath: previous }, launchArgs: { allowlist: ["--remote-debugging-port=*", ...flags], extraArgs: [`--remote-debugging-port=${port}`, ...flags] } } });
    uncertain = true;
    const rejected = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} }); evidence.push({ phase: "unsupported", status: rejected.status, body: rejected.body });
    await writeFile(join(root, "compatibility.json"), JSON.stringify({ visits, evidence }, null, 2));
    assert.equal(rejected.status, 503); assert.equal(rejected.body.profile?.id, id); assert.equal(rejected.body.profile.status, "failed");
    await assertNativeProfileAbsent({ profileId: id, executablePath: previous, userDataRoot: join(root, "profiles") }); uncertain = false;
    assert.equal(visits.length, 0); assert.equal((await call(`/v1/browser-storage/${id}-storage`)).browserStorage.initialization.status, "pending");
    assert.ok((await call(`/v1/profiles/${id}/launch-logs`)).launchLogs.some(row => row.errorCode === "MP_RUNTIME_ARTIFACT_UNVERIFIED"));
    await call(`/v1/runtime-settings/${id}-settings`, "PATCH", { runtimeSettings: { paths: { productExecutablePath: current } } });
    uncertain = true;
    const repaired = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
    running = repaired.status === 202 && repaired.body.profile?.id === id && repaired.body.profile.status === "running"; assert.equal(running, true, JSON.stringify(repaired.body)); uncertain = false;
    page = await connectChromiumPage(port); await assertNativeGraphicsBackend(port, flags);
    const receipt = await page.send("Browser.getMaskPilotCapabilities"); assert.equal(receipt.gpuConstraintsValid, true); assert.equal(receipt.gpuConstraintRules, 1);
    assert.equal(await page.evaluate("(()=>{const gl=document.createElement('canvas').getContext('webgl');if(!gl)throw Error('Native GL unavailable');try{return gl.getParameter(gl.MAX_TEXTURE_SIZE)}finally{gl.getExtension('WEBGL_lose_context')?.loseContext()}})()"), 2048);
    assert.match(visits[0]?.cookie, /gpu_compat=retained-pending/u); assert.equal((await call(`/v1/browser-storage/${id}-storage`)).browserStorage.initialization.status, "applied");
    evidence.push({ phase: "repair", receipt, engine: (await page.send("Browser.getVersion")).product }); await stop();
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/Profile/owned older-contract and current packages", missingGpuContractRejectedBeforeNativeStartup: true,
      noConfiguredTrafficOrInitialCookieAcknowledgement: true, sameProfileRepair: true, actualNativeCeilingAndFirstCookie: true, formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix, failure, retainReason: uncertain ? "launch-outcome-unconfirmed" : undefined, operations: [
      async () => { await mkdir(resolve(artifactDirectory("tests"), "mp-078-gpu-constraints"), { recursive: true }); await writeFile(artifactPath("tests", `mp-078-gpu-constraints/compatibility-${process.pid}.json`), JSON.stringify({ visits, evidence }, null, 2)); },
      () => page?.close(), stop, () => api?.stop(),
      () => new Promise((done, reject) => { server.closeAllConnections(); server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()); })
    ] });
  }
});
