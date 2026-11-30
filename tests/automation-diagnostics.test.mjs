import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

const run = source => execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", source], { stdio: "pipe", timeout: 30000 });

test("native automation flag projection drops values private arguments and malformed protocol data", () => {
  run(`
    import assert from "node:assert/strict";
    import { chromiumAutomationFlagNames as project } from "./src/runtime-adapter/chromium-launch-arguments.ts";
    const input = ["/private/browser", "--headless=new", "--headless=old", "--enable-automation",
      "--remote-debugging-port=9222", "--remote-debugging-pipe", "--disable-blink-features=private-feature",
      "--test-type=private-value", "--maskpilot-runtime-config=/private/profile/runtime.json",
      "--proxy-server=http://private-user:private-password@proxy.invalid", "--private-argument=private-value"];
    const before = [...input];
    const expected = ["disable-blink-features", "enable-automation", "headless", "remote-debugging-pipe", "remote-debugging-port", "test-type"];
    assert.deepEqual(project(input, "linux"), expected);
    assert.deepEqual(input, before);
    assert.deepEqual(project([" /ENABLE-AUTOMATION=yes ", "-HEADLESS=new", "--HEADLESS=new"], "win32"), ["enable-automation", "headless"]);
    assert.deepEqual(project(["/ENABLE-AUTOMATION=yes", "--HEADLESS=new"], "linux"), []);
    assert.deepEqual(project([], "linux"), []);
    assert.deepEqual(project(["/private/browser", "--unknown=secret"], "linux"), []);
    for (const invalid of [undefined, null, {}, "--headless", [null], [false], [1], ["--headless", undefined], Array(1)]) {
      assert.equal(project(invalid), undefined);
    }
    assert.doesNotMatch(JSON.stringify(project(input)), /private|9222|runtime.json|proxy.invalid/);
  `);
});

test("automation observations preserve false and partial evidence without fingerprint expectations", () => {
  run(`
    import assert from "node:assert/strict";
    import { createFingerprint } from "./src/fingerprint-core/index.ts";
    import { createExecutionPlan } from "./src/browser-bridge/index.ts";
    import { observationsFromBrowserSnapshot } from "./src/diagnostics-center/browser-evidence.ts";
    import { buildDiagnosticReport } from "./src/diagnostics-center/index.ts";
    const fingerprint = createFingerprint({ id: "fp", name: "Automation observations" });
    const plan = createExecutionPlan({ profileId: "profile", fingerprint, runtimeSettings: { id: "settings", target: "chromium" } });
    const before = JSON.stringify({ fingerprint, plan });
    for (const webdriver of [false, true]) {
      const flags = ["enable-automation", "headless"];
      const snapshot = { profileId: "profile", sessionId: "session", planId: "running-plan", collectedAt: "2026-11-05T10:00:00.000Z",
        world: "isolated-reader", values: { webdriver, automationCommandLine: flags }, unavailable: {} };
      const observations = observationsFromBrowserSnapshot(plan, snapshot).filter(value => value.category === "automation");
      assert.equal(observations.length, 2);
      assert.equal(observations[0].actualValue, webdriver);
      assert.deepEqual(observations[1].actualValue, flags);
      for (const value of observations) {
        assert.equal(value.status, "partial"); assert.equal(value.comparison, "diagnostic-only");
        assert.equal(value.expectedValue, undefined); assert.equal(value.requirementId, undefined);
        assert.match(value.evidenceSource, /session session; runtime plan running-plan; collected 2026/);
      }
      assert.match(observations[0].evidenceSource, /native isolated-reader/);
      assert.match(observations[1].evidenceSource, /native Browser.getBrowserCommandLine/);
      flags.push("mutated"); assert.deepEqual(observations[1].actualValue, ["enable-automation", "headless"]);
      const report = buildDiagnosticReport({ plan: { ...plan, requirements: [] }, observations });
      assert.equal(report.acceptance.status, "partial"); assert.equal(report.acceptance.passed, 0);
    }
    assert.equal(JSON.stringify({ fingerprint, plan }), before);
  `);
});

test("missing malformed foreign and unavailable automation data never becomes a fabricated observation", () => {
  run(`
    import assert from "node:assert/strict";
    import { createFingerprint } from "./src/fingerprint-core/index.ts";
    import { createExecutionPlan } from "./src/browser-bridge/index.ts";
    import { observationsFromBrowserSnapshot as observe } from "./src/diagnostics-center/browser-evidence.ts";
    const plan = createExecutionPlan({ profileId: "profile", fingerprint: createFingerprint({ id: "fp", name: "Unavailable" }), runtimeSettings: { id: "settings", target: "chromium" } });
    const base = { profileId: "profile", sessionId: "session", planId: "plan", collectedAt: "now", values: {}, unavailable: { automationCommandLine: "Native command observation unavailable." } };
    for (const snapshot of [undefined, { ...base, profileId: "foreign", values: { webdriver: true, automationCommandLine: ["headless"] } },
      ...[null, 0, "false", {}, [], new Boolean(false)].map(webdriver => ({ ...base, values: { webdriver } }))]) {
      const rows = observe(plan, snapshot).filter(value => value.category === "automation");
      assert.ok(rows.every(value => value.status === "unverified" && value.actualValue === undefined && value.message));
    }
    for (const automationCommandLine of [null, {}, "headless", [1], [false], Array(1)]) {
      const row = observe(plan, { ...base, values: { webdriver: false, automationCommandLine } }).find(value => value.observable === "automation command-line flags");
      assert.equal(row.status, "unverified"); assert.equal(row.actualValue, undefined);
    }
    const rows = observe(plan, { ...base, values: { webdriver: false, automationCommandLine: [] } }).filter(value => value.category === "automation");
    assert.equal(rows[0].status, "partial"); assert.deepEqual(rows[1].actualValue, []); assert.equal(rows[1].status, "partial");
    assert.doesNotMatch(rows[1].evidenceSource, /native Browser.getBrowserCommandLine/);
  `);
});

