import { artifactPath } from "../scripts/artifacts/paths.mjs";
import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { mkdtemp, mkdir, writeFile, readFile, rename } from "node:fs/promises";
import { tmpdir, cpus } from "node:os";
import { basename, join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged, assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";
import { capacityConfiguration, mapCapacity, latencySummary, steadyResourceSummary, observeCapacityResources, prepareCapacityPort } from "./helpers/profile-capacity-observation.mjs";
import { installCapacityPage } from "./helpers/profile-capacity-page.mjs";

const configuration = capacityConfiguration(process.env);
const delay = ms => new Promise(done => setTimeout(done, ms));
const errorEvidence = error => ({ name: error?.name, message: error?.message, stack: error?.stack,
  ...(error instanceof AggregateError ? { errors: error.errors.map(errorEvidence) } : {}) });

test("current-host mixed owned122149 Profile concurrency and sustained owner-isolated workload", {
  timeout: (configuration.soakSeconds + configuration.levels.length * configuration.settleSeconds + configuration.profiles * 180 + 900) * 1000
}, async () => {
  const prefix = "maskpilot-profile-capacity-", root = await mkdtemp(join(tmpdir(), prefix));
  const artifactId = `${Date.now()}-${process.pid}`;
  const artifact = artifactPath("tests", `capacity-observations/${artifactId}.json`);
  const finalArtifact = artifactPath("tests", `product-profile-capacity-${artifactId}.json`);
  const report = { schemaVersion: 1, startedAt: new Date().toISOString(), validationType: "real product-path",
    entry: "Local API -> Profile Core -> Browser Bridge -> Runtime Adapter -> owned Chromium",
    configuration, scope: "current Windows host; controlled moderate headless page/storage/worker/Canvas workload; not arbitrary websites or Desktop click throughput",
    root, finalArtifact, host: { logicalProcessors: cpus().length }, operations: [], events: [], samples: [], endpointReceipts: [], status: "running" };
  let api, failure, origin, observerFailure;
  const profiles = [], running = new Set();
  const archive = () => writeFile(artifact, JSON.stringify(report, null, 2));
  async function checkpoint(event, detail = {}) {
    report.events.push({ at: new Date().toISOString(), event, ...detail }); await archive();
    console.log(JSON.stringify({ capacity: event, ...detail, artifact }));
  }
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://fixture.invalid"), owner = url.searchParams.get("owner");
      if (url.pathname === "/worker.js") {
        response.writeHead(200, { "content-type": "text/javascript" });
        response.end("let sum=0;for(let i=0;i<100000;i++)sum=(sum+i)|0;postMessage({sum,ua:navigator.userAgent,platform:navigator.platform});"); return;
      }
      if (url.pathname === "/sw.js") {
        response.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store" });
        response.end(`const owner=${JSON.stringify(owner)};self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('message',e=>{if(e.data==='owner')e.ports[0].postMessage(owner)});`); return;
      }
      if (!profiles.some(profile => profile.id === owner)) { response.writeHead(400); response.end(); return; }
      const cookie = request.headers.cookie ?? "";
      if (url.pathname === "/pulse") {
        let text = ""; for await (const chunk of request) { text += chunk; if (text.length > 16384) throw new Error("Receipt too large"); }
        const value = JSON.parse(text);
        assert.equal(value.owner, owner); assert.ok(cookie.split("; ").includes("capacity-owner=" + owner));
        report.endpointReceipts.push({ at: new Date().toISOString(), owner, revision: value.revision, canvasHash: value.canvasHash });
        response.end("accepted"); return;
      }
      response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
      response.end(`<!doctype html><title>Profile capacity workload</title><main>Controlled capacity workload</main><script>(${installCapacityPage.toString()})(${JSON.stringify(owner)},${JSON.stringify(cookie)});</script>`);
    } catch (error) { observerFailure ??= error; if (!response.headersSent) response.writeHead(500); response.end("Controlled observation failed"); }
  });
  async function operation(kind, profile, action) {
    const start = performance.now();
    try { const value = await action(); report.operations.push({ kind, owner: profile?.id, ms: performance.now() - start, ok: true }); return value; }
    catch (error) { report.operations.push({ kind, owner: profile?.id, ms: performance.now() - start, ok: false, error: errorEvidence(error) }); throw error; }
  }
  async function call(path, method = "GET", body, expected = 200) {
    const response = await api.request(path, { method, body }); assert.equal(response.status, expected, JSON.stringify(response.body)); return response.body;
  }
  const route = profile => `/v1/profiles/${encodeURIComponent(profile.id)}`;
  async function launch(profile) {
    profile.port = await prepareCapacityPort(port => operation("runtime-configuration", profile, () => call(`/v1/runtime-settings/${profile.id}-rs`, "PATCH", {
      runtimeSettings: { launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] } }
    })));
    running.add(profile.id); profile.launches++;
    await operation("launch", profile, async () => {
      const result = await call(route(profile) + "/launch", "POST", {}, 202);
      assert.equal(result.profile?.id, profile.id); assert.equal(result.profile?.status, "running");
    });
    profile.page = await connectChromiumPage(profile.port);
    const engine = (await profile.page.send("Browser.getVersion")).product;
    assert.match(engine, new RegExp(`^Chrome/${profile.major}\\.`));
    profile.engine = engine;
    await navigateChromiumFixture(profile.page, `${origin}/page?owner=${profile.id}&launch=${profile.launches}`);
    const state = await profile.page.evaluate("window.capacityReady");
    report.events.push({ at: new Date().toISOString(), event: "browser-state", id: profile.id, engine, state });
    assert.equal(state.owner, profile.id); assert.equal(state.workerOwner, profile.id);
    assert.ok(state.requestCookie.split("; ").includes("capacity-owner=" + profile.id), "Initial and restored first request must contain only this owner's persistent Cookie");
    if (profile.launches === 1) {
      assert.equal(state.local, null); assert.equal(state.indexed, null); assert.equal(state.cached, null);
    } else {
      assert.equal(state.local, profile.id); assert.equal(state.cached, profile.id); assert.equal(state.session, null);
      assert.deepEqual(state.indexed, { owner: profile.id, revision: profile.revision, size: 131072, first: profile.revision % 251, last: profile.revision % 251 });
    }
    assert.equal(await profile.page.evaluate(`window.capacityInitialize(${profile.revision})`), true);
  }
  async function stop(profile) {
    profile.page?.close(); profile.page = undefined;
    await operation("stop", profile, async () => assertProfileStopAcknowledged(await api.request(route(profile) + "/stop", { method: "POST", body: {} }), profile.id));
    running.delete(profile.id);
  }
  async function cleanupOwner(profile) {
    const projection = (await call("/v1/profiles")).profiles.find(row => row.id === profile.id);
    if (projection?.status === "failed" && !projection.availableActions.includes("stop")) {
      // Failed launch is not a valid Stop action; sidecar shutdown and the independent root guard still must prove release.
      report.events.push({ at: new Date().toISOString(), event: "failed-launch-release-via-sidecar", id: profile.id });
      return;
    }
    await stop(profile);
  }
  async function cycle() {
    await mapCapacity(profiles.filter(profile => running.has(profile.id)), 4, profile => operation("workload", profile, async () => {
      const value = await profile.page.evaluate(`window.capacityCycle(${profile.revision})`);
      assert.equal(value.owner, profile.id); assert.equal(value.revision, profile.revision + 1);
      assert.equal(value.worker.ua, value.userAgent); assert.equal(value.worker.platform, value.platform);
      assert.equal(value.worker.sum, 704982704);
      if (profile.canvasHash !== undefined) assert.equal(value.canvasHash, profile.canvasHash, "Per-owner Canvas output must remain stable through workload/restart");
      profile.canvasHash = value.canvasHash; profile.revision = value.revision;
    }));
    if (observerFailure) throw observerFailure;
  }
  async function sample(phase) {
    const value = await observeCapacityResources(root, api.child.pid); report.samples.push({ phase, ...value });
    assert.ok(value.freePhysicalBytes >= Math.max(8 * 1024 ** 3, value.totalPhysicalBytes * .1), "Host memory headroom floor reached; this workload cannot be qualified");
    return value;
  }
  async function assertRunning() {
    const result = await operation("profile-read", undefined, () => call("/v1/profiles"));
    for (const profile of profiles.filter(profile => running.has(profile.id))) {
      const row = result.profiles.find(row => row.id === profile.id);
      assert.equal(row?.status, "running"); assert.deepEqual(row.availableActions, ["stop"]);
    }
  }
  async function steady(seconds, phase) {
    const start = performance.now(), until = start + seconds * 1000;
    let nextChurn = start + 300000, churnIndex = 0;
    do {
      await cycle(); await assertRunning(); await sample(phase); await archive();
      const elapsed = performance.now() - start;
      console.log(JSON.stringify({ capacity: "heartbeat", phase, elapsedSeconds: Math.round(elapsed / 1000), active: running.size, cycles: report.operations.filter(row => row.kind === "workload" && row.ok).length }));
      if (phase === "steady" && performance.now() >= nextChurn && performance.now() + 90000 < until) {
        const churn = [profiles[churnIndex++ % profiles.length], profiles[churnIndex++ % profiles.length]];
        await mapCapacity(churn, 2, stop); await cycle(); await assertRunning();
        await mapCapacity(churn, 2, launch); await checkpoint("partial-normal-restart", { owners: churn.map(profile => profile.id), otherOwnersRetained: profiles.length - churn.length });
        nextChurn += 300000;
      }
      if (performance.now() < until) await delay(Math.min(configuration.intervalSeconds * 1000, until - performance.now()));
    } while (performance.now() < until);
    await checkpoint("phase-complete", { phase, active: running.size, actualSeconds: (performance.now() - start) / 1000 });
  }
  try {
    await mkdir(resolve(artifactDirectory("tests"), "capacity-observations"), { recursive: true });
    report.sourceInputs = await Promise.all(["tests/local-api-profile-capacity-product.mjs", "tests/helpers/profile-capacity-page.mjs", "tests/helpers/profile-capacity-observation.mjs"].map(async path => ({ path, sha256: createHash("sha256").update(await readFile(path)).digest("hex") })));
    await new Promise(done => server.listen(0, "127.0.0.1", done)); origin = `http://127.0.0.1:${server.address().port}`;
    api = await startLocalApi(root, { ipc: true }); await sample("baseline");
    for (let index = 0; index < configuration.profiles; index++) {
      const id = `capacity-${basename(root)}-${index}`, profile = { id, major: index % 2 ? 149 : 122, revision: 0, launches: 0 };
      profiles.push(profile);
      await call("/v1/profiles", "POST", { profile: { id, name: "Capacity owner " + index, fingerprintId: id + "-fp", runtimeSettingsId: id + "-rs", proxyId: id + "-proxy", browserStorageId: id + "-bs",
        startupUrl: `${origin}/page?owner=${id}`, initialCookies: [{ name: "capacity-owner", value: id, url: origin, httpOnly: true, expires: Math.floor(Date.now() / 1000) + 86400 }] } }, 201);
      await call(`/v1/runtime-settings/${id}-rs`, "PATCH", { runtimeSettings: { mode: "headless", paths: { productExecutablePath: configuration.executables[profile.major] } } });
    }
    for (const level of configuration.levels) {
      await mapCapacity(profiles.slice(0, level).filter(profile => !running.has(profile.id)), 4, launch);
      await checkpoint("stage-start", { active: running.size, level });
      await steady(configuration.settleSeconds, "stage-" + level);
    }
    await steady(configuration.soakSeconds, "steady");
    const steadySamples = report.samples.filter(row => row.phase === "steady");
    if (!configuration.trial) {
      report.steadyResources = steadyResourceSummary(steadySamples);
      assert.ok(report.steadyResources.privateGrowthBytes <= 2 * 1024 ** 3, "Steady aggregate private memory grew beyond the explicit 2GiB fixture guard");
      assert.ok(report.steadyResources.handleGrowth <= 2000, "Steady handle growth exceeded the explicit fixture guard");
    }
    await mapCapacity(profiles, 4, stop); await assertNativeFixtureRootAbsent(root);
    await api.shutdown(); await api.stop(); api = undefined;
    api = await startLocalApi(root, { ipc: true });
    await mapCapacity(profiles, 4, launch); await cycle(); await assertRunning(); await sample("sidecar-reopen");
    await checkpoint("sidecar-reopen-state-retained", { profiles: profiles.length });
    await mapCapacity(profiles, 4, stop); await assertNativeFixtureRootAbsent(root);
    const final = await call("/v1/profiles");
    assert.ok(profiles.every(profile => final.profiles.some(row => row.id === profile.id && row.status === "stopped" && row.availableActions.includes("launch"))));
    report.latencies = Object.fromEntries([...new Set(report.operations.map(row => row.kind))].map(kind => [kind, latencySummary(report.operations.filter(row => row.kind === kind).map(row => row.ms))]));
    report.finalProfiles = profiles.map(({ page, ...profile }) => profile);
    report.status = configuration.trial ? "trial-passed-not-sustained-qualification" : "passed";
    report.endedAt = new Date().toISOString(); await checkpoint("accepted-bounded-result", { status: report.status, profiles: profiles.length, soakSeconds: configuration.soakSeconds });
  } catch (error) { failure = error; report.status = "failed"; report.failure = errorEvidence(error); report.endedAt = new Date().toISOString(); await archive(); throw error; }
  finally {
    try {
      await cleanupNativeApiFixture({ root, prefix, api, failure, before: [
        ...profiles.map(profile => () => profile.page?.close()),
        ...profiles.filter(profile => running.has(profile.id)).map(profile => () => cleanupOwner(profile)), archive
      ], after: [() => { server.closeAllConnections(); return new Promise((done, reject) => server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done())); }] });
      report.cleanupAcknowledged = true;
    } catch (error) { report.cleanupAcknowledged = false; report.cleanupFailure = errorEvidence(error); throw error; }
    finally {
      await archive();
      // Only a complete immutable report enters the global native evidence snapshot inventory.
      const staging = finalArtifact + ".pending";
      await writeFile(staging, JSON.stringify(report, null, 2), { flag: "wx" }); await rename(staging, finalArtifact);
    }
  }
});
