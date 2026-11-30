import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { register } from "tsx/esm/api";
register();
const audit = await import("../src/diagnostics-center/operational-audit.ts");

test("mobile launch refusal audit roundtrips only the exact safe failed field/code pairing", () => {
  const event = { id: "mobile-failure", kind: "profile-operation", profileId: "profile", action: "failure", status: "failed", occurredAt: new Date(), errorCode: "MP_BRIDGE_MOBILE_UNAVAILABLE", context: { field: "schema.mobile" } };
  const created = audit.createOperationalAudit(event);
  assert.deepEqual(audit.parseOperationalAudit(audit.serializeOperationalAudit(created)), created);
  const row = audit.operationalLaunchLogProjection(created);
  assert.equal(row.context.field, "schema.mobile"); assert.match(row.detail, /qualified native Browser Carriers/u);
  assert.equal(audit.operationalAuditProjection(created).errorCode, event.errorCode);
  for (const patch of [
    { action: "launch" }, { status: "running" }, { kind: "proxy-operation", action: "proxy.check" },
    { context: { field: "schema.browser.userAgent" } }, { context: { field: "private" } },
    { errorCode: "MP_BRIDGE_IDENTITY_TEXT_UNSUPPORTED" }, { errorCode: "MP_OTHER" },
    { context: { field: "schema.mobile", payload: "private" } }
  ]) assert.throws(() => audit.createOperationalAudit({ ...event, ...patch }), /corrupt or unsupported/u);
});


test("native mobile readiness failures expose static audited reasons without configuration values", async () => {
  const { RuntimeNativeConfigurationError } = await import("../src/runtime-adapter/model.ts");
  for (const reason of ["unsupported", "mismatch", "unavailable"]) {
    const error = new RuntimeNativeConfigurationError(reason, "mobile.android");
    const event = audit.createOperationalAudit({ id: `native-${reason}`, kind: "profile-operation", profileId: "profile", action: "failure", status: "failed", occurredAt: new Date(), errorCode: error.code, message: "private-model-value" });
    const stored = audit.serializeOperationalAudit(event), row = audit.operationalLaunchLogProjection(event);
    assert.equal(row.errorCode, `MP_RUNTIME_MOBILE_${reason.toUpperCase()}`);
    assert.match(row.detail, /native Android simulation|Native Android simulation/u);
    assert.equal(JSON.stringify(stored).includes("private-model-value"), false);
    assert.equal(JSON.stringify(row).includes("private-model-value"), false);
    assert.throws(() => audit.createOperationalAudit({ ...event, context: { field: "schema.mobile" } }));
  }
});
