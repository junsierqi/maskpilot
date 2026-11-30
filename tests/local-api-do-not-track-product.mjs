import { artifactPath } from "../scripts/artifacts/paths.mjs";
import { resolve } from "node:path";
import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { assertNativeProfileAbsent, assertProfileStopAcknowledged, cleanupNativeFixture } from "./helpers/native-fixture-cleanup.mjs";

async function availablePort() {
  const listener = createPortServer();
  await new Promise(done => listener.listen(0, "127.0.0.1", done));
  const port = listener.address().port; await new Promise(done => listener.close(done)); return port;
}

function nativeFacts() {
  const getter = Object.getOwnPropertyDescriptor(Navigator.prototype, "doNotTrack")?.get;
  let receiverError;
  try { getter.call({}); } catch (error) { receiverError = error.name; }
  return { value: navigator.doNotTrack, own: Object.hasOwn(navigator, "doNotTrack"),
    nativeGetter: typeof getter === "function" && getter.toString().includes("[native code]"), receiverError };
}

async function contextFacts(crossOrigin, tag) {
  const result = { main: window.earlyDoNotTrack }, cleanup = [];
  async function frame(origin, kind) {
    const element = document.createElement("iframe"); cleanup.push(() => element.remove());
    const receipt = new Promise((resolve, reject) => {
      const listener = event => {
        if (event.source === element.contentWindow && event.origin === origin && event.data?.tag === tag && event.data?.kind === kind) {
          clearTimeout(timer); window.removeEventListener("message", listener); resolve(event.data);
        }
      };
      const timer = setTimeout(() => { window.removeEventListener("message", listener); reject(Error("Native frame receipt unavailable")); }, 5000);
      cleanup.push(() => { clearTimeout(timer); window.removeEventListener("message", listener); });
      window.addEventListener("message", listener);
    });
    element.src = origin + "/frame?tag=" + encodeURIComponent(tag) + "&kind=" + kind;
    document.body.append(element); return receipt;
  }
  async function worker(kind) {
    const shared = kind === "shared-worker";
    const instance = shared ? new SharedWorker("/worker.js?tag=" + encodeURIComponent(tag) + "&kind=" + kind) : new Worker("/worker.js?tag=" + encodeURIComponent(tag) + "&kind=" + kind);
    const port = shared ? instance.port : instance;
    cleanup.push(() => shared ? port.close() : instance.terminate());
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("Native worker receipt unavailable")), 5000);
      cleanup.push(() => clearTimeout(timer));
      port.onmessage = event => { clearTimeout(timer); event.data.error ? reject(Error(event.data.error)) : resolve(event.data); };
      instance.onerror = () => { clearTimeout(timer); reject(Error("Native worker failed")); };
      if (shared) port.start();
    });
  }
  try {
    result.mainHeader = await fetch("/echo?tag=" + encodeURIComponent(tag) + "&kind=main-fetch").then(value => value.json());
    result.same = await frame(location.origin, "same-frame");
    result.cross = await frame(crossOrigin, "cross-frame");
    result.dedicated = await worker("dedicated-worker");
    result.shared = await worker("shared-worker");
    const registration = await navigator.serviceWorker.register("/sw.js?tag=" + encodeURIComponent(tag), { scope: "/scope/" + encodeURIComponent(tag) + "/" });
    cleanup.push(() => registration.unregister());
    const service = registration.installing || registration.waiting || registration.active;
    if (!service) throw Error("Native service worker is unavailable");
    if (service.state !== "activated") await new Promise((resolve, reject) => {
      const listener = () => {
        if (service.state === "activated") { clearTimeout(timer); service.removeEventListener("statechange", listener); resolve(); }
        if (service.state === "redundant") { clearTimeout(timer); service.removeEventListener("statechange", listener); reject(Error("Native service worker became redundant")); }
      };
      const timer = setTimeout(() => { service.removeEventListener("statechange", listener); reject(Error("Native service worker activation unavailable")); }, 5000);
      cleanup.push(() => { clearTimeout(timer); service.removeEventListener("statechange", listener); });
      service.addEventListener("statechange", listener); listener();
    });
    result.service = await new Promise((resolve, reject) => {
      const channel = new MessageChannel(), timer = setTimeout(() => reject(Error("Native service worker reply unavailable")), 5000);
      cleanup.push(() => { clearTimeout(timer); channel.port1.close(); channel.port2.close(); });
      channel.port1.onmessage = event => { clearTimeout(timer); event.data.error ? reject(Error(event.data.error)) : resolve(event.data); };
      service.postMessage({ tag }, [channel.port2]);
    });
    return result;
  } finally { for (const release of cleanup.reverse()) await release(); }
}

