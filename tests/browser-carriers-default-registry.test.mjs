import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "browser-carriers", "index.ts"), "utf8");

test("default browser carriers registry covers every planned carrier kind", () => {
  const requiredTerms = [
    "createDefaultCarrierExecutorRegistry",
    "createBaselineCarrierExecutor",
    "\"patch\"",
    "\"hook\"",
    "\"inject\"",
    "\"cdp\"",
    "\"args\"",
    "\"proxy\"",
    "\"config-only\"",
    "\"diagnostic-only\""
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Browser Carriers registry must include ${requiredTerm}`);
  }
});

test("default browser carriers registry exposes explicit carrier outcomes", () => {
  const statuses = ["\"applied\"", "\"skipped\"", "\"failed\"", "\"unsupported\"", "\"diagnostic-only\""];

  for (const status of statuses) {
    assert.equal(source.includes(status), true, `Browser Carriers must support ${status}`);
  }

  assert.equal(source.includes("Patch carrier requires a version-scoped Chromium patchset artifact."), true);
  assert.equal(source.includes("Args requirements are prepared for Runtime Adapter during Chromium launch."), true);
  assert.equal(source.includes("Proxy configuration is prepared for Runtime Adapter; endpoint evidence remains required."), true);
  assert.equal(source.includes("Diagnostic-only requirement collects evidence without spoofing or enforcement."), true);
});

test("default browser carriers registry sanitizes diagnostics output", () => {
  const requiredTerms = [
    "sanitizeCarrierValue",
    "expectedValue: sanitizeCarrierValue",
    "actualValue: options.actualValue === undefined ? undefined : sanitizeCarrierValue",
    "[REDACTED]"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Carrier result output must include ${requiredTerm}`);
  }
});
