import { request as requestHttp, type ClientRequest, type IncomingMessage } from "node:http";
import { BlockList, isIPv4, isIPv6, Socket } from "node:net";
import { TextDecoder } from "node:util";
import { ProxyAgent, request as requestHttps } from "undici";
import {
  assertValidProxyCheckRequest,
  buildProxyRouteEvidence,
  createProxyCheckResult,
  PROXY_CHECK_LIMITS,
  type ProxyCheckerPort,
  type ProxyCheckRequest,
  type ProxyCheckResult,
  type ProxyConfig
} from "./index.js";

export const PROXY_EXIT_RESPONSE_MAX_BYTES = 64 * 1024;
const DEFAULT_EXIT_TARGET = "https://api.ipify.org?format=json";
const nonGlobalIpv4 = new BlockList();

// IANA IPv4 Special-Purpose Address Space, plus multicast and reserved space.
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]
] as const) nonGlobalIpv4.addSubnet(address, prefix, "ipv4");

export function createNodeProxyChecker(): ProxyCheckerPort {
  return {
    async check(proxy, request) {
      assertValidProxyCheckRequest(request);
      if (proxy.type === "direct" || (request.kind !== "tcp-connectivity" && request.kind !== "exit-ip")) {
        return createProxyCheckResult(proxy, request);
      }
      return request.kind === "tcp-connectivity" ? checkTcp(proxy, request) : checkExitIp(proxy, request);
    }
  };
}

function checkTcp(proxy: ProxyConfig, request: ProxyCheckRequest): Promise<ProxyCheckResult> {
  return new Promise(resolve => {
    const startedAt = Date.now(), socket = new Socket();
    let settled = false;
    const deadline = setTimeout(() => finish("failed", "Proxy TCP connection timed out."), timeoutFor(request));
    function finish(status: ProxyCheckResult["status"], message: string): void {
      if (settled) return;
      settled = true; clearTimeout(deadline); socket.destroy();
      resolve(result(proxy, request, startedAt, status, message));
    }
    socket.once("connect", () => finish("passed", "Proxy TCP endpoint is reachable; this does not establish an exit IP or external facts."));
    socket.once("error", () => finish("failed", "Proxy TCP connection failed."));
    socket.once("close", () => finish("failed", "Proxy TCP connection closed before completion."));
    try { socket.connect(proxy.port, socketHost(proxy.host)); }
    catch { finish("failed", "Proxy TCP connection could not start."); }
  });
}

function checkExitIp(proxy: ProxyConfig, request: ProxyCheckRequest): Promise<ProxyCheckResult> {
  const startedAt = Date.now(), target = new URL(request.targetUrl || DEFAULT_EXIT_TARGET);
  target.hash = "";
  const effectiveRequest = { ...request, targetUrl: target.href };
  if (proxy.type !== "http") {
    return Promise.resolve({ ...result(proxy, effectiveRequest, startedAt, "unverified",
      "The configured exit-IP checker requires an HTTP proxy; other proxy transports need a dedicated adapter."),
      unavailableFacts: ["exitIp"] });
  }
  if (proxy.credentials?.username?.includes(":")) {
    return Promise.resolve(result(proxy, effectiveRequest, startedAt, "failed", "Basic proxy authentication cannot encode a username containing a colon."));
  }
  if (target.protocol === "https:") return checkHttpsExitIp(proxy, effectiveRequest, target, startedAt);
  return new Promise(resolve => {
    let client: ClientRequest | undefined, response: IncomingMessage | undefined, settled = false, bytes = 0;
    const chunks: Buffer[] = [];
    const deadline = setTimeout(() => finish("failed", "Proxy exit-IP check timed out."), timeoutFor(request));
    function finish(status: ProxyCheckResult["status"], message: string, exitIp?: string): void {
      if (settled) return;
      settled = true; clearTimeout(deadline); response?.destroy(); client?.destroy();
      resolve({ ...result(proxy, effectiveRequest, startedAt, status, message), ...(exitIp ? { exitIp } : {}) });
    }
    const headers: Record<string, string> = { Host: target.host, Accept: "application/json, text/plain", "Accept-Encoding": "identity", Connection: "close" };
    if (proxy.credentials) {
      headers["Proxy-Authorization"] = `Basic ${Buffer.from(`${proxy.credentials.username ?? ""}:${proxy.credentials.password ?? ""}`, "utf8").toString("base64")}`;
    }
    try {
      client = requestHttp({ hostname: socketHost(proxy.host), port: proxy.port, method: "GET", path: target.href, headers, agent: false }, incoming => {
        response = incoming;
        incoming.once("aborted", () => finish("failed", "Proxy exit-IP response was incomplete."));
        incoming.once("error", () => finish("failed", "Proxy exit-IP response failed."));
        if (!incoming.statusCode || incoming.statusCode < 200 || incoming.statusCode >= 300) {
          finish("failed", `Proxy exit-IP endpoint returned HTTP ${incoming.statusCode ?? "unknown"}.`); return;
        }
        const encoding = incoming.headers["content-encoding"]?.trim().toLowerCase();
        if (encoding && encoding !== "identity") { finish("failed", "Proxy exit-IP response encoding is unsupported."); return; }
        if (Number(incoming.headers["content-length"] ?? 0) > PROXY_EXIT_RESPONSE_MAX_BYTES) {
          finish("failed", "Proxy exit-IP response exceeds the size limit."); return;
        }
        incoming.on("data", (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes > PROXY_EXIT_RESPONSE_MAX_BYTES) { finish("failed", "Proxy exit-IP response exceeds the size limit."); return; }
          if (!settled) chunks.push(chunk);
        });
        incoming.once("end", () => {
          if (settled) return;
          if (!incoming.complete) { finish("failed", "Proxy exit-IP response was incomplete."); return; }
          let exitIp: string | undefined;
          try { exitIp = parseExitIpv4(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))); }
          catch { finish("failed", "Proxy exit-IP response is not valid UTF-8."); return; }
          if (exitIp) finish("passed", "Public IPv4 exit address reported by the configured check endpoint.", exitIp);
          else finish("failed", "Proxy exit-IP response did not contain a valid public IPv4 address.");
        });
      });
      client.once("upgrade", (_response, socket) => { socket.destroy(); finish("failed", "Proxy exit-IP response unexpectedly upgraded the protocol."); });
      client.once("error", () => finish("failed", "Proxy exit-IP request failed."));
      client.end();
    } catch { finish("failed", "Proxy exit-IP request could not start."); }
  });
}

