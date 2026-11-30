import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const patchsetDirectory = join(process.cwd(), "browser", "chromium", "patchsets", "chromium-122");
const patchsetMetadataPath = join(patchsetDirectory, "patch-carriers.json");
const patchsetMetadata = JSON.parse(readFileSync(patchsetMetadataPath, "utf8"));

test("chromium patchset artifact uses version-scoped path", () => {
  assert.equal(existsSync(join(patchsetDirectory, "README.md")), true);
  assert.equal(patchsetMetadata.versionScopedPathPattern, "browser/chromium/patchsets/chromium-{chromiumMajor}/");
  assert.equal(patchsetMetadata.target.browserFamily, "chromium");
  assert.equal(patchsetMetadata.target.majorVersion, 122);
  assert.equal(patchsetMetadata.target.patchsetPath, "browser/chromium/patchsets/chromium-122/");
});

test("chromium patchset records include required ownership and evidence fields", () => {
  assert.equal(patchsetMetadata.module, "Browser Carriers");
  assert.equal(patchsetMetadata.carrierKind, "patch");
  assert.equal(patchsetMetadata.records.length >= 3, true);

  for (const record of patchsetMetadata.records) {
    assert.equal(typeof record.id, "string");
    const owners = {
      "chromium-122-native-proxy-authentication": "Proxy Core",
      "chromium-122-cookie-store-readiness": "Browser Storage",
      "chromium-122-portable-local-storage": "Browser Storage",
      "chromium-122-native-profile-dictionaries": "Browser Storage",
      "chromium-122-managed-startup-before-session-restore": "Runtime Settings",
      "chromium-122-native-windows-network-sandbox": "Runtime Settings",
      "chromium-122-private-debugger-capability": "Runtime Settings",
      "chromium-122-authenticated-native-shutdown": "Runtime Settings",
      "chromium-122-native-storage-shutdown": "Runtime Settings",
      "chromium-122-windows-application-icon": "Runtime Settings"
    };
    assert.equal(record.inputOwner, Object.hasOwn(owners, record.id) ? owners[record.id] : "Fingerprint Core");
    assert.equal(typeof record.capability, "string");
    assert.equal(typeof record.bridgeGroup, "string");
    assert.equal(typeof record.runtimeAdapterImpact, "string");
    assert.equal(record.diagnosticsEvidence.length > 0, true);
    assert.equal(typeof record.reopenCondition, "string");
    assert.equal(record.target.patchsetPath, "browser/chromium/patchsets/chromium-122/");
  }
});

test("chromium patchset records separate verification layers", () => {
  for (const record of patchsetMetadata.records) {
    const kinds = record.verification.map((item) => item.kind);

    assert.equal(kinds.includes("local-unit"), true);
    assert.equal(kinds.includes("patch-apply"), true);
    assert.equal(kinds.includes("chromium-build"), true);
    assert.equal(kinds.includes("runtime-evidence"), true);
  }
});

test("chromium patchset records make unavailable evidence explicit", () => {
  for (const record of patchsetMetadata.records) {
    const hasUnverifiedVerification = record.verification.some((item) => item.status === "unverified");

    if (hasUnverifiedVerification) {
      assert.equal(record.unverifiedFacts.length > 0, true);
      assert.equal(
        record.unverifiedFacts.every((item) => typeof item.fact === "string" && item.fact.trim().length > 0 && typeof item.reason === "string" && item.reason.trim().length > 0),
        true,
        "patch records must state each unverified fact and its concrete reason"
      );
    } else {
      assert.equal(record.verification.every((item) => item.status === "passed"), true);
      assert.deepEqual(record.unverifiedFacts, []);
    }
  }
});
