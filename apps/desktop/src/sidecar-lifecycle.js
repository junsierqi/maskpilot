/** Correlated private shutdown; success requires both the service receipt and its normal exit. */
export function createSidecarShutdown({ timeoutMs = 60000, onState = () => {} } = {}) {
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2147483647) throw new Error("Desktop shutdown timeout must be a positive supported millisecond value.");
  let pending, closed = false, sequence = 0;
  const failure = (code, message) => Object.assign(new Error(message), { code });
  return child => {
    if (closed) return Promise.resolve();
    if (pending) return pending;
    const id = `shutdown-${++sequence}`;
    onState("pending");
    pending = new Promise((resolve, reject) => {
      if (!child?.connected || typeof child.send !== "function" || child.exitCode !== null || child.signalCode !== null) {
        reject(failure("control-unavailable", "Local service shutdown is unavailable.")); return;
      }
      let receipt = false, exited = false, settled = false;
      const timer = setTimeout(() => finish(failure("confirmation-deadline", "Local service shutdown could not be confirmed within its deadline.")), timeoutMs);
      const cleanup = () => { clearTimeout(timer); child.off("message", message); child.off("exit", exit); child.off("error", error); };
      function finish(failure) { if (settled) return; settled = true; cleanup(); failure ? reject(failure) : resolve(); }
      function complete() { if (receipt && exited) { closed = true; finish(); } }
      function message(value) {
        if (value?.type !== "maskpilot.shutdown.result" || value.id !== id) return;
        if (value.status === "failed") { finish(failure("service-failed", "Local service did not complete application shutdown.")); return; }
        if (value.status === "closed") { receipt = true; complete(); }
      }
      function exit(code, signal) {
        if (code !== 0 || signal) { finish(failure("abnormal-service-exit", "Local service exited without a confirmed graceful shutdown.")); return; }
        exited = true; complete();
      }
      function error() { finish(failure("control-error", "Local service shutdown control is unavailable.")); }
      child.on("message", message); child.on("exit", exit); child.on("error", error);
      try { child.send({ type: "maskpilot.shutdown", id }, failure => { if (failure) error(); }); }
      catch { error(); }
    }).catch(error => { onState("failed"); throw error; }).finally(() => { pending = undefined; });
    return pending;
  };
}
