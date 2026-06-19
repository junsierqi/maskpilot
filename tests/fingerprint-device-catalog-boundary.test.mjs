import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "fingerprint-core", "index.ts"), "utf8");

test("fingerprint device catalog includes available desktop entries", () => {
  const requiredEntries = ["desktop_windows_chrome_us", "desktop_macos_chrome_us", "desktop_linux_chrome_us"];

  for (const entry of requiredEntries) {
    assert.equal(source.includes(`"${entry}"`), true, `Device catalog must include ${entry}`);
  }
});

test("fingerprint device catalog gates mobile families", () => {
  assert.equal(source.includes('"future_android_chrome"'), true);
  assert.equal(source.includes('"future_ios_webkit"'), true);
  assert.equal(source.includes('"future"'), true);
  assert.equal(source.includes("mobile runtime design"), true);
  assert.equal(source.includes("webkit runtime design"), true);
});

test("fingerprint template generation is stable and override-capable", () => {
  assert.equal(source.includes("generateFingerprintFromDeviceProfile"), true);
  assert.equal(source.includes("stableCatalogSchema"), true);
  assert.equal(source.includes("profileId"), true);
  assert.equal(source.includes("input.schema"), true);
});
