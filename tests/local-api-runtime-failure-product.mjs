import { artifactPath } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, readFile, readdir, writeFile, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, connectChromiumWebSocket, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { createNetworkShutdownPause } from "./helpers/native-network-shutdown-control.mjs";
import { cleanupNativeApiFixture, assertNativeFixtureRootAbsent, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";

async function availablePort() {
  const server = createPortServer(); await new Promise(done => server.listen(0, "127.0.0.1", done));
  const port = server.address().port; await new Promise(done => server.close(done)); return port;
}

test("actual native crash and forced close retain failure state while confirmed normal Stop preserves committed browser data", { timeout: 180000 }, async () => {
  assert.ok(process.env.MASKPILOT_CHROMIUM_PATH, "Select the exact owned native executable.");
  const prefix = "maskpilot-runtime-failure-", root = await mkdtemp(join(tmpdir(), prefix));
  let websiteRequests = 0;
  const server = createServer((_request, response) => { websiteRequests++; response.writeHead(200, { "content-type": "text/html" }); response.end("<!doctype html><title>Runtime persistence</title>"); });
  let api, page, failure;
  const evidence = [];
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    const origin = `http://127.0.0.1:${server.address().port}`, port = await availablePort();
    const originalOptions = process.env.NODE_OPTIONS, originalRoot = process.env.MASKPILOT_EXIT_FIXTURE_ROOT;
    try {
      process.env.NODE_OPTIONS = `${originalOptions ?? ""} --import ${pathToFileURL(fileURLToPath(new URL("./helpers/runtime-exit-control-preload.mjs", import.meta.url))).href}`;
      process.env.MASKPILOT_EXIT_FIXTURE_ROOT = root;
      api = await startLocalApi(root, { ipc: true });
    } finally {
      if (originalOptions === undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS = originalOptions;
      if (originalRoot === undefined) delete process.env.MASKPILOT_EXIT_FIXTURE_ROOT; else process.env.MASKPILOT_EXIT_FIXTURE_ROOT = originalRoot;
    }
    const call = async (route, method = "GET", body, status = 200) => {
      const result = await api.request(route, { method, body }); assert.equal(result.status, status, JSON.stringify(result.body)); return result.body;
    };
    await call("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { mode: "headless", launchArgs: {
      allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${port}`]
    } } });
    await call("/v1/profiles/profile-1", "PATCH", { profile: { startupUrl: origin + "/configured-root" } });
    const files = ["fingerprints", "browserStorage", "proxies", "runtimeSettings"].map(dataset => join(root, "persistence", dataset + ".json"));
    const bytes = await Promise.all(files.map(file => readFile(file)));
    const logs = async () => (await call("/v1/profiles/profile-1/launch-logs")).launchLogs;
    const profile = async () => (await call("/v1/profiles")).profiles.find(row => row.id === "profile-1");
    const baseline = await profile();
    const launch = async mode => {
      await writeFile(join(root, "runtime-exit-case.json"), JSON.stringify({ mode }));
      assert.equal((await call("/v1/profiles/profile-1/launch", "POST", {}, 202)).profile.status, "running");
      page = await connectChromiumPage(port); await navigateChromiumFixture(page, origin);
    };
    const retained = async () => {
      assert.equal(await page.evaluate("localStorage.getItem('stable-exit')"), "before");
      assert.match(await page.evaluate("document.cookie"), /(?:^|; )stable-exit=before(?:;|$)/u);
    };
    const exitReceipt = async mode => {
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline) {
        const rows = await Promise.all((await readdir(root)).filter(name => name.startsWith("native-exit-")).map(async name => JSON.parse(await readFile(join(root, name), "utf8"))));
        const receipt = rows.find(row => row.mode === mode);
        if (receipt) {
          assert.equal(await realpath(receipt.executable), await realpath(process.env.MASKPILOT_CHROMIUM_PATH));
          assert.deepEqual(receipt.environmentProjection, { managerVariablesAbsent: true, loaderAndKeyLogAbsent: true });
          await assertNativeFixtureRootAbsent(root); evidence.push(receipt); return receipt;
        }
        await new Promise(done => setTimeout(done, 50));
      }
      throw new Error("Independent actual native exit was not observed.");
    };
    await launch("normal");
    await page.evaluate("localStorage.setItem('stable-exit','before');document.cookie='stable-exit=before; Max-Age=86400; Path=/';true");
    page.close(); page = undefined;
    assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }), "profile-1");
    assert.equal((await exitReceipt("normal")).code, 0);
    await launch("crash"); await retained();
    await page.send("Browser.crash").catch(() => {}); page.close(); page = undefined;
    assert.notEqual((await exitReceipt("crash")).code, 0);
    const crashed = await profile(); assert.equal(crashed.status, "crashed"); assert.equal(crashed.runtimeAvailability, "inactive");
    assert.deepEqual(crashed.references, baseline.references); assert.equal(crashed.name, baseline.name);
    assert.ok((await logs()).some(row => row.errorCode === "MP_PROFILE_RUNTIME_CRASHED"));
    const logCount = (await logs()).length; await profile(); assert.equal((await logs()).length, logCount, "Repeated status reads must not duplicate crash events.");
    await launch("blocked-close"); await retained(); page.close(); page = undefined;
    const refused = await call("/v1/profiles/profile-1/stop", "POST", {}, 503);
    assert.equal(refused.profile.status, "crashed"); assert.equal(refused.profile.runtimeAvailability, "inactive");
    assert.deepEqual(JSON.parse(await readFile(join(root, "close-transport-fault.json"), "utf8")), { mode: "blocked-close", actualMethod: "Browser.close", sent: false });
    assert.notEqual((await exitReceipt("blocked-close")).code, 0);
    assert.ok((await logs()).some(row => row.errorCode === "MP_RUNTIME_ABNORMAL_EXIT"));
    assert.equal(api.child.exitCode, null, "A failed normal Stop must retain the manager for inspection and recovery.");
    assert.deepEqual(await Promise.all(files.map(file => readFile(file))), bytes);
    assert.deepEqual(await readdir(join(root, "runtime-configs")), []);
    for (const mode of ["root-missing", "root-malformed", "root-version", "root-foreign-profile", "root-missing-profile", "root-fingerprint-type", "root-foreign-mobile"]) {
      const before = websiteRequests, previous = new Set((await logs()).map(row => row.id));
      await writeFile(join(root, "runtime-exit-case.json"), JSON.stringify({ mode }));
      const rejected = await call("/v1/profiles/profile-1/launch", "POST", {}, 503);
      assert.equal(rejected.profile.status, "failed"); assert.equal(websiteRequests, before);
      assert.deepEqual(JSON.parse(await readFile(join(root, `configuration-fault-${mode}.json`), "utf8")), { mode, actualProducerValid: true, interventionApplied: true });
      const current = (await logs()).filter(row => !previous.has(row.id));
      const expected = mode === "root-foreign-mobile" ? "MP_RUNTIME_CONFIGURATION_MISMATCH" : "MP_RUNTIME_CONFIGURATION_UNAVAILABLE";
      assert.ok(current.some(row => row.errorCode === expected), JSON.stringify(current));
      await exitReceipt(mode); assert.deepEqual(await readdir(join(root, "runtime-configs")), []);
      assert.deepEqual(await Promise.all(files.map(file => readFile(file))), bytes);
    }
    await launch("recovered"); await retained(); page.close(); page = undefined;
    assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }), "profile-1");
    assert.equal((await exitReceipt("recovered")).code, 0);
    await api.shutdown(); api = await startLocalApi(root, { ipc: true });
    assert.equal((await profile()).status, "stopped");
    assert.deepEqual(await Promise.all(files.map(file => readFile(file))), bytes);
    await api.shutdown();
    console.log(JSON.stringify({ validationType: "real product-path with explicit native crash and close-transport fault controls", entry: "Local API/Profile/owned native -> actual exit -> persistent lifecycle -> normal restart", evidence,
      committedBrowserStateRetained: true, normalStopRequiresExitZero: true, forcedStopStatus: 503, forcedProfileState: "crashed", noDataReset: true,
      invalidNativeRootsRefusedBeforeNavigation: 7,
      normalServiceExit: 0, formalDesktopWindowCloseProven: false }));
  } catch (error) { failure = error; throw error; }
  finally { await cleanupNativeApiFixture({ root, prefix, api, failure, before: [() => page?.close()], after: [() => new Promise(done => { server.closeAllConnections(); server.close(done); })] }); }
});

for (const { closeMode, holdMs, deadlineFailure } of [
  { closeMode: "profile-stop", holdMs: 6000, deadlineFailure: false },
  { closeMode: "native-close-with-permission", holdMs: 6000, deadlineFailure: false },
  { closeMode: "profile-stop-native-deadline", holdMs: 11500, deadlineFailure: true },
  { closeMode: "native-close-with-permission-native-deadline", holdMs: 11500, deadlineFailure: true }
]) {
test(`${closeMode} permits native Network Service flush beyond a premature cutoff and preserves state after restart`, { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-network-flush-")), id = "flush-" + basename(root), fp = id + "-fp", settings = id + "-rs";
  const evidence = { validationType: "real product-path with fixture-only exact owned Network Service pause", phases: [] };
  const server = createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html" });
    response.end('<!doctype html><title>Native flush</title><script>window.requestCookie=' + JSON.stringify(request.headers.cookie ?? "") + '</script>');
  });
  let api, page, browser, control, failure, running = false;
  const gatedStop = deadlineFailure && closeMode.startsWith("profile-stop");
  const save = () => writeFile(artifactPath("tests", `network-flush-${closeMode}-${process.pid}.json`), JSON.stringify(evidence, null, 2));
  const startApi = async () => {
    if (!gatedStop) return startLocalApi(root, { ipc: true });
    const priorOptions = process.env.NODE_OPTIONS, priorRoot = process.env.MASKPILOT_STOP_PAUSE_ROOT;
    try {
      process.env.NODE_OPTIONS = [priorOptions, "--import=" + new URL("./helpers/native-network-stop-pause-preload.mjs", import.meta.url).href].filter(Boolean).join(" ");
      process.env.MASKPILOT_STOP_PAUSE_ROOT = root;
      return await startLocalApi(root, { ipc: true });
    } finally {
      if (priorOptions === undefined) delete process.env.NODE_OPTIONS; else process.env.NODE_OPTIONS = priorOptions;
      if (priorRoot === undefined) delete process.env.MASKPILOT_STOP_PAUSE_ROOT; else process.env.MASKPILOT_STOP_PAUSE_ROOT = priorRoot;
    }
  };
  const controllerReceipt = async name => {
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      try { const value = JSON.parse(await readFile(join(root, name), "utf8")); assert.notEqual(value.setupError, true, "Controlled native Stop pause setup failed."); return value; }
      catch (error) { if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error; }
      await new Promise(done => setTimeout(done, 25));
    }
    throw new Error("Controlled native Stop pause receipt is unavailable.");
  };
  const call = async (path, method = "GET", body, expected = 200) => { const result = await api.request(path, { method, body,
    // The fault observer must outlive the native10s deadline; product budgets stay unchanged.
    ...(deadlineFailure && method === "GET" ? { timeoutMs: 20000 } : {}) });
    if (result.status !== expected) { evidence.rejectedResponse = { path, status: result.status, body: result.body }; await save(); }
    assert.equal(result.status, expected, JSON.stringify(result.body)); return result.body; };
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done)); const origin = `http://127.0.0.1:${server.address().port}`, port = await availablePort();
    api = await startApi();
    await call("/v1/profiles", "POST", { profile: { id, name: "Native flush", fingerprintId: fp, browserStorageId: id + "-bs", proxyId: id + "-px", runtimeSettingsId: settings, startupUrl: origin } }, 201);
    await call(`/v1/proxies/${id}-px`, "PATCH", { proxy: { type: "direct" } });
    if (closeMode.startsWith("native-close-with-permission")) {
      await call(`/v1/fingerprints/${fp}`, "PATCH", { fingerprint: { schema: { capabilities: { permissions: [{ name: "geolocation", state: "granted", origin }] } } } });
    }
    await call(`/v1/runtime-settings/${settings}`, "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${port}`] } } });
    if (deadlineFailure) {
      running = true; assert.equal((await call(`/v1/profiles/${id}/launch`, "POST", {}, 202)).profile.status, "running");
      page = await connectChromiumPage(port);
      await page.evaluate("document.cookie='native-before=committed; Path=/; Max-Age=3600';localStorage.setItem('native-before','committed');true");
      page.close(); page = undefined;
      assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id); running = false;
      await assertNativeFixtureRootAbsent(root); evidence.phases.push("prior-state-normally-committed"); await save();
    }
    running = true; assert.equal((await call(`/v1/profiles/${id}/launch`, "POST", {}, 202)).profile.status, "running");
    page = await connectChromiumPage(port);
    if (closeMode.startsWith("native-close-with-permission")) {
      assert.equal(await page.evaluate("navigator.permissions.query({name:'geolocation'}).then(value=>value.state)"), "granted");
      evidence.explicitNativePermission = "granted";
    }
    await page.evaluate("(()=>{document.cookie='native-flush=retained; Path=/; Max-Age=3600';localStorage.setItem('native-flush','retained');return true})()");
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); browser = await connectChromiumWebSocket(version.webSocketDebuggerUrl);
    const info = (await browser.send("SystemInfo.getProcessInfo")).processInfo, main = info.filter(row => row.type === "browser"), network = info.filter(row => row.type === "network.mojom.NetworkService");
    assert.equal(main.length, 1); assert.equal(network.length, 1);
    page.close(); page = undefined;
    if (closeMode.startsWith("profile-stop")) { browser.close(); browser = undefined; }
    if (gatedStop) {
      await writeFile(join(root, "native-stop-pause.json"), JSON.stringify({ active: true, mainPid: main[0].id, networkPid: network[0].id,
        executablePath: api.connection.productExecutablePath, profileId: id, holdMs }), { flag: "wx" });
      control = { completed: controllerReceipt("native-stop-pause-completion.json").then(value => value.completion) };
      control.completed.catch(() => {});
      evidence.phases.push("exact-native-close-pause-gate-armed"); await save();
    } else {
      control = await createNetworkShutdownPause({ mainPid: main[0].id, networkPid: network[0].id, executablePath: api.connection.productExecutablePath, profileId: id, root, holdMs });
      evidence.activation = await control.activated; evidence.tool = control.build; await save();
    }
    const start = Date.now();
    if (closeMode.startsWith("profile-stop")) {
      const stopped = await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} });
      evidence.elapsedMs = Date.now() - start; evidence.stop = { status: stopped.status, profileStatus: stopped.body.profile?.status };
      if (gatedStop) {
        const dispatch = await controllerReceipt("native-stop-pause-activation.json"); evidence.dispatch = dispatch;
        evidence.activation = dispatch.activation; evidence.tool = dispatch.build;
        assert.equal(dispatch.actualMethod, "Browser.close"); assert.equal(dispatch.forwarded, true);
      }
      await save();
      if (deadlineFailure) { assert.equal(stopped.status, 503, JSON.stringify(stopped.body)); assert.equal(stopped.body.profile?.status, "failed"); }
      else assertProfileStopAcknowledged(stopped, id);
    } else {
      await browser.send("Browser.close"); browser.close(); browser = undefined;
      const deadline = Date.now() + 20000; let state;
      evidence.statusReads = [];
      do {
        state = (await call("/v1/profiles")).profiles.find(row => row.id === id);
        evidence.statusReads.push({ elapsedMs: Date.now() - start, status: state?.status });
        if (["stopped", "failed", "crashed"].includes(state?.status)) break;
        await new Promise(done => setTimeout(done, 100));
      } while (Date.now() < deadline);
      evidence.externalCloseStatus = state?.status; await save();
      assert.equal(state?.status, deadlineFailure ? "failed" : "stopped", "Native storage completion must determine the terminal state.");
    }
    evidence.elapsedMs ??= Date.now() - start; evidence.control = await control.completed; await save();
    running = false;
    assert.ok(evidence.elapsedMs > 3000); assert.equal(evidence.control.code, 0); assert.equal(evidence.control.invalid, false);
    const release = evidence.control.events.at(-1); assert.ok(release.suspended > 0); assert.equal(release.error, null);
    if (deadlineFailure) {
      assert.equal(release.resumed, 0); assert.equal(release.alreadyExited, release.suspended);
      assert.ok((await call(`/v1/profiles/${id}/launch-logs`)).launchLogs.some(row => row.errorCode === "MP_RUNTIME_NATIVE_SHUTDOWN_UNCONFIRMED"));
    } else { assert.equal(release.resumed, release.suspended); assert.equal(release.alreadyExited, 0); }
    await assertNativeFixtureRootAbsent(root); evidence.phases.push(deadlineFailure ? "native-deadline-failed-and-native-absent" : "slow-normal-stop-native-absent"); await save();
    await api.shutdown(); api = await startApi();
    running = true; assert.equal((await call(`/v1/profiles/${id}/launch`, "POST", {}, 202)).profile.status, "running");
    page = await connectChromiumPage(port);
    const actual = await page.evaluate("({cookie:document.cookie,storage:localStorage.getItem('native-flush'),before:localStorage.getItem('native-before'),requestCookie:window.requestCookie})");
    evidence.reopened = actual; await save();
    if (deadlineFailure) {
      assert.match(actual.cookie, /native-before=committed/u); assert.equal(actual.before, "committed"); assert.match(actual.requestCookie, /native-before=committed/u);
    } else { assert.match(actual.cookie, /native-flush=retained/u); assert.match(actual.requestCookie, /native-flush=retained/u); }
    assert.equal(actual.storage, "retained");
    page.close(); page = undefined;
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id); running = false;
    await assertNativeFixtureRootAbsent(root); evidence.phases.push("independent-restart-state-and-normal-stop"); await save();
    console.log(JSON.stringify({ validationType: evidence.validationType, entry: "Local API/Profile/Bridge/owned native close and independent service restart", closeMode, nativeProduct: version.Browser,
      elapsedMs: evidence.elapsedMs, genuineNativeFlushDelay: true, nativeDeadlineFailureReported: deadlineFailure, noTimerOrKillOverride: true,
      nativeClosePauseGate: gatedStop,
      ...(deadlineFailure ? { priorCommittedStateRetained: true } : { newStateAndFirstRequestRetained: true }), formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeApiFixture({ root, prefix: "maskpilot-network-flush-", api, failure, before: [
      async () => { if (control) evidence.control = await control.completed; }, () => page?.close(), () => browser?.close(),
      ...(running ? [async () => assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id)] : []), save
    ], after: [async () => { server.closeAllConnections(); await new Promise(done => server.close(done)); }] });
  }
});
}
