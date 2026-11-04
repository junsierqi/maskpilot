import {
  bindProxyToProfile,
  buildProxyDiagnosticExpectation,
  buildProxyRouteEvidence,
  buildUnavailableExternalFacts,
  createProxyConfig,
  parseProxyUrl,
  toProxyBridgeInput,
  toPublicProxyConfig,
  type ProxyBridgeInput,
  type ProxyCheckResult,
  type ProxyConfig,
  type ProxyDiagnosticExpectation,
  type ProxyProfileBinding,
  type ProxyRouteEvidence
} from "../src/proxy-core/index.js";

const now = new Date("2026-01-01T00:00:00.000Z");

const proxy = createProxyConfig({
  id: "proxy-1",
  type: "socks5",
  host: "127.0.0.1",
  port: 1080,
  credentials: {
    username: "user",
    password: "secret"
  },
  geoHint: {
    country: "US"
  },
  now
});

proxy satisfies ProxyConfig;
toPublicProxyConfig(proxy).hasPassword satisfies boolean;
toProxyBridgeInput(proxy) satisfies ProxyBridgeInput;
toProxyBridgeInput(proxy).id satisfies string;
toProxyBridgeInput(proxy).mode satisfies "none" | "http" | "socks5";
toProxyBridgeInput(proxy).endpoint satisfies string;

const binding = bindProxyToProfile({ profileId: "profile-1", proxyId: proxy.id, now });
binding satisfies ProxyProfileBinding;

const route = buildProxyRouteEvidence(proxy, {
  proxyId: proxy.id,
  kind: "exit-ip",
  targetUrl: "https://example.test/ip",
  requestedAt: now
});

route satisfies ProxyRouteEvidence;

const expectation = buildProxyDiagnosticExpectation({
  proxy,
  webRtcPolicy: "disable-non-proxied-udp",
  targetUrl: "https://example.test/ip",
  requestedAt: now
});

expectation satisfies ProxyDiagnosticExpectation;
buildUnavailableExternalFacts(proxy.id, now) satisfies ProxyCheckResult;
parseProxyUrl("proxy-2", "http://user:secret@example.test:8080", now) satisfies ProxyConfig;
