import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "browser-bridge", "index.ts"), "utf8");

test("browser bridge maps expanded fingerprint surfaces into requirements", () => {
  const requiredRequirementIds = [
    "identity.platform",
    "hardware.concurrency",
    "hardware.deviceMemory",
    "graphics.canvasNoise",
    "graphics.audioNoise",
    "graphics.webgpu",
    "fontText.expectedFamilies",
    "fontText.clientRects",
    "media.pdfViewer",
    "media.mediaDevices",
    "media.speechVoices",
    "media.highSignalApis",
    "capabilities.permissions",
    "network.webRtc",
    "network.portGuard",
    "context.propagation"
  ];

  for (const requirementId of requiredRequirementIds) {
    assert.equal(source.includes(`"${requirementId}"`), true, `Browser Bridge must map ${requirementId}`);
  }
});

test("browser bridge owns carrier category selection without executing carriers", () => {
  const selectorTerms = [
    "noiseCarrier",
    "webGpuCarrier",
    "clientRectsCarrier",
    "visibilityCarrier",
    "mediaDevicesCarrier",
    "speechVoicesCarrier",
    "highSignalApiCarrier",
    "permissionsCarrier",
    "webRtcCarrier",
    "portGuardCarrier"
  ];

  for (const selectorTerm of selectorTerms) {
    assert.equal(source.includes(selectorTerm), true, `Browser Bridge must define ${selectorTerm}`);
  }

  assert.equal(source.includes("createRuntimeScriptCarrierExecutor"), false);
  assert.equal(source.includes("executeCarrierRequirement"), false);
});

test("browser bridge validates carrier taxonomy owner inputs and diagnostics metadata", () => {
  const validationTerms = [
    "supportedBridgeGroups",
    "supportedCarrierKinds",
    "supportedProductInputOwners",
    "bridge group",
    "product input owner",
    "carrier requirement",
    "Browser Storage requirement needs a Browser Storage input",
    "diagnostic.observable",
    "diagnostic.evidenceSource"
  ];

  for (const validationTerm of validationTerms) {
    assert.equal(source.includes(validationTerm), true, `Browser Bridge validation must include ${validationTerm}`);
  }
});
