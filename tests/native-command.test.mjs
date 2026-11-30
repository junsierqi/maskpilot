import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import test from "node:test";
import { runBoundedNativeCommand, runNativeObservationCommand } from "./helpers/native-command.mjs";

test("native observation commands leave active loopback clients and child evidence responsive", async () => {
  let nativeResponse, clientObserved = false, nativeObserved = false;
  const server = createServer((request, response) => {
    request.resume();
    if (request.url === "/native") { nativeResponse = response; nativeObserved = true; }
    else if (request.url === "/client") { clientObserved = true; response.end("client remained responsive"); }
    else { response.writeHead(404).end(); }
    if (clientObserved && nativeResponse) nativeResponse.end("fresh native evidence \u5382\u5546 \u{1f680}");
  });
  await new Promise(done => server.listen(0, "127.0.0.1", done));
  const origin = `http://127.0.0.1:${server.address().port}`;
  let command;
  try {
    command = runNativeObservationCommand(process.execPath, ["--input-type=module", "-e", `
      const response = await fetch(process.env.MASKPILOT_COMMAND_FIXTURE + '/native');
      if (!response.ok) throw new Error('Native evidence control is unavailable');
      process.stdout.write(await response.text());
    `], { timeout: 5000, env: { ...process.env, MASKPILOT_COMMAND_FIXTURE: origin } });
    const response = await fetch(origin + "/client", { signal: AbortSignal.timeout(5000) });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "client remained responsive");
    assert.equal(await command, "fresh native evidence \u5382\u5546 \u{1f680}");
    assert.equal(nativeObserved, true);
  } finally {
    nativeResponse?.end();
    await command?.catch(() => {});
    server.closeAllConnections();
    await new Promise(done => server.close(done));
  }
});

test("native observation commands retain bounded failures and original output without retry", async () => {
  const streams = await runBoundedNativeCommand(process.execPath, ["-e", "process.stdout.write('stdout control');process.stderr.write('stderr control')"], { timeout: 5000 });
  assert.deepEqual(streams, { stdout: "stdout control", stderr: "stderr control" });
  await assert.rejects(runNativeObservationCommand(process.execPath, ["-e", "process.stdout.write('original output');process.stderr.write('original error');process.exit(7)"], { timeout: 5000 }), error => {
    assert.equal(error.code, 7);
    assert.equal(error.stdout, "original output");
    assert.equal(error.stderr, "original error");
    return true;
  });
  await assert.rejects(runNativeObservationCommand(process.execPath + "-missing", [], { timeout: 5000 }), { code: "ENOENT" });
  await assert.rejects(runNativeObservationCommand(process.execPath, ["-e", "setInterval(()=>{},1000)"], { timeout: 100 }), error => error.killed === true);
  await assert.rejects(runNativeObservationCommand(process.execPath, ["-e", "process.stdout.write('x'.repeat(2048))"], { timeout: 5000, maxBuffer: 64 }), { code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" });
  for (const timeout of [undefined, 0, -1, Infinity, 1.5]) {
    await assert.rejects(runNativeObservationCommand(process.execPath, [], { timeout }), /bounded timeout/);
  }
});
