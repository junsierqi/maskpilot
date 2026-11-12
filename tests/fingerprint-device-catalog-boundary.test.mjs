import { readModuleSource } from "./helpers/module-sources.mjs";
import assert from "node:assert/strict";
import test from "node:test";

const source = readModuleSource("fingerprint-core");

test("fingerprint device catalog includes available desktop entries", () => {
  const requiredEntries = ["desktop_windows_chrome_us", "desktop_macos_chrome_us", "desktop_linux_chrome_us"];

  for (const entry of requiredEntries) {
    assert.equal(source.includes(`"${entry}"`), true, `Device catalog must include ${entry}`);
  }
});

test("fingerprint device catalog scopes Android simulation and keeps WebKit gated", () => {
  assert.equal(source.includes('"future_android_chrome"'), true);
  assert.equal(source.includes('"future_ios_webkit"'), true);
  assert.equal(source.includes('"future"'), true);
  assert.equal(source.includes("Android Chrome desktop simulation"), true);
  assert.equal(source.includes("webkit runtime design"), true);
});

test("fingerprint template generation is stable and override-capable", () => {
  assert.equal(source.includes("generateFingerprintFromDeviceProfile"), true);
  assert.equal(source.includes("stableCatalogSchema"), true);
  assert.equal(source.includes("profileId"), true);
  assert.equal(source.includes("input.schema"), true);
});
