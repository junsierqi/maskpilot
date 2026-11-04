import type { RuntimeSession } from "./index.js";

export interface RuntimeBrowserSnapshot {
  readonly profileId: string;
  readonly sessionId: string;
  readonly planId: string;
  readonly collectedAt: string;
  readonly values: Readonly<Record<string, unknown>>;
  readonly unavailable: Readonly<Record<string, string>>;
}

// Read the current page without navigating, registering workers, or changing permissions.
const snapshotExpression = `(async () => {
  const values = {}, unavailable = {};
  const read = (key, getter) => {
    try {
      const value = getter();
      if (value === undefined) unavailable[key] = "Browser capability is unavailable in this page context.";
      else values[key] = value;
    } catch { unavailable[key] = "Browser capability could not be read in this page context."; }
  };
  read("userAgent", () => navigator.userAgent);
  read("platform", () => navigator.platform);
  read("language", () => navigator.language);
  read("languages", () => Array.from(navigator.languages));
  read("timezone", () => Intl.DateTimeFormat().resolvedOptions().timeZone);
  read("concurrency", () => navigator.hardwareConcurrency);
  read("deviceMemory", () => navigator.deviceMemory);
  read("clientHintsPlatform", () => navigator.userAgentData?.platform);
  let hintsTimeout;
  try {
    if (!navigator.userAgentData) throw new Error();
    values.clientHints = await Promise.race([
      navigator.userAgentData.getHighEntropyValues(["platformVersion", "architecture", "bitness"]),
      new Promise((_, reject) => { hintsTimeout = setTimeout(reject, 1000); })
    ]);
  } catch { unavailable.clientHints = "Client Hints high entropy values are unavailable in this page context."; }
  finally { clearTimeout(hintsTimeout); }
  return { values, unavailable };
})()`;

export async function collectChromiumBrowserSnapshot(session: RuntimeSession): Promise<RuntimeBrowserSnapshot> {
  if (session.status !== "running" || !session.cdpPort || !session.cdpEndpoint) {
    throw new Error("A running product browser session with a debugging listener is required.");
  }
  const origin = new URL(session.cdpEndpoint);
  if (origin.protocol !== "http:" || origin.hostname !== "127.0.0.1" || origin.port !== String(session.cdpPort)) {
    throw new Error("The runtime observation endpoint does not match the owned loopback listener.");
  }
  const response = await fetch(`${origin.origin}/json/list`, { signal: AbortSignal.timeout(2000), redirect: "error" });
  if (!response.ok) throw new Error("The product browser page inventory is unavailable.");
  const reader = response.body?.getReader();
  if (!reader) throw new Error("The product browser page inventory is unavailable.");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 65536) throw new Error("The product browser page inventory exceeds the observation limit.");
      chunks.push(chunk.value);
    }
  } finally {
    await reader.cancel();
  }
  const serialized = Buffer.concat(chunks).toString("utf8");
  const targets: unknown = JSON.parse(serialized);
  if (!Array.isArray(targets)) throw new Error("The product browser page inventory is invalid.");
  const target = targets.find((item) => item?.type === "page" && typeof item.url === "string" && /^(?:https?:|about:blank)/u.test(item.url));
  if (typeof target?.webSocketDebuggerUrl !== "string") throw new Error("No readable product browser page is available.");
  const endpoint = new URL(target.webSocketDebuggerUrl);
  if (endpoint.protocol !== "ws:" || endpoint.hostname !== origin.hostname || endpoint.port !== origin.port || !endpoint.pathname.startsWith("/devtools/page/")) {
    throw new Error("The page observation endpoint does not match the owned loopback listener.");
  }
  const socket = new WebSocket(endpoint);
  try {
    const payload = await new Promise<unknown>((complete, reject) => {
      const timeout = setTimeout(() => reject(new Error("Product browser observation timed out.")), 4000);
      const fail = (message: string) => { clearTimeout(timeout); reject(new Error(message)); };
      socket.addEventListener("error", () => fail("Product browser observation connection failed."), { once: true });
      socket.addEventListener("close", () => fail("Product browser closed the observation connection."), { once: true });
      socket.addEventListener("open", () => {
        socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: snapshotExpression, awaitPromise: true, returnByValue: true, timeout: 2000 } }));
      }, { once: true });
      socket.addEventListener("message", (event) => {
        try {
          const text = String(event.data);
          if (Buffer.byteLength(text, "utf8") > 65536) throw new Error();
          const result = JSON.parse(text);
          if (result.id !== 1) return;
          if (result.error || result.result?.exceptionDetails || !result.result?.result?.value) throw new Error();
          clearTimeout(timeout);
          complete(result.result.result.value);
        } catch { fail("Product browser returned an invalid observation response."); }
      });
    });
    if (!payload || typeof payload !== "object") throw new Error("Product browser returned an invalid snapshot.");
    const snapshot = payload as { values?: unknown; unavailable?: unknown };
    if (!snapshot.values || typeof snapshot.values !== "object" || Array.isArray(snapshot.values) ||
        !snapshot.unavailable || typeof snapshot.unavailable !== "object" || Array.isArray(snapshot.unavailable) ||
        Object.values(snapshot.unavailable).some((value) => typeof value !== "string")) {
      throw new Error("Product browser returned an invalid snapshot.");
    }
    return { profileId: session.profileId, sessionId: session.id, planId: session.planId, collectedAt: new Date().toISOString(),
      values: snapshot.values as Record<string, unknown>, unavailable: snapshot.unavailable as Record<string, string> };
  } finally {
    socket.close();
  }
}
