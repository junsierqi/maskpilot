import { createBrowserControlExecutionPlan, createExecutionPlan, type BrowserBridgeInput } from "../src/browser-bridge/index.js";
import { createCarrierExecutorRegistry, createCarrierResult } from "../src/browser-carriers/index.js";
import { createFingerprint } from "../src/fingerprint-core/index.js";
import {
  createInMemoryRuntimeSessionRepository,
  createRuntimeExecutionBridge,
  createRuntimeSession,
  markRuntimeSessionRunning,
  stopRuntimeSession,
  type RuntimeAdapter,
  type RuntimeControlPort,
  type RuntimeControlResult,
  type RuntimeEvent,
  type RuntimeExecutionBridge,
  type RuntimeLaunchResult
} from "../src/runtime-adapter/index.js";

const now = new Date("2026-01-01T00:00:00.000Z");
const fingerprint = createFingerprint({ id: "fingerprint-1", name: "Desktop", now });
const configuration = {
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
  requestedAt: now
} satisfies BrowserBridgeInput;
const plan = createExecutionPlan(configuration);
const events: RuntimeEvent[] = [];

const adapter: RuntimeAdapter = {
  kind: "chromium",
  async launch(request) {
    return createRuntimeSession({
      request,
      processId: 1234,
      cdpEndpoint: "ws://127.0.0.1:9222/devtools/browser/session"
    });
  },
  async shutdown(sessionId, requestedAt) {
    const session = await sessions.read(sessionId);
    if (!session) throw new Error("missing session");
    return stopRuntimeSession(session, requestedAt);
  },
  async status(sessionId) {
    return sessions.read(sessionId);
  },
  async attachCdp(session, requestedAt) {
    return {
      sessionId: session.id,
      cdpEndpoint: session.cdpEndpoint ?? "",
      attachedAt: requestedAt,
      status: session.cdpEndpoint ? "attached" : "failed"
    };
  }
};
const sessions = createInMemoryRuntimeSessionRepository();
const control: RuntimeControlPort = {
  async execute(session, request) {
    return {
      sessionId: session.id,
      profileId: request.plan.profileId,
      action: request.plan.control.action.action,
      status: "completed",
      data: {
        page: "ready"
      },
      redactedFields: []
    };
  }
};
const bridge = createRuntimeExecutionBridge({
  adapter,
  sessions,
  control,
  carrierRegistry: createCarrierExecutorRegistry([
    {
      kind: "hook",
      async execute(requirement) {
        return createCarrierResult(requirement, "applied", { actualValue: requirement.expectedValue });
      }
    }
  ]),
  events: {
    async record(event) {
      events.push(event);
    }
  }
});

bridge satisfies RuntimeExecutionBridge;

const launched = await bridge.launch({
  sessionId: "runtime-session-1",
  plan,
  adapterKind: "chromium",
  requestedAt: now
});

launched satisfies RuntimeLaunchResult;

await sessions.save(markRuntimeSessionRunning(launched.session, now));

const controlResult = await bridge.control({
  plan: createBrowserControlExecutionPlan({
    configuration, actionId: "control-1", sessionId: launched.session.id, launchPlanId: plan.id,
    intent: { profileId: plan.profileId, action: { action: "type", selector: "input", text: "secret" }, requestedAt: now }
  })
});

controlResult satisfies RuntimeControlResult;
await bridge.status(launched.session.id);
await bridge.shutdown(launched.session.id, now);
await bridge.listByProfile(plan.profileId);
events satisfies RuntimeEvent[];
