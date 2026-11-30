import { artifactPath } from "../../scripts/artifacts/paths.mjs";
import { resolve } from "node:path";
import { artifactDirectory } from "../../scripts/artifacts/paths.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { startLocalApi } from "./local-api-process.mjs";
import { connectChromiumPage } from "./chromium-cdp.mjs";
import { nativeGraphicsBackendArgs, nativeWebGpuBackendArgs, assertNativeGraphicsBackend } from "./native-graphics-backend.mjs";
import { assertNativeProfileAbsent, assertProfileStopAcknowledged, cleanupNativeFixture } from "./native-fixture-cleanup.mjs";

/** Actual owned Profiles and controlled software backends; this never proves physical GPU identity. */
export async function withGpuConstraintsFixture(kind, probeSource, run) {
  const prefix = "maskpilot-gpu-constraints-", root = await mkdtemp(join(tmpdir(), prefix));
  const running = new Set(), uncertain = new Set(), pages = new Map(), observations = [], visits = [];
  let api, flags, failure, origins;
  const servers = Array.from({ length: 2 }, () => createServer((request, response) => {
    visits.push({ url: request.url, cookie: request.headers.cookie ?? "" });
    response.setHeader("cache-control", "no-store");
    if (["/worker.js", "/shared.js", "/sw.js"].some(path => request.url.startsWith(path))) {
      response.setHeader("content-type", "text/javascript");
      const invoke = "try{port.postMessage({value:await gpuConstraintProbe(input)})}catch(error){port.postMessage({error:error.name+': '+error.message})}";
      response.end(`${probeSource};${request.url.startsWith("/shared.js")
        ? `self.onconnect=event=>{const port=event.ports[0];port.onmessage=async event=>{const input=event.data;${invoke}};port.start();}`
        : request.url.startsWith("/sw.js")
          ? `self.oninstall=event=>event.waitUntil(self.skipWaiting());self.onactivate=event=>event.waitUntil(self.clients.claim());self.onmessage=event=>event.waitUntil((async()=>{const port=event.ports[0],input=event.data;${invoke}})());`
          : `self.onmessage=async event=>{const port=self,input=event.data;${invoke}};`}`);
    } else {
      response.setHeader("content-type", "text/html");
      response.end(`<!doctype html><title>Native GPU constraints</title><script>${probeSource};addEventListener('message',async event=>{if(!${JSON.stringify(origins)}.includes(event.origin)||event.data?.type!=='gpu-constraints')return;try{event.source.postMessage({nonce:event.data.nonce,value:await gpuConstraintProbe(event.data.input)},event.origin)}catch(error){event.source.postMessage({nonce:event.data.nonce,error:error.name+': '+error.message},event.origin)}});</script>`);
    }
  }));
  const request = async (path, method = "GET", body, status = 200) => {
    const reply = await api.request(path, { method, body }); assert.equal(reply.status, status, JSON.stringify(reply.body)); return reply.body;
  };
  async function create(label) {
    const id = `${label}-${basename(root)}`, profile = { id, fp: id + "-fp", settings: id + "-settings" };
    await request("/v1/profiles", "POST", { profile: { id, name: label, fingerprintId: profile.fp, browserStorageId: id + "-storage",
      runtimeSettingsId: profile.settings, proxyId: id + "-proxy", startupUrl: origins[0] } }, 201);
    const port = createPortServer(); await new Promise((done, reject) => { port.once("error", reject); port.listen(0, "127.0.0.1", done); });
    profile.port = port.address().port; await new Promise(done => port.close(done));
    await request(`/v1/runtime-settings/${profile.settings}`, "PATCH", { runtimeSettings: { mode: "headless", launchArgs: {
      allowlist: ["--remote-debugging-port=*", ...flags], extraArgs: [`--remote-debugging-port=${profile.port}`, ...flags]
    } } });
    await request(`/v1/fingerprints/${profile.fp}`, "PATCH", { fingerprint: { schema: { graphics: { webgpu: "report-only", canvasNoise: "off" } } } });
    return profile;
  }
  async function launch(profile) {
    uncertain.add(profile.id);
    const reply = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    assert.equal(reply.status, 202, JSON.stringify(reply.body)); assert.equal(reply.body.profile?.id, profile.id); assert.equal(reply.body.profile.status, "running");
    running.add(profile.id); uncertain.delete(profile.id);
    const page = await connectChromiumPage(profile.port); pages.set(profile.id, page);
    await assertNativeGraphicsBackend(profile.port, flags);
    const engine = (await page.send("Browser.getVersion")).product;
    if (process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR) assert.equal(/\/(\d+)\./u.exec(engine)?.[1], process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR);
    observations.push({ phase: "launch", profileId: profile.id, engine, actualBackendFlagsConfirmed: [...flags] });
    for (let index = 0; index < 60 && !await page.evaluate("document.title==='Native GPU constraints' && document.readyState==='complete' && typeof gpuConstraintProbe==='function'"); index++) await new Promise(done => setTimeout(done, 50));
    assert.equal(await page.evaluate("document.title"), "Native GPU constraints"); return page;
  }
  async function stop(profile) {
    pages.get(profile.id)?.close(); pages.delete(profile.id);
    if (!running.has(profile.id) && !uncertain.has(profile.id)) return;
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} }), profile.id);
    await assertNativeProfileAbsent({ profileId: profile.id, executablePath: api.connection.productExecutablePath, userDataRoot: join(root, "profiles") });
    running.delete(profile.id); uncertain.delete(profile.id);
  }
  try {
    for (const server of servers) await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); });
    origins = servers.map(server => `http://127.0.0.1:${server.address().port}`);
    api = await startLocalApi(root);
    flags = kind === "webgpu" ? await nativeWebGpuBackendArgs(api.connection.productExecutablePath) : nativeGraphicsBackendArgs;
    await run({ root, create, launch, stop, request, observations, visits, origins,
      patch: (profile, schema) => request(`/v1/fingerprints/${profile.fp}`, "PATCH", { fingerprint: { schema } }),
      diagnose: profile => request(`/v1/profiles/${profile.id}/diagnostics`, "POST", {}, 202),
      restart: async () => { assert.equal(running.size, 0); assert.equal(uncertain.size, 0); await api.stop(); api = await startLocalApi(root); },
      get api() { return api; } });
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix, failure, retainReason: uncertain.size ? "launch-outcome-unconfirmed" : undefined, operations: [
      async () => { await mkdir(resolve(artifactDirectory("tests"), "mp-078-gpu-constraints"), { recursive: true }); await writeFile(artifactPath("tests", `mp-078-gpu-constraints/${kind}-${process.pid}.json`), JSON.stringify({ observations, visits }, null, 2)); },
      ...[...pages.values()].map(page => () => page.close()),
      ...[...new Set([...running, ...uncertain])].map(id => () => stop({ id })),
      () => api?.stop(),
      ...servers.map(server => () => new Promise((done, reject) => { server.closeAllConnections(); server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()); }))
    ] });
  }
}
