import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

const run = (script) => execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", script], { stdio: "pipe", timeout: 30000 });

test("live evidence comparison preserves mismatches, provenance, missing capabilities and durable report isolation", () => {
  run(`
    import assert from "node:assert/strict";
    import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
    import { tmpdir } from "node:os";
    import { join } from "node:path";
    import { createFingerprint } from "./src/fingerprint-core/index.ts";
    import { createExecutionPlan } from "./src/browser-bridge/index.ts";
    import { observationsFromBrowserSnapshot } from "./src/diagnostics-center/browser-evidence.ts";
    import { buildDiagnosticReport } from "./src/diagnostics-center/index.ts";
    import { deserializeDiagnosticReport, serializeDiagnosticReport } from "./src/diagnostics-center/report-storage.ts";
    import { createMaskPilotApplication } from "./src/automation-api/composition.ts";
    const fingerprint = createFingerprint({ id: "fp", name: "Fixture" });
    const plan = createExecutionPlan({ profileId: "profile", fingerprint, runtimeSettings: { id: "rs", target: "chromium" } });
    const expectedHints = plan.requirements.find(r => r.id === "identity.clientHintsMetadata").expectedValue;
    const snapshot = { profileId: "profile", sessionId: "owned-session", planId: "original-runtime-plan", collectedAt: new Date().toISOString(), world: "isolated-reader", values: {
      userAgent: "actual-browser-agent", language: fingerprint.schema.locale.locale,
      clientHints: Object.fromEntries(Object.entries(expectedHints).reverse())
    }, unavailable: { deviceMemory: "deviceMemory is unavailable in this context" } };
    const observations = observationsFromBrowserSnapshot(plan, snapshot);
    const ua = observations.find(r => r.requirementId === "identity.userAgent");
    assert.equal(ua.actualValue, "actual-browser-agent");
    assert.equal(ua.status, "failed"); assert.equal(ua.comparison, "mismatch");
    assert.match(ua.evidenceSource, /original-runtime-plan/);
    assert.match(ua.evidenceSource, /native isolated-reader/);
    assert.match(observationsFromBrowserSnapshot(plan, { ...snapshot, world: "isolated-reader" }).find(r => r.requirementId === "identity.userAgent").evidenceSource, /native isolated-reader/);
    assert.equal(observations.find(r => r.requirementId === "identity.clientHintsMetadata").comparison, "match");
    for (const world of [undefined, "main"]) {
      const untrusted = observationsFromBrowserSnapshot(plan, { ...snapshot, world, values: {
        userAgent: fingerprint.schema.browser.userAgent, platform: fingerprint.schema.hardware.platform,
        clientHintsPlatform: fingerprint.schema.browser.clientHintsPlatform, clientHints: expectedHints,
        language: fingerprint.schema.locale.locale, languages: fingerprint.schema.locale.languages,
        timezone: fingerprint.schema.locale.timezone, concurrency: fingerprint.schema.hardware.concurrency,
        deviceMemory: fingerprint.schema.hardware.deviceMemory,
        screen: { width: fingerprint.schema.display.width, height: fingerprint.schema.display.height, deviceScaleFactor: fingerprint.schema.display.deviceScaleFactor }
      } });
      for (const row of untrusted) {
        assert.equal(row.status, "unverified", row.requirementId);
        assert.equal(row.actualValue, undefined, row.requirementId);
      }
    }
    assert.match(observations.find(r => r.requirementId === "hardware.deviceMemory").message, /unavailable in this context/);
    assert.ok(observations.filter(r => r.status === "unverified").every(r => r.message));
    assert.ok(observationsFromBrowserSnapshot(plan, { ...snapshot, profileId: "foreign" }).every(r => r.status === "unverified" && r.actualValue === undefined));
    const report = buildDiagnosticReport({ plan, observations });
    assert.equal(report.acceptance.status, "failed");
    assert.equal(report.observedEvidence.find(r => r.requirementId === "identity.userAgent").comparison, "mismatch");
    const restored = deserializeDiagnosticReport(JSON.parse(JSON.stringify(serializeDiagnosticReport(report))));
    assert.deepEqual(JSON.parse(JSON.stringify(restored)), JSON.parse(JSON.stringify(report)));
    assert.equal(restored.createdAt.toISOString(), report.createdAt.toISOString());
    for (const corrupt of [{}, { ...serializeDiagnosticReport(report), createdAt: "invalid" }, { ...serializeDiagnosticReport(report), acceptance: {} }, { ...serializeDiagnosticReport(report), observedEvidence: [null] }]) {
      assert.throws(() => deserializeDiagnosticReport(corrupt), /corrupt|unsupported/);
    }
    assert.throws(() => deserializeDiagnosticReport({ ...serializeDiagnosticReport(report), observedEvidence: [{ ...report.observedEvidence[0], status: "invalid" }] }), /corrupt|unsupported/);
    const root = await mkdtemp(join(tmpdir(), "maskpilot-diagnostic-store-"));
    try {
      const app = createMaskPilotApplication({ persistenceRoot: root, now: () => new Date("2026-11-03T10:00:00.000Z") });
      for (const id of ["one", "two"]) await app.seedProfileResources({ profileId: id, profileName: id, fingerprintId: id + "-fp", proxyId: id + "-proxy", browserStorageId: id + "-bs", runtimeSettingsId: id + "-rs" });
      const first = await app.runDiagnosticsForProfile("one");
      assert.ok(first.rows.filter(r => r.kind === "observed").every(r => r.status === "unverified" && /No running/.test(r.message)));
      await app.runDiagnosticsForProfile("two");
      const second = await app.runDiagnosticsForProfile("one");
      assert.notEqual(first.reportId, second.reportId);
      const reloaded = createMaskPilotApplication({ persistenceRoot: root });
      assert.deepEqual(JSON.parse(JSON.stringify(await reloaded.diagnosticsForProfile("one"))), JSON.parse(JSON.stringify([first, second])));
      assert.equal((await reloaded.diagnosticsForProfile("two")).length, 1);
      const path = join(root, "diagnosticReports.json");
      const original = await readFile(path, "utf8");
      await writeFile(path, "{broken", "utf8");
      await assert.rejects(reloaded.diagnosticsForProfile("one"));
      assert.equal(await readFile(path, "utf8"), "{broken");
      await writeFile(path, original, "utf8");
      assert.equal((await reloaded.diagnosticsForProfile("one")).length, 2);
      const concurrent = await Promise.all([app.runDiagnosticsForProfile("one"), app.runDiagnosticsForProfile("one")]);
      assert.notEqual(concurrent[0].reportId, concurrent[1].reportId);
      assert.equal((await reloaded.diagnosticsForProfile("one")).length, 4);
    } finally { await rm(root, { recursive: true, force: true }); }
  `);
});

