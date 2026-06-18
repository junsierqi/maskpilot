import { createExecutionPlan } from "../src/browser-bridge/index.js";
import {
  createCarrierExecutorRegistry,
  createCarrierResult,
  executeCarrierRequirements,
  type CarrierExecutionContext,
  type CarrierExecutionResult,
  type CarrierExecutor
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

const registry = createCarrierExecutorRegistry([hookExecutor]);
const results = await executeCarrierRequirements(registry, plan.requirements, context);

results satisfies readonly CarrierExecutionResult[];
