import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { WebSocketServer } from "ws";
import { register } from "tsx/esm/api";
register();
const { connectChromiumEndpoint, ChromiumCommandTimeoutError } = await import("../src/runtime-adapter/chromium-connection.ts");
const { createRuntimeExecutionBridge, createInMemoryRuntimeSessionRepository } = await import("../src/runtime-adapter/index.ts");
const { createCarrierExecutorRegistry } = await import("../src/browser-carriers/index.ts");
const { createBrowserControlExecutionPlan } = await import("../src/browser-bridge/index.ts");
const { createFingerprint } = await import("../src/fingerprint-core/index.ts");

test("command budgets refuse invalid input before dispatch and late replies cannot satisfy another command", async () => {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 }); await once(server, "listening");
  const requests = [], timers = new Set(); let connection;
  server.on("connection", socket => socket.on("message", bytes => {
    const request = JSON.parse(String(bytes)); requests.push(request);
    const reply = () => { if (socket.readyState === 1) socket.send(JSON.stringify({ id: request.id, result: { method: request.method } })); };
    if (request.method === "Runtime.slow") { const timer = setTimeout(() => { timers.delete(timer); reply(); }, 80); timers.add(timer); }
    else reply();
  }));
  try {
    const origin = new URL(`http://127.0.0.1:${server.address().port}`);
    connection = await connectChromiumEndpoint(origin, `${origin.href.replace("http:", "ws:")}devtools/browser/deadline`, "browser");
    for (const timeoutMs of [0, -1, 1.5, 10001, NaN, Infinity, "20", null, undefined]) {
      await assert.rejects(connection.send("Runtime.invalid", {}, { timeoutMs }), TypeError);
    }
    assert.equal(requests.length, 0);
    await assert.rejects(connection.send("Runtime.slow", { privateValue: "private-command-value" }, { timeoutMs: 20 }), error => {
      assert.ok(error instanceof ChromiumCommandTimeoutError);
      assert.equal(error.method, "Runtime.slow");
      assert.equal(JSON.stringify(error).includes("private-command-value"), false);
      assert.equal(error.message.includes("private-command-value"), false);
      return true;
    });
    assert.equal(connection.isClosed(), false);
    assert.deepEqual(await connection.send("Runtime.fast", {}, { timeoutMs: 10000 }), { method: "Runtime.fast" });
    await new Promise(done => setTimeout(done, 100));
    assert.deepEqual(await connection.send("Runtime.afterLate"), { method: "Runtime.afterLate" });
    assert.equal(requests.filter(row => row.method === "Runtime.slow").length, 1);
    assert.equal(new ChromiumCommandTimeoutError("private-value/unsafe").method, undefined);
  } finally {
    connection?.close(); for (const timer of timers) clearTimeout(timer);
    for (const socket of server.clients) socket.terminate(); await new Promise(done => server.close(done));
  }
});

test("unrelated commands retain the four second default deadline", { timeout: 10000 }, async () => {
  const server = new WebSocketServer({ host: "127.0.0.1", port: 0 }); await once(server, "listening");
  let connection; const received = [];
  server.on("connection", socket => socket.on("message", bytes => received.push(JSON.parse(String(bytes)).method)));
  try {
    const origin = new URL(`http://127.0.0.1:${server.address().port}`);
    connection = await connectChromiumEndpoint(origin, `${origin.href.replace("http:", "ws:")}devtools/browser/default`, "browser");
    const started = performance.now();
    await assert.rejects(connection.send("Runtime.hold"), error => error instanceof ChromiumCommandTimeoutError && error.method === "Runtime.hold");
    assert.ok(performance.now() - started >= 3500);
    assert.deepEqual(received, ["Runtime.hold"]);
  } finally { connection?.close(); for (const socket of server.clients) socket.terminate(); await new Promise(done => server.close(done)); }
});

test("a command deadline becomes an unconfirmed action timeout without losing session ownership or private inputs", async () => {
  const live = { id: "deadline-session", profileId: "deadline-profile", planId: "deadline-launch", status: "running", schemaVersion: 1,
    adapterKind: "chromium", targetBrowser: "chromium", startedAt: new Date(), updatedAt: new Date() };
  const configuration = { profileId: live.profileId, fingerprint: createFingerprint({ id: "deadline-fp", name: "Deadline fixture" }),
    runtimeSettings: { id: "deadline-settings", target: "chromium", headless: true } };
  const url = "https://example.invalid/private-navigation";
  const plan = createBrowserControlExecutionPlan({ configuration, intent: { profileId: live.profileId, requestedAt: new Date(), action: { action: "navigate", url } },
    actionId: "deadline-action", sessionId: live.id, launchPlanId: live.planId });
  const events = []; let calls = 0;
  const adapter = { kind: "chromium", launch: async () => live, shutdown: async () => live, status: async () => live, attachCdp: async () => ({}),
    control: async () => { calls++; throw new ChromiumCommandTimeoutError("Page.navigate"); } };
  const bridge = createRuntimeExecutionBridge({ adapter, sessions: createInMemoryRuntimeSessionRepository(),
    carrierRegistry: createCarrierExecutorRegistry([]), events: { record: async event => events.push(event) } });
  const result = await bridge.control({ plan });
  assert.equal(result.code, "MP_BROWSER_ACTION_TIMEOUT"); assert.equal(result.status, "failed");
  assert.match(result.message, /may have taken effect/u); assert.equal(result.profileId, live.profileId);
  assert.equal((await adapter.status(live.id)).status, "running"); assert.equal(calls, 1);
  assert.equal(JSON.stringify(events).includes(url), false);
});
