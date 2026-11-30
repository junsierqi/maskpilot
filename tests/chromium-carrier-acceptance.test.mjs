import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// These IDs have independent same-kernel acceptance; additions are not promoted here.
const common = [
  "runtime-config-component", "ua-client-hints-native", "locale-time-native", "webgl-canvas-native",
  "font-worker-native", "screen-metrics-native", "webrtc-block-native", "webgpu-policy-native",
  "hardware-numbers-native", "audio-policy-native", "native-proxy-authentication", "native-speech-voices",
  "native-pdf-policy", "native-media-devices", "native-client-rects", "native-local-port-guard",
  "native-optional-hardware-visibility", "identity-presence-and-platform", "fixed-geolocation",
  "native-identity-coherence", "unicode-renderer-configuration", "cookie-store-readiness",
  "managed-startup-before-session-restore", "native-do-not-track", "native-media-metadata",
  "geolocation-service-boundary", "native-gpu-constraints", "native-android-mobile"
];
const additional149 = ["api-compatibility", "native-json-compatibility", "requesting-origin-permission-scope",
  "float-canvas-coherence", "native-cookie-schema-upgrade"];
const inventory = major => JSON.parse(readFileSync(`browser/chromium/patchsets/chromium-${major}/patch-carriers.json`, "utf8"));

test("source-only known carrier acceptance metadata retains independently qualified per-kernel states", () => {
  for (const major of [122, 149]) {
    const records = inventory(major).records;
    for (const suffix of [...common, ...(major === 149 ? additional149 : [])]) {
      const id = `chromium-${major}-${suffix}`, record = records.find(row => row.id === id);
      assert.ok(record, id);
      assert.equal(record.target.majorVersion, major, id);
      assert.ok(record.verification.length > 0, id);
      for (const entry of record.verification) assert.equal(entry.status, "passed", `${id}/${entry.kind}`);
      assert.deepEqual(record.unverifiedFacts, [], id);
    }
  }
});

test("qualified bounded JSON compatibility retains its explicit unsupported-control scope", () => {
  const record = inventory(149).records.find(row => row.id === "chromium-149-native-json-compatibility");
  assert.match(record.runtimeAdapterImpact, /unescaped control-character/);
  assert.match(record.runtimeAdapterImpact, /intentionally unsupported/);
  assert.match(record.runtimeAdapterImpact, /canonical.*JSON/);
});
