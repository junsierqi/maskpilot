import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeApiFixture,assertNativeProfileAbsent,assertProfileStopped,assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";

// Calibrate civil-time semantics against the selected browser's own explicit-zone
// formatter, independently of its default. Host Node timezone data is not an oracle.
function timezoneFacts(requested) {
  let canonical;
  try { canonical = new Intl.DateTimeFormat("en", { timeZone: requested }).resolvedOptions().timeZone; }
  catch (error) { return { unsupported: error.name }; }
  const dates = ["2026-01-01T12:00:00Z", "2026-07-01T12:00:00Z"];
  const explicitOffsets = dates.map(value => {
    const date = new Date(value), parts = new Intl.DateTimeFormat("en-GB", { timeZone: requested,
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(date);
    const number = name => Number(parts.find(part => part.type === name).value);
    return (date.getTime() - Date.UTC(number("year"), number("month") - 1, number("day"), number("hour"), number("minute"), number("second"))) / 60000;
  });
  let newerZoneSupported;
  try { new Intl.DateTimeFormat("en", { timeZone: "America/Coyhaique" }); newerZoneSupported = true; }
  catch (error) { if (error.name !== "RangeError") throw error; newerZoneSupported = false; }
  return { canonical, actual: Intl.DateTimeFormat().resolvedOptions().timeZone,
    offsets: dates.map(value => new Date(value).getTimezoneOffset()), explicitOffsets, newerZoneSupported };
}

async function availablePort() {
  const listener = createServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
  const port = listener.address().port; await new Promise(done => listener.close(done)); return port;
}

test("Profile timezone readiness precedes target navigation and initial Cookies, with native aliases, workers and restart", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-timezone-product-"));
  const visits = [], facts = [];
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://localhost");
    if (request.method === "POST" && url.pathname === "/facts") {
      let body = ""; for await (const chunk of request) { body += chunk; assert.ok(body.length <= 16384); }
      facts.push(JSON.parse(body)); response.writeHead(204); response.end(); return;
    }
    if (url.pathname === "/worker.js") {
      response.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store" });
      response.end(`postMessage((${timezoneFacts.toString()})(${JSON.stringify(url.searchParams.get("zone"))}));`); return;
    }
    visits.push({ tag: url.searchParams.get("tag"), cookie: request.headers.cookie ?? "" });
    response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
    response.end(`<!doctype html><title>Native timezone acceptance</title><script>
      window.earlyTimezone=(${timezoneFacts.toString()})(${JSON.stringify(url.searchParams.get("zone"))});
      fetch('/facts',{method:'POST',body:JSON.stringify({tag:${JSON.stringify(url.searchParams.get("tag"))},value:earlyTimezone})});
    </script>`);
  });
  let api, baseline, page, failure, phase = "setup";
  const running = new Set(), uncertain = new Set();
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    const origin = `http://127.0.0.1:${server.address().port}`;
    api = await startLocalApi(root, { ipc: true });
    const request = async (path, method = "GET", body, status = 200) => {
      const response = await api.request(path, { method, body });
      assert.equal(response.status, status, JSON.stringify(response.body)); return response.body;
    };
    const port = await availablePort(), baselinePort = await availablePort();
    const configure = (id, port) => request(`/v1/runtime-settings/${id}`, "PATCH", { runtimeSettings: { mode: "headless",
      launchArgs: { allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${port}`] } } });
    const save = zone => request("/v1/fingerprints/timezone-fp", "PATCH", { fingerprint: { schema: { locale: { timezone: zone } } } });
    const target = (id, tag, zone) => request(`/v1/profiles/${id}`, "PATCH", { profile: { startupUrl: `${origin}/?tag=${tag}&zone=${encodeURIComponent(zone)}` } });
    const launch = async (id, status = 202) => {
      phase = `launch:${id}:expected-${status}`;
      uncertain.add(id);
      const response = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
      if (response.body.profile?.status === "running") running.add(id);
      if (response.body.profile?.status === "running") uncertain.delete(id);
      assert.equal(response.status, status, JSON.stringify(response.body)); return response.body;
    };
    const stop = async id => { assertProfileStopped((await request(`/v1/profiles/${id}/stop`, "POST", {}, 202)).profile,id); running.delete(id); };
    const storage = async () => (await request("/v1/browser-storage/timezone-bs")).browserStorage.initialization;
    const files = async () => (await readdir(join(root, "runtime-configs"))).sort();
    async function observe(connection, tag, expectedZone) {
      const deadline = Date.now() + 5000;
      while (!facts.some(row => row.tag === tag) && Date.now() < deadline) await new Promise(done => setTimeout(done, 25));
      const early = facts.find(row => row.tag === tag)?.value; assert.ok(early, "Actual first-script fact is required: " + tag);
      assert.equal(early.actual, early.canonical, JSON.stringify(early)); assert.deepEqual(early.offsets, early.explicitOffsets);
      assert.equal(early.unsupported, undefined);
      const current = await connection.evaluate(`(${timezoneFacts.toString()})(${JSON.stringify(expectedZone)})`);
      assert.deepEqual(current, early, "First-script and subsequent native observation must agree");
      const worker = await connection.evaluate(`new Promise((resolve,reject)=>{
        const worker=new Worker('/worker.js?zone='+encodeURIComponent(${JSON.stringify(expectedZone)}));
        const timer=setTimeout(()=>{worker.terminate();reject(Error('Timezone worker timeout'));},5000);
        worker.onmessage=e=>{clearTimeout(timer);worker.terminate();resolve(e.data);};
        worker.onerror=()=>{clearTimeout(timer);worker.terminate();reject(Error('Timezone worker failed'));};
      })`);
      assert.deepEqual(worker, early, "Native worker timezone must agree"); return early;
    }
    const diagnose = async expected => {
      const report = (await request("/v1/profiles/timezone/diagnostics", "POST", {}, 202)).report;
      const row = report.rows.find(row => row.kind === "observed" && row.requirementId === "locale.timezone");
      assert.equal(row?.status, expected, JSON.stringify(row)); return row;
    };
    await request("/v1/fingerprints/fingerprint-1", "PATCH", { fingerprint: { schema: { locale: { timezone: "UTC" } } } });
    await configure("runtime-settings-1", baselinePort); await target("profile-1", "baseline", "UTC");
    await launch("profile-1"); baseline = await connectChromiumPage(baselinePort);
    const original = await observe(baseline, "baseline", "UTC"); assert.equal(original.actual, "UTC");
    const nativeProduct = (await baseline.send("Browser.getVersion")).product;
    const nativeMajor = /(?:Chrome|Chromium)\/(\d+)\./u.exec(nativeProduct)?.[1];
    if (process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR) assert.equal(nativeMajor,process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR);
    if (nativeMajor === "149") assert.equal(original.newerZoneSupported,true,"Qualified149 timezone data must execute the newer-zone positive branch.");
    await request("/v1/profiles", "POST", { profile: { id: "timezone", name: "Timezone acceptance", fingerprintId: "timezone-fp",
      browserStorageId: "timezone-bs", proxyId: "timezone-proxy", runtimeSettingsId: "timezone-rs",
      initialCookies: [{ name: "timezone_initial", value: "owned-timezone-cookie", url: origin, httpOnly: true, expires: Math.floor(Date.now() / 1000) + 86400 }] } }, 201);
    await configure("timezone-rs", port);
    const fingerprintFile = join(root, "persistence", "fingerprints.json");
    for (const timezone of ["+05:00", "-08:00", "Not/A_Timezone"]) {
      const bytes = await readFile(fingerprintFile);
      await request("/v1/fingerprints/timezone-fp", "PATCH", { fingerprint: { schema: { locale: { timezone } } } }, 400);
      assert.deepEqual(await readFile(fingerprintFile), bytes);
    }
    await save("America/Coyhaique"); await target("timezone", "newer", "America/Coyhaique");
    const before = await readFile(fingerprintFile), existingFiles = await files();
    assert.deepEqual(await storage(), { status: "pending", cookieCount: 1 });
    if (!original.newerZoneSupported) {
      await launch("timezone", 503);
      assert.equal(visits.some(row => row.tag === "newer"), false, "Unsupported target must never be visited");
      assert.deepEqual(await readFile(fingerprintFile), before); assert.deepEqual(await files(), existingFiles);
      assert.deepEqual(await storage(), { status: "pending", cookieCount: 1 });
      const logs = (await request("/v1/profiles/timezone/launch-logs")).launchLogs;
      const error = logs.find(row => row.errorCode === "MP_RUNTIME_TIMEZONE_UNSUPPORTED");
      assert.ok(error, JSON.stringify(logs)); assert.match(error.detail, /does not support the configured timezone/);
      const profileBytes = await readFile(join(root, "persistence", "profiles.json"));
      await request("/v1/profiles/timezone", "PATCH", { profile: { startupUrl: "about:blank" } }, 400);
      assert.deepEqual(await readFile(join(root, "persistence", "profiles.json")), profileBytes);
      await request("/v1/profiles/timezone", "PATCH", { profile: { startupUrl: "" } });
      await launch("timezone", 503);
      assert.deepEqual(await storage(), { status: "pending", cookieCount: 1 });
      assert.deepEqual(await files(), existingFiles);
      assert.deepEqual(await readFile(fingerprintFile), before, "About:blank must not bypass readiness or rewrite intent");
      const executablePath = (await request("/v1/runtime-settings")).runtimeSettings.find(row => row.id === "timezone-rs").paths.productExecutablePath;
      phase = "unsupported-timezone-native-absence";
      const inspections = await assertNativeProfileAbsent({ profileId: "timezone", executablePath, userDataRoot: join(root, "profiles") }, { timeoutMs: 20000 });
      await writeFile(join(root, "timezone-native-absence.json"), JSON.stringify(inspections, null, 2) + "\n");
      const inspection = inspections.at(-1);
      assert.equal(inspection.state, "absent", JSON.stringify(inspection)); uncertain.delete("timezone");
    } else {
      await launch("timezone"); page = await connectChromiumPage(port);
      await observe(page, "newer", "America/Coyhaique"); await diagnose("passed");
      await stop("timezone"); page.close(); page = undefined;
    }
    assert.deepEqual(await baseline.evaluate(`(${timezoneFacts.toString()})("UTC")`), original, "Other Profile remains isolated");
    const zones = ["US/Eastern", "Etc/UTC", "Asia/Kolkata", "Europe/Kyiv", "Etc/GMT+5"];
    for (const [index, zone] of zones.entries()) {
      await save(zone); const tag = "valid-" + index; await target("timezone", tag, zone);
      await launch("timezone"); page = await connectChromiumPage(port); await observe(page, tag, zone); await diagnose("passed");
      assert.deepEqual(await storage(), { status: "applied", cookieCount: 1 });
      assert.equal(visits.find(row => row.tag === tag)?.cookie, "timezone_initial=owned-timezone-cookie", "Persistent initial Cookie at " + tag);
      assert.equal(await page.evaluate("document.cookie"), "");
      if (index === 0) {
        const nativeBase = await page.evaluate(`(${timezoneFacts.toString()})(${JSON.stringify(zone)})`);
        await page.send("Emulation.setTimezoneOverride", {timezoneId:"Pacific/Auckland"});
        const temporary = await page.evaluate(`(${timezoneFacts.toString()})("Pacific/Auckland")`);
        assert.equal(temporary.actual,temporary.canonical);assert.deepEqual(temporary.offsets,temporary.explicitOffsets);
        await diagnose("failed");
        await page.send("Emulation.setTimezoneOverride", {timezoneId:""});
        assert.deepEqual(await page.evaluate(`(${timezoneFacts.toString()})(${JSON.stringify(zone)})`),nativeBase,
          "Clearing a transient native override restores the configured base timezone.");
        await diagnose("passed");
        await save("Asia/Tokyo");
        assert.equal((await page.evaluate(`(${timezoneFacts.toString()})("US/Eastern")`)).actual, "America/New_York");
        await diagnose("failed"); await stop("timezone"); page.close(); page = undefined;
        await target("timezone", "edited", "Asia/Tokyo"); await launch("timezone"); page = await connectChromiumPage(port);
        await observe(page, "edited", "Asia/Tokyo"); await diagnose("passed");
      }
      await stop("timezone"); page.close(); page = undefined;
    }
    await stop("profile-1"); baseline.close(); baseline = undefined;
    const persisted = await readFile(fingerprintFile); await api.shutdown(); api = await startLocalApi(root, { ipc: true });
    assert.deepEqual(await readFile(fingerprintFile), persisted); assert.deepEqual(await storage(), { status: "applied", cookieCount: 1 });
    await target("timezone", "reopened", "Etc/GMT+5"); await launch("timezone"); page = await connectChromiumPage(port);
    await observe(page, "reopened", "Etc/GMT+5"); await diagnose("passed");
    console.log(JSON.stringify({ validationType: "real product-path", entry: "authenticated API -> Profile Core -> Browser Bridge -> owned Chromium -> independent first-script/worker -> Diagnostics",
      nativeProduct, nativeTimezoneTemporaryOverrideAndRestore: true, nativeNewerZoneSupported: original.newerZoneSupported, unsupportedBeforeTrafficAndCookies: !original.newerZoneSupported,
      namedAliasCases: zones, invalidNoWrite: true, immutableRunningEdit: true, restartAndIsolation: true,
      timezoneDataMaintenanceProven: false, formalDesktopProven: false }));
  } catch (error) {
    failure = error;
    try {
      await writeFile(join(root, "timezone-failure.json"), JSON.stringify({ phase, name: error.name, code: error.code,
        message: String(error.message).slice(0, 12000), stack: String(error.stack).slice(0, 8000),
        running: [...running], uncertain: [...uncertain] }, null, 2) + "\n");
      console.log(JSON.stringify({ timezoneFailureEvidence: "timezone-failure.json", root, phase }));
    } catch (evidenceError) {
      console.error(JSON.stringify({ timezoneFailureEvidence: "unavailable", phase, errorName: evidenceError.name }));
    }
    throw error;
  }
  finally {
    await cleanupNativeApiFixture({ root, prefix: "maskpilot-timezone-product-", api, failure,
      retainReason: uncertain.size ? "launch-outcome-unconfirmed" : undefined, before: [
        ...[...new Set([...running,...uncertain])].map(id => async () => {
          if (!running.has(id)) {
            const listed = await api.request("/v1/profiles");
            assert.equal(listed.status, 200, "Uncertain launch cleanup requires a fresh Core state");
            const current = listed.body.profiles.find(profile => profile.id === id);
            assert.ok(current, "Uncertain launch must retain its owning Profile");
            if (current.status !== "running") return;
          }
          assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }),id);
          running.delete(id); uncertain.delete(id);
        }),
        () => page?.close(), () => baseline?.close()
      ], after: [
        () => { server.closeAllConnections(); return new Promise((done, reject) => server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done())); }
      ] });
  }
});
