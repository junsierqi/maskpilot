import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

function readProjectFile(...pathParts) {
  return readFileSync(join(process.cwd(), ...pathParts), "utf8");
}

const governanceFiles = [
  ["AGENTS.md"],
  ["CONTRIBUTING.md"],
  ["docs", "engineering", "00-project-charter.md"],
  ["docs", "engineering", "01-architecture-overview.md"],
  ["docs", "engineering", "02-module-boundaries.md"],
  ["docs", "engineering", "03-development-rules.md"],
  ["docs", "engineering", "04-testing-and-acceptance.md"],
  ["docs", "engineering", "chromium-bridge-architecture.md"]
];

test("governance requires MaskPilot-owned Chromium build for product fingerprint acceptance", () => {
  for (const pathParts of governanceFiles) {
    const relativePath = pathParts.join("/");
    const content = readProjectFile(...pathParts);

    assert.match(content, /MaskPilot-owned Chromium/, `${relativePath} must name the product Chromium ownership rule`);
  }

  const acceptance = readProjectFile("docs", "engineering", "04-testing-and-acceptance.md");
  assert.match(acceptance, /System Chrome, third-party Chromium, Playwright bundled browsers, Puppeteer bundled browsers, or downloaded browser binaries/, "acceptance docs must reject non-product browser binaries");
  assert.match(acceptance, /cannot make a fingerprint behavior accepted/, "acceptance docs must forbid non-product browser acceptance");
});

test("governance separates carrier mechanism from Chromium source implementation location", () => {
  const bridgeDoc = readProjectFile("docs", "engineering", "chromium-bridge-architecture.md");
  const developmentRules = readProjectFile("docs", "engineering", "03-development-rules.md");

  assert.match(bridgeDoc, /Patch is not the only carrier category that can touch Chromium source/);
  assert.match(bridgeDoc, /Hook and inject carriers can also be implemented inside Chromium source/);
  assert.match(developmentRules, /Carrier categories do not define where code is implemented/);
  assert.match(developmentRules, /runtime-level or Chromium-source-level/);
});

test("chromium source and build paths are local configuration, not committed developer paths", () => {
  const combined = governanceFiles.map((pathParts) => readProjectFile(...pathParts)).join("\n");
  const forbiddenWindowsPath = ["C:", "chromium.org", "chromium"].join("\\");
  const forbiddenPortablePath = ["C:", "chromium.org", "chromium"].join("/");

  assert.match(combined, /Chromium source roots, build output roots, and product executable paths are local configuration/);
  assert.equal(combined.includes(forbiddenWindowsPath), false);
  assert.equal(combined.includes(forbiddenPortablePath), false);
});

test("current chromium patchset baseline is version-scoped and not a permanent product lock", () => {
  const patchsetRoot = join(process.cwd(), "browser", "chromium", "patchsets");
  const patchsetDirs = readdirSync(patchsetRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name);
  const metadata = JSON.parse(readProjectFile("browser", "chromium", "patchsets", "chromium-122", "patch-carriers.json"));

  assert.deepEqual(patchsetDirs.sort(), ["chromium-122", "chromium-149"]);
  assert.equal(metadata.versionScopedPathPattern, "browser/chromium/patchsets/chromium-{chromiumMajor}/");
  assert.equal(metadata.target.majorVersion, 122);
  assert.equal(metadata.versionPolicy.isPermanentProductLock, false);
  assert.match(metadata.versionPolicy.meaning, /Future Chromium major versions require their own patchset directory/);
});
