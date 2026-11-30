import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("projection routes enforce scopes before invoking ports and report unavailable dependencies", () => {
  const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { createInMemoryAutomationProfilePort, createLocalAutomationService } from "./src/automation-api/index.ts";
    let calls = 0;
    const service = createLocalAutomationService({
      profilePort: createInMemoryAutomationProfilePort(),
      fingerprintPort: { list: async () => { calls += 1; return []; }, update: async () => ({}) },
      tokenScopes: { limited: ["discovery:read"], reader: ["management:read", "fingerprint:read", "diagnostics:read"] }
    });
    const paths = ["fingerprint-templates", "browser-storage", "diagnostics", "runtime-settings", "launch-logs", "audit-events"];
    for (const path of paths) {
      const denied = await service.handle({ method: "GET", path: "/v1/" + path, headers: { "x-maskpilot-token": "limited", "x-maskpilot-request-id": "scope-audit" } });
      assert.equal(denied.status, 403);
      assert.equal(denied.headers["x-maskpilot-request-id"], "scope-audit");
      assert.equal(calls, 0);
    }
    const allowed = await service.handle({ method: "GET", path: "/v1/fingerprint-templates", headers: { "x-maskpilot-token": "reader" } });
    assert.equal(allowed.status, 200);
    assert.equal(calls, 1);
    const unavailable = await service.handle({ method: "GET", path: "/v1/diagnostics", headers: { "x-maskpilot-token": "reader" } });
    assert.equal(unavailable.status, 503);
    assert.equal(unavailable.body.error.code, "MP_AUTOMATION_UNAVAILABLE");
    console.log("scope enforcement and unavailable projection ports passed");
  `], { encoding: "utf8", timeout: 20000 });
  assert.match(output, /scope enforcement and unavailable projection ports passed/);
});