test("runtime snapshot rejects foreign endpoints, malformed responses and unavailable pages with bounded socket cleanup", () => {
  run(`
    import assert from "node:assert/strict";
    import { createServer } from "node:http";
    import { createHash } from "node:crypto";
    import { collectChromiumBrowserSnapshot } from "./src/runtime-adapter/browser-snapshot.ts";
    let mode = "foreign";
    const sockets = new Set();
    const server = createServer((request, response) => {
      const port = server.address().port;
      response.setHeader("content-type", "application/json");
      response.end(mode === "oversized" ? "x".repeat(65537) : mode === "invalid-list" ? "{}" : JSON.stringify(mode === "no-page" ? [] : [{ type: "page", url: "about:blank", webSocketDebuggerUrl: mode === "foreign" ? "ws://example.test/devtools/page/1" : "ws://127.0.0.1:" + port + "/devtools/page/1" }]));
    });
    server.on("connection", socket => { sockets.add(socket); socket.on("close", () => sockets.delete(socket)); });
    server.on("upgrade", (request, socket) => {
      const accept = createHash("sha1").update(request.headers["sec-websocket-key"] + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11").digest("base64");
      socket.write("HTTP/1.1 101 Switching Protocols\\r\\nUpgrade: websocket\\r\\nConnection: Upgrade\\r\\nSec-WebSocket-Accept: " + accept + "\\r\\n\\r\\n");
      let command = 0;
      socket.on("data", () => {
        if (mode === "timeout") return;
        command++;
        const result = command === 1 ? {}
          : command === 2 ? (mode === "no-frame" ? {} : { frameTree: { frame: { id: "fixture-root" } } })
          : command === 3 ? { executionContextId: mode === "invalid-world" ? -1 : 7 }
          : mode === "evaluation-error" ? { exceptionDetails: {} } : { result: { value: { values: { userAgent: "fixture-agent" }, unavailable: {} } } };
        const body = Buffer.from(mode === "invalid-response" ? "{broken" : JSON.stringify({ id: command, result }));
        const header = body.length < 126 ? Buffer.from([0x81, body.length]) : Buffer.from([0x81, 126, body.length >> 8, body.length & 255]);
        socket.write(Buffer.concat([header, body]));
      });
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    const session = { id: "session", profileId: "profile", planId: "plan", status: "running", cdpPort: port, cdpEndpoint: "http://127.0.0.1:" + port };
    try {
      for (const [value, reason] of [["foreign", /owned loopback/], ["no-page", /No readable/], ["oversized", /exceeds/], ["invalid-list", /inventory is invalid/], ["invalid-response", /invalid protocol response/], ["timeout", /timed out/], ["no-frame", /readable page context/], ["invalid-world", /read-only query context/], ["evaluation-error", /evaluation failed/]]) {
        mode = value;
        await assert.rejects(collectChromiumBrowserSnapshot(session), reason);
      }
      mode = "valid";
      const snapshot = await collectChromiumBrowserSnapshot(session);
      assert.equal(snapshot.values.userAgent, "fixture-agent"); assert.equal(snapshot.sessionId, "session");
      assert.equal(snapshot.world, "isolated-reader");
      await assert.rejects(collectChromiumBrowserSnapshot({ ...session, status: "stopped" }), /running product browser/);
    } finally {
      for (const socket of sockets) socket.destroy();
      await new Promise(resolve => server.close(resolve));
    }
  `);
});

test("observation bridge rejects wrong session provenance and browser closure during collection", () => {
  run(`
    import assert from "node:assert/strict";
    import { createRuntimeExecutionBridge, createInMemoryRuntimeSessionRepository } from "./src/runtime-adapter/index.ts";
    import { createDefaultCarrierExecutorRegistry } from "./src/browser-carriers/index.ts";
    let mode = "wrong-session", calls = 0;
    const session = { id: "session", profileId: "profile", planId: "plan", status: "running" };
    const adapter = { kind: "chromium", async status() { calls++; return mode === "closed" && calls > 1 ? { ...session, status: "stopped" } : session; },
      async observe() { return { profileId: "profile", sessionId: mode === "wrong-session" ? "foreign" : "session", planId: "plan", collectedAt: new Date().toISOString(), values: {}, unavailable: {} }; } };
    const bridge = createRuntimeExecutionBridge({ adapter, sessions: createInMemoryRuntimeSessionRepository(), carrierRegistry: createDefaultCarrierExecutorRegistry() });
    await assert.rejects(bridge.observe("session"), /owned runtime session/);
    mode = "closed"; calls = 0;
    await assert.rejects(bridge.observe("session"), /stopped during observation/);
  `);
});
