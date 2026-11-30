import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const expectedModuleDirs = [
  "automation-api",
  "browser-bridge",
  "browser-carriers",
  "browser-storage",
  "desktop-ui",
  "diagnostics-center",
  "fingerprint-core",
  "persistence",
  "profile-core",
  "proxy-core",
  "runtime-adapter",
  "runtime-settings",
  "workspace-core"
].sort();

const forbiddenModuleDirs = [
  "browser-carrier",
  "carrier",
  "carrier-layer",
  "carriers",
  "persistence-infrastructure",
  "storage",
  "storage-layer",
  "storage-state"
];

test("source directories use approved module paths", () => {
  const srcPath = join(process.cwd(), "src");
  const actualModuleDirs = readdirSync(srcPath, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  assert.deepEqual(actualModuleDirs, expectedModuleDirs);

  for (const forbiddenDir of forbiddenModuleDirs) {
    assert.equal(actualModuleDirs.includes(forbiddenDir), false);
  }
});
