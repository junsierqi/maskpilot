import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { cleanupNativeFixture } from "./helpers/native-fixture-cleanup.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";

async function identitySnapshot() {
  return { platform: navigator.platform, userAgent: navigator.userAgent,
    clientHints: await navigator.userAgentData.getHighEntropyValues(["platformVersion", "architecture", "bitness"]) };
}

async function availablePort() {
  const listener = createServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
  const port = listener.address().port; await new Promise(done => listener.close(done)); return port;
}

async function collectContexts(page, crossOrigin, nonce) {
  const result = await page.send("Runtime.evaluate", { expression: `(${contextSnapshots.toString()})(${JSON.stringify(crossOrigin)},${JSON.stringify(nonce)})`,
    awaitPromise: true, returnByValue: true, userGesture: true });
  assert.equal(result.exceptionDetails, undefined, JSON.stringify(result.exceptionDetails)); return result.result.value;
}

async function contextSnapshots(crossOrigin, nonce) {
  const result = { page: await window.earlyIdentity }, cleanup = [];
  const bounded = (subscribe, label) => new Promise((complete, reject) => {
    const timer = setTimeout(() => reject(new Error(`Identity ${label} observation timed out.`)), 7000);
    try { subscribe(value => { clearTimeout(timer); complete(value); }); }
    catch (error) { clearTimeout(timer); reject(error); }
  });
  try {
    for (const [label, origin] of [["sameFrame", location.origin], ["crossFrame", crossOrigin], ["popup", location.origin]]) {
      const token = `${nonce}-${label}`;
      result[label] = await bounded(done => {
        let target;
        const listener = event => { if (event.source === target && event.data?.token === token) done(event.data.value); };
        window.addEventListener("message", listener); cleanup.push(() => window.removeEventListener("message", listener));
        const url = `${origin}/context?token=${encodeURIComponent(token)}`;
        if (label === "popup") { target = window.open(url); if (!target) throw new Error("Native popup was unavailable."); cleanup.push(() => target.close()); }
        else { const frame = document.createElement("iframe"); frame.src = url; document.body.append(frame); target = frame.contentWindow; cleanup.push(() => frame.remove()); }
      }, label);
    }
    const worker = new Worker(`/worker.js?type=dedicated&nonce=${nonce}`); cleanup.push(() => worker.terminate());
    result.worker = await bounded(done => { worker.onmessage = event => done(event.data); }, "dedicated worker");
    const shared = new SharedWorker(`/worker.js?type=shared&nonce=${nonce}`); cleanup.push(() => shared.port.close());
    result.sharedWorker = await bounded(done => { shared.port.onmessage = event => done(event.data); shared.port.start(); }, "shared worker");
    const registration = await navigator.serviceWorker.register(`/sw-${nonce}/worker.js`, { scope: `/sw-${nonce}/` });
    cleanup.push(() => registration.unregister());
    const active = registration.active ?? registration.installing ?? registration.waiting;
    if (!active) throw new Error("Native service worker was unavailable.");
    if (active.state !== "activated") await bounded(done => {
      const listener = () => { if (active.state === "activated") done(true); };
      active.addEventListener("statechange", listener); cleanup.push(() => active.removeEventListener("statechange", listener)); listener();
    }, "service worker activation");
    const channel = new MessageChannel(); cleanup.push(() => channel.port1.close());
    result.serviceWorker = await bounded(done => { channel.port1.onmessage = event => done(event.data); active.postMessage("observe", [channel.port2]); }, "service worker");
    return result;
  } finally { for (const close of cleanup.reverse()) await close(); }
}

