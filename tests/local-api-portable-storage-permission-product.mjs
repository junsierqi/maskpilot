import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { createServer as createPortServer } from "node:net";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, connectChromiumWebSocket, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { privateDebuggerHeaders } from "./helpers/private-debugger-client.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";

test("untrusted debugger extension cannot enumerate, read or write all-origin portable storage", { timeout: 150000 }, async () => {
  assert.equal(process.env.MASKPILOT_PORTABLE_STORAGE_PERMISSION_ACCEPTANCE, "1");
  assert.ok(process.env.MASKPILOT_CHROMIUM_PATH);
  const prefix = "maskpilot-storage-permission-", root = await mkdtemp(join(tmpdir(), prefix));
  const profileId = "storage-permission-" + randomUUID();
  let api, page, browser, failure, request, result;
  const server = createServer(async (incoming, outgoing) => {
    if (incoming.url === "/go") {
      outgoing.setHeader("Content-Type", "application/json"); outgoing.end(JSON.stringify(request ?? null)); return;
    }
    if (incoming.url === "/result" && incoming.method === "POST") {
      try {
        const chunks = []; let size = 0;
        for await (const chunk of incoming) { size += chunk.length; assert.ok(size < 65536); chunks.push(chunk); }
        result = JSON.parse(Buffer.concat(chunks).toString("utf8")); outgoing.end("ok");
      } catch { outgoing.writeHead(400).end(); }
      return;
    }
    outgoing.setHeader("Content-Type", "text/html"); outgoing.end("<!doctype html><title>Storage permission control</title>");
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${server.address().port}`, otherOrigin = origin.replace("127.0.0.1", "localhost");
  const listener = createPortServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
  const port = listener.address().port; await new Promise(done => listener.close(done));
  const debugOrigin = `http://127.0.0.1:${port}`, extension = join(root, "permission-extension");
  await mkdir(extension);
  await writeFile(join(extension, "manifest.json"), JSON.stringify({ manifest_version: 3, name: "Storage permission fixture", version: "1.0", permissions: ["debugger", "tabs"], host_permissions: ["http://127.0.0.1/*"], background: { service_worker: "worker.js" } }));
  await writeFile(join(extension, "worker.js"), `
    (async () => {
      const origin = ${JSON.stringify(origin)};
      const observations = [], detachEvents = [];
      let attached = false, attachmentControl = false, controlError, detachError;
      chrome.debugger.onDetach.addListener((target, reason) => detachEvents.push({tabId: target.tabId, reason}));
      try {
        let request;
        for (let attempt = 0; attempt < 400; attempt++) {
          request = await (await fetch(origin + '/go')).json();
          if (request) break;
          await new Promise(done => setTimeout(done, 100));
        }
        if (!request) throw Error('Fixture request was not provided');
        const tabs = await chrome.tabs.query({});
        const tab = tabs.find(tab => tab.url?.startsWith(origin + '/'));
        if (!tab?.id) throw Error('Fixture tab was not found');
        const target = {tabId: tab.id}; await chrome.debugger.attach(target, '1.3');
        attached = true;
        try { attachmentControl = (await chrome.debugger.sendCommand(target, 'Runtime.evaluate', {expression: 'true', returnByValue: true})).result?.value === true; }
        catch (error) { controlError = error.message; }
        for (const [method, params] of [
          ['Storage.getMaskPilotLocalStorageKeys', {}],
          ['Storage.getMaskPilotLocalStorage', {storageKey: request.storageKey}],
          ['Storage.setMaskPilotLocalStorageItem', {storageKey: request.storageKey, key: request.key, value: request.value}]
        ]) {
          try { await chrome.debugger.sendCommand(target, method, params); observations.push({method, denied: false}); }
          catch (error) { observations.push({method, denied: true, message: error.message}); }
        }
        try { await chrome.debugger.detach(target); } catch (error) { detachError = error.message; }
        await fetch(origin + '/result', {method: 'POST', body: JSON.stringify({attached, attachmentControl, controlError, observations, detachEvents, detachError})});
      } catch (error) { await fetch(origin + '/result', {method: 'POST', body: JSON.stringify({attached, attachmentControl, controlError, observations, detachEvents, detachError, fixtureError: error.message})}); }
    })();
  `);
  try {
    api = await startLocalApi(root, { ipc: true });
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: { id: profileId, name: profileId, fingerprintId: profileId + "-fp", browserStorageId: profileId + "-bs", proxyId: profileId + "-proxy", runtimeSettingsId: profileId + "-rs" } } })).status, 201);
    const settings = await api.request("/v1/runtime-settings/" + profileId + "-rs", { method: "PATCH", body: { runtimeSettings: {
      paths: { productExecutablePath: resolve(process.env.MASKPILOT_CHROMIUM_PATH) },
      mode: "headful", launchArgs: {
        allowlist: ["--remote-debugging-port=*", "--load-extension=*"],
        // Only this disposable fixture permits its locally generated debugger extension.
        denylist: ["--disable-web-security", "--no-sandbox", "--ignore-certificate-errors-spki-list=*", "--proxy-server=*"],
        extraArgs: [`--remote-debugging-port=${port}`, `--load-extension=${extension}`]
      }
    } } });
    assert.equal(settings.status, 200);
    const launch = await api.request("/v1/profiles/" + profileId + "/launch", { method: "POST", body: {} });
    await writeFile(join(root, "permission-launch.json"), JSON.stringify({ status: launch.status, code: launch.body.error?.code, reason: launch.body.error?.details?.reason, message: launch.body.error?.message }));
    assert.equal(launch.status, 202, "Permission fixture must first launch its unique owned Profile");
    page = await connectChromiumPage(port);
    await navigateChromiumFixture(page, otherOrigin + "/private");
    await page.send("Runtime.evaluate", { expression: "localStorage.setItem('private-key','retained-value')", returnByValue: true });
    await navigateChromiumFixture(page, origin + "/attached");
    const headers = await privateDebuggerHeaders(debugOrigin);
    const version = await (await fetch(debugOrigin + "/json/version", { headers })).json();
    browser = await connectChromiumWebSocket(version.webSocketDebuggerUrl);
    const { keys } = await browser.send("Storage.getMaskPilotLocalStorageKeys");
    const storageKey = keys.find(key => key.startsWith(otherOrigin)); assert.ok(storageKey);
    const baseline = await browser.send("Storage.getMaskPilotLocalStorage", { storageKey }); assert.equal(baseline.items.length, 1);
    page.close(); page = undefined;
    request = { storageKey, key: Buffer.concat([Buffer.from([1]), Buffer.from("injected")]).toString("base64"), value: Buffer.concat([Buffer.from([1]), Buffer.from("forbidden")]).toString("base64") };
    const deadline = Date.now() + 45000;
    while (!result && Date.now() < deadline) await new Promise(done => setTimeout(done, 100));
    await writeFile(join(root, "permission-observation.json"), JSON.stringify({ validationType: "real extension permission investigation; not yet qualified", result }));
    assert.ok(result, "The real debugger extension did not report; refusal is unverified");
    assert.equal(result.fixtureError, undefined); assert.equal(result.attached, true);
    assert.equal(result.attachmentControl, true, "Actual attached command positive is required before interpreting Native permission denials");
    assert.equal(result.observations.length, 3);
    for (const observation of result.observations) {
      assert.equal(observation.denied, true, observation.method);
      assert.match(observation.message, /Owned storage is unavailable|Invalid owned storage (key|item)/u, "Require the exact Native denial, not an unrelated extension error");
    }
    assert.deepEqual(await browser.send("Storage.getMaskPilotLocalStorage", { storageKey }), baseline);
    await writeFile(join(root, "permission-acceptance.json"), JSON.stringify({ validationType: "real product API launch and real ordinary debugger extension; lower Native permission evidence", ...result, preservedOtherOrigin: true }));
    browser.close(); browser = undefined;
    assertProfileStopAcknowledged(await api.request("/v1/profiles/" + profileId + "/stop", { method: "POST", body: {} }), profileId);
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeApiFixture({ api, root, prefix, failure, retainReason: "portable-storage-permission-evidence", before: [() => page?.close(), () => browser?.close()], after: [() => new Promise(done => server.close(done))] });
  }
});
