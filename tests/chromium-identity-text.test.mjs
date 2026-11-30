import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { register } from "tsx/esm/api";
register();
const { createFingerprint } = await import("../src/fingerprint-core/index.ts");
const { createExecutionPlan, ChromiumIdentityTextError } = await import("../src/browser-bridge/index.ts");
const { createOperationalAudit, operationalLaunchLogProjection } = await import("../src/diagnostics-center/operational-audit.ts");
const plan = fingerprint => createExecutionPlan({ profileId: "profile", fingerprint, runtimeSettings: { id: "settings", target: "chromium", headless: true } });

test("Chromium identity text rejects unrepresentable target values while Core preserves editable records", () => {
  const cases = [
    ...["\0", "\r", "\n", "\ud800", "\udfff"].map(text => ["browser.userAgent", { userAgent: `Controlled private${text} Chrome/126.0.0.0` }]),
    ...["品牌", "bad\tbrand", "bad\rbrand", "bad\0brand"].map(brand => ["browser.clientHintsBrands", { clientHintsBrands: [{ brand, version: "126" }] }]),
    ["browser.clientHintsBrands", { clientHintsBrands: [{ brand: "Controlled", version: "版本" }] }],
    ["browser.clientHintsPlatform", { clientHintsPlatform: "平台" }]
  ];
  for (const [field, browser] of cases) {
    const fingerprint = createFingerprint({ id: "fingerprint", name: "Editable", schema: { browser } });
    for (const [key, value] of Object.entries(browser)) assert.deepEqual(fingerprint.schema.browser[key], value);
    assert.throws(() => plan(fingerprint), error => error instanceof ChromiumIdentityTextError && error.field === field && !error.message.includes("private"));
  }
  for (const userAgent of ["Controlled Chrome/126.0.0.0", "Controlled café 😀 Chrome/126.0.0.0"]) {
    assert.ok(plan(createFingerprint({ id: "valid", name: "Valid", schema: { browser: { userAgent, clientHintsBrands: [{ brand: 'Controlled "Brand\\', version: "126" }], clientHintsPlatformVersion: "", clientHintsArchitecture: "", clientHintsBitness: "" } } })));
  }
});

test("identity field error projections admit only bounded metadata for the matching failed operation", () => {
  const base = { id: "failure", kind: "profile-operation", profileId: "profile", action: "failure", status: "failed", occurredAt: new Date(), errorCode: "MP_BRIDGE_IDENTITY_TEXT_UNSUPPORTED", context: { field: "browser.userAgent" } };
  const record = createOperationalAudit({ ...base, message: "private-UA", userAgent: "private-UA" });
  assert.match(operationalLaunchLogProjection(record).detail, /browser\.userAgent consistently/);
  assert.ok(!JSON.stringify(record).includes("private-UA"));
  for (const patch of [{ context: { field: "private-UA" } }, { errorCode: "MP_RUNTIME_STARTUP_FAILED" }, { action: "launch" }, { status: "running" }, { context: { field: "browser.userAgent", reason: "private" } }]) {
    assert.throws(() => createOperationalAudit({ ...base, ...patch }));
  }
});