test("Profile identity preserves empty Client Hints, independent platform and observed version/locale coherence", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-identity-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-identity-product-"));
  const requests = [];
  const handler = (request, response) => {
    const url = new URL(request.url, "http://localhost");
    requests.push({ path: url.pathname, headers: request.headers });
    if (url.pathname.endsWith("worker.js")) {
      response.writeHead(200, { "content-type": "text/javascript", "cache-control": "no-store" });
      const snapshot = `(${identitySnapshot.toString()})()`;
      response.end(url.pathname.startsWith("/sw-")
        ? `self.addEventListener('install',()=>self.skipWaiting());self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));self.addEventListener('message',e=>e.waitUntil(${snapshot}.then(value=>e.ports[0].postMessage(value))));`
        : url.searchParams.get("type") === "shared"
          ? `self.onconnect=e=>{const port=e.ports[0];${snapshot}.then(value=>port.postMessage(value));};`
          : `${snapshot}.then(value=>self.postMessage(value));`);
      return;
    }
    response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store",
      "accept-ch": "Sec-CH-UA-Platform-Version, Sec-CH-UA-Arch, Sec-CH-UA-Bitness" });
    response.end(`<!doctype html><title>Native identity</title><script>window.earlyIdentity=(${identitySnapshot.toString()})();const token=new URL(location.href).searchParams.get('token');if(token)window.earlyIdentity.then(value=>(window.opener||window.parent).postMessage({token,value},'*'));</script><body>Identity</body>`);
  };
  const server = createServer(handler), cross = createServer(handler);
  let api, page, otherPage, running = false, otherRunning = false, failure;
  const uncertainLaunches = new Set();
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done)); await new Promise(done => cross.listen(0, "127.0.0.1", done));
    const origin = `http://127.0.0.1:${server.address().port}`, crossOrigin = `http://127.0.0.1:${cross.address().port}`;
    const port = await availablePort();
    api = await startLocalApi(root);
    const request = async (path, method, body, status = 200) => {
      const response = await api.request(path, { method, body }); assert.equal(response.status, status, JSON.stringify(response.body)); return response.body;
    };
    await request("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { mode: "headless", launchArgs: {
      allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${port}`]
    } } });
    await request("/v1/profiles/profile-1", "PATCH", { profile: { startupUrl: `${origin}/startup` } });
    const initial = (await request("/v1/fingerprints")).fingerprints.find(row => row.id === "fingerprint-1");
    const major = initial.schema.browser.majorVersion, brands = [{ brand: "IdentityAudit", version: String(major) }, { brand: "Chromium", version: String(major) }];
    const ua = initial.schema.browser.userAgent;
    const cases = [
      { id: "default", platform: "Win32", ch: "Windows", version: "", architecture: "x86", bitness: "64", defaults: true },
      { id: "empty", platform: "MacIntel", ch: "macOS", version: "", architecture: "", bitness: "", contexts: true, timezone: "Etc/UTC" },
      { id: "explicit", platform: "Linux x86_64", ch: "Linux", version: "10.0.0", architecture: "arm", bitness: "32", contexts: true, timezone: "US/Eastern" },
      { id: "custom-platform", platform: "Configured platform", ch: "Windows", version: "11.2.3", architecture: "x86", bitness: "64" },
      { id: "version-mismatch", platform: "Win32", ch: "Windows", version: "10.0.0", architecture: "x86", bitness: "64", major: 777, versionStatus: "failed" },
      { id: "unknown-version", platform: "Win32", ch: "Windows", version: "10.0.0", architecture: "x86", bitness: "64", ua: "Controlled custom agent", versionStatus: "unverified" }
    ];
    let lastSchema;
    async function launch(id = "profile-1") {
      uncertainLaunches.add(id);
      await request(`/v1/profiles/${id}/launch`, "POST", {}, 202);
      uncertainLaunches.delete(id);
      if (id === "profile-1") running = true; else otherRunning = true;
    }
    async function stop() { page?.close(); page = undefined; await request("/v1/profiles/profile-1/stop", "POST", {}, 202); running = false; }
    for (const entry of cases) {
      const schema = { browser: { majorVersion: entry.major ?? major, userAgent: entry.ua ?? ua, clientHintsPlatform: entry.ch,
        ...(entry.defaults ? {} : { clientHintsPlatformVersion: entry.version, clientHintsArchitecture: entry.architecture, clientHintsBitness: entry.bitness, clientHintsMobile: false, clientHintsBrands: brands }) },
        hardware: { platform: entry.platform }, locale: { timezone: entry.timezone ?? "UTC" } };
      lastSchema = (await request("/v1/fingerprints/fingerprint-1", "PATCH", { fingerprint: { schema } })).fingerprint.schema;
      const start = requests.length;
      await launch();
      page = await connectChromiumPage(port); await navigateChromiumFixture(page, `${origin}/main?case=${entry.id}`);
      const observed = await page.evaluate("window.earlyIdentity");
      assert.equal(observed.platform, entry.platform); assert.equal(observed.userAgent, entry.ua ?? ua);
      assert.equal(observed.clientHints.platform, entry.ch); assert.equal(observed.clientHints.platformVersion, entry.version);
      assert.equal(observed.clientHints.architecture, entry.architecture); assert.equal(observed.clientHints.bitness, entry.bitness);
      const headers = requests.slice(start), first = headers.find(row => row.path === "/startup"), accepted = headers.find(row => row.path === "/main");
      assert.ok(first && accepted); assert.equal(first.headers["user-agent"], entry.ua ?? ua);
      assert.equal(first.headers["sec-ch-ua-platform"], JSON.stringify(entry.ch)); assert.equal(first.headers["sec-ch-ua-mobile"], "?0");
      for (const [field, value] of [["platform-version", entry.version], ["arch", entry.architecture], ["bitness", entry.bitness]]) {
        assert.equal(accepted.headers[`sec-ch-ua-${field}`], JSON.stringify(value));
      }
      const report = (await request("/v1/profiles/profile-1/diagnostics", "POST", {}, 202)).report;
      for (const id of ["identity.platform", "identity.clientHintsMetadata", "locale.timezone"]) assert.equal(report.rows.find(row => row.kind === "observed" && row.requirementId === id)?.status, "passed", entry.id + "/" + id);
      const version = report.rows.find(row => row.kind === "observed" && row.requirementId === "identity.browserMajor");
      assert.equal(version.status, entry.versionStatus ?? "passed");
      if (entry.id === "version-mismatch") { assert.equal(version.expected, 777); assert.equal(version.actual, major); }
      if (entry.contexts) {
        const contexts = await collectContexts(page, crossOrigin, entry.id);
        assert.deepEqual(Object.keys(contexts).sort(), ["page", "sameFrame", "crossFrame", "popup", "worker", "sharedWorker", "serviceWorker"].sort());
        for (const [name, value] of Object.entries(contexts)) assert.deepEqual(value, observed, entry.id + "/" + name);
        await request("/v1/fingerprints/fingerprint-1", "PATCH", { fingerprint: { schema: { hardware: { platform: "Next launch" }, browser: { clientHintsPlatformVersion: "44.1.0" } } } });
        const late = await collectContexts(page, crossOrigin, entry.id + "-late");
        for (const [name, value] of Object.entries(late)) assert.deepEqual(value, observed, entry.id + "/immutable-" + name);
      }
      await stop();
    }
    await request("/v1/fingerprints", "POST", { fingerprint: { id: "other-identity", name: "Other identity", schema: {
      hardware: { platform: "Other platform" }, browser: { clientHintsPlatformVersion: "22.0.0" }
    } } }, 201);
    await request("/v1/profiles", "POST", { profile: { id: "other-identity", name: "Other identity", fingerprintId: "other-identity",
      proxyId: "proxy-1", browserStorageId: "other-identity-storage", runtimeSettingsId: "other-identity-settings", startupUrl: origin } }, 201);
    const otherPort = await availablePort();
    await request("/v1/runtime-settings/other-identity-settings", "PATCH", { runtimeSettings: { mode: "headless", launchArgs: {
      allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${otherPort}`]
    } } });
    await launch("other-identity"); otherPage = await connectChromiumPage(otherPort);
    await navigateChromiumFixture(otherPage, `${origin}/other`);
    await launch(); page = await connectChromiumPage(port);
    await navigateChromiumFixture(page, `${origin}/isolated`);
    const independent = await otherPage.evaluate("window.earlyIdentity");
    assert.equal(independent.platform, "Other platform"); assert.equal(independent.clientHints.platformVersion, "22.0.0");
    assert.equal((await page.evaluate("window.earlyIdentity")).platform, lastSchema.hardware.platform);
    await stop(); otherPage.close(); otherPage = undefined; await request("/v1/profiles/other-identity/stop", "POST", {}, 202); otherRunning = false;
    await api.stop(); api = await startLocalApi(root);
    const restored = (await request("/v1/fingerprints")).fingerprints.find(row => row.id === "fingerprint-1"); assert.deepEqual(restored.schema, lastSchema);
    await launch(); page = await connectChromiumPage(port);
    await navigateChromiumFixture(page, `${origin}/reopened`); assert.equal((await page.evaluate("window.earlyIdentity")).platform, lastSchema.hardware.platform); await stop();
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API Profile -> owned Chromium -> controlled first/accepted headers and native contexts -> Diagnose -> Stop/restart",
      scenarios: cases.map(entry => entry.id), contexts: ["page", "same-origin frame", "cross-origin frame", "popup", "dedicated worker", "shared worker", "service worker"],
      immutableLateContexts: true, independentProfiles: true, timezoneAliases: true, versionMismatchAndUnavailableExplicit: true, normalApiRestart: true, formalDesktopProven: false, engineBuildIdentityProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-identity-product-", failure,
      retainReason: uncertainLaunches.size ? "launch-outcome-unconfirmed" : undefined, operations: [
      async () => { if (running || uncertainLaunches.has("profile-1")) assert.equal((await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} })).status, 202); },
      async () => { if (otherRunning || uncertainLaunches.has("other-identity")) assert.equal((await api.request("/v1/profiles/other-identity/stop", { method: "POST", body: {} })).status, 202); },
      () => { page?.close(); otherPage?.close(); }, () => api?.stop(),
      ...[server, cross].map(server => () => { server.closeAllConnections(); return new Promise((done, reject) => server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done())); })
    ] });
  }
});

