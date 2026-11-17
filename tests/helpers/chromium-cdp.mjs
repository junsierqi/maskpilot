import { WebSocket } from "undici";
import { privateDebuggerHeaders } from "./private-debugger-client.mjs";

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

// Parser fixtures need a loaded controlled document, beyond a live CDP endpoint.
export async function navigateChromiumFixture(page, url, { timeoutMs = 10000 } = {}) {
  const expectedUrl = new URL(url).href;
  if (!/^https?:/u.test(expectedUrl) || !Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError("Controlled fixture navigation requires HTTP(S) and a positive timeout.");
  }
  const loaded = new Set();
  let navigation, complete, timer, finished = false;
  const ready = new Promise(resolve => { complete = resolve; });
  const matches = () => navigation && loaded.has(`${navigation.frameId}:${navigation.loaderId}`);
  const unsubscribe = page.on("Page.lifecycleEvent", event => {
    if (event.name !== "DOMContentLoaded" || typeof event.frameId !== "string" || typeof event.loaderId !== "string") return;
    loaded.add(`${event.frameId}:${event.loaderId}`);
    if (matches()) complete();
  });
  const active = () => { if (finished) throw new Error("Controlled fixture navigation has ended."); };
  try {
    return await Promise.race([
      (async () => {
        await page.send("Page.enable"); active();
        await page.send("Page.setLifecycleEventsEnabled", { enabled: true }); active();
        navigation = await page.send("Page.navigate", { url: expectedUrl }); active();
        if (navigation.errorText || navigation.isDownload || !navigation.frameId || !navigation.loaderId) {
          throw new Error(`Controlled fixture navigation failed: ${navigation.errorText ?? "no document loader"}`);
        }
        if (matches()) complete();
        await ready; active();
        const state = await page.evaluate("({url:location.href,readyState:document.readyState})"); active();
        if (state.url !== expectedUrl || !["interactive", "complete"].includes(state.readyState)) {
          throw new Error(`Controlled fixture document mismatch: ${JSON.stringify(state)}`);
        }
        return state;
      })(),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("Controlled fixture navigation timed out before its document loaded.")), timeoutMs); })
    ]);
  } finally {
    finished = true; clearTimeout(timer); unsubscribe();
  }
}

export async function connectChromiumWebSocket(endpoint, { observeTransport } = {}) {
  const socket = new WebSocket(endpoint, { headers: await privateDebuggerHeaders(endpoint) });
  await new Promise((complete, reject) => {
    const timeout = setTimeout(() => { socket.close(); reject(new Error("Chromium CDP connection timed out.")); }, 5000);
    socket.addEventListener("open", () => { clearTimeout(timeout); complete(); }, { once: true });
    socket.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("Product Chromium CDP connection failed.")); }, { once: true });
    socket.addEventListener("close", () => { clearTimeout(timeout); reject(new Error("Chromium CDP closed before opening.")); }, { once: true });
  });
  try { observeTransport?.(socket); } catch (error) { socket.close(); throw error; }
  let terminalFailure;
  const sessionFailures=new Map();
  let nextId = 0;
  const pending = new Map();
  const listeners = new Map();
  socket.addEventListener("message", (event) => {
    const response = JSON.parse(String(event.data));
    if (response.method) {
      if(response.method==="Inspector.targetCrashed"||response.method==="Inspector.detached"){
        const failure=new Error(response.method==="Inspector.targetCrashed"?"Product Chromium renderer crashed":"Product Chromium target was detached");
        if(typeof response.sessionId==="string")sessionFailures.set(response.sessionId,failure);else terminalFailure??=failure;
        for(const [id,request]of pending){if(terminalFailure||request.sessionId===response.sessionId){clearTimeout(request.timeout);request.reject(failure);pending.delete(id);}}
        if(terminalFailure)socket.close();
      }
      for (const listener of listeners.get(response.method) ?? []) listener(response.params,response.sessionId);
      return;
    }
    const request = pending.get(response.id);
    if (!request || request.sessionId !== response.sessionId) return;
    pending.delete(response.id);
    clearTimeout(request.timeout);
    if (response.error) {
      request.failure.message = `${request.method}: ${JSON.stringify(response.error)}`;
      request.reject(Object.assign(request.failure, { method: request.method, protocolCode: response.error.code, protocolMessage: response.error.message }));
    }
    else request.complete(response.result);
  });
  socket.addEventListener("close", () => {
    terminalFailure ??= new Error("Product Chromium closed the diagnostic connection.");
    for (const request of pending.values()) {
      clearTimeout(request.timeout);
      request.reject(new Error("Product Chromium closed the diagnostic connection."));
    }
    pending.clear();
  });
  const send = (method, params = {}, sessionId) => new Promise((complete, reject) => {
    const failure=terminalFailure??sessionFailures.get(sessionId);if(failure){reject(failure);return;}
    const id = ++nextId;
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`CDP diagnostic timed out: ${method}`)); }, 10000);
    pending.set(id, { complete, reject, timeout, sessionId, method, failure: new Error("Chromium CDP command failed.") });
    socket.send(JSON.stringify({ id, method, params, ...(sessionId === undefined ? {} : { sessionId }) }));
  });
  return {
    // Other trusted observers can bind to this exact connected target.
    endpoint: socket.url,
    send,
    on(method, listener) {
      if (!listeners.has(method)) listeners.set(method, new Set());
      listeners.get(method).add(listener);
      return () => listeners.get(method)?.delete(listener);
    },
    async evaluate(expression, sessionId) {
      const result = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
      if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
      return result.result.value;
    },
    close() { socket.close(); }
  };
}
