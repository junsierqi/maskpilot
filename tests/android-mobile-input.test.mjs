import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { WebSocketServer } from "ws";
import { register } from "tsx/esm/api";
register();
const { executeChromiumBrowserControl } = await import("../src/runtime-adapter/browser-control.ts");
const { createBrowserControlExecutionPlan } = await import("../src/browser-bridge/index.ts");
const { createFingerprint } = await import("../src/fingerprint-core/index.ts");

// Protocol fixtures exercise production error handling, not native browser behavior.
async function fixture(options, run) {
  const calls = [], root = await mkdtemp(join(tmpdir(), "maskpilot-mobile-input-fixture-"));
  const server = createServer((_request, response) => {
    response.setHeader("content-type", "application/json");
    response.end(JSON.stringify([{ id: "fixture-page", type: "page", url: "http://controlled.invalid/", webSocketDebuggerUrl: `ws://127.0.0.1:${server.address().port}/devtools/page/fixture` }]));
  });
  const sockets = new WebSocketServer({ server });
  sockets.on("connection", socket => socket.on("message", bytes => {
    const command = JSON.parse(String(bytes)); calls.push(command);
    const { method, params = {} } = command;
    let result = {};
    if (method === "Page.getFrameTree") result = { frameTree: { frame: { id: "fixture-root" } } };
    else if (method === "Page.createIsolatedWorld") result = { executionContextId: 7 };
    else if (method === "Runtime.evaluate") {
      assert.equal(params.contextId, 7);
      assert.equal(params.allowUnsafeEvalBlockedByCSP, false);
      assert.doesNotMatch(params.expression, /dispatchEvent|\.click\(|\.focus\(|defineProperty/u);
      const value = params.expression.includes("requestAnimationFrame") ? options.ready !== false
        : params.expression.startsWith("document.activeElement") ? options.focus !== false : { x: 42, y: 64 };
      result = { result: { value } };
    }
    const failed = method === "Input.dispatchTouchEvent" && (params.type === options.failTouch || (params.type === "touchCancel" && options.failCancel));
    socket.send(JSON.stringify({ id: command.id, ...(failed ? { error: { code: params.type === "touchCancel" ? -32002 : -32001, message: "Controlled input rejection" } } : { result }) }));
  }));
  try {
    server.listen(0, "127.0.0.1"); await once(server, "listening");
    const port = server.address().port;
    const session = { id: "fixture-session", profileId: "fixture-profile", planId: "fixture-launch", status: "running", cdpEndpoint: `http://127.0.0.1:${port}`, cdpPort: port, downloadDirectory: root };
    const configuration = { profileId: session.profileId, fingerprint: createFingerprint({ id: "fixture-fp", name: "Input fixture" }), runtimeSettings: { id: "fixture-rs", target: "chromium", headless: true } };
    const action = options.action ?? { action: "click", selector: "#target" };
    const plan = createBrowserControlExecutionPlan({ configuration, intent: { profileId: session.profileId, requestedAt: new Date(), action }, actionId: "fixture-action", sessionId: session.id, launchPlanId: session.planId });
    const browser = { send: async (method, params) => { calls.push({ method, params }); return {}; } };
    await run(() => executeChromiumBrowserControl(session, plan, browser, { mobileInput: options.mobile !== false }), calls);
  } finally {
    for (const socket of sockets.clients) socket.terminate();
    await new Promise(done => sockets.close(done));
    server.closeAllConnections(); await new Promise(done => server.close(done));
    assert.equal(dirname(resolve(root)), resolve(tmpdir()));
    assert.ok(basename(root).startsWith("maskpilot-mobile-input-fixture-"));
    await rm(root, { recursive: true });
  }
}
const inputs = calls => calls.filter(row => row.method.startsWith("Input.")).map(row => [row.method, row.params.type]);

test("mobile input fixture refuses an unready page before dispatch", async () => {
  await fixture({ ready: false }, async (execute, calls) => {
    await assert.rejects(execute(), error => error.code === "MP_BROWSER_TARGET_UNAVAILABLE");
    assert.ok(calls.some(row => row.method === "Page.bringToFront"));
    assert.deepEqual(inputs(calls), []);
  });
});

test("mobile input fixture cancels rejected start/end and retains the original failure even if cancellation rejects", async () => {
  for (const failTouch of ["touchStart", "touchEnd"]) for (const failCancel of [false, true]) {
    await fixture({ failTouch, failCancel }, async (execute, calls) => {
      await assert.rejects(execute(), error => error.protocolCode === -32001);
      assert.deepEqual(inputs(calls), ["touchStart", ...(failTouch === "touchEnd" ? ["touchEnd"] : []), "touchCancel"].map(type => ["Input.dispatchTouchEvent", type]));
    });
  }
});

test("mobile input fixture requires native focus before any keyboard or text command", async () => {
  await fixture({ focus: false, action: { action: "type", selector: "#target", text: "must remain absent" } }, async (execute, calls) => {
    await assert.rejects(execute(), error => error.code === "MP_BROWSER_TARGET_UNAVAILABLE");
    assert.deepEqual(inputs(calls), [["Input.dispatchTouchEvent", "touchStart"], ["Input.dispatchTouchEvent", "touchEnd"]]);
  });
});

test("input fixture preserves mobile touch and desktop mouse as separate native routes", async () => {
  for (const mobile of [true, false]) await fixture({ mobile }, async (execute, calls) => {
    assert.deepEqual(await execute(), { input: { selector: "#target" } });
    assert.deepEqual(inputs(calls), mobile ? [["Input.dispatchTouchEvent", "touchStart"], ["Input.dispatchTouchEvent", "touchEnd"]]
      : ["mouseMoved", "mousePressed", "mouseReleased"].map(type => ["Input.dispatchMouseEvent", type]));
    assert.equal(calls.some(row => row.method === "Page.bringToFront"), mobile);
  });
});
