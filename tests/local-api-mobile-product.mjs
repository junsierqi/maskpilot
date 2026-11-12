import { watch } from "node:fs";
import { createHash, randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { mkdtemp, mkdir, readFile, writeFile, rename, lstat } from "node:fs/promises";
import { tmpdir, networkInterfaces } from "node:os";
import { basename, join } from "node:path";
import test from "node:test";
import { register } from "tsx/esm/api";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged, assertNativeProfileAbsent, assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";

register();
const core = await import("../src/fingerprint-core/index.ts");
const major = process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR;
const cases = [
  { model: "E3 Phone Device", width: 390, height: 844, dpr: 2.625, orientation: "portrait", points: 5, mobile: true, meta: true },
  { model: "E3 Tablet Device", width: 844, height: 390, dpr: 1.25, orientation: "landscape", points: 16, mobile: false, meta: false },
  { model: "Square Portrait Device", width: 640, height: 640, dpr: 1.5, orientation: "portrait", points: 1, mobile: true, meta: true },
  { model: "Square Landscape Device", width: 640, height: 640, dpr: 1.75, orientation: "landscape", points: 1, mobile: true, meta: true },
  { catalog: true, model: "MaskPilot Android", width: 390, height: 844, dpr: 2.625, orientation: "portrait", points: 5, mobile: true, meta: true }
];

// Deliberate isolated preflight fault: atomically replace only the generated native model.
async function observeAndChangeNativeModel(root, profileId) {
  const directory = join(root, "runtime-configs"); await mkdir(directory, { recursive: true });
  let done = false, watcher, timer, resolve, reject;
  const wait = new Promise((yes, no) => { resolve = yes; reject = no; });
  const finish = (error, value) => { if (done) return; done = true; clearTimeout(timer); watcher?.close(); error ? reject(error) : resolve(value); };
  const pending = new Set();
  watcher = watch(directory, { persistent: false, encoding: "utf8" }, (_event, filename) => {
    if (done || typeof filename !== "string" || basename(filename) !== filename || !filename.endsWith(".json") || pending.has(filename)) return;
    pending.add(filename);
    void (async () => {
      const path = join(directory, filename);
      for (let attempt = 0; attempt < 40 && !done; attempt++) {
        let before, source;
        try { before = await readFile(path); source = JSON.parse(before.toString("utf8")); }
        catch (error) {
          if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
          await new Promise(complete => setTimeout(complete, 10)); continue;
        }
        if (source.profileId !== profileId || source.fingerprint?.mobile?.mode !== "android") return;
        const info = await lstat(path); assert.equal(info.isFile() && !info.isSymbolicLink(), true);
        const changed = structuredClone(source); changed.fingerprint.mobile.model = "Injected native model mismatch";
        const restored = structuredClone(changed); restored.fingerprint.mobile.model = source.fingerprint.mobile.model; assert.deepEqual(restored, source);
        const bytes = Buffer.from(JSON.stringify(changed)), staged = join(directory, `${randomUUID()}.model-fault.tmp`);
        if (done) return; await writeFile(staged, bytes, { flag: "wx" }); await rename(staged, path);
        finish(undefined, { changedOnlyMobileModel: true, beforeHash: createHash("sha256").update(before).digest("hex"), afterHash: createHash("sha256").update(bytes).digest("hex") }); return;
      }
    })().catch(error => finish(error)).finally(() => pending.delete(filename));
  });
  watcher.once("error", error => finish(error));
  timer = setTimeout(() => finish(new Error("Task-owned native configuration fault was not installed")), 4000);
  return { wait, close() { clearTimeout(timer); watcher.close(); done = true; } };
}

test("owned mobile Profile startup, initial Cookies, native control, live diagnostics and reopen use the real product path", { timeout: 300000 }, async () => {
  assert.ok(["122", "149"].includes(major), "Select the actual expected owned kernel");
  assert.ok(process.env.MASKPILOT_COMPAT_CHROMIUM_PATH, "Select an independently qualified prior owned package for the missing-mobile-contract negative");
  const privateAddress = Object.values(networkInterfaces()).flat().find(address => address?.family === "IPv4" && !address.internal && /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/u.test(address.address))?.address;
  assert.ok(privateAddress, "Actual insecure-context acceptance requires a locally assigned RFC1918 IPv4 endpoint");
  const prefix = "maskpilot-mobile-product-", root = await mkdtemp(join(tmpdir(), prefix)), observations = [], received = [], stamp = Date.now();
  let api, failure;
  const server = createServer((request, response) => {
    const url = new URL(request.url, "http://controlled.invalid"), index = Number(url.searchParams.get("case"));
    received.push({ path: url.pathname, index, cookie: request.headers.cookie ?? "", ua: request.headers["user-agent"], mobile: request.headers["sec-ch-ua-mobile"], model: request.headers["sec-ch-ua-model"] ?? null });
    response.writeHead(200, { "content-type": "text/html; charset=utf-8", "accept-ch": "Sec-CH-UA-Model", ...(url.pathname === "/context-policy" ? { "permissions-policy": "ch-ua-model=()" } : {}) });
    if (url.pathname === "/context-poison") {
      response.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Protected native mobile reader</title><script>
        window.poisonReads=0;const count=()=>{window.poisonReads++;document.documentElement.setAttribute('data-poison-reads',String(window.poisonReads));};
        Object.defineProperty(Navigator.prototype,'platform',{configurable:true,get(){count();return 'Page forged platform';}});
        Object.defineProperty(Navigator.prototype,'maxTouchPoints',{configurable:true,get(){count();return 0;}});
        Object.defineProperty(Navigator.prototype,'userAgentData',{configurable:true,get(){count();return {platform:'Page forged hints',mobile:false,getHighEntropyValues:async()=>({model:'Page forged model'})};}});
        window.matchMedia=()=>{count();return {matches:false};};document.documentElement.setAttribute('data-poison-reads','0');
      </script><p>Controlled misleading page values</p>`); return;
    }
    if (url.pathname.startsWith("/context-")) { response.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Native context availability</title><p>Controlled context</p>'); return; }
    if (url.pathname === "/negotiated") { response.end("ok"); return; }
    const config = cases[index]; assert.ok(config, "Only controlled fixture URLs are expected");
    response.end(`<!doctype html><meta charset="utf-8">${config.meta ? '<meta name="viewport" content="width=device-width,initial-scale=1">' : ''}<title>Native mobile product</title>
      <script>
      document.documentElement.setAttribute('data-first',JSON.stringify({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,screen:[screen.width,screen.height],orientation:[screen.orientation.type,screen.orientation.angle],touch:navigator.maxTouchPoints,coarse:matchMedia('(pointer:coarse)').matches,fine:matchMedia('(pointer:fine)').matches,hover:matchMedia('(hover:hover)').matches,mobile:navigator.userAgentData.mobile}));
      navigator.userAgentData.getHighEntropyValues(['model']).then(value=>document.documentElement.setAttribute('data-model',value.model));
      addEventListener('pointerdown',event=>document.documentElement.setAttribute('data-pointer',JSON.stringify({type:event.pointerType,trusted:event.isTrusted})));
      fetch('/negotiated?case=${index}').then(()=>document.documentElement.setAttribute('data-negotiated','true'));
      </script><input id="text" value="original"><textarea id="multi"></textarea><input id="disabled" disabled><input id="readonly" readonly>
      <button id="tap" data-count="0" onclick="this.setAttribute('data-count',Number(this.getAttribute('data-count'))+1);this.setAttribute('data-trusted',event.isTrusted)">Tap</button>
      <div style="position:relative;width:120px;height:60px"><button id="covered">Covered</button><div style="position:absolute;inset:0;background:white"></div></div>
      <input id="focus-denied" value="target preserved"><input id="focus-trap" value="other preserved">
      <script>document.querySelector('#focus-denied').addEventListener('touchstart',event=>{event.preventDefault();document.querySelector('#focus-trap').focus();document.documentElement.setAttribute('data-focus-denied',String(event.isTrusted));},{passive:false});</script>`);
  });
  const save = () => writeFile(join(root, "observations.json"), JSON.stringify(observations, null, 2));
  const record = async value => { observations.push(value); await save(); return value; };
  const request = async (path, method = "GET", body, status = 200, options = {}) => {
    const result = await api.request(path, { method, body, ...options });
    assert.equal(result.status, status, `${method} ${path}: ${JSON.stringify(result.body)}`); return result.body;
  };
  const action = (id, body, options) => request(`/v1/profiles/${id}/browser-control`, "POST", body, 200, options);
  const value = async (id, expression) => (await action(id, { action: "evaluateJson", expression })).evaluation.value;
  const wait = async (id, selector) => assert.equal((await action(id, { action: "waitForSelector", selector, timeoutMs: 2000 })).wait.found, true);
  const diagnose = async id => (await request(`/v1/profiles/${id}/diagnostics`, "POST", {}, 202)).report;
  const observed = (report, id) => report.rows.find(row => row.kind === "observed" && row.requirementId === id);
  const fingerprints = async () => (await request("/v1/fingerprints")).fingerprints;
  const patch = (id, schema) => request(`/v1/fingerprints/${id}-fp`, "PATCH", { fingerprint: { schema } });
  const stop = async id => {
    const response = await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }); assertProfileStopAcknowledged(response, id);
    await assertNativeProfileAbsent({ profileId: id, executablePath: api.connection.productExecutablePath, userDataRoot: join(root, "profiles") });
    await assertNativeFixtureRootAbsent(root); await record({ phase: "stopped-absent", profileId: id });
  };
  const ids = [];
  try {
    await new Promise(done => server.listen(0, "0.0.0.0", done)); api = await startLocalApi(root, { ipc: true });
    for (const [index, config] of cases.entries()) {
      const id = `mobile-${major}-${basename(root)}-${index}`; ids.push(id);
      const listener = createPortServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done)); const port = listener.address().port; await new Promise(done => listener.close(done));
      const generated = config.catalog ? core.generateFingerprintFromDeviceProfile({ id: `${id}-fp`, name: id, profileId: id, catalogEntryId: "future_android_chrome" }) : undefined;
      const ua = generated?.schema.browser.userAgent ?? `Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/149.0.0.0${config.mobile ? ' Mobile' : ''} Safari/537.36`;
      const schema = generated?.schema ?? { mobile: { mode: "android", model: config.model, orientation: config.orientation, maxTouchPoints: config.points }, display: { width: config.width, height: config.height, deviceScaleFactor: config.dpr }, hardware: { platform: "Linux armv8l" }, browser: { majorVersion: 149, userAgent: ua, clientHintsPlatform: "Android", clientHintsMobile: config.mobile, clientHintsPlatformVersion: "14.0.0", clientHintsArchitecture: "arm", clientHintsBitness: "64" } };
      const cookie = `mobile-cookie-${major}-${index}`, startupUrl = `http://127.0.0.1:${server.address().port}/start?case=${index}`;
      await request("/v1/profiles", "POST", { profile: { id, name: id, fingerprintId: `${id}-fp`, browserStorageId: `${id}-bs`, proxyId: `${id}-proxy`, runtimeSettingsId: `${id}-rs`, startupUrl,
        initialCookies: [{ name: "e3_mobile_initial", value: cookie, url: startupUrl, httpOnly: true, expires: Math.floor(Date.now() / 1000) + 86400 }] } }, 201);
      if (generated) {
        await request(`/v1/fingerprints/${id}-fp`, "PATCH", { fingerprint: { schema, templateId: generated.templateId } });
        assert.equal((await fingerprints()).find(row => row.id === `${id}-fp`).templateId, "future_android_chrome");
        await record({ phase: "actual-catalog-generated-schema", profileId: id, catalogEntryId: generated.templateId, mobile: schema.mobile, configuredMajor: schema.browser.majorVersion });
      } else await patch(id, schema);
      await request(`/v1/runtime-settings/${id}-rs`, "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] } } });
      assert.equal((await request(`/v1/browser-storage/${id}-bs`)).browserStorage.initialization.status, "pending");
      if (index === 0) {
        await request(`/v1/runtime-settings/${id}-rs`, "PATCH", { runtimeSettings: { paths: { productExecutablePath: process.env.MASKPILOT_COMPAT_CHROMIUM_PATH } } });
        const before = received.length; await record({ phase: "old-package-launch-attempt", profileId: id });
        const refused = await request(`/v1/profiles/${id}/launch`, "POST", {}, 503); assert.equal(refused.profile.status, "failed");
        await assertNativeFixtureRootAbsent(root); assert.equal(received.length, before);
        assert.equal((await request(`/v1/browser-storage/${id}-bs`)).browserStorage.initialization.status, "pending");
        assert.ok((await request(`/v1/profiles/${id}/launch-logs`)).launchLogs.some(row => row.errorCode === "MP_RUNTIME_ARTIFACT_UNVERIFIED"));
        await request(`/v1/runtime-settings/${id}-rs`, "PATCH", { runtimeSettings: { paths: { productExecutablePath: api.connection.productExecutablePath } } });
        await record({ phase: "old-owned-contract-refused", profileId: id, noTraffic: true, initialCookieStillPending: true });
        const fingerprintBytes = await readFile(join(root, "persistence", "fingerprints.json"));
        const fault = await observeAndChangeNativeModel(root, id), beforeMismatch = received.length;
        await record({ phase: "native-model-mismatch-launch-attempt", profileId: id });
        const attempted = api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} }).then(result => ({ result }), error => ({ error }));
        let injected, outcome;
        try { injected = await fault.wait; outcome = await attempted; }
        finally { fault.close(); outcome ??= await attempted; }
        if (outcome.error) throw outcome.error;
        assert.equal(outcome.result.status, 503, JSON.stringify(outcome.result.body)); assert.equal(outcome.result.body.profile.status, "failed");
        assert.ok((await request(`/v1/profiles/${id}/launch-logs`)).launchLogs.some(row => row.errorCode === "MP_RUNTIME_MOBILE_MISMATCH"));
        await assertNativeFixtureRootAbsent(root); assert.equal(received.length, beforeMismatch);
        assert.deepEqual(await readFile(join(root, "persistence", "fingerprints.json")), fingerprintBytes);
        assert.equal((await request(`/v1/browser-storage/${id}-bs`)).browserStorage.initialization.status, "pending");
        assert.deepEqual(await (await import("node:fs/promises")).readdir(join(root, "runtime-configs")), []);
        await record({ phase: "actual-native-model-mismatch-refused", profileId: id, injected, noTraffic: true, initialCookieStillPending: true, fingerprintUnchanged: true, nativeAbsent: true });
      }
      await record({ phase: "launch-attempt", profileId: id, mobile: schema.mobile });
      const launched = await request(`/v1/profiles/${id}/launch`, "POST", {}, 202); assert.equal(launched.profile.status, "running");
      await wait(id, "html[data-model][data-negotiated='true']");
      const first = JSON.parse(await value(id, "document.querySelector('html').getAttribute('data-first')"));
      assert.equal(first.width, config.meta ? config.width : 980); assert.deepEqual(first.screen, [config.width, config.height]); assert.equal(first.dpr, config.dpr);
      assert.deepEqual(first.orientation, [config.orientation + "-primary", config.orientation === "portrait" ? 0 : 90]);
      assert.equal(first.touch, config.points); assert.equal(first.coarse, true); assert.equal(first.fine, false); assert.equal(first.hover, false); assert.equal(first.mobile, config.mobile);
      assert.equal(await value(id, "document.querySelector('html').getAttribute('data-model')"), config.model);
      const initial = received.filter(row => row.index === index && row.path === "/start")[0], negotiated = received.filter(row => row.index === index && row.path === "/negotiated")[0];
      assert.ok(initial); assert.equal(initial.ua, ua); assert.equal(initial.mobile, config.mobile ? "?1" : "?0"); assert.equal(initial.model, null, "Fresh origin must negotiate the high-entropy model hint");
      assert.ok(initial.cookie.includes(`e3_mobile_initial=${cookie}`)); assert.equal(negotiated.model, JSON.stringify(config.model));
      assert.equal((await request(`/v1/browser-storage/${id}-bs`)).browserStorage.initialization.status, "applied");
      const page = await connectChromiumPage(port); let engine, nativeMode;
      try { engine = await page.send("Browser.getVersion"); nativeMode = await page.send("Browser.getMaskPilotMobileState"); }
      finally { page.close(); }
      assert.equal(engine.product.match(/\/(\d+)\./u)[1], major); assert.deepEqual(nativeMode, { valid: true, configured: true });
      const report = await diagnose(id); assert.equal(observed(report, "mobile.android").status, "passed"); assert.equal(observed(report, "identity.clientHintsMetadata").status, "passed"); assert.equal(observed(report, "mobile.mode").status, "passed");
      await record({ phase: "running-native-validated", profileId: id, engine: engine.product, first, initialCookiePresent: true, firstModelWithheld: true, negotiatedModel: negotiated.model, diagnosticMobile: observed(report, "mobile.android") });
      for (const command of [{ action: "click", selector: "#covered" }, { action: "type", selector: "#disabled", text: "blocked" }, { action: "type", selector: "#readonly", text: "blocked" }]) {
        await request(`/v1/profiles/${id}/browser-control`, "POST", command, 400);
      }
      await request(`/v1/profiles/${id}/browser-control`, "POST", { action: "click", selector: "#tap" }, 401, { token: "wrong" });
      const key = { headers: { "idempotency-key": `${id}-tap-once` } };
      await action(id, { action: "click", selector: "#tap" }, key); await action(id, { action: "click", selector: "#tap" }, key); await wait(id, "#tap[data-count='1'][data-trusted='true']");
      assert.deepEqual(JSON.parse(await value(id, "document.querySelector('html').getAttribute('data-pointer')")), { type: "touch", trusted: true });
      await action(id, { action: "type", selector: "#text", text: "Android caf\u00e9 \u4e2d\u6587 \ud83d\udcf1" }); assert.equal(await value(id, "document.querySelector('#text').value"), "Android caf\u00e9 \u4e2d\u6587 \ud83d\udcf1");
      await action(id, { action: "type", selector: "#text", text: "" }); assert.equal(await value(id, "document.querySelector('#text').value"), "");
      const deniedFocus = await request(`/v1/profiles/${id}/browser-control`, "POST", { action: "type", selector: "#focus-denied", text: "must not be inserted" }, 400);
      assert.equal(deniedFocus.error.message, "The editable target did not receive focus.");
      assert.equal(await value(id, "document.querySelector('html').getAttribute('data-focus-denied')"), "true");
      assert.deepEqual(await value(id, "({target:document.querySelector('#focus-denied').value,other:document.querySelector('#focus-trap').value,active:document.activeElement.id})"), { target: "target preserved", other: "other preserved", active: "focus-trap" });
      await record({ phase: "native-focus-denial-no-text", profileId: id, trustedTouch: true, targetAndOtherValuesPreserved: true });
      if (index === 0) {
        await action(id, { action: "navigate", url: `http://127.0.0.1:${server.address().port}/context-poison?case=${index}` });
        const poisonedPage = await connectChromiumPage(port); let forged;
        try { forged = await poisonedPage.evaluate("({platform:navigator.platform,touch:navigator.maxTouchPoints,model:navigator.userAgentData.platform,coarse:matchMedia('(pointer:coarse)').matches})"); }
        finally { poisonedPage.close(); }
        assert.deepEqual(forged, { platform: "Page forged platform", touch: 0, model: "Page forged hints", coarse: false });
        const poisonReads = await value(id, "document.querySelector('html').getAttribute('data-poison-reads')"); assert.equal(poisonReads, "4");
        const protectedReport = await diagnose(id);
        for (const key of ["mobile.android", "identity.clientHintsMetadata", "identity.platform"]) assert.equal(observed(protectedReport, key).status, "passed");
        assert.equal(await value(id, "document.querySelector('html').getAttribute('data-poison-reads')"), poisonReads);
        await record({ phase: "protected-mobile-reader-ignores-forged-page", profileId: id, actualForgedPageValues: forged, pageGetterReadsBefore: poisonReads, pageGetterReadsAfter: poisonReads, mobile: observed(protectedReport, "mobile.android") });
        for (const [context, host] of [["policy", "127.0.0.1"], ["insecure", privateAddress]]) {
          await action(id, { action: "navigate", url: `http://${host}:${server.address().port}/context-${context}?case=${index}` });
          const contextPage = await connectChromiumPage(port); let nativeContext;
          try { nativeContext = await contextPage.evaluate("(async()=>({secure:isSecureContext,api:typeof navigator.userAgentData,policy:document.featurePolicy?.features().includes('ch-ua-model')?document.featurePolicy.allowsFeature('ch-ua-model'):null,model:navigator.userAgentData?(await navigator.userAgentData.getHighEntropyValues(['model'])).model:null}))()"); }
          finally { contextPage.close(); }
          const unavailable = await diagnose(id), mobile = observed(unavailable, "mobile.android"), identity = observed(unavailable, "identity.clientHintsMetadata");
          await record({ phase: "actual-context-diagnosis", profileId: id, context, nativeContext, mobile, identity });
          if (context === "policy") { assert.equal(nativeContext.secure, true); assert.equal(nativeContext.policy, false); }
          else { assert.equal(nativeContext.secure, false); assert.equal(nativeContext.api, "undefined"); }
          assert.equal(mobile.status, "unverified"); assert.equal(identity.status, "unverified");
          assert.notEqual(mobile.actualValue?.model, config.model, "Unavailable model cannot be replaced by intent");
        }
        await action(id, { action: "navigate", url: startupUrl }); await wait(id, "html[data-model][data-negotiated='true']");
        assert.equal(observed(await diagnose(id), "mobile.android").status, "passed");
        await action(id, { action: "click", selector: "#tap" }); await wait(id, "#tap[data-count='1']");
      }
      const fingerprintBytes = await readFile(join(root, "persistence", "fingerprints.json"));
      await request(`/v1/fingerprints/${id}-fp`, "PATCH", { fingerprint: { schema: { mobile: { maxTouchPoints: 17 } } } }, 400);
      assert.deepEqual(await readFile(join(root, "persistence", "fingerprints.json")), fingerprintBytes);
      await patch(id, { mobile: { model: "Saved later model" } });
      const changed = await diagnose(id); assert.equal(observed(changed, "mobile.android").status, "failed"); assert.equal(observed(changed, "identity.clientHintsMetadata").status, "failed");
      await patch(id, { mobile: { model: config.model } });
      if (index === 0) {
        await patch(id, { mobile: { mode: "native" } }); const reset = await diagnose(id); assert.equal(observed(reset, "mobile.mode").status, "failed");
        await action(id, { action: "click", selector: "#tap" }); await wait(id, "#tap[data-count='2']");
        assert.deepEqual(JSON.parse(await value(id, "document.querySelector('html').getAttribute('data-pointer')")), { type: "touch", trusted: true }, "Running input uses immutable launch mode despite the saved reset");
        await stop(id); await record({ phase: "native-reset-relaunch-attempt", profileId: id });
        assert.equal((await request(`/v1/profiles/${id}/launch`, "POST", {}, 202)).profile.status, "running");
        const native = await diagnose(id); assert.equal(observed(native, "mobile.mode").status, "partial");
        await action(id, { action: "click", selector: "#tap" }); await wait(id, "#tap[data-count='1']");
        assert.deepEqual(JSON.parse(await value(id, "document.querySelector('html').getAttribute('data-pointer')")), { type: "mouse", trusted: true });
      }
      await stop(id); await record({ phase: "control-and-live-intent-validated", profileId: id });
    }
    const saved = await fingerprints(); await api.shutdown(); api = await startLocalApi(root, { ipc: true }); assert.deepEqual(await fingerprints(), saved);
    const id = ids[1]; await record({ phase: "independent-api-reopen-launch-attempt", profileId: id });
    assert.equal((await request(`/v1/profiles/${id}/launch`, "POST", {}, 202)).profile.status, "running");
    assert.equal(observed(await diagnose(id), "mobile.android").status, "passed");
    const phoneId = ids[0], phone = cases[0];
    await patch(phoneId, { mobile: { mode: "android", model: phone.model, orientation: phone.orientation, maxTouchPoints: phone.points } });
    await record({ phase: "concurrent-phone-launch-attempt", profileId: phoneId, survivingProfileId: id });
    assert.equal((await request(`/v1/profiles/${phoneId}/launch`, "POST", {}, 202)).profile.status, "running");
    await wait(phoneId, "html[data-model][data-negotiated='true']");
    for (const [profileId, config] of [[phoneId, phone], [id, cases[1]]]) {
      const fresh = observed(await diagnose(profileId), "mobile.android"); assert.equal(fresh.status, "passed");
      const first = JSON.parse(await value(profileId, "document.querySelector('html').getAttribute('data-first')"));
      assert.equal(first.touch, config.points); assert.deepEqual(first.screen, [config.width, config.height]);
      assert.equal(await value(profileId, "document.querySelector('html').getAttribute('data-model')"), config.model);
      await record({ phase: "concurrent-native-isolation", profileId, first, mobile: fresh });
    }
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${phoneId}/stop`, { method: "POST", body: {} }), phoneId);
    await assertNativeProfileAbsent({ profileId: phoneId, executablePath: api.connection.productExecutablePath, userDataRoot: join(root, "profiles") });
    await action(id, { action: "click", selector: "#tap" }); await wait(id, "#tap[data-count='1']");
    assert.deepEqual(JSON.parse(await value(id, "document.querySelector('html').getAttribute('data-pointer')")), { type: "touch", trusted: true });
    assert.equal(observed(await diagnose(id), "mobile.android").status, "passed");
    await record({ phase: "other-profile-survives-normal-stop", stoppedProfileId: phoneId, survivingProfileId: id, actualNativeTouch: true });
    await stop(id);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API Profile -> Bridge/native readiness -> initial Cookies/startup -> native Browser Control/Diagnostics -> Stop/API reopen", major, scenarios: cases.length, firstAndNegotiatedModelHeaders: true, realTouchFocusText: true, liveIntentMismatchAndImmutableInput: true, nativeResetCompatibility: true, priorOwnedPackageRefusedBeforeTrafficAndCookieAck: true, mismatchedNativeModelRefusedBeforeTrafficAndCookieAck: true, supportingCdp: "engine and parser read only", formalDesktopProven: false, physicalPhoneProven: false }));
  } catch (error) { failure = error; throw error; }
  finally { await cleanupNativeApiFixture({ root, prefix, api, failure, before: [async () => { await mkdir("runtime/mp-078-fingerprint/android-e3-trial-1", { recursive: true }); await writeFile(`runtime/mp-078-fingerprint/android-e3-trial-1/product-${major}-${stamp}-${process.pid}.json`, JSON.stringify(observations, null, 2), { flag: "wx" }); }],
    after: [() => new Promise((done, reject) => { server.closeAllConnections(); server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()); })] }); }
});
