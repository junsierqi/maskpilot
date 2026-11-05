import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { startLocalApi } from "./local-api-process.mjs";
import { connectChromiumPage } from "./chromium-cdp.mjs";

export async function withMediaPolicyFixture(run) {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-media-migration-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-media-migration-product-"));
  const server = createServer((_request, response) => { response.writeHead(200, { "Content-Type": "text/html" }); response.end("<!doctype html><title>Native media migration</title>"); });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${server.address().port}`, fingerprintPath = join(root, "persistence", "fingerprints.json");
  let api; const running = new Set(), connections = new Map();
  const request = async (...args) => {
    const result = await api.request(...args);
    if (args[0].endsWith("/launch") && result.body.profile?.status === "running") running.add(result.body.profile.id);
    return result;
  };
  async function restart() { await api?.stop(); api = await startLocalApi(root); }
  async function fingerprint(profile) {
    const result = await request("/v1/fingerprints"); assert.equal(result.status, 200);
    return result.body.fingerprints.find(value => value.id === profile.fp);
  }
  async function create(id, media) {
    const profile = { id, fp: `${id}-fp`, settings: `${id}-settings` };
    const created = await request("/v1/fingerprints", { method: "POST", body: { fingerprint: { id: profile.fp, name: "Media migration", schema: { media } } } });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    assert.equal((await request("/v1/profiles", { method: "POST", body: { profile: { id, name: "Media migration", fingerprintId: profile.fp,
      browserStorageId: `${id}-storage`, proxyId: `${id}-proxy`, runtimeSettingsId: profile.settings } } })).status, 201);
    const listener = createServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done)); profile.port = listener.address().port; await new Promise(done => listener.close(done));
    assert.equal((await request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: { mode: "headless", launchArgs: {
      allowlist: ["--remote-debugging-port=*", "--use-fake-device-for-media-stream"], extraArgs: [`--remote-debugging-port=${profile.port}`, "--use-fake-device-for-media-stream"]
    } } } })).status, 200);
    return profile;
  }
  async function launch(profile) {
    const result = await request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    if (result.body.profile?.status === "running") running.add(profile.id);
    assert.equal(result.status, 202, JSON.stringify(result.body));
    const cdp = await connectChromiumPage(profile.port); connections.set(profile.id, cdp); await cdp.send("Page.navigate", { url: origin });
    for (let i = 0; i < 40 && !(await cdp.evaluate('document.title === "Native media migration"')); i++) await new Promise(done => setTimeout(done, 50));
    assert.equal(await cdp.evaluate("document.title"), "Native media migration"); return cdp;
  }
  async function observe(profile, policy, checkPlan = true) {
    const actual = await connections.get(profile.id).evaluate("(async()=>{const devices=await navigator.mediaDevices.enumerateDevices();return {count:devices.length,kinds:devices.map(device=>device.kind)}})()");
    if (policy === "empty") assert.equal(actual.count, 0); else { assert.ok(actual.count > 0); assert.ok(actual.kinds.includes("videoinput")); }
    if (checkPlan) {
      const result = await request(`/v1/profiles/${profile.id}/diagnostics`, { method: "POST", body: {} }); assert.equal(result.status, 202);
      assert.equal(result.body.report.rows.find(row => row.kind === "planned" && row.requirementId === "media.mediaDevices")?.expected, policy);
    }
  }
  async function stop(profile) {
    connections.get(profile.id)?.close(); connections.delete(profile.id);
    assert.equal((await request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} })).status, 202); running.delete(profile.id);
  }
  async function patch(profile, media) {
    return request(`/v1/fingerprints/${profile.fp}`, { method: "PATCH", body: { fingerprint: { schema: { media } } } });
  }
  try {
    await restart();
    await run({ root, fingerprintPath, request, restart, fingerprint, create, launch, observe, stop, patch,
      stopApi: () => api.stop(), getConnection: profile => connections.get(profile.id) });
  } finally {
    for (const connection of connections.values()) connection.close();
    for (const id of running) await api?.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }).catch(() => {});
    await api?.stop(); await new Promise(done => server.close(done)); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
}

