import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import test from "node:test";

test("Desktop transport bounds headers and response bodies without claiming remote rollback", { timeout: 15000 }, async () => {
  let committed = 0;
  const server = createServer((request, response) => {
    assert.equal(request.headers["x-maskpilot-token"], "transport-test-token");
    if (request.url === "/headers") return;
    if (request.url === "/commit") committed++;
    if (["/body", "/commit", "/error-body", "/rejected-body"].includes(request.url)) {
      response.writeHead(request.url === "/error-body" ? 503 : request.url === "/rejected-body" ? 400 : 200, { "content-type": "application/json" });
      response.write("{"); return;
    }
    if (request.url === "/empty") { response.writeHead(204); response.end(); return; }
    const status = request.url === "/rejected" ? 400 : ["/error", "/uncertain"].includes(request.url) ? 503 : 200;
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(status >= 400 ? { error: { message: "Unavailable", code: "MP_AUTOMATION_UNAVAILABLE", details: { outcome: request.url === "/uncertain" ? "uncertain" : "not-started" } } } : { items: [] }));
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const timers = new Set();
  const scope = { window: { maskPilotDesktop: { getConnection: () => ({ url: `http://127.0.0.1:${server.address().port}`, token: "transport-test-token" }) } },
    fetch, AbortController, setTimeout: (operation, ms) => { const timer = setTimeout(operation, ms); timers.add(timer); return timer; },
    clearTimeout: timer => { timers.delete(timer); clearTimeout(timer); } };
  vm.runInNewContext(await readFile("src/desktop-ui/artifact/api-client.js", "utf8"), scope);
  const create = options => scope.window.MaskPilotDesktopClient.createClient({ api: { requestIdHeader: "x-request", tokenHeader: "x-maskpilot-token" } }, options);
  try {
    for (const timeout of [0, NaN, Infinity, 1.5, 2147483648]) assert.throws(() => create({ requestTimeoutMs: timeout }));
    const client = create({ requestTimeoutMs: 500 });
    assert.equal(JSON.stringify(await client.requestJson("/normal")), '{"items":[]}');
    assert.equal(JSON.stringify(await client.requestJson("/empty")), "{}");
    await assert.rejects(client.requestJson("/error"), error => error.status === 503 && error.details.outcome === "not-started");
    assert.equal(client.isRequestUncertain(new SyntaxError("local invalid JSON")), false);
    await assert.rejects(client.requestJson("/rejected", { method: "POST" }), error => error.status === 400 && !client.isRequestUncertain(error));
    await assert.rejects(client.requestJson("/error", { method: "POST" }), error => error.status === 503 && !client.isRequestUncertain(error));
    await assert.rejects(client.requestJson("/uncertain", { method: "POST" }), error => error.status === 503 && client.isRequestUncertain(error));
    for (const path of ["/headers", "/body", "/error-body", "/commit"]) {
      await assert.rejects(client.requestJson(path, { method: "POST" }), error => error.name === "TimeoutError" && error.status === undefined && client.isRequestUncertain(error));
      assert.equal(timers.size, 0, "A settled deadline cannot retain its timer");
    }
    assert.equal(committed, 1, "Aborting local response collection does not roll back a remote write");
    await assert.rejects(client.requestJson("/rejected-body", { method: "POST" }), error => error.name === "TimeoutError" && !client.isRequestUncertain(error));
    const caller = new AbortController(), reason = Object.freeze(new Error("caller-cancelled"));
    const pending = client.requestJson("/body", { signal: caller.signal });
    caller.abort(reason); await assert.rejects(pending, error => error === reason);
    await assert.rejects(client.requestJson("/normal", { signal: caller.signal }), error => error === reason);
    const guardedReason = Object.freeze(Object.defineProperty({}, "details", { get() { throw new Error("Cancellation reason metadata must not be inspected"); } }));
    const guarded = new AbortController(); guarded.abort(guardedReason);
    await assert.rejects(client.requestJson("/normal", { signal: guarded.signal }), error => error === guardedReason);
    assert.equal(client.isRequestUncertain(guardedReason), false, "Pre-dispatch cancellation does not create an uncertain remote write");
    assert.equal(timers.size, 0);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "shared Desktop request helper -> direct local HTTP", nativeDesktopProven: false,
      partialSuccessAndErrorBodiesBounded: true, remoteCommitNotRolledBack: true, callerCancellationPreserved: true, timersReleased: true }));
  } finally {
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  }
});
