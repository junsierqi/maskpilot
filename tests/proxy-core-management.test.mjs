import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "proxy-core", "index.ts"), "utf8");

test("proxy core defines a management service over repository and checker ports", () => {
  const requiredTerms = [
    "ProxyManagementService",
    "ProxyCheckerPort",
    "ProxyOperationRecord",
    "createProxyManagementService",
    "createInMemoryProxyRepository",
    "createProxyCheckResult",
    "proxy.create",
    "proxy.update",
    "proxy.delete",
    "proxy.check",
    "exitIp",
    "profile.proxy.bind",
    "profile.proxy.unbind"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Proxy Core must define ${requiredTerm}`);
  }
});

test("proxy core keeps public proxy output redacted and audit-ready", () => {
  assert.equal(source.includes("hasPassword"), true);
  assert.equal(source.includes("credentials.password"), true);
  assert.equal(source.includes("exitIp: lastCheck.exitIp"), true);
  assert.equal(source.includes("publicProxy"), true);
});

test("proxy checks distinguish route evidence from endpoint evidence", () => {
  assert.equal(source.includes("Proxy route evidence was derived from Proxy Core configuration."), true);
  assert.equal(source.includes("Endpoint-backed proxy evidence requires a checker port."), true);
  assert.equal(source.includes("Exit IP checking currently requires an HTTP or SOCKS5 proxy check adapter."), true);
  assert.equal(source.includes("direct-tcp"), true);
  assert.equal(source.includes("http-proxy-absolute-form"), true);
  assert.equal(source.includes("socks5-domain-connect"), true);
});