async function checkHttpsExitIp(proxy: ProxyConfig, request: ProxyCheckRequest, target: URL, startedAt: number): Promise<ProxyCheckResult> {
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), timeoutFor(request));
  let dispatcher: ProxyAgent | undefined;
  function finish(status: ProxyCheckResult["status"], message: string, exitIp?: string): ProxyCheckResult {
    return { ...result(proxy, request, startedAt, status, message), ...(exitIp ? { exitIp } : {}) };
  }
  try {
    const host = socketHost(proxy.host);
    const endpoint = new URL(`http://${isIPv6(host) ? `[${host}]` : host}:${proxy.port}`);
    if (endpoint.username || endpoint.password || endpoint.pathname !== "/" || endpoint.search || endpoint.hash ||
        Number(endpoint.port || 80) !== proxy.port) {
      return finish("failed", "Proxy endpoint is not a valid HTTP socket address.");
    }
    dispatcher = new ProxyAgent({
      uri: endpoint.href,
      ...(proxy.credentials ? { token: `Basic ${Buffer.from(`${proxy.credentials.username ?? ""}:${proxy.credentials.password ?? ""}`, "utf8").toString("base64")}` } : {}),
      // Bound tunnel establishment too, including CONNECT before the origin request exists.
      proxyTls: { port: proxy.port, signal: controller.signal },
      requestTls: { port: Number(target.port || 443), signal: controller.signal }
    });
    const response = await requestHttps(target, {
      dispatcher, method: "GET", signal: controller.signal,
      headers: { Accept: "application/json, text/plain", "Accept-Encoding": "identity" }
    });
    try {
      if (response.statusCode < 200 || response.statusCode >= 300) {
        return finish("failed", `Proxy exit-IP endpoint returned HTTP ${response.statusCode}.`);
      }
      const encoding = response.headers["content-encoding"];
      if (encoding && (typeof encoding !== "string" || encoding.trim().toLowerCase() !== "identity")) {
        return finish("failed", "Proxy exit-IP response encoding is unsupported.");
      }
      if (Number(response.headers["content-length"] ?? 0) > PROXY_EXIT_RESPONSE_MAX_BYTES) {
        return finish("failed", "Proxy exit-IP response exceeds the size limit.");
      }
      let bytes = 0;
      const chunks: Buffer[] = [];
      for await (const chunk of response.body) {
        bytes += chunk.length;
        if (bytes > PROXY_EXIT_RESPONSE_MAX_BYTES) return finish("failed", "Proxy exit-IP response exceeds the size limit.");
        chunks.push(chunk);
      }
      let exitIp: string | undefined;
      try { exitIp = parseExitIpv4(new TextDecoder("utf-8", { fatal: true }).decode(Buffer.concat(chunks))); }
      catch { return finish("failed", "Proxy exit-IP response is not valid UTF-8."); }
      return exitIp
        ? finish("passed", "Public IPv4 exit address reported by the configured check endpoint.", exitIp)
        : finish("failed", "Proxy exit-IP response did not contain a valid public IPv4 address.");
    } finally {
      response.body.destroy();
    }
  } catch {
    return finish("failed", controller.signal.aborted ? "Proxy exit-IP check timed out." : "Proxy exit-IP HTTPS request failed.");
  } finally {
    clearTimeout(deadline);
    controller.abort();
    await dispatcher?.destroy();
  }
}

function result(proxy: ProxyConfig, request: ProxyCheckRequest, startedAt: number, status: ProxyCheckResult["status"], message: string): ProxyCheckResult {
  return { proxyId: proxy.id, kind: request.kind, status, checkedAt: request.requestedAt,
    latencyMs: Math.max(0, Date.now() - startedAt), route: buildProxyRouteEvidence(proxy, request), message };
}

function timeoutFor(request: ProxyCheckRequest): number {
  return request.timeoutMs ?? PROXY_CHECK_LIMITS.defaultTimeoutMs;
}

function socketHost(host: string): string {
  return host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
}

function parseExitIpv4(body: string): string | undefined {
  const text = body.trim();
  let value: unknown;
  try {
    const parsed: unknown = JSON.parse(text);
    value = parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as { ip?: unknown }).ip : undefined;
  } catch { value = text; }
  if (typeof value !== "string" || !isIPv4(value)) return undefined;
  if (value === "192.0.0.9" || value === "192.0.0.10") return value;
  return nonGlobalIpv4.check(value, "ipv4") ? undefined : value;
}