test("native identity parser distinguishes omitted wrong-type and explicit-empty fields", { timeout: 150000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-identity-parser-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-identity-parser-"));
  let api, qualified = false, failure;
  try {
    api = await startLocalApi(root);
    const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import assert from "node:assert/strict";import {writeFile} from "node:fs/promises";import {join} from "node:path";import {createServer} from "node:http";
      import {createFingerprint} from "./src/fingerprint-core/index.ts";import {createExecutionPlan} from "./src/browser-bridge/index.ts";
      import {createChromiumProcessRuntimeAdapter} from "./src/runtime-adapter/index.ts";
      import {connectChromiumPage,navigateChromiumFixture} from "./tests/helpers/chromium-cdp.mjs";
      const root=process.env.MASKPILOT_IDENTITY_PARSER_ROOT;
      const http=createServer((q,r)=>{r.writeHead(200,{"content-type":"text/html"});r.end("<!doctype html><title>Native identity parser</title>");});await new Promise(done=>http.listen(0,"127.0.0.1",done));
      const adapter=createChromiumProcessRuntimeAdapter({defaultExecutablePath:process.env.MASKPILOT_IDENTITY_PARSER_EXECUTABLE,defaultUserDataRoot:root});
      const base=createExecutionPlan({profileId:"parser",fingerprint:createFingerprint({id:"fp",name:"Parser"}),runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const cases=[{}, {clientHints:{}}, {clientHints:{platformVersion:false,architecture:3,bitness:[]}},
        ...["platformVersion","architecture","bitness"].map(key=>({clientHints:{[key]:""}})),
        {clientHints:{platformVersion:"",architecture:"",bitness:""}}, {clientHints:{platformVersion:"9.1.2",architecture:"arm",bitness:"32"}},
        {hardware:{platform:"Raw independent platform"}}, {hardware:{platform:42}}, {hardware:{platform:""}},
        {hardware:{platform:"Raw precedence"},clientHints:{platform:"macOS",platformVersion:"",architecture:"",bitness:""}},
        {clientHints:{platform:"Windows"}}, {clientHints:{platform:"macOS"}}];
      let baseline;
      try {for(let index=0;index<cases.length;index++) {
        const listener=createServer();await new Promise(done=>listener.listen(0,"127.0.0.1",done));const port=listener.address().port;await new Promise(done=>listener.close(done));
        const id="identity-parser-"+index,path=join(root,id+".json");await writeFile(path,JSON.stringify({schemaVersion:1,profileId:id,fingerprint:cases[index]}));let session,page;
        try {
          session=await adapter.launch({sessionId:id,adapterKind:"chromium",plan:{...base,id,profileId:id},runtimeConfigPath:path,startupUrl:"about:blank",launchArgs:["--remote-debugging-port="+port],requestedAt:new Date()});assert.equal(session.status,"running");
          page=await connectChromiumPage(port);await navigateChromiumFixture(page,"http://127.0.0.1:"+http.address().port+"/");
          const values=(await adapter.observe(session)).values,actual={platform:values.platform,clientHints:values.clientHints};
          assert.equal(typeof actual.platform,"string");assert.equal(typeof actual.clientHints?.platformVersion,"string");
          if(index===0)baseline=structuredClone(actual);
          const expected=structuredClone(baseline),hints=cases[index].clientHints,platform=cases[index].hardware?.platform;
          if(typeof platform==="string"&&platform)expected.platform=platform;
          else if(typeof hints?.platform==="string"&&hints.platform)expected.platform=hints.platform==="Windows"?"Win32":hints.platform;
          for(const key of ["platformVersion","architecture","bitness","platform"])if(typeof hints?.[key]==="string")expected.clientHints[key]=hints[key];
          assert.deepEqual(actual,expected,"native identity parser case "+index);
          if(index===6||index===8||index===11) {
            const workerSource = ${JSON.stringify("navigator.userAgentData.getHighEntropyValues(['platformVersion','architecture','bitness']).then(clientHints=>postMessage({platform:navigator.platform,clientHints}))")};
            const worker=await page.evaluate("new Promise((done,reject)=>{const url=URL.createObjectURL(new Blob(["+JSON.stringify(workerSource)+"],{type:'text/javascript'}));const worker=new Worker(url);const timer=setTimeout(()=>{worker.terminate();URL.revokeObjectURL(url);reject(new Error('Identity worker timed out'));},7000);worker.onmessage=e=>{clearTimeout(timer);worker.terminate();URL.revokeObjectURL(url);done(e.data);};})");
            assert.deepEqual(worker,expected,"native parser renderer/worker snapshot "+index);
          }
        }finally{page?.close();if(session)await adapter.shutdown(session.id);}
      }}finally{http.closeAllConnections();await new Promise(done=>http.close(done));}
      console.log(JSON.stringify({validationType:"real product-path",entry:"Runtime Adapter native parser",nativeInputs:cases.length,absentAndWrongTypesPreserveBaseline:true,independentEmptyFields:true,hardwareOnlyRendererPropagation:true,legacyFallbackPreserved:true,formalDesktopProven:false}));
    `], { env: { ...process.env, MASKPILOT_IDENTITY_PARSER_ROOT: root, MASKPILOT_IDENTITY_PARSER_EXECUTABLE: api.connection.productExecutablePath },
      encoding: "utf8", windowsHide: true, timeout: 140000 });
    assert.match(output, /"hardwareOnlyRendererPropagation":true/u); console.log(output.trim()); qualified = true;
  } catch (error) { failure = error; throw error; }
  finally { await cleanupNativeFixture({ root, prefix: "maskpilot-identity-parser-", operations: [() => api?.stop()],
    retainReason: qualified ? undefined : "parser-acceptance-unconfirmed", failure }); }
});
