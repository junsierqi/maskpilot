import { createExecutionPlan } from "../src/browser-bridge/index.js";
import { createCarrierExecutorRegistry, createCarrierResult } from "../src/browser-carriers/index.js";
import { createFingerprint } from "../src/fingerprint-core/index.js";
import {
  applyExecutionPlanWithCarriers,
  attachRuntimeCdp,
  buildChromiumLaunchArgs,
  createRuntimeSession,
  failRuntimeSession,
  proxyLaunchArgs,
  runtimeEvent,
  stopRuntimeSession,
  type RuntimeCdpAttachment,
  type RuntimeEvent,
  type RuntimeLaunchResult,
  type RuntimeSession
} from "../src/runtime-adapter/index.js";

const now = new Date("2026-01-01T00:00:00.000Z");
const fingerprint = createFingerprint({ id: "fingerprint-1", name: "Desktop" });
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
    headless: false,
    allowedCarriers: ["patch", "hook", "inject", "cdp", "args", "proxy", "config-only", "diagnostic-only"]
  },
  requestedAt: now
});
const proxiedPlan = createExecutionPlan({
  profileId: "profile-1",
  fingerprint: {
    id: fingerprint.id,
    schemaVersion: fingerprint.schemaVersion,
    schema: fingerprint.schema
  },
  proxy: {
    id: "proxy-1",
    mode: "http",
    endpoint: "http://127.0.0.1:18080"
  },
  runtimeSettings: {
    id: "runtime-settings-1",
    target: "chromium",
    headless: false,
    allowedCarriers: ["patch", "hook", "inject", "cdp", "args", "proxy", "config-only", "diagnostic-only"]
  },
  requestedAt: now
});

const session = createRuntimeSession({
  request: {
    sessionId: "runtime-session-1",
    plan,
    adapterKind: "chromium",
    cdpPort: 9222,
    requestedAt: now
  },
  processId: 123,
  cdpEndpoint: "ws://127.0.0.1:9222/devtools/browser/session"
});

session satisfies RuntimeSession;
stopRuntimeSession(session, now) satisfies RuntimeSession;
failRuntimeSession(session, { reason: "timeout", message: "Timed out." }, now) satisfies RuntimeSession;
runtimeEvent(session, "launch-started", "info", "Launch started.", undefined, now) satisfies RuntimeEvent;
attachRuntimeCdp(session, now) satisfies RuntimeCdpAttachment;

const registry = createCarrierExecutorRegistry([
  {
    kind: "hook",
    async execute(requirement) {
      return createCarrierResult(requirement, "applied", { actualValue: requirement.expectedValue });
    }
  }
]);

await applyExecutionPlanWithCarriers({ session, plan, registry }) satisfies RuntimeLaunchResult;
const proxiedArgs = buildChromiumLaunchArgs({
  plan: proxiedPlan,
  profileId: "profile-1",
  userDataDir: "/tmp/profile-1",
  cdpPort: 9222,
  startupUrl: "about:blank"
});
proxiedArgs satisfies readonly string[];
proxyLaunchArgs(proxiedPlan) satisfies readonly string[];
if (!proxiedArgs.includes("--proxy-server=http://127.0.0.1:18080")) {
  throw new Error("Runtime Adapter must launch Chromium with the Browser Bridge proxy endpoint.");
}
