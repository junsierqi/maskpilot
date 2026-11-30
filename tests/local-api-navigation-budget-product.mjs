import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";

test("native navigation shares its budget and a late page cannot lose or cross Profile state", { timeout: 120000 }, async () => {
  const prefix = "maskpilot-nav-budget-", root = await mkdtemp(join(tmpdir(), prefix));
  const requests = [], pendingResponses = new Map();
  let overStarted, overHeaders;
  const started = new Promise(done => { overStarted = done; });
  const headersWritten = new Promise(done => { overHeaders = done; });
  let sentOverHeaders = false;
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://fixture.invalid");
    if (url.pathname === "/favicon.ico") { response.writeHead(204); response.end(); return; }
    const owner = url.searchParams.get("owner");
    assert.ok(["primary", "peer"].includes(owner));
    requests.push({ path: url.pathname, owner, cookie: request.headers.cookie ?? "" });
    const reply = () => {
      pendingResponses.delete(response);
      response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store",
        "set-cookie": `budget-owner=${owner}; HttpOnly; SameSite=Lax; Path=/; Max-Age=3600` });
      response.end(`<!doctype html><title>Navigation ${owner}</title><p id="loaded">${owner}</p>`);
      if (url.pathname === "/over-budget") { sentOverHeaders = true; overHeaders(); }
    };
    if (url.pathname === "/over-budget") overStarted();
    const delay = url.pathname === "/slow" ? 5500 : url.pathname === "/over-budget" ? 13000 : 0;
    if (delay) {
      const timer = setTimeout(reply, delay); pendingResponses.set(response, timer);
      response.once("close", () => { clearTimeout(timer); pendingResponses.delete(response); });
    } else reply();
  });
  let api, failure; const live = new Set(), owners = new Map();
  async function call(path, method = "GET", body, expected = 200, timeoutMs) {
    const response = await api.request(path, { method, body, timeoutMs });
    assert.equal(response.status, expected, JSON.stringify(response.body)); return response;
  }
  const route = id => `/v1/profiles/${id}`;
  async function stopAll() {
    for (const id of [...live]) {
      const stopped = await api.request(route(id) + "/stop", { method: "POST", body: {} });
      assertProfileStopAcknowledged(stopped, id); live.delete(id);
    }
  }
  try {
    await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); });
    const origin = `http://127.0.0.1:${server.address().port}`;
    api = await startLocalApi(root, { ipc: true });
    for (const owner of ["primary", "peer"]) {
      const id = `navigation-${owner}-${randomUUID()}`; owners.set(owner, id);
      await call("/v1/profiles", "POST", { profile: { id, name: owner, fingerprintId: id + "-fp", proxyId: id + "-proxy",
        browserStorageId: id + "-storage", runtimeSettingsId: id + "-settings" } }, 201);
      await call(`/v1/runtime-settings/${id}-settings`, "PATCH", { runtimeSettings: { mode: "headless" } });
      live.add(id);
      const launched = await call(route(id) + "/launch", "POST", {}, 202);
      assert.equal(launched.body.profile.status, "running");
      await call(route(id) + "/browser-control", "POST", { action: "navigate", url: origin + "/state?owner=" + owner }, 200, 20000);
    }
    const primary = owners.get("primary"), peer = owners.get("peer");
    await call(route(primary) + "/browser-control", "POST", { action: "navigate", url: origin + "/slow?owner=primary" }, 200, 20000);
    const late = call(route(primary) + "/browser-control", "POST", { action: "navigate", url: origin + "/over-budget?owner=primary" }, 503, 20000);
    await started;
    const peerPage = await call(route(peer) + "/browser-control", "POST", { action: "pageState" });
    assert.equal(peerPage.body.pageState.title, "Navigation peer");
    const unconfirmed = await late;
    assert.equal(unconfirmed.body.error.details.reason, "browser-control-timeout");
    assert.equal(unconfirmed.body.error.details.outcome, "unconfirmed");
    assert.equal(sentOverHeaders, false, "The navigation budget must expire before the delayed response");
    const rows = (await call("/v1/profiles")).body.profiles;
    for (const id of [primary, peer]) {
      const row = rows.find(value => value.id === id); assert.equal(row.status, "running");
      assert.equal(row.runtimeAvailability, "owned"); assert.ok(row.availableActions.includes("stop"));
    }
    await headersWritten;
    const loaded = await call(route(primary) + "/browser-control", "POST", { action: "waitForSelector", selector: "#loaded", timeoutMs: 2000 });
    assert.equal(loaded.body.wait.found, true);
    for (const [owner, id] of owners) {
      const cookies = (await call(`/v1/browser-storage/${id}-storage/export-cookies`, "POST", {})).body.result.cookies;
      const cookie = cookies.find(value => value.name === "budget-owner");
      assert.equal(cookie.value, owner); assert.equal(cookie.httpOnly, true);
    }
    assert.equal(requests.filter(value => value.path === "/over-budget").length, 1, "A timed-out action must not be retried");
    await stopAll();
    live.add(primary);
    assert.equal((await call(route(primary) + "/launch", "POST", {}, 202)).body.profile.status, "running");
    const reopened = (await call(`/v1/browser-storage/${primary}-storage/export-cookies`, "POST", {})).body.result.cookies;
    assert.equal(reopened.find(value => value.name === "budget-owner")?.value, "primary");
    await stopAll();
    console.log(JSON.stringify({ navigationBudget: "accepted", profiles: 2, delayedResponseMs: 5500,
      overBudgetResponseMs: 13000, lateRequestCount: 1, peerIndependent: true, normalReopen: true }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeApiFixture({ root, prefix, api, failure, before: [stopAll], after: [async () => {
      for (const [response, timer] of pendingResponses) { clearTimeout(timer); response.destroy(); }
      server.closeAllConnections(); await new Promise((done, reject) => server.close(error => error ? reject(error) : done()));
    }] });
  }
});
