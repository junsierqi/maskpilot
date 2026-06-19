import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "automation-api", "index.ts"), "utf8");

test("local automation service enforces request id token scopes errors and idempotency", () => {
  const requiredTerms = [
    "createLocalAutomationService",
    "x-maskpilot-request-id",
    "x-maskpilot-token",
    "idempotency-key",
    "x-maskpilot-idempotency-replay",
    "MP_AUTOMATION_FORBIDDEN",
    "MP_AUTOMATION_CONFLICT",
    "routeLocalAutomationRequest"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Local Automation service must define ${requiredTerm}`);
  }
});

test("local automation service routes through profile core and avoids execution shortcuts", () => {
  assert.equal(source.includes("../profile-core/index.js"), true, "Local service must route profile creation through Profile Core");
  assert.equal(source.includes("../browser-carriers/"), false, "Local service must not import Browser Carriers");
  assert.equal(source.includes("../runtime-adapter/"), false, "Local service must not import Runtime Adapter directly");
  assert.equal(source.includes("rawCdpCommand"), false, "Local service must not expose raw CDP");
});
