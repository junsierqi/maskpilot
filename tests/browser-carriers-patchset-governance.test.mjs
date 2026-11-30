import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "browser-carriers", "index.ts"), "utf8");

test("patchset governance requires ownership, bridge, runtime, diagnostics, and reopen gates", () => {
  const requiredTerms = [
    "inputOwner",
    "Fingerprint Core",
    "bridgeGroup",
    "runtimeAdapterImpact",
    "diagnosticsEvidence",
    "reopenCondition"
  ];

  for (const term of requiredTerms) {
    assert.equal(source.includes(term), true, `Patch governance must include ${term}`);
  }
});

test("patchset governance requires version-scoped patchset paths", () => {
  assert.equal(source.includes("browser/chromium/patchsets/chromium-{chromiumMajor}/"), true);
  assert.equal(source.includes("target.patchsetPath must include the Chromium major version"), true);
});

test("patchset governance separates verification layers and unverified facts", () => {
  const requiredTerms = ["local-unit", "patch-apply", "chromium-build", "runtime-evidence", "unverifiedFacts", "unverifiedReason"];

  for (const term of requiredTerms) {
    assert.equal(source.includes(term), true, `Patch governance must include ${term}`);
  }
});
