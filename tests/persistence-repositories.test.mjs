import "../scripts/artifacts/environment.mjs";
import { readModuleSource } from "./helpers/module-sources.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readModuleSource("persistence");

test("persistence repositories cover all datasets", () => {
  const requiredTerms = [
    "createInMemoryPersistenceRepository",
    "createInMemoryPersistenceRepositories",
    "createPersistenceRecord",
    "checkRepositoryIntegrity",
    "profiles",
    "fingerprints",
    "browserStorage",
    "proxies",
    "runtimeSettings",
    "diagnosticReports",
    "launchLogs",
    "auditEvents"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Persistence must define ${requiredTerm}`);
  }
});

test("persistence repositories expose redacted reads without owning product logic", () => {
  assert.equal(source.includes("getRedacted"), true, "Repository must expose redacted single-record reads");
  assert.equal(source.includes("listRedacted"), true, "Repository must expose redacted list reads");
  assert.equal(source.includes("../profile-core/"), false, "Persistence must not import Profile Core");
  assert.equal(source.includes("../fingerprint-core/"), false, "Persistence must not import Fingerprint Core");
  assert.equal(source.includes("../browser-carriers/"), false, "Persistence must not import Browser Carriers");
});