test("command observation faults retain valid page facts and never expose raw protocol arguments", () => {
  run(`
    import assert from "node:assert/strict";
    import { createServer } from "node:http";
    import { WebSocketServer } from "ws";
    import { collectChromiumBrowserSnapshot } from "./src/runtime-adapter/browser-snapshot.ts";
    let port, mode = "valid";
    const methods = [];
    const server = createServer((request, response) => {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify(request.url === "/json/version"
        ? { webSocketDebuggerUrl: "ws://127.0.0.1:" + port + "/devtools/browser/fixture" }
        : [{ id: "fixture", type: "page", url: "http://fixture.test/", webSocketDebuggerUrl: "ws://127.0.0.1:" + port + "/devtools/page/fixture" }]));
    });
    const sockets = new WebSocketServer({ server });
    sockets.on("connection", socket => socket.on("message", data => {
      const message = JSON.parse(String(data)); methods.push(message.method);
      let result;
      if (message.method === "Browser.getHistogram") {
        assert.deepEqual(message.params, { name: "MaskPilot.Geolocation.FixedProvider", delta: false });
        socket.send(JSON.stringify({ id: message.id, error: { code: -32000, message: "Native fixed-provider gate unavailable" } })); return;
      }
      else if (message.method === "Browser.getMaskPilotMobileState") {
        if (mode === "mobile-rejected") { socket.send(JSON.stringify({ id: message.id, error: { code: -32000, message: "private opaque mobile failure" } })); return; }
        result = mode === "mobile-malformed" ? { valid: "private", configured: false } : { valid: true, configured: false };
      }
      else if (message.method === "Inspector.enable") result = {};
      else if (message.method === "Page.getFrameTree") result = { frameTree: { frame: { id: "fixture-frame" } } };
      else if (message.method === "Page.createIsolatedWorld") result = { executionContextId: 7 };
      else if (message.method === "Runtime.evaluate") result = { result: { value: { values: { userAgent: "fixture-agent", webdriver: false }, unavailable: {} } } };
      else {
        assert.equal(message.method, "Browser.getBrowserCommandLine");
        if (mode === "timeout") return;
        if (mode === "closed") { socket.close(); return; }
        if (mode === "rejected") { socket.send(JSON.stringify({ id: message.id, error: { code: -32000, message: "private opaque error" } })); return; }
        result = { arguments: mode === "malformed" ? [null] : mode === "oversized" ? ["private".repeat(15000)]
          : ["/private/browser", "--headless=new", "--enable-automation", "--maskpilot-runtime-config=/private/runtime.json", "--unknown=secret"] };
      }
      socket.send(JSON.stringify({ id: message.id, result }));
    }));
    await new Promise(complete => server.listen(0, "127.0.0.1", complete)); port = server.address().port;
    const session = { id: "session", profileId: "profile", planId: "plan", status: "running", cdpPort: port, cdpEndpoint: "http://127.0.0.1:" + port };
    try {
      for (mode of ["valid", "rejected", "malformed", "closed", "timeout", "oversized", "mobile-rejected", "mobile-malformed"]) {
        const snapshot = await collectChromiumBrowserSnapshot(session);
        assert.equal(snapshot.values.userAgent, "fixture-agent"); assert.equal(snapshot.values.webdriver, false);
        assert.equal(snapshot.world, "isolated-reader");
        if (mode.startsWith("mobile-")) { assert.equal(snapshot.values.mobileState, undefined); assert.match(snapshot.unavailable.mobileState, /unavailable/); }
        else assert.deepEqual(snapshot.values.mobileState, { valid: true, configured: false });
        if (["valid", "mobile-rejected", "mobile-malformed"].includes(mode)) assert.deepEqual(snapshot.values.automationCommandLine, ["enable-automation", "headless"]);
        else { assert.equal(snapshot.values.automationCommandLine, undefined); assert.match(snapshot.unavailable.automationCommandLine, /unavailable|invalid data/); }
        assert.doesNotMatch(JSON.stringify(snapshot), /private|secret|opaque/);
      }
      assert.ok(methods.every(method => ["Inspector.enable", "Page.getFrameTree", "Page.createIsolatedWorld", "Runtime.evaluate", "Browser.getBrowserCommandLine", "Browser.getHistogram", "Browser.getMaskPilotMobileState"].includes(method)));
    } finally {
      for (const socket of sockets.clients) socket.terminate();
      await new Promise(complete => sockets.close(complete));
      await new Promise(complete => server.close(complete));
    }
  `);
});
