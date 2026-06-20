import {
  createInMemoryProxyRepository,
  createProxyCheckResult,
  createProxyManagementService,
  type ProxyCheckResult,
  type ProxyCheckerPort,
  type ProxyManagementService,
  type ProxyOperationRecord,
  type PublicProxyConfig
} from "../src/proxy-core/index.js";

const now = new Date("2026-01-01T00:00:00.000Z");
const operations: ProxyOperationRecord[] = [];
const checker: ProxyCheckerPort = {
  async check(proxy, request) {
    return {
      ...createProxyCheckResult(proxy, request),
      status: "passed",
      exitIp: request.kind === "exit-ip" ? "203.0.113.10" : undefined,
      unavailableFacts: undefined,
      message: "Endpoint-backed evidence passed."
    };
  }
};

const service = createProxyManagementService({
  repository: createInMemoryProxyRepository(),
  checker,
  operations: {
    async record(operation) {
      operations.push(operation);
    }
  },
  operationId: (action, proxyId, profileId) => `${action}:${proxyId ?? profileId}`
});

service satisfies ProxyManagementService;

const created = await service.create({
  id: "proxy-1",
  name: "Primary HTTP",
  type: "http",
  host: "127.0.0.1",
  port: 18080,
  credentials: {
    username: "user",
    password: "secret"
  },
  geoHint: {
    country: "US",
    region: "CO"
  },
  now
});

created satisfies PublicProxyConfig;
created.hasPassword satisfies boolean;

await service.update("proxy-1", {
  type: "socks5",
  host: "127.0.0.1",
  port: 1080,
  now
});

const binding = await service.bindProfile({
  profileId: "profile-1",
  proxyId: "proxy-1",
  now
});

binding.profileId satisfies string;

const check = await service.check({
  proxyId: "proxy-1",
  kind: "exit-ip",
  targetUrl: "http://maskpilot-exit.test/ip",
  requestedAt: now
});

check satisfies ProxyCheckResult;
check.exitIp satisfies string | undefined;
const checkedList = await service.list();
checkedList[0]?.lastCheck?.exitIp satisfies string | undefined;

await service.unbindProfile("profile-1", now);
operations satisfies ProxyOperationRecord[];
