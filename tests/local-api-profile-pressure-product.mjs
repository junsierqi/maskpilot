import { artifactPath } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged, assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";
import { mapCapacity, observeCapacityResources, prepareCapacityPort } from "./helpers/profile-capacity-observation.mjs";

assert.equal(process.env.MASKPILOT_PRESSURE_RUN, "1", "Resource pressure must be explicitly enabled");
const integer = (key, fallback, min, max) => {
  const raw = process.env[key] ?? String(fallback);
  assert.match(raw, /^(0|[1-9]\d*)$/u);
  const value = Number(raw); assert.ok(Number.isSafeInteger(value) && value >= min && value <= max, `${key} exceeds fixture bounds`); return value;
};
const count = integer("MASKPILOT_PRESSURE_PROFILES", 16, 2, 16);
const seconds = integer("MASKPILOT_PRESSURE_SECONDS", 120, 120, 600);
const bytesPerOwner = 128 * 1024 ** 2;
const paths = { 122: process.env.MASKPILOT_CAPACITY_CHROMIUM_122, 149: process.env.MASKPILOT_CAPACITY_CHROMIUM_149 };
for (const value of Object.values(paths)) assert.ok(typeof value === "string" && value.length > 0, "Both owned kernel paths are required");
const delay = ms => new Promise(done => setTimeout(done, ms));
const errorRecord = error => ({ name: error?.name, message: error?.message, code: error?.code, killed: error?.killed, signal: error?.signal,
  ...(error instanceof AggregateError ? { errors: error.errors.map(errorRecord) } : {}) });

