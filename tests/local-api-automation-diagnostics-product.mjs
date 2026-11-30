import "../scripts/artifacts/environment.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, connectChromiumWebSocket } from "./helpers/chromium-cdp.mjs";

async function availablePort() {
  const server = createNetServer();
  await new Promise(complete => server.listen(0, "127.0.0.1", complete));
  const port = server.address().port;
  await new Promise(complete => server.close(complete));
  return port;
}

test("Profile Diagnose records passive native automation facts with bounded command privacy", { timeout: 150000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-automation-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir()));
  assert.ok(basename(root).startsWith("maskpilot-automation-product-"));
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "text/html" });
    response.end("<!doctype html><title>Automation evidence fixture</title>");
  });
  const primary = { id: "profile-1", settings: "runtime-settings-1" };
  const independent = { id: "automation-independent", settings: "automation-independent-settings" };
  const running = new Map(), samples = [], savedReports = new Map();
  const privateValue = "automation-private-value";
  let api;
  async function configure(profile, automation) {
    profile.port ??= await availablePort();
    assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: {
      mode: "headless", launchArgs: { allowlist: ["*"], extraArgs: [`--remote-debugging-port=${profile.port}`,
        `--maskpilot-audit-private=${privateValue}`, ...(automation ? ["--enable-automation"] : [])] }
    } } })).status, 200);
  }
  async function launch(profile) {
    const result = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    if (result.body.profile?.status === "running") running.set(profile.id, undefined);
    assert.equal(result.status, 202, JSON.stringify(result.body));
    const page = await connectChromiumPage(profile.port);
    running.set(profile.id, page);
    await page.send("Page.navigate", { url: `http://127.0.0.1:${server.address().port}/context?profile=${profile.id}` });
    for (let attempt = 0; attempt < 50; attempt++) {
      if (await page.evaluate("document.title==='Automation evidence fixture'")) return page;
      await new Promise(complete => setTimeout(complete, 50));
    }
    assert.fail("Controlled diagnostic page did not load.");
  }
  async function stop(profile) {
    running.get(profile.id)?.close();
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${profile.id}/stop`, { method: "POST", body: {} }), profile.id);
    running.delete(profile.id);
  }
  async function state(page) {
    return page.evaluate("(async()=>({url:location.href,title:document.title,cookie:document.cookie,storage:localStorage.getItem('automation-state'),webdriver:navigator.webdriver,workers:navigator.serviceWorker?(await navigator.serviceWorker.getRegistrations()).length:null}))()");
  }
  function automationRows(report) {
    return report.rows.filter(row => row.kind === "observed" && ["navigator.webdriver", "automation command-line flags"].includes(row.label));
  }
  async function diagnose(profile, tag, expected, readable, stopped = false) {
    const page = running.get(profile.id);
    const beforePage = page ? await state(page) : undefined;
    const beforeSettings = (await api.request("/v1/runtime-settings")).body;
    const result = await api.request(`/v1/profiles/${profile.id}/diagnostics`, { method: "POST", body: {} });
    assert.equal(result.status, 202);
    const report = result.body.report, rows = automationRows(report);
    assert.equal(rows.length, 2);
    const webdriver = rows.find(row => row.label === "navigator.webdriver");
    const command = rows.find(row => row.label === "automation command-line flags");
    assert.equal(webdriver.actual, expected);
    assert.equal(webdriver.status, stopped ? "unverified" : "partial");
    assert.equal(webdriver.expected, undefined);
    assert.equal(command.expected, undefined);
    assert.ok(rows.every(row => row.requirementId === undefined && row.status !== "passed"));
    if (stopped) assert.match(webdriver.message, /No running|stopped|unavailable/);
    else assert.match(webdriver.source, /native isolated-reader.*session .*runtime plan .*collected/);
    if (readable) {
      assert.deepEqual(command.actual, ["enable-automation", "headless", "remote-debugging-port"]);
      assert.equal(command.status, "partial");
      assert.match(command.source, /native Browser.getBrowserCommandLine.*session .*runtime plan .*collected/);
    } else {
      assert.equal(command.actual, undefined); assert.equal(command.status, "unverified");
      assert.match(command.message, /unavailable|No running|stopped/);
    }
    const serialized = JSON.stringify(rows);
    for (const forbidden of [privateValue, "maskpilot-runtime-config", "user-data-dir", root, JSON.stringify(root).slice(1, -1)]) {
      assert.ok(!serialized.includes(forbidden), "Automation observations must exclude private command content.");
    }
    assert.notEqual(report.status, "passed", "These facts must not establish whole fingerprint or automation acceptance.");
    if (page) {
      assert.deepEqual(await state(page), beforePage, "Diagnose must preserve page getters, URL, storage and worker state.");
      assert.equal(report.rows.find(row => row.kind === "observed" && row.requirementId === "identity.userAgent").status, "passed");
    }
    assert.deepEqual((await api.request("/v1/runtime-settings")).body, beforeSettings, "Diagnose must not enable automation to obtain command access.");
    savedReports.set(report.reportId, { profileId: profile.id, report });
    samples.push({ profile: profile.id, tag, rows, diagnosticStatus: report.status });
    return report;
  }
  let fixtureFailure;
  try {
    await new Promise(complete => server.listen(0, "127.0.0.1", complete));
    api = await startLocalApi(root, { ipc: true });
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: independent.id, name: "Independent automation evidence", fingerprintId: "automation-independent-fingerprint",
      browserStorageId: "automation-independent-storage", proxyId: "automation-independent-proxy", runtimeSettingsId: independent.settings
    } } })).status, 201);
    await configure(primary, true); await configure(independent, false);
    const page = await launch(primary);
    assert.equal(await page.evaluate("navigator.webdriver"), true, "The controlled native automation state must actually be present.");
    await page.evaluate("localStorage.setItem('automation-state','retained');document.cookie='automation-state=retained; SameSite=Lax; Max-Age=3600'");
    const version = await (await fetch(`http://127.0.0.1:${primary.port}/json/version`)).json();
    const browser = await connectChromiumWebSocket(version.webSocketDebuggerUrl);
    try {
      const native = await browser.send("Browser.getBrowserCommandLine");
      assert.ok(native.arguments.includes(`--maskpilot-audit-private=${privateValue}`));
      assert.ok(native.arguments.some(value => value.startsWith("--maskpilot-runtime-config=")));
      assert.ok(native.arguments.some(value => value.startsWith("--user-data-dir=")));
    } finally { browser.close(); }
    await diagnose(primary, "native-positive", true, true);
    await diagnose(primary, "repeated", true, true);
    await page.evaluate("Object.defineProperty(navigator,'webdriver',{configurable:true,get:()=>false})");
    assert.equal(await page.evaluate("navigator.webdriver"), false);
    await diagnose(primary, "page-getter-tampered", true, true);
    const independentPage = await launch(independent);
    assert.equal(await independentPage.evaluate("navigator.webdriver"), false);
    await diagnose(independent, "independent-native-default", false, false);
    await configure(primary, false);
    await diagnose(primary, "immutable-running-flags", true, true);
    await stop(primary);
    await diagnose(primary, "stopped", undefined, false, true);
    await stop(independent);
    const retained = [...savedReports.values()].filter(value => value.profileId === primary.id);
    await api.stop(); api = await startLocalApi(root, { ipc: true });
    const history = (await api.request(`/v1/profiles/${primary.id}/diagnostics`)).body.reports;
    for (const saved of retained) {
      const stored = history.find(report => report.reportId === saved.report.reportId);
      assert.ok(stored, "Every primary diagnostic report must persist across API restart.");
      assert.deepEqual(stored, saved.report);
    }
    const restored = await launch(primary);
    assert.equal(await restored.evaluate("localStorage.getItem('automation-state')"), "retained");
    assert.ok((await restored.evaluate("document.cookie")).includes("automation-state=retained"));
    await diagnose(primary, "persisted-default-restoration", false, false);
    await stop(primary);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API Profile Diagnose/owned Chromium/Stop",
      isolatedNativeRead: true, pageAndSettingsPreserved: true, nativePrivateArgumentPositiveControl: true,
      noRawCommandDataPublished: true, nativeDefaultVisibilityRespected: true, persistedEvidenceAndBrowserState: true,
      fingerprintExpectationOrAutomationResistanceProven: false, formalDesktopWorkflowProven: false, samples }));
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-automation-product-",api,failure:fixtureFailure,before:[
      ...[...running.values()].map(page=>()=>page?.close()),
      ...[...running.keys()].map(id=>async()=>assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}}),id))
    ],after:[()=>server.listening?new Promise(done=>server.close(done)):undefined]});
  }
});
