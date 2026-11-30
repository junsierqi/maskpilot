import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const repoRoot = process.cwd();
const englishReadme = readText("docs", "user", "en", "README.md");
const chineseReadme = readText("docs", "user", "zh-CN", "README.md");
const englishGuide = readText("docs", "user", "en", "chromium-build-and-patch-guide.md");
const chineseGuide = readText("docs", "user", "zh-CN", "chromium-build-and-patch-guide.md");

test("localized user documentation links the Chromium build and patch guide", () => {
  assert.match(englishReadme, /chromium-build-and-patch-guide\.md/);
  assert.match(chineseReadme, /chromium-build-and-patch-guide\.md/);
});

test("Chromium user guides document the required product runtime workflow", () => {
  for (const source of [englishGuide, chineseGuide]) {
    for (const required of [
      "npm run chromium:paths",
      "npm run chromium:verify-patches",
      "npm run chromium:apply-patches",
      "npm run chromium:build",
      "npm run chromium:package",
      "npm run chromium:verify-runtime",
      "npm run desktop:install-electron",
      "npm run desktop:verify-electron",
      "npm run desktop:electron",
      "browser/chromium/patchsets/chromium-{major}/",
      "config/chromium/chromium-paths.local.json"
    ]) {
      assert.equal(source.includes(required), true, `guide must document ${required}`);
    }
  }
});

test("Chromium user guides distinguish Electron shell download from product Chromium", () => {
  for (const source of [englishGuide, chineseGuide]) {
    assert.equal(source.includes("Electron"), true);
    assert.equal(source.includes("packaged MaskPilot Chromium"), true);
  }
});

test("Chromium user guides preserve architecture vocabulary and local path rules", () => {
  for (const source of [englishGuide, chineseGuide]) {
    for (const required of ["Browser Bridge", "Browser Carriers", "Runtime Adapter", "packaged MaskPilot Chromium"]) {
      assert.equal(source.includes(required), true, `guide must include ${required}`);
    }

    assert.equal(source.includes("C:/chromium.org/"), false);
    assert.equal(source.includes("D:/code/"), false);
  }
});

function readText(...pathParts) {
  return readFileSync(join(repoRoot, ...pathParts), "utf8");
}