test("bounded mixed owned122149 CPU and committed-memory pressure preserves owner state and normal release", { timeout: (seconds + count * 120 + 300) * 1000 }, async () => {
  const prefix = "maskpilot-profile-pressure-", root = await mkdtemp(join(tmpdir(), prefix));
  const artifact = artifactPath("tests", `product-profile-pressure-${Date.now()}-${process.pid}.json`);
  const report = { validationType: "real product-path", entry: "Local API Profile lifecycle and owned native page/Worker", root,
    configuration: { count, seconds, bytesPerOwner, workersPerOwner: 1, paths }, status: "running", startedAt: new Date().toISOString(), observations: [], receipts: [], auxiliaryRequests: [] };
  const profiles = [], admitted = new Set(); let api, failure, observerFailure, origin;
  const archive = () => writeFile(artifact, JSON.stringify(report, null, 2));
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, "http://fixture.invalid");
      if (url.pathname === "/favicon.ico") { report.auxiliaryRequests.push({ path: url.pathname, at: new Date().toISOString() }); response.writeHead(204); response.end(); return; }
      const owner = url.searchParams.get("owner"), profile = profiles.find(row => row.id === owner);
      assert.ok(profile, "Unknown pressure owner route: " + url.pathname);
      if (url.pathname === "/worker.js") {
        response.writeHead(200, { "content-type": "text/javascript" });
        response.end(`const bytes=new Uint8Array(${bytesPerOwner}).fill(${profile.marker});let rounds=0,sum=0,stopped=false;onmessage=e=>{if(e.data==='stop')stopped=true};function work(){if(stopped){close();return}const until=performance.now()+100;do{for(let i=0;i<10000;i++)sum=(Math.imul(sum,1664525)+i+1013904223)|0}while(performance.now()<until);let valid=true;for(let i=0;i<bytes.length;i+=1048576)valid=valid&&bytes[i]===${profile.marker};postMessage({owner:${JSON.stringify(owner)},rounds:++rounds,size:bytes.length,valid,sum});setTimeout(work,0)}work();`); return;
      }
      assert.ok((request.headers.cookie ?? "").split("; ").includes("pressure-owner=" + owner));
      if (url.pathname === "/pulse") { report.receipts.push({ at: new Date().toISOString(), owner }); response.end("accepted"); return; }
      response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
      response.end(`<!doctype html><title>Bounded native pressure</title><script>const owner=${JSON.stringify(owner)};window.pressurePrior=localStorage.getItem('pressure-owner');localStorage.setItem('pressure-owner',owner);window.pressureStart=()=>{window.pressureState={owner,rounds:0};window.pressureWorker=new Worker('/worker.js?owner='+encodeURIComponent(owner));pressureWorker.onmessage=e=>window.pressureState=e.data;pressureWorker.onerror=()=>window.pressureState={owner,error:'worker failed'};return true};window.pressureRead=async()=>{if(localStorage.getItem('pressure-owner')!==owner)throw Error('Owner changed');if(!(await fetch('/pulse?owner='+encodeURIComponent(owner))).ok)throw Error('Receipt failed');return window.pressureState};window.pressureStop=()=>{pressureWorker.terminate();return localStorage.getItem('pressure-owner')===owner};</script>`);
    } catch (error) { observerFailure ??= error; if (!response.headersSent) response.writeHead(500); response.end("Pressure observation failed"); }
  });
  const call = async (path, method = "GET", body, expected = 200) => {
    const response = await api.request(path, { method, body }); assert.equal(response.status, expected, JSON.stringify(response.body)); return response.body;
  };
  async function resource(phase) {
    const value = await observeCapacityResources(root, api.child.pid);
    assert.ok(value.freePhysicalBytes >= Math.max(8 * 1024 ** 3, value.totalPhysicalBytes * .1), "Pressure memory headroom floor reached");
    report.observations.push({ phase, ...value }); return value;
  }
  async function stop(profile) {
    profile.page?.close(); profile.page = undefined;
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} }), profile.id);
    admitted.delete(profile.id);
  }
  async function cleanupOwner(profile) {
    const row = (await call("/v1/profiles")).profiles.find(value => value.id === profile.id);
    if (row?.status === "failed" && !row.availableActions.includes("stop")) return;
    await stop(profile);
  }
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done)); origin = `http://127.0.0.1:${server.address().port}`;
    api = await startLocalApi(root, { ipc: true });
    const initial = await resource("initial");
    assert.ok(initial.freePhysicalBytes - count * bytesPerOwner >= Math.max(8 * 1024 ** 3, initial.totalPhysicalBytes * .1));
    for (let index = 0; index < count; index++) {
      const profile = { id: basename(root) + "-" + index, major: index % 2 ? 149 : 122, marker: index + 1, previousRounds: 0 };
      profiles.push(profile);
      await call("/v1/profiles", "POST", { profile: { id: profile.id, name: "Pressure owner " + index, fingerprintId: profile.id + "-fp", browserStorageId: profile.id + "-bs", proxyId: profile.id + "-proxy", runtimeSettingsId: profile.id + "-rs",
        initialCookies: [{ name: "pressure-owner", value: profile.id, url: origin, httpOnly: true, expires: Math.floor(Date.now() / 1000) + 86400 }] } }, 201);
      await call(`/v1/runtime-settings/${profile.id}-rs`, "PATCH", { runtimeSettings: { mode: "headless", paths: { productExecutablePath: paths[profile.major] } } });
    }
    await mapCapacity(profiles, 4, async profile => {
      profile.port = await prepareCapacityPort(port => call(`/v1/runtime-settings/${profile.id}-rs`, "PATCH", { runtimeSettings: { launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] } } }));
      admitted.add(profile.id);
      assert.equal((await call(`/v1/profiles/${profile.id}/launch`, "POST", {}, 202)).profile.status, "running");
      profile.page = await connectChromiumPage(profile.port);
      profile.engine = (await profile.page.send("Browser.getVersion")).product; assert.match(profile.engine, new RegExp(`^Chrome/${profile.major}\\.`));
      await navigateChromiumFixture(profile.page, `${origin}/?owner=${profile.id}`); assert.equal(await profile.page.evaluate("window.pressurePrior"), null);
    });
    const baseline = await resource("pre-allocation");
    await mapCapacity(profiles, 16, profile => profile.page.evaluate("window.pressureStart()"));
    const start = performance.now();
    do {
      await delay(Math.min(10000, Math.max(1, seconds * 1000 - (performance.now() - start))));
      await mapCapacity(profiles, 4, async profile => {
        const state = await profile.page.evaluate("window.pressureRead()");
        assert.equal(state.owner, profile.id); assert.equal(state.error, undefined); assert.equal(state.size, bytesPerOwner); assert.equal(state.valid, true);
        assert.ok(Number.isSafeInteger(state.rounds) && state.rounds > profile.previousRounds, "Every dedicated Worker must make actual progress"); profile.previousRounds = state.rounds;
      });
      assert.equal(observerFailure, undefined);
      const rows = (await call("/v1/profiles")).profiles;
      for (const profile of profiles) assert.equal(rows.find(row => row.id === profile.id)?.status, "running");
      await resource("pressure");
      console.log(JSON.stringify({ pressure: "heartbeat", active: profiles.length, elapsedSeconds: Math.round((performance.now() - start) / 1000), minimumWorkerRounds: Math.min(...profiles.map(row => row.previousRounds)) }));
    } while (performance.now() - start < seconds * 1000);
    report.actualPressureSeconds = (performance.now() - start) / 1000;
    const last = report.observations.at(-1), baselineRows = new Map(baseline.rows.map(row => [row.pid, row]));
    const cpuMs = last.rows.reduce((sum, row) => { const prior = baselineRows.get(row.pid); return sum + (prior?.startedAt === row.startedAt ? Math.max(0, row.cpuMs - prior.cpuMs) : 0); }, 0);
    const measuredMs = Date.parse(last.at) - Date.parse(baseline.at);
    report.pressureResult = { cpuMs, measuredMs, equivalentCpuCores: cpuMs / measuredMs, logicalProcessors: last.logicalProcessors,
      committedMemoryIncreaseBytes: last.privateBytes - baseline.privateBytes, finalPrivateBytes: last.privateBytes, minimumFreePhysicalBytes: Math.min(...report.observations.map(row => row.freePhysicalBytes)) };
    assert.ok(measuredMs > 0 && cpuMs >= seconds * 500, "Scoped processes must perform at least half a core of actual CPU work");
    assert.ok(report.pressureResult.committedMemoryIncreaseBytes >= count * bytesPerOwner * .75, "Touched retained allocation must appear in actual native private memory");
    await mapCapacity(profiles, 4, async profile => assert.equal(await profile.page.evaluate("window.pressureStop()"), true));
    await mapCapacity(profiles, 4, stop); await assertNativeFixtureRootAbsent(root);
    report.finalOwners = profiles.map(({ page, ...profile }) => profile); report.status = "passed"; report.endedAt = new Date().toISOString();
  } catch (error) { failure = error; report.status = "failed"; report.failure = errorRecord(error); throw error; }
  finally {
    try {
      await cleanupNativeApiFixture({ root, prefix, api, failure, before: [
        ...profiles.map(profile => () => profile.page?.close()), ...profiles.filter(profile => admitted.has(profile.id)).map(profile => () => cleanupOwner(profile))
      ], after: [() => { server.closeAllConnections(); return new Promise((done, reject) => server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done())); }] });
      report.cleanupAcknowledged = true;
    } catch (error) { report.cleanupAcknowledged = false; report.cleanupFailure = errorRecord(error); throw error; }
    finally { await archive(); }
  }
});