test("native Do Not Track keeps first-request/getter/context headers coherent across policy, Profile isolation and restart", { timeout: 240000 }, async () => {
  const prefix = "maskpilot-dnt-native-", root = await mkdtemp(join(tmpdir(), prefix));
  const observations = [], requests = [], lifetime = [], running = new Set(), uncertain = new Set(), pages = new Set();
  let api, failure;
  const ids = ["main", "independent"].map(name => "dnt-" + basename(root) + "-" + name);
  const handler = (request, response) => {
    const url = new URL(request.url, "http://fixture.invalid");
    const tag = url.searchParams.get("tag"), kind = url.searchParams.get("kind");
    const header = Object.hasOwn(request.headers, "dnt") ? request.headers.dnt : null;
    requests.push({ path: url.pathname, tag, kind, header, cookie: request.headers.cookie ?? "" });
    response.setHeader("cache-control", "no-store");
    if (url.pathname === "/echo") { response.setHeader("content-type", "application/json"); response.end(JSON.stringify({ header })); return; }
    if (url.pathname === "/worker.js" || url.pathname === "/sw.js") {
      response.setHeader("content-type", "text/javascript");
      const sample = `async function sample(tag,kind){const value=await fetch('/echo?tag='+encodeURIComponent(tag)+'&kind='+kind).then(r=>r.json());return{...value,hasDoNotTrack:'doNotTrack' in navigator};}`;
      response.end(sample + (url.pathname === "/sw.js"
        ? "self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));self.onmessage=e=>e.waitUntil(sample(e.data.tag,'service-worker').then(v=>e.ports[0].postMessage(v),()=>e.ports[0].postMessage({error:'Service worker fetch failed'})));"
        : kind === "shared-worker"
          ? `self.onconnect=e=>{const port=e.ports[0];sample(${JSON.stringify(tag)},${JSON.stringify(kind)}).then(v=>{port.postMessage(v);self.close();},()=>{port.postMessage({error:'Shared worker fetch failed'});self.close();});};`
          : `sample(${JSON.stringify(tag)},${JSON.stringify(kind)}).then(v=>{postMessage(v);self.close();},()=>{postMessage({error:'Worker fetch failed'});self.close();});`)); return;
    }
    response.setHeader("content-type", "text/html");
    response.end(`<!doctype html><title>Native Do Not Track acceptance</title><body><script>
      window.earlyDoNotTrack=(${nativeFacts.toString()})();
      ${url.pathname === "/frame" ? `fetch('/echo?tag='+encodeURIComponent(${JSON.stringify(tag)})+'&kind='+${JSON.stringify(kind)}).then(r=>r.json()).then(header=>parent.postMessage({tag:${JSON.stringify(tag)},kind:${JSON.stringify(kind)},facts:earlyDoNotTrack,...header},'*'));` : ""}
    </script></body>`);
  };
  const servers = [createServer(handler), createServer(handler)];
  const request = async (path, method = "GET", body, expected = 200, extra = {}) => {
    const response = await api.request(path, { method, body, ...extra });
    assert.equal(response.status, expected, JSON.stringify(response.body)); return response.body;
  };
  const save = (id, policy) => request(`/v1/fingerprints/${id}-fp`, "PATCH", { fingerprint: { schema: { privacy: { doNotTrack: policy } } } });
  async function stop(id) {
    if (!running.has(id) && !uncertain.has(id)) return;
    const response = await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} });
    assertProfileStopAcknowledged(response, id); running.delete(id); uncertain.delete(id); lifetime.push({ id, action: "stop", status: response.status });
  }
  async function launch(id, port) {
    uncertain.add(id); lifetime.push({ id, action: "launch-request" });
    const response = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
    if (response.status === 202 && response.body.profile?.id === id && response.body.profile.status === "running") { running.add(id); uncertain.delete(id); }
    assert.equal(response.status, 202, JSON.stringify(response.body)); assert.equal(response.body.profile.id, id); assert.equal(response.body.profile.status, "running");
    const page = await connectChromiumPage(port); pages.add(page); return page;
  }
  const dataDir = id => join(root, "profiles", ".maskpilot-native-v1", createHash("sha256").update(id, "utf16le").digest("hex"));
  try {
    for (const server of servers) await new Promise(done => server.listen(0, "127.0.0.1", done));
    const [origin, cross] = servers.map(server => `http://127.0.0.1:${server.address().port}`);
    api = await startLocalApi(root);
    const ports = [await availablePort(), await availablePort()];
    for (const [index, id] of ids.entries()) {
      await request("/v1/profiles", "POST", { profile: { id, name: "Native DNT " + index, fingerprintId: id + "-fp", proxyId: id + "-proxy", browserStorageId: id + "-bs", runtimeSettingsId: id + "-rs",
        initialCookies: [{ name: "dnt_initial", value: "initial-" + index, url: origin, httpOnly: true, expires: Math.floor(Date.now() / 1000) + 3600 }] } }, 201);
      await request(`/v1/runtime-settings/${id}-rs`, "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${ports[index]}`] } } });
    }
    const [main, independent] = ids, fingerprintFile = join(root, "persistence", "fingerprints.json");
    for (const invalid of [null, true, false, 0, "1", "0", "", "unknown", [], {}]) {
      const before = await readFile(fingerprintFile);
      await request(`/v1/fingerprints/${main}-fp`, "PATCH", { fingerprint: { schema: { privacy: { doNotTrack: invalid } } } }, 400);
      assert.deepEqual(await readFile(fingerprintFile), before);
    }
    const unauthorizedBefore = await readFile(fingerprintFile);
    await request(`/v1/fingerprints/${main}-fp`, "PATCH", { fingerprint: { schema: { privacy: { doNotTrack: "enabled" } } } }, 401, { token: null });
    assert.deepEqual(await readFile(fingerprintFile), unauthorizedBefore);
    await save(independent, "disabled");
    await request(`/v1/profiles/${independent}`, "PATCH", { profile: { startupUrl: origin + "/?tag=independent" } });
    let control = await launch(independent, ports[1]);
    assert.equal(await control.evaluate("navigator.doNotTrack"), null);
    for (const [policy, expected] of [["enabled", "1"], ["disabled", null], ["native", "1"], ["enabled", "1"]]) {
      const tag = policy + "-" + observations.length;
      let historicalBytes;
      // Fixture-only setup changes a stopped, owned browser preference. Product writes must preserve it.
      if (observations.length) {
        const file = join(dataDir(main), "Default", "Preferences"), value = JSON.parse(await readFile(file, "utf8"));
        value.enable_do_not_track = true; await writeFile(file, JSON.stringify(value));
      }
      await save(main, policy);
      await request(`/v1/profiles/${main}`, "PATCH", { profile: { startupUrl: origin + "/?tag=" + tag } });
      if (policy === "native") {
        // Fixture-only historical input; subsequent read/launch behavior uses the real API.
        const records = JSON.parse(await readFile(fingerprintFile, "utf8")), record = records.find(row => row.id === main + "-fp");
        assert.equal(record.data.schema.privacy.doNotTrack, "native"); delete record.data.schema.privacy;
        await writeFile(fingerprintFile, JSON.stringify(records)); historicalBytes = await readFile(fingerprintFile);
        const listed = (await request("/v1/fingerprints")).fingerprints.find(row => row.id === main + "-fp");
        assert.deepEqual(listed.schema.privacy, { doNotTrack: "native" }); assert.deepEqual(await readFile(fingerprintFile), historicalBytes);
      }
      const page = await launch(main, ports[0]);
      const product = (await page.send("Browser.getVersion")).product;
      if (process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR) assert.equal(/\/(\d+)\./u.exec(product)?.[1], process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR);
      const early = await page.evaluate("earlyDoNotTrack");
      observations.push({ policy, expected, tag, product, early });
      await writeFile(join(root, "observations.json"), JSON.stringify({ observations, requests, lifetime }, null, 2));
      assert.deepEqual(early, { value: expected, own: false, nativeGetter: true, receiverError: "TypeError" });
      assert.equal(requests.find(value => value.tag === tag && value.path === "/")?.header, expected);
      assert.match(requests.find(value => value.tag === tag && value.path === "/")?.cookie, /dnt_initial=initial-0/u);
      if (observations.length > 1) {
        assert.equal(await page.evaluate("localStorage.getItem('dnt-persistent')"), "retained");
        assert.match(requests.find(value => value.tag === tag && value.path === "/")?.cookie, /dnt-persistent=retained/u);
      }
      const contexts = await page.evaluate(`(${contextFacts.toString()})(${JSON.stringify(cross)},${JSON.stringify(tag)})`);
      observations.at(-1).contexts = contexts;
      assert.deepEqual(contexts.main, early);
      for (const context of [contexts.same, contexts.cross]) { assert.deepEqual(context.facts, early); assert.equal(context.header, expected); }
      for (const context of [contexts.mainHeader, contexts.dedicated, contexts.shared, contexts.service]) assert.equal(context.header, expected);
      for (const context of [contexts.dedicated, contexts.shared, contexts.service]) assert.equal(context.hasDoNotTrack, false, "Workers must retain their native IDL");
      const popup = await page.send("Runtime.evaluate", { expression: `window.dntPopup=window.open(${JSON.stringify(origin + "/?tag=" + tag + "-popup")},'_blank');Boolean(dntPopup)`, userGesture: true, returnByValue: true });
      assert.equal(popup.result.value, true);
      const popupFacts = await page.evaluate(`(async()=>{const deadline=Date.now()+5000;while((dntPopup.location.href==='about:blank'||!dntPopup.earlyDoNotTrack)&&Date.now()<deadline)await new Promise(r=>setTimeout(r,20));try{return dntPopup.earlyDoNotTrack;}finally{dntPopup.close();}})()`);
      assert.deepEqual(popupFacts, early); assert.equal(requests.find(value => value.tag === tag + "-popup" && value.path === "/")?.header, expected);
      await page.evaluate("localStorage.setItem('dnt-persistent','retained');document.cookie='dnt-persistent=retained;path=/;max-age=3600'");
      await page.evaluate("window.dntPageGetterCalls=0;Object.defineProperty(navigator,'doNotTrack',{configurable:true,get(){dntPageGetterCalls++;return 'page-spoof';}})");
      const report = (await request(`/v1/profiles/${main}/diagnostics`, "POST", {}, 202)).report;
      assert.equal(await page.evaluate("dntPageGetterCalls"), 0, "Native Diagnose must not invoke the page getter");
      await page.evaluate("delete navigator.doNotTrack");
      const row = report.rows.find(value => value.kind === "observed" && value.requirementId === "privacy.doNotTrack");
      assert.equal(row.status, policy === "native" ? "partial" : "passed", JSON.stringify(row)); assert.equal(row.actual, expected);
      if (policy === "enabled") {
        await save(main, "disabled"); assert.equal(await page.evaluate("navigator.doNotTrack"), "1");
        const changed = (await request(`/v1/profiles/${main}/diagnostics`, "POST", {}, 202)).report.rows.find(value => value.kind === "observed" && value.requirementId === "privacy.doNotTrack");
        assert.equal(changed.status, "failed"); assert.equal(changed.actual, "1");
      }
      assert.equal(await control.evaluate("navigator.doNotTrack"), null);
      page.close(); pages.delete(page); await stop(main);
      await assertNativeProfileAbsent({ profileId: main, executablePath: api.connection.productExecutablePath, userDataRoot: join(root, "profiles") });
      assert.equal(JSON.parse(await readFile(join(dataDir(main), "Default", "Preferences"), "utf8")).enable_do_not_track ?? false,
        observations.length > 1, "Native override must not rewrite stored choice");
      if (historicalBytes) assert.deepEqual(await readFile(fingerprintFile), historicalBytes, "Historical native restoration must not write during read, launch or Diagnose");
      if (policy === "disabled") {
        control.close(); pages.delete(control); await stop(independent); await api.stop(); api = await startLocalApi(root);
      }
      if (policy === "disabled") {
        control = await launch(independent, ports[1]);
      }
    }
    control.close(); pages.delete(control); await stop(independent);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/Profile/Bridge/owned Chromium", firstRequestAndNativeGetter: true,
      contextHeaders: ["page", "same-frame", "cross-frame", "popup", "dedicated-worker", "shared-worker", "service-worker"],
      fixtureOnlySetup: "stopped task-owned native user preference", storedPreferencePreserved: true, restartIsolationAndImmutableLiveIntent: true,
      formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix, failure, retainReason: uncertain.size ? "launch-outcome-unconfirmed" : undefined, operations: [
      async () => { await mkdir(resolve(artifactDirectory("tests"), "mp-078-do-not-track"), { recursive: true }); await writeFile(artifactPath("tests", `mp-078-do-not-track/observations-${process.pid}.json`), JSON.stringify({ observations, requests, lifetime }, null, 2)); },
      ...[...pages].map(page => () => page.close()), ...ids.map(id => () => stop(id)), () => api?.stop(),
      ...servers.map(server => () => new Promise((done, reject) => { server.closeAllConnections(); server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()); }))
    ] });
  }
});

