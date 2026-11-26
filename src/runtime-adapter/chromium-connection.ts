import { RuntimeCookieEncodingUnsupportedError, type RuntimeSession } from "./model.js";
import { request as requestHttp } from "node:http";
import { Agent, WebSocket as DirectWebSocket } from "undici";

const ownedDebuggerCapabilities = new Map<string, { readonly value: string }>();

/** Keep the child's private capability out of RuntimeSession and public projections. */
export function bindChromiumDebuggerCapability(origin: URL, browserEndpoint: string): () => void {
  if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1" || !origin.port || origin.username || origin.password) {
    throw new Error("The private browser capability requires an owned loopback origin.");
  }
  if (!matchesChromiumDebuggerEndpoint(browserEndpoint, origin, "browser")) throw new Error("The private browser endpoint does not match its listener.");
  const value = new URL(browserEndpoint).pathname;
  if (!/^\/devtools\/browser\/[A-Za-z0-9_-]{1,128}$/u.test(value)) throw new Error("The private browser capability is invalid.");
  const binding = { value };
  ownedDebuggerCapabilities.set(origin.origin, binding);
  return () => { if (ownedDebuggerCapabilities.get(origin.origin) === binding) ownedDebuggerCapabilities.delete(origin.origin); };
}

function debuggerHeaders(origin: URL): Record<string, string> {
  const binding = ownedDebuggerCapabilities.get(origin.origin);
  return binding ? { "x-maskpilot-debug-capability": binding.value } : {};
}

export class ChromiumCommandError extends Error {
  constructor(readonly reason: "rejected" | "execution-terminated" | "context-unavailable", readonly protocolCode?: number, readonly contextLoss?: "renderer-crashed" | "target-detached") {
    super(contextLoss === "renderer-crashed" ? "Product browser renderer crashed."
      : contextLoss === "target-detached" ? "Product browser target was detached."
      : reason === "execution-terminated" ? "Product browser terminated the runtime evaluation." : "Product browser rejected the runtime command.");
    this.name = "ChromiumCommandError";
  }
}

export class ChromiumCommandTimeoutError extends Error {
  readonly method?: string;
  constructor(method: string) {
    super("Product browser runtime command timed out.");
    this.name = "ChromiumCommandTimeoutError";
    this.method = /^[A-Za-z]+\.[A-Za-z][A-Za-z0-9]{0,100}$/u.test(method) ? method : undefined;
  }
}

export interface ChromiumCommandOptions { readonly timeoutMs: number; }

export interface ChromiumPage {
  readonly id: string;
  readonly type: string;
  readonly url: string;
  readonly title?: string;
  readonly webSocketDebuggerUrl?: string;
}

export interface ChromiumConnection {
  readonly send: <T = Record<string, unknown>>(method: string, params?: Record<string, unknown>, options?: ChromiumCommandOptions) => Promise<T>;
  readonly evaluate: <T = unknown>(expression: string) => Promise<T>;
  readonly close: () => void;
  readonly isClosed: () => boolean;
  readonly onClose: (listener: () => void) => () => void;
  readonly on?: (method: string, listener: (params: Record<string, unknown>) => void) => () => void;
}

export async function createChromiumReaderContext(connection: ChromiumConnection): Promise<number> {
  // Inspector reports an already unavailable renderer before frame/world commands can hang.
  await connection.send("Inspector.enable");
  const frame = await connection.send<{ frameTree?: { frame?: { id?: string } } }>("Page.getFrameTree");
  const frameId = frame.frameTree?.frame?.id;
  if (!frameId) throw new Error("The readable page context is unavailable.");
  const world = await connection.send<{ executionContextId?: number }>("Page.createIsolatedWorld", {
    frameId, worldName: "maskpilot-read-only-query"
  });
  if (!Number.isInteger(world.executionContextId) || world.executionContextId! <= 0) {
    throw new Error("The read-only query context is unavailable.");
  }
  return world.executionContextId!;
}

function runtimeOrigin(session: RuntimeSession): URL {
  if (session.status !== "running" || !session.cdpPort || !session.cdpEndpoint) {
    throw new Error("A running product browser session with a debugging listener is required.");
  }
  const origin = new URL(session.cdpEndpoint);
  if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1" || origin.port !== String(session.cdpPort) || origin.username || origin.password) {
    throw new Error("The runtime endpoint does not match the owned loopback listener.");
  }
  return origin;
}

