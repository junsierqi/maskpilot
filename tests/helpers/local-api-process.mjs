import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createSidecarShutdown } from "../../apps/desktop/src/sidecar-lifecycle.js";
import { registerPrivateDebuggerFixture } from "./private-debugger-client.mjs";

export async function startLocalApi(appData, { ipc = false, drainTimeoutMs } = {}) {
  registerPrivateDebuggerFixture(appData);
  const child = spawn(process.execPath, ["--import", "tsx", "scripts/local-api/start-local-api.ts"], {
    env: { ...process.env, MASKPILOT_APP_DATA: appData, MASKPILOT_LOCAL_API_PORT: "0", ...(drainTimeoutMs === undefined ? {} : { MASKPILOT_LOCAL_API_DRAIN_TIMEOUT_MS: String(drainTimeoutMs) }) },
    stdio: ipc ? ["ignore", "pipe", "pipe", "ipc"] : ["ignore", "pipe", "pipe"],
    windowsHide: true
  });
  const exited = new Promise((complete) => child.once("exit", complete));
  const attemptedNativeProfiles = new Set();
  const requestShutdown = createSidecarShutdown();
  let stderr = "";
  child.stderr.on("data", (chunk) => { stderr += chunk; });

  try {
    const connection = await new Promise((complete, reject) => {
      let output = "";
      const timeout = setTimeout(() => reject(new Error("Local API startup timed out.")), 20000);
      child.once("error", (error) => { clearTimeout(timeout); reject(error); });
      child.once("exit", (code) => {
        clearTimeout(timeout);
        reject(new Error(`Local API exited before readiness (${code}): ${stderr}`));
      });
      child.stdout.on("data", (chunk) => {
        output += chunk;
        const ready = output.match(/MASKPILOT_LOCAL_API (.+)\r?\n/u);
        if (!ready) return;
        clearTimeout(timeout);
        complete(JSON.parse(ready[1]));
      });
    });
    return {
      child,
      connection,
      // Attempt candidates only; this is not evidence of runtime ownership or success.
      get attemptedNativeProfileIds() { return [...attemptedNativeProfiles]; },
      async request(path, { token = connection.token, method = "GET", body, headers = {}, timeoutMs } = {}) {
        // Match the existing Desktop caller budget for multi-stage native lifecycle work.
        const lifecycle = typeof path === "string" && typeof method === "string" && method.toUpperCase() === "POST"
          ? /^\/v1\/profiles\/([^/]+)\/(?:launch|stop)$/u.exec(path) : null;
        const requestTimeoutMs = timeoutMs === undefined ? (lifecycle ? 60000 : 10000) : timeoutMs;
        if (!Number.isInteger(requestTimeoutMs) || requestTimeoutMs < 1 || requestTimeoutMs > 2147483647) {
          throw new TypeError("Request timeout must be a positive supported millisecond value.");
        }
        if (lifecycle) {
          try { attemptedNativeProfiles.add(decodeURIComponent(lifecycle[1])); }
          catch { /* Invalid route encoding remains an actual server rejection. */ }
        }
        const started = Date.now();
        try {
          const response = await fetch(`${connection.url}${path}`, {
            method,
            headers: {
              "content-type": "application/json",
              ...(token === undefined || token === null ? {} : { "x-maskpilot-token": token }),
              ...headers
            },
            ...(body === undefined ? {} : { body: JSON.stringify(body) }),
            signal: AbortSignal.timeout(requestTimeoutMs)
          });
          return { status: response.status, headers: response.headers, body: await response.json() };
        } catch (error) {
          process.stderr.write(JSON.stringify({ validationType: "unverified", event: "local-api-request-transport-failure", method, path,
            elapsedMs: Date.now() - started, requestTimeoutMs, servicePid: child.pid, serviceExitCode: child.exitCode, serviceSignal: child.signalCode,
            errorName: error instanceof Error ? error.name : "unknown" }) + "\n");
          throw error;
        }
      },
      async shutdown() {
        if (child.exitCode !== null || child.signalCode !== null) return;
        await requestShutdown(child);
      },
      async stop() {
        if (child.exitCode === null && child.signalCode === null) child.kill();
        await exited;
      }
    };
  } catch (error) {
    child.kill();
    await exited;
    throw error;
  }
}


/** Runtime Settings exposes a collection GET; item paths are mutation endpoints. */
export async function readRuntimeSettings(request, id) {
  const response = await request("/v1/runtime-settings");
  assert.equal(response.status, 200, "Runtime Settings collection must be readable.");
  assert.ok(Array.isArray(response.body.runtimeSettings), "Runtime Settings collection must contain projections.");
  const record = response.body.runtimeSettings.find(row => row.id === id);
  assert.ok(record, "Requested Runtime Settings projection must exist.");
  return record;
}
