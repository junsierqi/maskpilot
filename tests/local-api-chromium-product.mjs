import "../scripts/artifacts/environment.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { workletContextSnapshot, workletSnapshotIssues } from "../scripts/chromium/worklet-observation.mjs";

test("Local API Profile execution observes native values and preserves live diagnostic history", async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-native-product-"));
  const requests = [];
  const echo = createServer((request, response) => {
    requests.push(request.headers);
    if (request.url === "/poisoned-diagnostics") {
      response.writeHead(200, { "content-type": "text/html" });
      response.end(`<!doctype html><title>Native diagnostic reader</title><script>
        window.diagnosticGetterCalls = 0;
        Object.defineProperty(navigator, "userAgent", { get() { window.diagnosticGetterCalls++; return "page-defined-diagnostic-agent"; } });
        Object.defineProperty(navigator, "language", { get() { throw new Error("Page language getter"); } });
        Intl.DateTimeFormat = function() { throw new Error("Page Intl override"); };
      </script>`);
      return;
    }
    if (request.url === "/audio-worklet.js") {
      response.writeHead(200, { "content-type": "text/javascript" });
      response.end(`class Probe extends AudioWorkletProcessor {
        constructor() { super(); this.port.postMessage((${workletContextSnapshot.toString()})()); }
        process() { return false; }
      } registerProcessor("maskpilot-product-observation", Probe);`);
      return;
    }
    response.writeHead(200, { "content-type": "text/html", "accept-ch": "Sec-CH-UA-Platform-Version, Sec-CH-UA-Arch, Sec-CH-UA-Bitness" });
    response.end("<!doctype html><title>MaskPilot runtime diagnostics</title>");
  });
  let api;
  let cdp;
  let launched = false;
  const extraRunningProfiles = [];
  let fixtureFailure;
  try {
    await new Promise((complete) => echo.listen(0, "127.0.0.1", complete));
    const probe = createNetServer();
    await new Promise((complete) => probe.listen(0, "127.0.0.1", complete));
    const cdpPort = probe.address().port;
    await new Promise((complete) => probe.close(complete));
    api = await startLocalApi(root, { ipc: true });
    const ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 MaskPilotAudit/1.0";
    const fingerprint = await api.request("/v1/fingerprints/fingerprint-1", {
      method: "PATCH", body: { fingerprint: { schema: { browser: {
        majorVersion: 122, userAgent: ua, clientHintsPlatform: "Windows", clientHintsPlatformVersion: "10.0.0",
        clientHintsArchitecture: "x86", clientHintsBitness: "64", clientHintsMobile: false,
        clientHintsBrands: [{ brand: "MaskPilotAudit", version: "122" }, { brand: "Chromium", version: "122" }]
      }, locale: { locale: "fr-FR", languages: ["fr-FR", "fr"], timezone: "Europe/Paris" } } } }
    });
    assert.equal(fingerprint.status, 200, JSON.stringify(fingerprint.body));
    const settings = await api.request("/v1/runtime-settings/runtime-settings-1", {
      method: "PATCH", body: { runtimeSettings: { mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${cdpPort}`] } } }
    });
    assert.equal(settings.status, 200, JSON.stringify(settings.body));
    const launch = await api.request("/v1/profiles/profile-1/launch", { method: "POST", body: {} });
    assert.equal(launch.status, 202, JSON.stringify(launch.body));
    assert.equal(launch.body.profile.status, "running");
    launched = true;
    cdp = await connectChromiumPage(cdpPort);
    const url = `http://127.0.0.1:${echo.address().port}/`;
    await cdp.send("Page.navigate", { url });
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline && !await cdp.evaluate(`location.href === ${JSON.stringify(url)} && document.readyState === "complete"`)) {
      await new Promise((complete) => setTimeout(complete, 50));
    }
    const observed = await cdp.evaluate(`(async () => ({
      userAgent: navigator.userAgent,
      language: navigator.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      clientHints: await navigator.userAgentData.getHighEntropyValues(["platformVersion", "architecture", "bitness"])
    }))()`);
    assert.equal(observed.userAgent, ua);
    assert.equal(observed.language, "fr-FR");
    assert.equal(observed.timezone, "Europe/Paris");
    assert.equal(observed.clientHints.platformVersion, "10.0.0");
    assert.equal(observed.clientHints.architecture, "x86");
    assert.equal(observed.clientHints.bitness, "64");
    assert.equal(observed.clientHints.mobile, false);
    assert.ok(observed.clientHints.brands.some((brand) => brand.brand === "MaskPilotAudit"));
    assert.ok(requests.some((headers) => headers["user-agent"] === ua && headers["sec-ch-ua"]?.includes("MaskPilotAudit")));
    const worklet = await cdp.evaluate(`(async () => {
      const context = new OfflineAudioContext(1, 128, 48000);
      await context.audioWorklet.addModule(${JSON.stringify(`${url}audio-worklet.js`)});
      const node = new AudioWorkletNode(context, "maskpilot-product-observation");
      try {
        node.connect(context.destination);
        const snapshot = new Promise((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error("Product Worklet observation timed out.")), 3000);
          node.port.onmessage = event => { clearTimeout(timeout); resolve(event.data); };
          node.onprocessorerror = () => { clearTimeout(timeout); reject(new Error("Product Worklet processor error.")); };
        });
        const [result] = await Promise.all([snapshot, context.startRendering()]);
        return result;
      } finally { node.disconnect(); node.port.close(); }
    })()`);
    assert.equal(worklet.capabilities.navigatorAvailable, false, JSON.stringify(worklet));
    assert.match(worklet.notApplicable.navigator, /does not define navigator/);
    assert.equal(worklet.values.sampleRate, 48000);
    assert.deepEqual(workletSnapshotIssues(worklet, { timezone: "Europe/Paris", winterOffset: -60, summerOffset: -120 }), [], JSON.stringify(worklet));
    for (const id of ["occupied-port-profile", "oversized-native-profile"]) {
      const created = await api.request("/v1/profiles", { method: "POST", body: { profile: {
        id, name: id, fingerprintId: `${id}-fingerprint`, browserStorageId: `${id}-storage`, proxyId: `${id}-proxy`, runtimeSettingsId: `${id}-settings`
      } } });
      assert.equal(created.status, 201);
      await api.request(`/v1/runtime-settings/${id}-settings`, { method: "PATCH", body: { runtimeSettings: {
        mode: "headless", launchArgs: { extraArgs: id === "occupied-port-profile" ? [`--remote-debugging-port=${cdpPort}`] : [] }
      } } });
      if (id === "oversized-native-profile") {
        const oversized = await api.request(`/v1/fingerprints/${id}-fingerprint`, { method: "PATCH", body: { fingerprint: { schema: { browser: { userAgent: "x".repeat(1024 * 1024) } } } } });
        assert.equal(oversized.status, 200);
      }
      const rejected = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
      if (rejected.body.profile?.status === "running") extraRunningProfiles.push(id);
      assert.equal(rejected.status, 503, `${id} must not become a running Profile`);
      assert.equal(rejected.body.profile.status, "failed");
      assert.equal((await api.request("/v1/profiles/profile-1/runtime-status")).body.status, "running");
    }
    const configs = await readdir(join(root, "runtime-configs"));
    assert.equal(configs.length, 1);
    const configuration = JSON.parse(await readFile(join(root, "runtime-configs", configs[0]), "utf8"));
    assert.equal(configuration.fingerprint.clientHints.platformVersion, observed.clientHints.platformVersion);
    const diagnostics = await api.request("/v1/profiles/profile-1/diagnostics");
    assert.equal(diagnostics.status, 200);
    assert.ok(diagnostics.body.reports.every((report) => report.status !== "passed" && report.sections.observed > 0));
    assert.ok(diagnostics.body.reports.some((report) => report.rows.some((row) => row.status === "pending" && row.message?.includes("configuration is prepared"))));
    const live = await api.request("/v1/profiles/profile-1/diagnostics", { method: "POST", body: {} });
    assert.equal(live.status, 202);
    const liveRows = live.body.report.rows.filter((row) => row.kind === "observed");
    for (const [id, actual] of [["identity.userAgent", ua], ["locale.primary", "fr-FR"], ["locale.timezone", "Europe/Paris"]]) {
      const row = liveRows.find((row) => row.requirementId === id);
      assert.equal(row.actual, actual, JSON.stringify(row));
      assert.equal(row.status, "passed");
      assert.match(row.source, /session .*runtime plan .*collected/);
    }
    assert.equal(liveRows.find((row) => row.requirementId === "identity.clientHintsMetadata").status, "passed");
    assert.ok(liveRows.some((row) => row.status === "unverified" && row.message));
    assert.equal(await cdp.evaluate("location.href"), url, "Diagnose must preserve the user's current page");
    const changedUa = `${ua} UpdatedExpected`;
    assert.equal((await api.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { schema: { browser: { userAgent: changedUa } } } } })).status, 200);
    const mismatch = await api.request("/v1/profiles/profile-1/diagnostics", { method: "POST", body: {} });
    const mismatchRow = mismatch.body.report.rows.find((row) => row.kind === "observed" && row.requirementId === "identity.userAgent");
    assert.equal(mismatchRow.actual, ua);
    assert.equal(mismatchRow.expected, changedUa);
    assert.equal(mismatchRow.status, "failed");
    assert.equal(mismatch.body.report.status, "failed");
    const poisonedUrl = `${url}poisoned-diagnostics`;
    await cdp.send("Page.navigate", { url: poisonedUrl });
    const poisonDeadline = Date.now() + 5000;
    while (Date.now() < poisonDeadline && !await cdp.evaluate("document.readyState === 'complete' && window.diagnosticGetterCalls === 0")) {
      await new Promise(complete => setTimeout(complete, 50));
    }
    assert.equal(await cdp.evaluate("navigator.userAgent"), "page-defined-diagnostic-agent");
    assert.equal((await api.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { schema: { browser: { userAgent: "page-defined-diagnostic-agent" } } } } })).status, 200);
    const nativeReport = await api.request("/v1/profiles/profile-1/diagnostics", { method: "POST", body: {} });
    assert.equal(nativeReport.status, 202);
    for (const [id, actual] of [["identity.userAgent", ua], ["locale.primary", "fr-FR"], ["locale.timezone", "Europe/Paris"]]) {
      const row = nativeReport.body.report.rows.find(row => row.kind === "observed" && row.requirementId === id);
      assert.equal(row.actual, actual, JSON.stringify(row));
      assert.equal(row.status, id === "identity.userAgent" ? "failed" : "passed");
      assert.match(row.source, /native isolated-reader/);
    }
    assert.equal(await cdp.evaluate("window.diagnosticGetterCalls"), 1, "Native diagnostics must not invoke page-defined getters");
    assert.equal(await cdp.evaluate("location.href"), poisonedUrl, "Native diagnostics must preserve the current page");
    cdp.close();
    cdp = undefined;
    const stopped = await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} });
    assertProfileStopAcknowledged(stopped, "profile-1");
    assert.equal(stopped.body.status, "stopped");
    launched = false;
    assert.deepEqual(await readdir(join(root, "runtime-configs")), [], "Stopped sessions must release generated native files");
    const stoppedReport = await api.request("/v1/profiles/profile-1/diagnostics", { method: "POST", body: {} });
    assert.equal(stoppedReport.status, 202);
    assert.ok(stoppedReport.body.report.rows.filter((row) => row.kind === "observed").every((row) => row.status === "unverified" && row.actual === undefined && /No running/.test(row.message)));
    const invalid = await api.request("/v1/runtime-settings/runtime-settings-1", {
      method: "PATCH", body: { runtimeSettings: { paths: { productExecutablePath: join(root, "missing-product-browser.exe") } } }
    });
    assert.equal(invalid.status, 200);
    const failed = await api.request("/v1/profiles/profile-1/launch", { method: "POST", body: {} });
    assert.equal(failed.status, 503);
    assert.equal(failed.body.error.code, "MP_AUTOMATION_UNAVAILABLE");
    assert.equal(failed.body.profile.status, "failed");
    assert.equal(failed.body.status, "failed", "API must not claim running for a failed Profile launch");
    const failedStatus = await api.request("/v1/profiles/profile-1/runtime-status");
    assert.equal(failedStatus.body.status, "failed");
    assert.deepEqual(await readdir(join(root, "runtime-configs")), []);
    const beforeRestart = (await api.request("/v1/profiles/profile-1/diagnostics")).body.reports;
    await api.stop();
    api = await startLocalApi(root, { ipc: true });
    const afterRestart = (await api.request("/v1/profiles/profile-1/diagnostics")).body.reports;
    assert.deepEqual(afterRestart, beforeRestart, "Actual evidence and report dates must survive a Local API restart");
    const failedStoreId = "diagnostic-store-failure";
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: failedStoreId, name: failedStoreId, fingerprintId: `${failedStoreId}-fp`, browserStorageId: `${failedStoreId}-bs`, proxyId: `${failedStoreId}-proxy`, runtimeSettingsId: `${failedStoreId}-rs`
    } } })).status, 201);
    assert.equal((await api.request(`/v1/runtime-settings/${failedStoreId}-rs`, { method: "PATCH", body: { runtimeSettings: { mode: "headless" } } })).status, 200);
    const reportsPath = join(root, "persistence", "diagnosticReports.json");
    const storedReports = await readFile(reportsPath, "utf8");
    try {
      await writeFile(reportsPath, "{broken", "utf8");
      const failedStore = await api.request(`/v1/profiles/${failedStoreId}/launch`, { method: "POST", body: {} });
      if (failedStore.body.profile?.status === "running") extraRunningProfiles.push(failedStoreId);
      assert.equal(failedStore.status, 503);
      assert.equal(failedStore.body.profile?.status, "failed", JSON.stringify(failedStore.body));
      assert.equal(failedStore.body.status, "failed");
      assert.equal(failedStore.body.error.details.commandResult, "known");
      assert.deepEqual(failedStore.body.error.details.unavailableFields, ["diagnostics"]);
      assert.equal(failedStore.body.profile.diagnostics, undefined, "Unavailable report storage cannot become a fabricated summary");
      assert.deepEqual(await readdir(join(root, "runtime-configs")), [], "Report-save failure must release the launched browser's native configuration");
      assert.equal(await readFile(reportsPath, "utf8"), "{broken", "A corrupt diagnostics dataset must be preserved");
    } finally {
      await writeFile(reportsPath, storedReports, "utf8");
    }
    console.log(JSON.stringify({ status: "ok", path: "Local API -> Profile Core -> Browser Bridge -> Browser Carriers -> Runtime Adapter -> MaskPilot Chromium", observed, worklet,
      diagnostics: { reportId: live.body.report.reportId, observedValues: liveRows.filter((row) => row.actual !== undefined).length,
        mismatch: { actual: mismatchRow.actual, expected: mismatchRow.expected, status: mismatchRow.status },
        restoredReports: afterRestart.length, stoppedReason: stoppedReport.body.report.rows.find((row) => row.kind === "observed").message,
        preservedCurrentPage: true, pageGetterFalsePassPrevented: true, corruptStoreLaunchCleanup: true } }));
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-native-product-",api,failure:fixtureFailure,before:[
      ()=>cdp?.close(),
      ...[...extraRunningProfiles].map(id=>async()=>assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}}),id)),
      ...(launched?[async()=>assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop",{method:"POST",body:{}}),"profile-1")]:[])
    ],after:[()=>new Promise(done=>echo.close(done))]});
  }
});
