import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "automation-api", "index.ts"), "utf8");

test("sdk examples cover public automation contract areas", () => {
  const requiredKinds = [
    "management",
    "browser-control",
    "agent-tool",
    "diagnostics",
    "error",
    "scope",
    "idempotency"
  ];

  for (const requiredKind of requiredKinds) {
    assert.equal(source.includes(`kind: "${requiredKind}"`), true, `SDK examples must cover ${requiredKind}`);
  }
});

test("sdk examples mirror namespace schema errors scopes and idempotency", () => {
  const requiredTerms = [
    "AUTOMATION_API_NAMESPACE",
    "AUTOMATION_API_SCHEMA_VERSION",
    "MP_AUTOMATION_FORBIDDEN",
    "browser-control:run",
    "Idempotency-Key",
    "x-maskpilot-idempotency-replay",
    "structured JSON"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `SDK examples must include ${requiredTerm}`);
  }
});

test("sdk examples use maskpilot profile paths and do not become product truth", () => {
  assert.equal(source.includes("Profile paths are MaskPilot-managed"), true);
  assert.equal(source.includes("external Chrome"), true);
  assert.equal(source.includes('sourceOfTruth: "Automation API contract"'), true);
  assert.equal(source.includes("sourceOfTruth: \"SDK\""), false, "SDK examples must not become product truth");
});
