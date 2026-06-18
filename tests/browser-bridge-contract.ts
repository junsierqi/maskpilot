import { createFingerprint } from "../src/fingerprint-core/index.js";
import {
  createExecutionPlan,
  type BrowserBridgeInput,
  type BrowserBridgeValidationIssue,
  type CarrierRequirement,
  type ExecutionPlan,
  validateExecutionPlan
} from "../src/browser-bridge/index.js";

const fingerprint = createFingerprint({
  id: "fingerprint-1",
  name: "Desktop"
});

const input: BrowserBridgeInput = {
  profileId: "profile-1",
  fingerprint: {
    id: fingerprint.id,
    schemaVersion: fingerprint.schemaVersion,
    schema: fingerprint.schema
  },
  browserStorage: {
    id: "browser-storage-1"
  },
  proxy: {
    id: "proxy-1",
    mode: "http",
    endpoint: "127.0.0.1:8080"
  },
  runtimeSettings: {
    id: "runtime-settings-1",
    target: "chromium",
    headless: false,
    allowedCarriers: ["hook", "cdp", "args", "proxy"]
  },
  requestedAt: new Date("2026-01-01T00:00:00.000Z")
};

const plan = createExecutionPlan(input);

plan satisfies ExecutionPlan;
plan.requirements satisfies readonly CarrierRequirement[];
validateExecutionPlan(input, plan) satisfies readonly BrowserBridgeValidationIssue[];