export async function readChromiumInventory(origin: URL, path: "/json/version" | "/json/list", timeoutMs = 2000): Promise<unknown> {
  if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1" || !origin.port || origin.username || origin.password) {
    throw new Error("The runtime inventory requires an owned loopback origin.");
  }
  // Direct HTTP avoids forwarding the private capability through a global proxy.
  const bytes = await new Promise<Buffer>((complete, reject) => {
    let settled = false;
    const request = requestHttp(`${origin.origin}${path}`, { agent: false, headers: debuggerHeaders(origin) });
    const finish = (error?: Error, body?: Buffer) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      if (error) { request.destroy(); reject(error); }
      else complete(body!);
    };
    const unavailable = () => finish(new Error("The product browser page inventory is unavailable."));
    const timer = setTimeout(unavailable, timeoutMs);
    request.once("error", unavailable);
    request.once("response", response => {
      response.once("error", unavailable);
      response.once("aborted", unavailable);
      if (response.statusCode !== 200) { response.resume(); unavailable(); return; }
      const chunks: Buffer[] = []; let size = 0;
      response.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > 65536) { finish(new Error("The product browser page inventory exceeds the observation limit.")); response.destroy(); }
        else if (!settled) chunks.push(chunk);
      });
      response.once("end", () => response.complete ? finish(undefined, Buffer.concat(chunks)) : unavailable());
    });
    request.end();
  });
  try {
    return JSON.parse(bytes.toString("utf8"));
  } catch {
    throw new Error("The product browser page inventory is invalid.");
  }
}

async function readInventory(session: RuntimeSession, path: "/json/version" | "/json/list"): Promise<unknown> {
  return readChromiumInventory(runtimeOrigin(session), path);
}

export function isReadableChromiumPage(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const page = value as Partial<ChromiumPage>;
  return page.type === "page" && typeof page.url === "string" && /^(?:https?:|about:blank)/u.test(page.url);
}

export function matchesChromiumDebuggerEndpoint(value: unknown, origin: URL, target: "browser" | "page"): boolean {
  if (typeof value !== "string") return false;
  try {
    const endpoint = new URL(value);
    const prefix = target === "browser" ? "/devtools/browser/" : "/devtools/page/";
    return endpoint.protocol === "ws:" && endpoint.hostname === origin.hostname && endpoint.port === origin.port &&
      !endpoint.username && !endpoint.password && !endpoint.hash && !endpoint.search && endpoint.pathname.startsWith(prefix) && endpoint.pathname.length > prefix.length;
  } catch { return false; }
}

export async function listChromiumPages(session: RuntimeSession): Promise<readonly ChromiumPage[]> {
  const targets = await readInventory(session, "/json/list");
  if (!Array.isArray(targets)) throw new Error("The product browser page inventory is invalid.");
  return targets.filter((target) => target?.type === "page" && typeof target.url === "string");
}

export async function openChromiumConnection(
  session: RuntimeSession,
  target: "browser" | "page" | ChromiumPage,
  maxResponseBytes = 65536
): Promise<ChromiumConnection> {
  const origin = runtimeOrigin(session);
  let endpointValue: unknown;
  if (target === "browser") {
    const version = await readInventory(session, "/json/version");
    endpointValue = (version as { webSocketDebuggerUrl?: unknown })?.webSocketDebuggerUrl;
  } else {
    const page = target === "page"
      ? (await listChromiumPages(session)).find(isReadableChromiumPage) : target;
    if (!page) throw new Error("No readable product browser page is available.");
    endpointValue = page.webSocketDebuggerUrl;
  }
  return connectChromiumEndpoint(origin, endpointValue, target === "browser" ? "browser" : "page", maxResponseBytes);
}

