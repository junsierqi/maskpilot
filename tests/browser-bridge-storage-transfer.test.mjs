import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { tsImport } from "tsx/esm/api";
const { createFingerprint } = await tsImport("../src/fingerprint-core/index.ts", import.meta.url);
const { createProfileStorageTransferPlan, BrowserBridgeValidationError } = await tsImport("../src/browser-bridge/index.ts", import.meta.url);

test("storage transfer plans retain owner binding and stable fingerprint identity without launch execution", () => {
  const fingerprint = createFingerprint({ id: "retained-fingerprint-id", name: "Fixture" });
  const configuration = { profileId: "owning-profile", fingerprint, browserStorage: { id: "owned-storage" }, runtimeSettings: { id: "settings", target: "chromium", headless: false } };
  for (const direction of ["export", "import"]) {
    const plan = createProfileStorageTransferPlan(configuration, direction);
    assert.equal(plan.profileId, configuration.profileId);
    assert.deepEqual(plan.storageTransfer, { direction, browserStorageId: "owned-storage", fingerprintId: fingerprint.id });
    assert.equal(plan.target, "chromium"); assert.ok(plan.requirements.length);
    assert.equal(plan.control, undefined);
  }
  assert.throws(() => createProfileStorageTransferPlan({ ...configuration, browserStorage: undefined }, "export"), BrowserBridgeValidationError);
  assert.throws(() => createProfileStorageTransferPlan(configuration, "unexpected"), BrowserBridgeValidationError);
});
