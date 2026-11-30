import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:net";
import test from "node:test";
import { WebSocket } from "undici";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumWebSocket } from "./helpers/chromium-cdp.mjs";
import { privateDebuggerHeaders, unauthenticatedDebuggerFetch } from "./helpers/private-debugger-client.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged, assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";

async function rejectedSocket(endpoint, headers = {}) {
  const socket = new WebSocket(endpoint, { headers });
  try {
    await new Promise((complete, reject) => {
      const timer = setTimeout(() => reject(new Error("Unauthorized native WebSocket did not reject within five seconds.")), 5000);
      socket.addEventListener("open", () => { clearTimeout(timer); reject(new Error("Unauthorized native WebSocket opened.")); }, { once: true });
      socket.addEventListener("error", () => { clearTimeout(timer); complete(); }, { once: true });
    });
  } finally { socket.close(); }
}

test("owned native debugger rejects unauthenticated and stale control while authorized Profile lifecycle remains usable", { timeout: 150000 }, async () => {
  assert.equal(process.platform, "win32"); assert.ok(process.env.MASKPILOT_CHROMIUM_PATH);
  const prefix = "maskpilot-private-debugger-", root = await mkdtemp(join(tmpdir(), prefix));
  let api, browser, failure, previous;
  const listener = createServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
  const port = listener.address().port; await new Promise(done => listener.close(done));
  const origin = `http://127.0.0.1:${port}`;
  try {
    api = await startLocalApi(root, { ipc: true });
    const settings = await api.request("/v1/runtime-settings/runtime-settings-1", { method: "PATCH", body: { runtimeSettings: {
      mode: "headless", launchArgs: { allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${port}`] }
    } } });
    assert.equal(settings.status, 200, JSON.stringify(settings.body));
    for (let cycle = 0; cycle < 2; cycle++) {
      const launch = await api.request("/v1/profiles/profile-1/launch", { method: "POST", body: {} });
      assert.equal(launch.status, 202, JSON.stringify(launch.body));
      const independent = await promisify(execFile)(process.execPath, ["--input-type=module", "-e",
        "const r=await fetch(process.argv[1]+'/json/version',{signal:AbortSignal.timeout(2000)});console.log(JSON.stringify({status:r.status,body:await r.text()}));", origin], {
        env: { SystemRoot: process.env.SystemRoot ?? process.env.SYSTEMROOT, WINDIR: process.env.WINDIR, TEMP: tmpdir(), TMP: tmpdir() },
        windowsHide: true, timeout: 10000, encoding: "utf8"
      });
      assert.deepEqual(JSON.parse(independent.stdout), { status: 403, body: "Forbidden" });
      for (const path of ["/json/version", "/json/list", "/json/new?about:blank", "/"]) {
        for (const headers of [{}, { "x-maskpilot-debug-capability": "/devtools/browser/wrong" }, ...(previous ? [previous] : [])]) {
          const response = await unauthenticatedDebuggerFetch(origin + path, { headers, redirect: "error", signal: AbortSignal.timeout(2000) });
          assert.equal(response.status, 403); assert.equal(await response.text(), "Forbidden");
          assert.equal(response.headers.get("cache-control"), "no-store");
        }
      }
      const authorized = await privateDebuggerHeaders(origin);
      const capability = authorized["x-maskpilot-debug-capability"];
      assert.match(capability, /^\/devtools\/browser\/[A-Za-z0-9_-]+$/u);
      if (previous) assert.notEqual(capability, previous["x-maskpilot-debug-capability"]);
      const versionResponse = await unauthenticatedDebuggerFetch(origin + "/json/version", { headers: authorized });
      assert.equal(versionResponse.status, 200); const version = await versionResponse.json();
      const pagesResponse = await unauthenticatedDebuggerFetch(origin + "/json/list", { headers: authorized });
      const pages = await pagesResponse.json(), page = pages.find(value => value.type === "page");
      assert.ok(page?.webSocketDebuggerUrl);
      await rejectedSocket(page.webSocketDebuggerUrl);
      await rejectedSocket(page.webSocketDebuggerUrl, { "x-maskpilot-debug-capability": "/devtools/browser/wrong" });
      await rejectedSocket(`ws://127.0.0.1:${port}/devtools/browser/`);
      if (previous) await rejectedSocket(page.webSocketDebuggerUrl, previous);
      browser = await connectChromiumWebSocket(version.webSocketDebuggerUrl);
      const cookies = await browser.send("Storage.getCookies");
      if (cycle === 0) await browser.send("Storage.setCookies", { cookies: [{ name: "private_debugger_control", value: "synthetic-retained", url: "http://127.0.0.1/", httpOnly: true, expires: Math.floor(Date.now() / 1000) + 86400 }] });
      else assert.ok(cookies.cookies.some(value => value.name === "private_debugger_control" && value.httpOnly && value.value === "synthetic-retained"));
      assert.doesNotMatch(JSON.stringify(launch.body), new RegExp(capability));
      for (const route of ["/v1/profiles", "/v1/profiles/profile-1/launch-logs", "/v1/profiles/profile-1/audit-events"]) {
        const projection = await api.request(route);
        assert.equal(projection.status, 200); assert.ok(!JSON.stringify(projection.body).includes(capability));
      }
      browser.close(); browser = undefined;
      assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }), "profile-1");
      await assertNativeFixtureRootAbsent(root);
      previous = authorized;
    }
    console.log(JSON.stringify({ validationType: "real product-path", authenticatedNativeControl: true,
      unauthorizedHttpDenied: true, unauthorizedPageWebSocketDenied: true, staleCapabilityDenied: true,
      publicCapabilityAbsent: true, retainedHttpOnlyCookie: true, normalStops: 2, crossAccountExecutionProven: false }));
  } catch (error) { failure = error; throw error; }
  finally { await cleanupNativeApiFixture({ root, prefix, api, failure, before: [() => browser?.close()] }); }
});
