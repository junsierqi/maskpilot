import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "browser-storage", "index.ts"), "utf8");

test("browser storage defines snapshot and live operation services", () => {
  const requiredTerms = [
    "BrowserStorageService",
    "BrowserStorageRuntimePort",
    "BrowserStorageActionResult",
    "createBrowserStorageService",
    "createInMemoryBrowserStorageRepository",
    "requireRuntime",
    "importCookies",
    "exportCookies",
    "clear"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Browser Storage must define ${requiredTerm}`);
  }
});

test("browser storage redacts sensitive storage values", () => {
  assert.equal(source.includes("redactCookieSnapshot"), true);
  assert.equal(source.includes("redactSiteStorageBundle"), true);
  assert.equal(source.includes("[REDACTED]"), true);
});

test("browser storage operations do not import runtime implementation or fingerprint concepts", () => {
  assert.equal(source.includes("../runtime-adapter/"), false, "Browser Storage must use a runtime port only");
  assert.equal(source.includes("../fingerprint-core/"), false, "Browser Storage must not import fingerprint data");
  assert.equal(source.includes("Fingerprint"), false, "Browser Storage must not define fingerprint concepts");
});

test("browser storage live operations require an active runtime port", () => {
  assert.equal(source.includes("operation requires an active runtime port"), true);
  assert.equal(source.includes("running MaskPilot profile session"), true);
});
