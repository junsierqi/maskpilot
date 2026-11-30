import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { privateDebuggerHeaders, registerPrivateDebuggerFixture, bindPrivateDebuggerFixture } from "./helpers/private-debugger-client.mjs";
import { register } from "tsx/esm/api";
register();

test("independent fixture binding authenticates the production reader and releases authorization", async () => {
  const { readChromiumInventory } = await import("../src/runtime-adapter/chromium-connection.ts");
  const root = await mkdtemp(join(tmpdir(), "maskpilot-debugger-binding-"));
  const capability = "/devtools/browser/fixture-binding";
  const server = createServer((request, response) => {
    response.writeHead(request.headers["x-maskpilot-debug-capability"] === capability ? 200 : 403);
    response.end(JSON.stringify({ Browser: "fixture" }));
  });
  let release;
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    const origin = new URL(`http://127.0.0.1:${server.address().port}`);
    await writeFile(join(root, "DevToolsActivePort"), `${origin.port}\n${capability}`);
    registerPrivateDebuggerFixture(root);
    await assert.rejects(readChromiumInventory(origin, "/json/version"));
    release = await bindPrivateDebuggerFixture(origin);
    assert.deepEqual(await readChromiumInventory(origin, "/json/version"), { Browser: "fixture" });
    release();
    await assert.rejects(readChromiumInventory(origin, "/json/version"));
  } finally { release?.(); server.closeAllConnections(); await new Promise(done => server.close(done)); await rm(root, { recursive: true, force: true }); }
});

test("fixture credentials reach a shallow later Profile before scanning hundreds of earlier cache directories", async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-debugger-client-"));
  const capability = "/devtools/browser/fixture-capability";
  let requests = 0;
  const server = createServer((request, response) => {
    requests++; assert.equal(request.url, "/json/version");
    assert.equal(request.headers["x-maskpilot-debug-capability"], capability);
    response.end("{}");
  });
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    const port = server.address().port;
    const first = join(root, "profiles", "a-earlier"), current = join(root, "profiles", "z-current");
    await mkdir(first, { recursive: true }); await mkdir(current);
    await Promise.all(Array.from({ length: 550 }, (_, index) => mkdir(join(first, `cache-${index}`))));
    await writeFile(join(current, "DevToolsActivePort"), `${port}\n${capability}`);
    registerPrivateDebuggerFixture(root);
    assert.deepEqual(await privateDebuggerHeaders(`http://127.0.0.1:${port}`), { "x-maskpilot-debug-capability": capability });
    assert.equal(requests, 1);
  } finally { server.closeAllConnections(); await new Promise(done => server.close(done)); await rm(root, { recursive: true, force: true }); }
});
