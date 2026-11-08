import { spawn } from "node:child_process";

export async function startLocalApi(appData, { ipc = false, drainTimeoutMs } = {}) {
  const child = spawn(process.execPath, ["--import", "tsx", "scripts/local-api/start-local-api.ts"], {
    env: { ...process.env, MASKPILOT_APP_DATA: appData, MASKPILOT_LOCAL_API_PORT: "0", ...(drainTimeoutMs === undefined ? {} : { MASKPILOT_LOCAL_API_DRAIN_TIMEOUT_MS: String(drainTimeoutMs) }) },
    stdio: ipc ? ["ignore", "pipe", "pipe", "ipc"] : ["ignore", "pipe", "pipe"],
    windowsHide: true
  });
  const exited = new Promise((complete) => child.once("exit", complete));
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
      async request(path, { token = connection.token, method = "GET", body, headers = {} } = {}) {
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
            signal: AbortSignal.timeout(10000)
          });
          return { status: response.status, headers: response.headers, body: await response.json() };
        } catch (error) {
          process.stderr.write(JSON.stringify({ validationType: "unverified", event: "local-api-request-transport-failure", method, path,
            elapsedMs: Date.now() - started, servicePid: child.pid, serviceExitCode: child.exitCode, serviceSignal: child.signalCode,
            errorName: error instanceof Error ? error.name : "unknown" }) + "\n");
          throw error;
        }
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
