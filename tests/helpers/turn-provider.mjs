import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { networkInterfaces } from "node:os";

/** Launch the separately built, pinned local provider; this helper implements no TURN protocol. */
export async function startTurnProvider(executable) {
  const relayIp = Object.values(networkInterfaces()).flat().find(item =>
    item.family === "IPv4" && !item.internal && !item.address.startsWith("169.254.")
  )?.address;
  assert.ok(relayIp, "Controlled TURN requires an available local non-loopback IPv4 address.");
  const password = randomBytes(24).toString("hex");
  const child = spawn(executable, ["-relay-ip", relayIp], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...process.env, MASKPILOT_TEST_TURN_PASSWORD: password }
  });
  let exited = false, stderr = "";
  const exit = new Promise(complete => child.once("exit", () => { exited = true; complete(); }));
  child.stderr.on("data", chunk => { stderr = (stderr + chunk).slice(-2000); });
  async function stop() {
    if (exited || child.pid === undefined) return;
    child.stdin.end();
    const timeout = setTimeout(() => child.kill(), 5000);
    try { await exit; } finally { clearTimeout(timeout); }
  }
  try {
    const ready = await new Promise((complete, reject) => {
      let output = "";
      const timeout = setTimeout(() => reject(new Error("Controlled TURN startup timed out.")), 10000);
      const fail = error => { clearTimeout(timeout); reject(error); };
      child.once("error", fail);
      child.once("exit", code => fail(new Error(`Controlled TURN exited (${code}): ${stderr}`)));
      child.stdout.on("data", chunk => {
        output += chunk;
        if (output.length > 10000) return fail(new Error("Controlled TURN readiness exceeded its bound."));
        const newline = output.indexOf("\n");
        if (newline < 0) return;
        try {
          const value = JSON.parse(output.slice(0, newline));
          assert.ok(Number.isInteger(value.port) && value.port > 0 && value.port <= 65535);
          assert.equal(value.transport, "tcp");
          assert.equal(value.relayIp, relayIp);
          clearTimeout(timeout);
          complete(value);
        } catch (error) { fail(error); }
      });
    });
    return {
      iceServers: [{ urls: `turn:127.0.0.1:${ready.port}?transport=tcp`, username: "maskpilot", credential: password }],
      stop
    };
  } catch (error) {
    await stop();
    throw error;
  }
}
