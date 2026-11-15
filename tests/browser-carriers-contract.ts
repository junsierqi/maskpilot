import { createExecutionPlan } from "../src/browser-bridge/index.js";
import {
  buildChromiumPatchsetGovernance,
  buildFingerprintRuntimeScriptManifest,
  createBaselineCarrierExecutor,
  createCarrierExecutorRegistry,
  createCarrierResult,
  createDefaultCarrierExecutorRegistry,
  createRuntimeScriptCarrierExecutor,
  createRuntimeScriptPayload,
  executeCarrierRequirements,
  validateChromiumPatchCarrierRecord,
  type CarrierExecutionContext,
  type CarrierExecutionResult,
  type CarrierExecutor,
  type ChromiumPatchCarrierRecord,
  type ChromiumPatchsetGovernance,
  type RuntimeScriptManifest,
  type RuntimeScriptPayload
} from "../src/browser-carriers/index.js";
import { createFingerprint } from "../src/fingerprint-core/index.js";

const fingerprint = createFingerprint({
  id: "fingerprint-1",
  name: "Desktop"
});

const plan = createExecutionPlan({
  profileId: "profile-1",
  fingerprint: {
    id: fingerprint.id,
    schemaVersion: fingerprint.schemaVersion,
    schema: fingerprint.schema
  },
  runtimeSettings: {
    id: "runtime-settings-1",
    target: "chromium",
    headless: false
  },
  requestedAt: new Date("2026-01-01T00:00:00.000Z")
});

const context: CarrierExecutionContext = {
  planId: plan.id,
  profileId: plan.profileId,
  target: plan.target,
  runtimeSessionId: "runtime-session-1"
};

const hookExecutor: CarrierExecutor = {
  kind: "hook",
  execute: async (requirement) =>
    createCarrierResult(requirement, "applied", {
      actualValue: requirement.expectedValue
    })
};

const registry = createCarrierExecutorRegistry([createRuntimeScriptCarrierExecutor("inject"), hookExecutor]);
const results = await executeCarrierRequirements(registry, plan.requirements, context);
const defaultResults = await executeCarrierRequirements(createDefaultCarrierExecutorRegistry(), plan.requirements, context);
const failedResults = await executeCarrierRequirements(
  createCarrierExecutorRegistry([createBaselineCarrierExecutor("hook", "failed", "test failure")]),
  [plan.requirements[0]],
  context
);

results satisfies readonly CarrierExecutionResult[];
defaultResults satisfies readonly CarrierExecutionResult[];
failedResults satisfies readonly CarrierExecutionResult[];
buildFingerprintRuntimeScriptManifest() satisfies RuntimeScriptManifest;
createRuntimeScriptPayload(plan.requirements[0]) satisfies RuntimeScriptPayload;

const patchRecord: ChromiumPatchCarrierRecord = {
  id: "patch-ua-native-122",
  capability: "User agent and browser version",
  inputOwner: "Fingerprint Core",
  bridgeGroup: "Identity Bridge",
  runtimeAdapterImpact: "Runtime Adapter must launch a Chromium build containing this version-scoped patchset.",
  diagnosticsEvidence: ["JS UA", "request user agent header", "Client Hints"],
  reopenCondition: "Reopen when Chromium changes UA or Client Hints native behavior.",
  target: {
    browserFamily: "chromium",
    majorVersion: 122,
    patchsetPath: "browser/chromium/patchsets/chromium-122/"
  },
  verification: [
    {
      kind: "local-unit",
      command: "npm test",
      required: true,
      status: "passed"
    },
    {
      kind: "patch-apply",
      command: "npm run chromium:verify-patches",
      required: true,
      status: "passed"
    },
    {
      kind: "chromium-build",
      command: "autoninja -C out/MaskPilot chrome",
      required: true,
      status: "unverified",
      unverifiedReason: "Chromium source tree is not present in this repository."
    },
    {
      kind: "runtime-evidence",
      command: "run product browser diagnostics for the patched capability",
      required: true,
      status: "unverified",
      unverifiedReason: "Patched Chromium build artifact is not present."
    }
  ],
  unverifiedFacts: [
    {
      id: "chromium-source-missing",
      fact: "Chromium source tree is not present in this repository.",
      reason: "Patch build verification requires external Chromium source checkout."
    }
  ]
};

buildChromiumPatchsetGovernance([patchRecord]) satisfies ChromiumPatchsetGovernance;
buildChromiumPatchsetGovernance([
  {
    ...patchRecord,
    id: "patch-cookie-readiness-122",
    capability: "Cookie store readiness",
    inputOwner: "Browser Storage",
    bridgeGroup: "Runtime Bridge",
    diagnosticsEvidence: ["Cookie initialization"]
  },
  {
    ...patchRecord,
    id: "patch-managed-startup-122",
    capability: "Managed startup selection",
    inputOwner: "Runtime Settings",
    bridgeGroup: "Runtime Bridge",
    diagnosticsEvidence: ["Startup navigation"]
  }
]) satisfies ChromiumPatchsetGovernance;
validateChromiumPatchCarrierRecord(patchRecord) satisfies readonly string[];