/** Connect only to a validated endpoint on the caller-owned loopback listener. */
export async function connectChromiumEndpoint(
  origin: URL,
  endpointValue: unknown,
  target: "browser" | "page",
  maxResponseBytes = 65536
): Promise<ChromiumConnection> {
  if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1" || !origin.port || origin.username || origin.password) {
    throw new Error("The runtime connection requires an owned loopback origin.");
  }
  if (typeof endpointValue !== "string") throw new Error("The product browser debugging endpoint is unavailable.");
  if (!matchesChromiumDebuggerEndpoint(endpointValue, origin, target)) {
    throw new Error("The debugging endpoint does not match the owned loopback listener.");
  }
  const endpoint = new URL(endpointValue);
  const dispatcher = new Agent({ connect: { timeout: 5000 } });
  const socket = new DirectWebSocket(endpoint, { dispatcher, headers: debuggerHeaders(origin) });
  socket.addEventListener("close", () => { void dispatcher.destroy().catch(() => {}); }, { once: true });
  let terminalFailure: ChromiumCommandError | undefined;
  let nextId = 0;
  const pending = new Map<number, { method: string; complete: (value: unknown) => void; reject: (error: Error) => void; timeout: ReturnType<typeof setTimeout> }>();
  const closeListeners = new Set<() => void>();
  const eventListeners = new Map<string, Set<(params: Record<string, unknown>) => void>>();
  const rejectPending = (message: string | Error) => {
    for (const request of pending.values()) {
      clearTimeout(request.timeout);
      request.reject(message instanceof Error ? message : new Error(message));
    }
    pending.clear();
  };
  const close = () => {
    rejectPending("Product browser runtime connection was released.");
    socket.close();
  };
  socket.addEventListener("message", (event) => {
    try {
      const text = String(event.data);
      if (Buffer.byteLength(text, "utf8") > maxResponseBytes) throw new Error();
      const message = JSON.parse(text);
      // This connection issues root-session commands only.
      if (typeof message.sessionId === "string") return;
      if (typeof message.method === "string") {
        const params = message.params && typeof message.params === "object" && !Array.isArray(message.params) ? message.params : {};
        if (message.method === "Inspector.targetCrashed" || message.method === "Inspector.detached") {
          terminalFailure ??= new ChromiumCommandError("context-unavailable", undefined,
            message.method === "Inspector.targetCrashed" ? "renderer-crashed" : "target-detached");
          rejectPending(terminalFailure);
          socket.close();
        }
        for (const listener of [...(eventListeners.get(message.method) ?? [])]) listener(params);
        return;
      }
      const request = pending.get(message.id);
      if (!request) return;
      clearTimeout(request.timeout);
      pending.delete(message.id);
      if (message.error) {
        if (request.method === "Storage.getCookies" && message.error.code === -32000
            && message.error.message === "Cookie encoding cannot be represented losslessly.") {
          request.reject(new RuntimeCookieEncodingUnsupportedError());
          return;
        }
        const reason = message.error.message === "Execution was terminated" ? "execution-terminated"
          : ["Cannot find context with specified id", "Execution context was destroyed.", "Cannot find default execution context"].includes(message.error.message) ? "context-unavailable" : "rejected";
        request.reject(new ChromiumCommandError(reason, typeof message.error.code === "number" ? message.error.code : undefined));
      }
      else request.complete(message.result);
    } catch {
      rejectPending("Product browser returned an invalid protocol response.");
      socket.close();
    }
  });
  socket.addEventListener("close", () => {
    rejectPending("Product browser closed the runtime connection.");
    eventListeners.clear();
    for (const listener of [...closeListeners]) { closeListeners.delete(listener); listener(); }
  });
  socket.addEventListener("error", () => rejectPending("Product browser runtime connection failed."));
  try {
    await new Promise<void>((complete, reject) => {
      const timeout = setTimeout(() => reject(new Error("Product browser connection timed out.")), 4000);
      socket.addEventListener("open", () => { clearTimeout(timeout); complete(); }, { once: true });
      socket.addEventListener("error", () => { clearTimeout(timeout); reject(new Error("Product browser runtime connection failed.")); }, { once: true });
      socket.addEventListener("close", () => { clearTimeout(timeout); reject(new Error("Product browser closed the runtime connection.")); }, { once: true });
    });
    const send: ChromiumConnection["send"] = (method, params = {}, options) => new Promise((complete, reject) => {
      const timeoutMs = options === undefined ? 4000 : options?.timeoutMs;
      if (typeof timeoutMs !== "number" || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 10000) {
        reject(new TypeError("Chromium command timeout must be an integer between 1 and 10000 milliseconds."));
        return;
      }
      if (terminalFailure) { reject(terminalFailure); return; }
      if (socket.readyState !== WebSocket.OPEN) {
        reject(new Error("Product browser runtime connection is unavailable."));
        return;
      }
      const id = ++nextId;
      const timeout = setTimeout(() => { pending.delete(id); reject(new ChromiumCommandTimeoutError(method)); }, timeoutMs);
      pending.set(id, { method, complete: complete as (value: unknown) => void, reject, timeout });
      try { socket.send(JSON.stringify({ id, method, params })); }
      catch { rejectPending("Product browser runtime connection is unavailable."); }
    });
    return {
      send,
      close,
      isClosed: () => socket.readyState !== WebSocket.OPEN,
      on(method, listener) {
        const listeners = eventListeners.get(method) ?? new Set();
        listeners.add(listener);eventListeners.set(method, listeners);
        return () => { listeners.delete(listener);if (!listeners.size) eventListeners.delete(method); };
      },
      onClose(listener) {
        if (socket.readyState !== WebSocket.OPEN) { queueMicrotask(listener); return () => {}; }
        closeListeners.add(listener);
        return () => { closeListeners.delete(listener); };
      },
      async evaluate<TValue>(expression: string) {
        const result = await send<{ result?: { value?: TValue }; exceptionDetails?: unknown }>("Runtime.evaluate", {
          expression, awaitPromise: true, returnByValue: true, timeout: 2000
        });
        if (result.exceptionDetails || !result.result) throw new Error("Product browser evaluation failed.");
        return result.result.value as TValue;
      }
    };
  } catch (error) {
    close();
    throw error;
  }
}

export async function withChromiumConnection<T>(
  session: RuntimeSession,
  target: "browser" | "page" | ChromiumPage,
  run: (connection: ChromiumConnection) => Promise<T>,
  maxResponseBytes = 65536
): Promise<T> {
  const connection = await openChromiumConnection(session, target, maxResponseBytes);
  try { return await run(connection); }
  finally { connection.close(); }
}
