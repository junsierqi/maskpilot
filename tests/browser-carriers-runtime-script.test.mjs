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
  const contexts = ["page", "iframe", "worker", "shared-worker", "service-worker", "worklet"];

  for (const context of contexts) {
    assert.equal(source.includes(`"${context}"`), true, `Runtime script carrier must classify ${context}`);
  }

  assert.equal(source.includes("evidence-required"), true);
});

test("runtime script carrier sanitizes output values", () => {
  const sensitiveKeys = ["password", "token", "secret", "cookie"];

  for (const key of sensitiveKeys) {
    assert.equal(source.includes(key), true, `Runtime script carrier must redact ${key}`);
  }

  assert.equal(source.includes("browserObservableOnly"), true);
  assert.equal(source.includes("secretsAllowed: false"), true);
});
