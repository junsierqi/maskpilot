import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "fingerprint-core", "index.ts"), "utf8");
const schemaBlock = source.slice(source.indexOf("export interface FingerprintSchema"), source.indexOf("export interface DeviceProfileCatalogEntry"));

test("fingerprint schema includes current desktop surface intent groups", () => {
  const requiredTerms = [
    "FontTextProfile",
    "NetworkProfile",
    "CapabilityProfile",
    "canvasNoise",
    "audioNoise",
    "webgpu",
    "expectedFamilies",
    "clientRects",
    "webRtc",
    "portGuard",
    "portAllowlist",
    "mediaDevices",
    "speechVoices",
    "highSignalApis",
    "permissions"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Fingerprint Core must define ${requiredTerm}`);
  }
});

test("fingerprint surface intent defaults and validation are explicit", () => {
  const requiredTerms = [
    "Default old fingerprints to stable",
    "Default old fingerprints to off",
    "Default old fingerprints to disabled",
    "Default old fingerprints from the selected device catalog entry",
    "Default old fingerprints to an empty permission list",
    "ports must be integers from 1 through 65535",
    "schema.capabilities.permissions.state"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Fingerprint Core must document or validate ${requiredTerm}`);
  }
});

test("fingerprint surface intent schema does not use carrier mechanism fields", () => {
  const forbiddenTerms = ["carrierStrategy", "patch", "hook", "inject", "cdp", "args", "proxy"];

  for (const forbiddenTerm of forbiddenTerms) {
    assert.equal(schemaBlock.includes(forbiddenTerm), false, `FingerprintSchema must not include ${forbiddenTerm}`);
  }
});
