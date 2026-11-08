const MARKER = "MASKPILOT_LOCAL_API ";

/** Observe readiness only; the Desktop owner decides how to clean up failed startup. */
export function waitForLocalApiConnection(child, { timeoutMs = 15000, maxOutputBytes = 65536 } = {}) {
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 60000
    || !Number.isInteger(maxOutputBytes) || maxOutputBytes < 1 || maxOutputBytes > 1048576) {
    return Promise.reject(new Error("Invalid Local API startup observation limits."));
  }
  return new Promise((resolve, reject) => {
    let pending = Buffer.alloc(0);
    let observedBytes = 0;
    const finish = (error, value) => {
      clearTimeout(timer);
      child.removeListener("error", failed);
      child.removeListener("exit", exited);
      child.stdout?.removeListener("data", received);
      child.stdout?.removeListener("end", ended);
      child.stdout?.removeListener("error", failed);
      if (error) reject(error); else resolve(value);
    };
    const failed = () => finish(new Error("Local API sidecar could not start."));
    const exited = () => finish(new Error("Local API sidecar exited before it was ready."));
    const ended = () => finish(new Error("Local API sidecar output ended before it was ready."));
    const received = chunk => {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      observedBytes += bytes.length;
      if (observedBytes > maxOutputBytes) {
        finish(new Error("Local API startup output exceeded its limit.")); return;
      }
      pending = Buffer.concat([pending, bytes]);
      let newline;
      while ((newline = pending.indexOf(10)) !== -1) {
        const line = pending.subarray(0, newline).toString("utf8").replace(/\r$/u, "");
        pending = pending.subarray(newline + 1);
        if (!line.startsWith(MARKER)) continue;
        try {
          const value = JSON.parse(line.slice(MARKER.length));
          const url = new URL(value.url);
          if (url.protocol !== "http:" || !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
            || url.username || url.password || url.pathname !== "/" || url.search || url.hash
            || typeof value.token !== "string" || !value.token.trim()) throw new Error("Invalid connection.");
          finish(undefined, { url: value.url, token: value.token });
        } catch {
          finish(new Error("Local API sidecar returned invalid readiness data."));
        }
        return;
      }
    };
    const timer = setTimeout(() => finish(new Error("Local API sidecar readiness timed out.")), timeoutMs);
    child.once("error", failed);
    child.once("exit", exited);
    child.stdout?.on("data", received);
    child.stdout?.once("end", ended);
    child.stdout?.once("error", failed);
    if (!child.stdout) failed();
    else if (child.exitCode !== null || child.signalCode != null) exited();
  });
}
