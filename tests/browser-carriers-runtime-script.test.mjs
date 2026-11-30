import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "browser-carriers", "index.ts"), "utf8");

test("runtime script carrier consumes bridge requirements only", () => {
  assert.equal(source.includes("createRuntimeScriptCarrierExecutor"), true);
  assert.equal(source.includes("CarrierRequirement"), true);
  assert.equal(source.includes("FingerprintSchema"), false);
  assert.equal(source.includes("BrowserBridgeInput"), false);
});

test("runtime script carrier defines explicit context coverage", () => {
  const contexts = ["page", "iframe", "worker", "shared-worker", "service-worker", "worklet", "capability-only"];

  for (const context of contexts) {
    assert.equal(source.includes(`"${context}"`), true, `Runtime script carrier must classify ${context}`);
  }

  assert.equal(source.includes("evidence-required"), true);
  assert.equal(source.includes("unsupported"), true);
  assert.equal(source.includes("coverageStatus"), true);
  assert.equal(source.includes("evidenceGate"), true);
});

test("runtime script carrier manifest covers current desktop surfaces", () => {
  const observables = [
    "navigator.userAgent",
    "navigator.userAgentData",
    "navigator.platform",
    "navigator.languages",
    "Intl.DateTimeFormat",
    "screen",
    "navigator.hardwareConcurrency",
    "navigator.deviceMemory",
    "WebGL vendor and renderer",
    "canvas readback and encoding hash",
    "OfflineAudioContext hash",
    "WebGPU API presence and adapter availability",
    "Element DOMRect and Range DOMRect",
    "navigator.plugins",
    "PDF viewer exposure",
    "navigator.mediaDevices.enumerateDevices",
    "speechSynthesis.getVoices",
    "high-signal API presence",
    "permissions API state",
    "localhost port probe behavior",
    "runtimePropagation"
  ];

  for (const observable of observables) {
    assert.equal(source.includes(`"${observable}"`), true, `Runtime script manifest must include ${observable}`);
  }
});

test("runtime script payloads stay derived from carrier requirements", () => {
  const requiredTerms = [
    "requirementId: requirement.id",
    "bridgeGroup: requirement.bridgeGroup",
    "observable: requirement.diagnostic.observable",
    "expectedValue: sanitizeRuntimeScriptValue(requirement.expectedValue)",
    "requirementIds.includes(requirement.id)"
  ];

  for (const term of requiredTerms) {
    assert.equal(source.includes(term), true, `Runtime script payload must include ${term}`);
  }
});

test("runtime script carrier sanitizes output values", () => {
  const sensitiveKeys = ["password", "token", "secret", "cookie"];

  for (const key of sensitiveKeys) {
    assert.equal(source.includes(key), true, `Runtime script carrier must redact ${key}`);
  }

  assert.equal(source.includes("browserObservableOnly"), true);
  assert.equal(source.includes("secretsAllowed: false"), true);
});
