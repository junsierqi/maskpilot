import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const moduleRoot = join(process.cwd(), "src", "proxy-core");
const moduleSources = readdirSync(moduleRoot).filter(name => name.endsWith(".ts")).map(name => readFileSync(join(moduleRoot, name), "utf8")).join("\n");
const source = readFileSync(join(process.cwd(), "src", "proxy-core", "index.ts"), "utf8");

test("proxy core does not import execution modules", () => {
  const forbiddenImports = [
    "@maskpilot/browser-bridge",
    "@maskpilot/browser-carriers",
    "@maskpilot/runtime-adapter",
    "../browser-bridge/",
    "../browser-carriers/",
    "../runtime-adapter/"
  ];

  for (const forbiddenImport of forbiddenImports) {
    assert.equal(moduleSources.includes(forbiddenImport), false, `Proxy Core must not import ${forbiddenImport}`);
  }
});

test("proxy core supports proxy schema, redaction, binding, and checks", () => {
  const requiredTerms = [
    "http",
    "https",
    "socks5",
    "hasPassword",
    "ProxyProfileBinding",
    "tcp-connectivity",
    "exit-ip",
    "route-evidence",
    "external-facts"
  ];

  for (const term of requiredTerms) {
    assert.equal(source.includes(term), true, `Proxy Core must include ${term}`);
  }
});

test("proxy core does not claim browser-native network patching", () => {
  const forbiddenTerms = ["ja3", "tlsPatch", "dnsPatch", "browserNetworkPatch", "executeCarrierRequirement"];

  for (const forbiddenTerm of forbiddenTerms) {
    assert.equal(source.includes(forbiddenTerm), false, `Proxy Core must not own ${forbiddenTerm}`);
  }

  assert.equal(source.includes("External network facts require endpoint-backed evidence."), true);
});