test("native Do Not Track parser keeps absent and invalid wire inputs native without rewriting stopped user preferences", { timeout: 180000 }, async () => {
  const prefix = "maskpilot-dnt-parser-", root = await mkdtemp(join(tmpdir(), prefix)), profileId = "dnt-" + basename(root);
  const observations = [], requests = [], owned = new Set(), pages = new Set();
  let api, adapter, executable, failure;
  const server = createServer((request, response) => { requests.push({ path: request.url, header: request.headers.dnt ?? null }); response.end("<!doctype html><title>Native DNT parser</title>"); });
  async function release(id) {
    const session = await adapter.status(id);
    if (session) {
      assert.equal(session.id, id); assert.equal(session.profileId, profileId);
      const stopped = await adapter.shutdown(id); assert.equal(stopped.id, id); assert.equal(stopped.profileId, profileId); assert.equal(stopped.status, "stopped");
    }
    await assertNativeProfileAbsent({ profileId, executablePath: executable, userDataRoot: join(root, "profiles") });
    owned.delete(id);
  }
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    api = await startLocalApi(root); executable = api.connection.productExecutablePath;
    const { register } = await import("tsx/esm/api"); register();
    const { createFingerprint } = await import("../src/fingerprint-core/index.ts");
    const { createExecutionPlan } = await import("../src/browser-bridge/index.ts");
    const { createChromiumProcessRuntimeAdapter } = await import("./helpers/native-runtime-adapter.mjs");
    const fingerprint = createFingerprint({ id: profileId + "-fp", name: "Native parser" });
    const plan = createExecutionPlan({ profileId, fingerprint, runtimeSettings: { id: "raw-settings", target: "chromium", headless: true } });
    adapter = createChromiumProcessRuntimeAdapter({ defaultExecutablePath: executable, defaultUserDataRoot: join(root, "profiles") });
    const preferences = join(root, "profiles", ".maskpilot-native-v1", createHash("sha256").update(profileId, "utf16le").digest("hex"), "Default", "Preferences");
    const cases = [
      { privacy: undefined, stored: false, expected: null },
      { privacy: { doNotTrack: true }, stored: false, expected: "1" },
      { privacy: { doNotTrack: false }, stored: true, expected: null },
      ...[undefined, null, [], {}, { doNotTrack: null }, { doNotTrack: "enabled" }, { doNotTrack: "false" }, { doNotTrack: 1 }, { doNotTrack: [] }]
        .map(privacy => ({ privacy, stored: true, expected: "1" }))
    ];
    for (const [index, entry] of cases.entries()) {
      if (index) {
        const value = JSON.parse(await readFile(preferences, "utf8")); value.enable_do_not_track = entry.stored;
        await writeFile(preferences, JSON.stringify(value));
      }
      const id = profileId + "-session-" + index, config = join(root, "native-" + index + ".json"), tag = "/raw-" + index;
      await writeFile(config, JSON.stringify({ schemaVersion: 1, profileId, fingerprint: { ...(entry.privacy === undefined ? {} : { privacy: entry.privacy }) } }), { flag: "wx" });
      owned.add(id);
      const session = await adapter.launch({ sessionId: id, adapterKind: "chromium", plan: { ...plan, id: plan.id + ":" + index },
        runtimeConfigPath: config, startupUrl: `http://127.0.0.1:${server.address().port}${tag}`, requestedAt: new Date() });
      assert.equal(session.id, id); assert.equal(session.status, "running");
      const page = await connectChromiumPage(new URL(session.cdpEndpoint).port); pages.add(page);
      const deadline = Date.now() + 5000;
      while (!requests.some(row => row.path === tag) && Date.now() < deadline) await new Promise(done => setTimeout(done, 25));
      const actual = await page.evaluate(`(${nativeFacts.toString()})()`), header = requests.find(row => row.path === tag)?.header;
      observations.push({ index, input: entry.privacy ?? null, fieldAbsent: entry.privacy === undefined, stored: entry.stored, expected: entry.expected, actual, header,
        product: (await page.send("Browser.getVersion")).product });
      await writeFile(join(root, "observations.json"), JSON.stringify({ observations, requests }, null, 2));
      assert.deepEqual(actual, { value: entry.expected, own: false, nativeGetter: true, receiverError: "TypeError" }); assert.equal(header, entry.expected);
      page.close(); pages.delete(page); await release(id);
      assert.equal(JSON.parse(await readFile(preferences, "utf8")).enable_do_not_track ?? false, entry.stored);
    }
    console.log(JSON.stringify({ validationType: "real product-path", entry: "lower Runtime Adapter/owned native JSON parser", cases: cases.length,
      booleanOnly: true, invalidInputsPreserveStoredNativeChoice: true, nativeFirstRequestAndGetter: true, storedChoiceNotRewritten: true,
      localApiWorkflowOrFormalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix, failure, retainReason: owned.size ? "native-parser-release-unconfirmed" : undefined, operations: [
      async () => { await mkdir(resolve(artifactDirectory("tests"), "mp-078-do-not-track"), { recursive: true }); await writeFile(artifactPath("tests", `mp-078-do-not-track/parser-${process.pid}.json`), JSON.stringify({ observations, requests }, null, 2)); },
      ...[...pages].map(page => () => page.close()), ...[...owned].map(id => () => release(id)), () => api?.stop(),
      () => new Promise((done, reject) => { server.closeAllConnections(); server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()); })
    ] });
  }
});
