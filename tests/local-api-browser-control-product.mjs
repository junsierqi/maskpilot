import "../scripts/artifacts/environment.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

test("Local API bounded Browser Control executes nine native actions with isolation and durable safe audit", { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-browser-control-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-browser-control-"));
  let submissions = 0;
  const server = createServer((request, response) => {
    if (request.url === "/submit") { submissions++; request.resume(); response.end("ok"); return; }
    if (request.url === "/download") {
      response.writeHead(200, { "content-type": "application/octet-stream", "content-disposition": 'attachment; filename="control-file.bin"' });
      response.end(Buffer.from([0, 1, 2, 3, 4, 255])); return;
    }
    if (request.url === "/poison") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(`<!doctype html><title>Isolated reader</title><input id="name"><button id="safe" onclick="document.title='Isolated native input'">Apply</button>
        <script>window.mainOnlyState='page-only-state';Object.defineProperty(window,'loopFromPage',{get(){while(true){}}});document.querySelector=function(){throw new Error('Page query override');};</script>`);
      return;
    }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8",
      ...(request.url === "/cookie" ? { "set-cookie": "reader_cookie=private-cookie-control; Path=/; SameSite=Lax" } : {}) });
    response.end(`<!doctype html><meta charset="utf-8"><title>Controlled browser action</title>
      <input id="name" value="original"><input id="disabled" disabled><input id="readonly" readonly><textarea id="multi"></textarea>
      <button id="apply" onclick="fetch('/submit',{method:'POST',body:document.querySelector('#name').value});document.title='Applied'">Apply</button>
      <button id="delay" onclick="setTimeout(()=>{const p=document.createElement('p');p.id='delayed';document.body.appendChild(p)},150)">Delay</button>
      <a id="download" href="/download" download>Download</a>
      <div style="position:relative;width:100px;height:50px"><button id="covered">Covered</button><div style="position:absolute;inset:0;background:white"></div></div>
      ${request.url === "/large" ? '<div style="height:10000px">Tall document</div>' : ""}`);
  });
  let api;
  const running = new Set();
  const completed = new Set();
  let fixtureFailure;
  try {
    await new Promise(complete => server.listen(0, "127.0.0.1", complete));
    const origin = `http://127.0.0.1:${server.address().port}`;
    api = await startLocalApi(root, { ipc: true });
    const second = await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: "control-profile-2", name: "Isolated browser action Profile", fingerprintId: "control-fp-2",
      browserStorageId: "control-storage-2", proxyId: "control-proxy-2", runtimeSettingsId: "control-settings-2"
    } } });
    assert.equal(second.status, 201);
    assert.equal((await api.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { schema: { browser: {
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36 MaskPilotControl/1.0"
    } } } } })).status, 200);
    for (const [id, settings] of [["profile-1", "runtime-settings-1"], ["control-profile-2", "control-settings-2"]]) {
      assert.equal((await api.request(`/v1/runtime-settings/${settings}`, { method: "PATCH", body: { runtimeSettings: { mode: "headless" } } })).status, 200);
      assert.equal((await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} })).body.profile.status, "running");
      running.add(id);
      await action({ action: "navigate", url: origin + "/" }, id);
    }
    async function raw(body, id = "profile-1", options = {}) {
      return api.request(`/v1/profiles/${id}/browser-control`, { method: "POST", body, ...options });
    }
    async function action(body, id = "profile-1", options = {}) {
      const result = await raw(body, id, options);
      assert.equal(result.status, 200, `${body.action}: ${JSON.stringify(result.body)}`);
      completed.add(body.action);
      return result.body;
    }
    async function expectSubmissions(count) {
      const deadline = Date.now() + 1500;
      while (submissions < count && Date.now() < deadline) await new Promise(complete => setTimeout(complete, 20));
      await new Promise(complete => setTimeout(complete, 50));
      assert.equal(submissions, count, "Native input must produce exactly the expected controlled server effects");
    }
    function privateContentAbsent(value) {
      if (typeof value === "string") {
        for (const marker of ["typed-private-control", "profile-one-current", "native-reader-input", "private-cookie-control", "private-eval-label", "forbidden-mutation", "forbidden-getter", "测试", "iVBORw0K", root, root.replaceAll("\\", "/"), origin, "chrome.exe", "devtools/browser", "devtools/page"]) {
          assert.equal(value.includes(marker), false, "Private fixture content must stay out of operational evidence/errors");
        }
      } else if (value && typeof value === "object") for (const item of Object.values(value)) privateContentAbsent(item);
    }
    const pages = await action({ action: "listPages" });
    assert.ok(pages.pages.some(page => page.url === origin + "/"));
    const state = await action({ action: "pageState" }); assert.equal(state.pageState.readyState, "complete");
    assert.match((await action({ action: "evaluateJson", expression: "navigator.userAgent" })).evaluation.value, /MaskPilotControl\/1\.0/);
    const launchedUa = (await action({ action: "evaluateJson", expression: "navigator.userAgent" })).evaluation.value;
    assert.equal((await api.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { schema: { browser: { userAgent: launchedUa + " UpdatedExpected" } } } } })).status, 200);
    assert.equal((await action({ action: "evaluateJson", expression: "navigator.userAgent" })).evaluation.value, launchedUa, "Runtime actions must preserve the launched native identity");
    assert.equal((await api.request("/v1/fingerprints/fingerprint-1", { method: "PATCH", body: { fingerprint: { schema: { browser: { userAgent: launchedUa } } } } })).status, 200);
    assert.ok((await action({ action: "evaluateJson", expression: "document.querySelectorAll('a').length" })).evaluation.value > 0);
    const originalPolicy = (await api.request("/v1/runtime-settings")).body.runtimeSettings.find(row => row.id === "runtime-settings-1").allowedCarriers;
    assert.equal((await api.request("/v1/runtime-settings/runtime-settings-1", { method: "PATCH", body: { runtimeSettings: { allowedCarriers: ["cdp"] } } })).status, 200);
    await action({ action: "pageState" });
    assert.equal((await api.request("/v1/runtime-settings/runtime-settings-1", { method: "PATCH", body: { runtimeSettings: { allowedCarriers: originalPolicy.filter(kind => kind !== "cdp") } } })).status, 200);
    assert.equal((await raw({ action: "pageState" })).status, 400);
    assert.equal((await api.request("/v1/runtime-settings/runtime-settings-1", { method: "PATCH", body: { runtimeSettings: { allowedCarriers: originalPolicy } } })).status, 200);
    const screenshot = await action({ action: "screenshot", fullPage: true });
    const png = Buffer.from(screenshot.screenshot.data, "base64");
    assert.equal(png.subarray(1, 4).toString(), "PNG"); assert.ok(png.readUInt32BE(16) > 0 && png.readUInt32BE(20) > 0);
    assert.equal((await action({ action: "waitForSelector", selector: "#absent", timeoutMs: 0 })).wait.found, false);
    await action({ action: "click", selector: "#delay" });
    assert.equal((await action({ action: "waitForSelector", selector: "#delayed", timeoutMs: 2000 })).wait.found, true);
    await action({ action: "type", selector: "#name", text: "typed-private-control" });
    assert.equal((await action({ action: "evaluateJson", expression: "document.querySelector('#name').value" })).evaluation.value, "typed-private-control");
    assert.equal((await action({ action: "evaluateJson", expression: "document.querySelector('#name').value" }, "control-profile-2")).evaluation.value, "original");
    await action({ action: "type", selector: "#name", text: "" });
    assert.equal((await action({ action: "evaluateJson", expression: "document.querySelector('#name').value" })).evaluation.value, "");
    await action({ action: "type", selector: "#multi", text: "测试\ncafé" });
    assert.equal((await action({ action: "evaluateJson", expression: "document.querySelector('#multi').value" })).evaluation.value, "测试\ncafé");
    await action({ action: "type", selector: "#name", text: "x".repeat(65536) });
    assert.equal((await action({ action: "evaluateJson", expression: "document.querySelector('#name').value.length" })).evaluation.value, 65536);
    await action({ action: "type", selector: "#name", text: "" });
    assert.equal((await action({ action: "evaluateJson", expression: "'a'.repeat(16382)" })).evaluation.value.length, 16382);
    assert.equal((await action({ action: "evaluateJson", expression: "'private-eval-label'" })).evaluation.value, "private-eval-label");
    for (const body of [
      { action: "evaluateJson", expression: "(()=>{document.title='forbidden-mutation';return true})()" },
      { action: "evaluateJson", expression: "({get field(){document.title='forbidden-getter';return 1}})" },
      { action: "evaluateJson", expression: "Array.from(document.querySelectorAll('a')).length" },
      { action: "evaluateJson", expression: "'a'.repeat(16383)" },
      { action: "evaluateJson", expression: "'x'.repeat(20000)" }, { action: "evaluateJson", expression: "1n" },
      { action: "waitForSelector", selector: "[", timeoutMs: 0 }, { action: "click", selector: "[" },
      { action: "click", selector: "#covered" }, { action: "click", selector: "#missing" }, { action: "type", selector: "#disabled", text: "hidden" },
      { action: "type", selector: "#readonly", text: "hidden" }, { action: "navigate", url: "file:///private" },
      { action: "pageState", cdpEndpoint: "ws://external.invalid" }, { action: "rawCdp", method: "Runtime.evaluate" }
    ]) assert.equal((await raw(body)).status, 400, `${body.action} must reject unsafe/invalid input`);
    const beforeTimeout = Date.now();
    assert.equal((await raw({ action: "evaluateJson", expression: "(()=>{while(true){}return 1})()" })).status, 400);
    assert.ok(Date.now() - beforeTimeout < 3500, "Native evaluation must reject or time out without hanging the page");
    assert.equal((await action({ action: "pageState" })).pageState.title, "Controlled browser action");
    assert.equal((await raw({ action: "click", selector: "#apply" }, "profile-1", { token: "wrong-token" })).status, 401);
    assert.equal(submissions, 0);
    await action({ action: "navigate", url: origin + "/cookie" });
    assert.match((await action({ action: "evaluateJson", expression: "document.cookie" })).evaluation.value, /private-cookie-control/);
    assert.equal((await action({ action: "evaluateJson", expression: "document.cookie" }, "control-profile-2")).evaluation.value.includes("private-cookie-control"), false);
    await action({ action: "click", selector: "#download" });
    let downloads = [];
    for (let attempt = 0; attempt < 30; attempt++) {
      downloads = (await action({ action: "listDownloads" })).downloads;
      if (downloads.some(file => file.name === "control-file.bin")) break;
      await new Promise(complete => setTimeout(complete, 50));
    }
    assert.deepEqual(downloads, [{ name: "control-file.bin", size: 6 }]);
    assert.deepEqual((await action({ action: "listDownloads" }, "control-profile-2")).downloads, []);
    await action({ action: "navigate", url: origin + "/poison" });
    assert.equal((await action({ action: "evaluateJson", expression: "typeof window.mainOnlyState" })).evaluation.value, "undefined");
    assert.equal((await action({ action: "evaluateJson", expression: "typeof window.loopFromPage" })).evaluation.value, "undefined");
    await action({ action: "type", selector: "#name", text: "native-reader-input" });
    assert.equal((await action({ action: "evaluateJson", expression: "document.querySelector('#name').value" })).evaluation.value, "native-reader-input");
    await action({ action: "click", selector: "#safe" });
    assert.equal((await action({ action: "pageState" })).pageState.title, "Isolated native input");
    await action({ action: "navigate", url: origin + "/large" });
    assert.equal((await raw({ action: "screenshot", fullPage: true })).status, 400);
    await action({ action: "screenshot", fullPage: false });
    await action({ action: "navigate", url: origin + "/" });
    const auditPath = join(root, "persistence", "auditEvents.json");
    const savedAudit = await readFile(auditPath, "utf8");
    privateContentAbsent(JSON.parse(savedAudit));
    await writeFile(auditPath, "invalid audit store");
    const refused = await raw({ action: "click", selector: "#apply" });
    assert.equal(refused.status, 503); assert.equal(submissions, 0); privateContentAbsent(refused.body);
    const refusedRead = await api.request("/v1/profiles/profile-1/audit-events");
    assert.equal(refusedRead.status, 503); privateContentAbsent(refusedRead.body);
    await writeFile(auditPath, savedAudit);
    await action({ action: "type", selector: "#name", text: "profile-one-current" });
    const key = { headers: { "idempotency-key": "control-once" } };
    await action({ action: "click", selector: "#apply" }, "profile-1", key);
    await action({ action: "click", selector: "#apply" }, "profile-1", key);
    await expectSubmissions(1);
    assert.equal((await raw({ action: "click", selector: "#delay" }, "profile-1", key)).status, 409);
    const independent = await raw({ action: "click", selector: "#apply" }, "control-profile-2", key);
    assert.equal(independent.status, 200);
    await expectSubmissions(2);
    const scoped = { headers: { "idempotency-key": "control-value-per-profile" } };
    assert.equal((await action({ action: "evaluateJson", expression: "document.querySelector('#name').value" }, "profile-1", scoped)).evaluation.value, "profile-one-current");
    assert.equal((await action({ action: "evaluateJson", expression: "document.querySelector('#name').value" }, "control-profile-2", scoped)).evaluation.value, "original");
    const concurrent = { headers: { "idempotency-key": "control-concurrent-once" } };
    await Promise.all([action({ action: "click", selector: "#apply" }, "profile-1", concurrent), action({ action: "click", selector: "#apply" }, "profile-1", concurrent)]);
    await expectSubmissions(3);
    const pending = raw({ action: "waitForSelector", selector: "#never-created", timeoutMs: 20000 });
    await new Promise(complete => setTimeout(complete, 100));
    assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }), "profile-1"); running.delete("profile-1");
    assert.equal((await pending).status, 503);
    assert.equal((await raw({ action: "pageState" })).status, 503);
    assertProfileStopAcknowledged(await api.request("/v1/profiles/control-profile-2/stop", { method: "POST", body: {} }), "control-profile-2"); running.delete("control-profile-2");
    const audits = (await api.request("/v1/profiles/profile-1/audit-events")).body.auditEvents.filter(row => row.category === "browser-control");
    assert.ok(audits.some(row => row.status === "completed") && audits.some(row => row.status === "failed"));
    for (const row of audits.filter(row => row.status === "completed")) {
      assert.equal(row.execution.carrier, "cdp"); assert.equal(row.execution.carrierStatus, "applied");
      assert.ok(row.execution.actionPlanId && row.execution.launchPlanId && row.execution.sessionId);
    }
    const finalAudit = await readFile(auditPath, "utf8");
    privateContentAbsent(JSON.parse(finalAudit));
    await api.stop(); api = await startLocalApi(root, { ipc: true });
    assert.deepEqual((await api.request("/v1/profiles/profile-1/audit-events")).body.auditEvents.filter(row => row.category === "browser-control"), audits);
    assert.equal(completed.size, 9);
    console.log(JSON.stringify({ validationType: "real product-path", actions: [...completed], profileIsolation: true, durableSafeAudit: true, nativeInput: true, shutdownCancellation: true }));
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-browser-control-",api,failure:fixtureFailure,before:[
      ...[...running].map(id=>async()=>assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`,{method:"POST",body:{}}),id))
    ],after:[()=>new Promise(done=>server.close(done))]});
  }
});
