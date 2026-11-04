export async function connectChromiumPage(port) {
  const deadline = Date.now() + 15000;
  let endpoint;
  while (!endpoint && Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(1000) });
      const targets = await response.json();
      endpoint = targets.find((target) => target.type === "page")?.webSocketDebuggerUrl;
    } catch {
      // Chromium may still be opening its debugging listener.
    }
    if (!endpoint) await new Promise((complete) => setTimeout(complete, 100));
  }
  if (!endpoint) throw new Error("Product Chromium did not expose its launched page within 15 seconds.");
  return connectChromiumWebSocket(endpoint);
}

export async function connectChromiumWebSocket(endpoint) {
  const socket = new WebSocket(endpoint);
  await new Promise((complete, reject) => {
    const timeout = setTimeout(() => { socket.close(); reject(new Error("Chromium CDP connection timed out.")); }, 5000);
    socket.addEventListener("open", () => { clearTimeout(timeout); complete(); }, { once: true });
    socket.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("Product Chromium CDP connection failed.")); }, { once: true });
    socket.addEventListener("close", () => { clearTimeout(timeout); reject(new Error("Chromium CDP closed before opening.")); }, { once: true });
  });
  let nextId = 0;
  const pending = new Map();
  const listeners = new Map();
  socket.addEventListener("message", (event) => {
    const response = JSON.parse(String(event.data));
    if (response.method) {
      for (const listener of listeners.get(response.method) ?? []) listener(response.params);
      return;
    }
    const request = pending.get(response.id);
    if (!request) return;
    pending.delete(response.id);
    clearTimeout(request.timeout);
    if (response.error) request.reject(new Error(JSON.stringify(response.error)));
    else request.complete(response.result);
  });
  socket.addEventListener("close", () => {
    for (const request of pending.values()) {
      clearTimeout(request.timeout);
      request.reject(new Error("Product Chromium closed the diagnostic connection."));
    }
    pending.clear();
  });
  const send = (method, params = {}) => new Promise((complete, reject) => {
    const id = ++nextId;
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`CDP diagnostic timed out: ${method}`)); }, 10000);
    pending.set(id, { complete, reject, timeout });
    socket.send(JSON.stringify({ id, method, params }));
  });
  return {
    send,
    on(method, listener) {
      if (!listeners.has(method)) listeners.set(method, new Set());
      listeners.get(method).add(listener);
      return () => listeners.get(method)?.delete(listener);
    },
    async evaluate(expression) {
      const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
      return result.result.value;
    },
    close() { socket.close(); }
  };
}
