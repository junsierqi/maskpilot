import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { MockAgent, getGlobalDispatcher, setGlobalDispatcher } from "undici";
import { WebSocketServer } from "ws";
import { register } from "tsx/esm/api";
register();
const { bindChromiumDebuggerCapability, readChromiumInventory, connectChromiumEndpoint } =
  await import("../src/runtime-adapter/chromium-connection.ts");

test("private runtime transport authenticates HTTP and page control directly, replaces bindings and removes only its own binding", async () => {
  let expected = "/devtools/browser/first", observed = [];
  const server = createServer((request, response) => {
    observed.push(request.headers["x-maskpilot-debug-capability"]);
    if (request.headers["x-maskpilot-debug-capability"] !== expected) { response.writeHead(403); response.end("Forbidden"); return; }
    response.end(JSON.stringify({ ready: true }));
  });
  const sockets = new WebSocketServer({ noServer: true });
  server.on("upgrade", (request, socket, head) => {
    observed.push(request.headers["x-maskpilot-debug-capability"]);
    if (request.headers["x-maskpilot-debug-capability"] !== expected) { socket.end("HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\n\r\n"); return; }
    sockets.handleUpgrade(request, socket, head, client => {
      client.on("message", bytes => { const message = JSON.parse(String(bytes)); client.send(JSON.stringify({ id: message.id, result: { accepted: true } })); });
    });
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = new URL(`http://127.0.0.1:${server.address().port}`);
  const endpoint = path => `ws://${origin.host}${path}`;
  const previousDispatcher = getGlobalDispatcher(), blocked = new MockAgent(); blocked.disableNetConnect();
  let firstRelease, nextRelease, connection;
  try {
    setGlobalDispatcher(blocked);
    await assert.rejects(readChromiumInventory(origin, "/json/version"), /inventory is unavailable/);
    firstRelease = bindChromiumDebuggerCapability(origin, endpoint(expected));
    assert.deepEqual(await readChromiumInventory(origin, "/json/version"), { ready: true });
    connection = await connectChromiumEndpoint(origin, endpoint("/devtools/page/controlled"), "page");
    assert.deepEqual(await connection.send("Runtime.enable"), { accepted: true });
    connection.close(); connection = undefined;
    expected = "/devtools/browser/second";
    nextRelease = bindChromiumDebuggerCapability(origin, endpoint(expected));
    firstRelease();
    assert.deepEqual(await readChromiumInventory(origin, "/json/list"), { ready: true });
    nextRelease();
    await assert.rejects(readChromiumInventory(origin, "/json/version"), /inventory is unavailable/);
    assert.deepEqual(observed, [undefined, "/devtools/browser/first", "/devtools/browser/first", "/devtools/browser/second", undefined]);
    assert.throws(() => bindChromiumDebuggerCapability(origin, "ws://127.0.0.1:1/devtools/browser/foreign"), /does not match/);
    assert.throws(() => bindChromiumDebuggerCapability(origin, endpoint("/devtools/browser/query?credential=foreign")), /does not match/);
    assert.throws(() => bindChromiumDebuggerCapability(new URL("http://example.invalid:1234"), "ws://example.invalid:1234/devtools/browser/foreign"), /loopback origin/);
  } finally {
    connection?.close(); firstRelease?.(); nextRelease?.(); setGlobalDispatcher(previousDispatcher);
    await blocked.close(); for (const client of sockets.clients) client.terminate();
    await new Promise(resolve => sockets.close(resolve)); server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  }
});

test("private inventory rejects redirects, oversized responses, incomplete bodies and slow streams without disclosing credentials", async () => {
  let mode = "redirect";
  const server = createServer((request, response) => {
    if (mode === "redirect") { response.writeHead(302, { location: "http://127.0.0.1:1/secret" }); response.end(); }
    else if (mode === "oversize") response.end("x".repeat(65537));
    else if (mode === "boundary") response.end(JSON.stringify("x".repeat(65534)));
    else if (mode === "incomplete") { response.writeHead(200, { "content-length": "1000" }); response.write("{"); setTimeout(() => response.destroy(), 5); }
    else { response.write("{"); }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = new URL(`http://127.0.0.1:${server.address().port}`);
  const release = bindChromiumDebuggerCapability(origin, `ws://${origin.host}/devtools/browser/private-fixture`);
  try {
    for (mode of ["redirect", "oversize", "incomplete", "slow"]) {
      const started = Date.now();
      await assert.rejects(readChromiumInventory(origin, "/json/version", 100), error => {
        assert.doesNotMatch(error.message, /private-fixture|127\.0\.0\.1|secret/);
        if (mode === "oversize") assert.match(error.message, /exceeds the observation limit/);
        else assert.match(error.message, /inventory is unavailable/);
        return /inventory/.test(error.message);
      });
      assert.ok(Date.now() - started < 2000);
    }
    mode = "boundary";
    assert.equal(await readChromiumInventory(origin, "/json/version"), "x".repeat(65534));
  } finally { release(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
});
