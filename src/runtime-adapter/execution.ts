import { type RuntimeAdapter, RuntimeAdapterError, RuntimeNativeConfigurationError, RuntimeCookieStoreUnavailableError, RuntimeProcessExitError, RuntimeNativeShutdownError, type RuntimeControlPort, type RuntimeControlResult, type RuntimeEvent, type RuntimeEventKind, type RuntimeEventSink, type RuntimeExecutionBridge, type RuntimeLaunchRequest, type RuntimeLaunchResult, type RuntimeSession, type RuntimeSessionId, type RuntimeSessionRepository } from "./model.js";
import { failRuntimeSession, markRuntimeSessionRunning, runtimeEvent } from "./sessions.js";
import { type CarrierExecutorRegistry, createCarrierResult, type BrowserCarrierRuntimePort, type CarrierExecutionContext, executeCarrierRequirements } from "../browser-carriers/index.js";
import { assertBrowserControlExecutionPlan, type ExecutionPlan, type BrowserControlExecutionPlan } from "../browser-bridge/index.js";
import { ChromiumBrowserControlError } from "./browser-control.js";
import { ChromiumCommandTimeoutError } from "./chromium-connection.js";

export function createRuntimeExecutionBridge(input: {
  readonly adapter: RuntimeAdapter;
  readonly carrierRegistry: CarrierExecutorRegistry;
  readonly sessions: RuntimeSessionRepository;
  readonly control?: RuntimeControlPort;
  readonly events?: RuntimeEventSink;
}): RuntimeExecutionBridge {
  return {
    async cookies(request) {
      const session = await input.adapter.status(request.sessionId);
      if (!session || session.status !== "running") throw new RuntimeAdapterError("Cookie operations require a running MaskPilot Profile.", ["runtime is unavailable"]);
      if (session.profileId !== request.profileId) throw new RuntimeAdapterError("Cookie operation belongs to a different Profile.", ["profileId must match the owned session"]);
      if (!input.adapter.cookies) throw new RuntimeAdapterError("Runtime Adapter does not provide live Cookie operations.", ["cookie runtime port is unavailable"]);
      return input.adapter.cookies(session, request);
    },
    async observe(sessionId, request) {
      const session = await input.adapter.status(sessionId);
      if (!session || session.status !== "running") throw new Error("No running product browser session is available.");
      if (!input.adapter.observe) throw new Error("Runtime Adapter does not provide browser observations.");
      const snapshot = await input.adapter.observe(session, request);
      const current = await input.adapter.status(sessionId);
      if (!current || current.status !== "running") throw new Error("The product browser stopped during observation.");
      if (snapshot.sessionId !== session.id || snapshot.profileId !== session.profileId || snapshot.planId !== session.planId) {
        throw new Error("Browser observation does not match the owned runtime session.");
      }
      return snapshot;
    },
    async launch(request) {
      const launchStarted = runtimeEventFromRequest(request, "launch-started", "info", "MaskPilot runtime launch started.");
      await input.events?.record(launchStarted);
      const deferStartup = Boolean(input.adapter.completeLaunch);
      const launched = await input.adapter.launch({ ...request, ...(deferStartup ? { deferStartupUntilCarriers: true } : {}) });
      assertRuntimeSessionMatchesRequest(launched, request);
      await input.sessions.save(launched);

      let result: RuntimeLaunchResult;
      try {
        result = await applyExecutionPlanWithCarriers({
          session: launched,
          plan: request.plan,
          registry: input.carrierRegistry,
          runtime: input.adapter.carrierRuntime?.(launched)
        });
      } catch {
        const failed = failRuntimeSession(launched, { reason: "failed-start", message: "Browser Carrier execution failed.", code: "MP_RUNTIME_CARRIER_FAILED" });
        result = { session: failed, carrierResults: [], events: [runtimeEvent(failed, "launch-failed", "error", "Browser Carrier execution failed.")] };
      }
      if (result.session.status === "running" && deferStartup && input.adapter.completeLaunch) {
        try { await input.adapter.completeLaunch(result.session); }
        catch (error) {
          const requirement = error instanceof RuntimeNativeConfigurationError
            ? request.plan.requirements.find(requirement => requirement.id === error.requirementId) : undefined;
          const nativeError = requirement && error instanceof RuntimeNativeConfigurationError ? error : undefined;
          const storageError = error instanceof RuntimeCookieStoreUnavailableError ? error : undefined;
          const message = nativeError?.message ?? storageError?.message ?? "Product startup navigation failed.";
          const failed = failRuntimeSession(result.session, { reason: "failed-start", message, code: nativeError?.code ?? storageError?.code ?? "MP_RUNTIME_STARTUP_FAILED" });
          const carrierResults = requirement && nativeError
            ? [...result.carrierResults.filter(row => row.requirementId !== requirement.id), createCarrierResult(requirement, "failed", { error: message })]
            : result.carrierResults;
          result = { ...result, session: failed, carrierResults, events: [...result.events, runtimeEvent(failed, "launch-failed", "error", message)] };
        }
      }
      await input.sessions.save(result.session);
      if (result.session.status !== "running") {
        try {
          const released = await input.adapter.shutdown(result.session.id, request.requestedAt);
          assertRuntimeSessionMatchesCurrent(released, result.session);
          if (released.status !== "stopped") throw new RuntimeAdapterError("Failed-start runtime cleanup was not confirmed.", ["adapter did not report a stopped session"]);
        } catch (error) {
          // These typed failures confirm native exit without claiming durable cleanup.
          const cleanupError = error instanceof RuntimeNativeShutdownError ? new RuntimeNativeShutdownError()
            : error instanceof RuntimeProcessExitError ? new RuntimeProcessExitError(error.reason) : undefined;
          if (!cleanupError) throw error;
          const cleanupEvent = runtimeEvent(result.session, "launch-failed", "error", cleanupError.message,
            { phase: "failed-start-cleanup", errorCode: cleanupError.code });
          result = { ...result, events: [...result.events, { ...cleanupEvent, id: `${cleanupEvent.id}:cleanup` }] };
        }
      }

      for (const event of result.events) {
        await input.events?.record(event);
      }

      await input.events?.record(runtimeEvent(
        result.session,
        result.session.status === "running" ? "launch-ready" : "launch-failed",
        result.session.status === "running" ? "info" : "error",
        result.session.status === "running" ? "MaskPilot runtime launch is ready." : "MaskPilot runtime launch failed."
      ));

      return {
        ...result,
        events: [launchStarted, ...result.events]
      };
    },
    async shutdown(sessionId, requestedAt) {
      const current = await requireRuntimeSession(input.sessions, sessionId);
      const stopped = await input.adapter.shutdown(sessionId, requestedAt);
      assertRuntimeSessionMatchesCurrent(stopped, current);
      await input.sessions.save(stopped);
      if (stopped.status === "crashed") {
        await input.events?.record(runtimeEvent(stopped, "crashed", "error", "MaskPilot runtime session exited abnormally.", undefined, requestedAt));
        throw new RuntimeProcessExitError();
      }
      if (stopped.status !== "stopped") throw new RuntimeAdapterError("Runtime shutdown was not confirmed.", ["adapter did not report a stopped session"]);
      await input.events?.record(runtimeEvent(stopped, "stopped", "info", "MaskPilot runtime session stopped.", undefined, requestedAt));
      return stopped;
    },
    async status(sessionId) {
      const stored = await input.sessions.read(sessionId);
      const live = await input.adapter.status(sessionId);
      if (live) {
        await input.sessions.save(live);
        if (live.status === "crashed" && stored?.status !== "crashed") {
          await input.events?.record(runtimeEvent(live, "crashed", "error", "MaskPilot runtime session exited abnormally."));
        }
        return live;
      }

      return stored;
    },
    async control(request) {
      const plan = request.plan;
      assertBrowserControlExecutionPlan(plan);
      const session = requireRunningRuntimeSession(await input.adapter.status(plan.control.sessionId), plan);
      const action = plan.control.action.action;
      const base = { sessionId: session.id, profileId: session.profileId, action, actionPlanId: plan.id,
        redactedFields: action === "type" ? ["text"] : action === "evaluateJson" ? ["expression", "evaluation.value"] : action === "screenshot" ? ["screenshot.data"] : [] };
      let result: RuntimeControlResult;
      try {
        if (input.control) result = await input.control.execute(session, request);
        else if (input.adapter.control) result = { ...base, status: "completed", data: await input.adapter.control(session, plan) };
        else result = { ...base, status: "failed", code: "MP_BROWSER_RUNTIME_UNAVAILABLE", message: "Runtime control port is not configured." };
        if (result.sessionId !== session.id || result.profileId !== session.profileId || result.action !== action || !["completed", "failed"].includes(result.status)) {
          throw new Error("Control result ownership differs from its plan.");
        }
        const live = await input.adapter.status(session.id);
        if (!live || live.status !== "running" || live.planId !== session.planId || live.profileId !== session.profileId) {
          result = { ...base, status: "failed", code: "MP_BROWSER_RUNTIME_UNAVAILABLE", message: "The Profile stopped during browser control; the action may have taken effect." };
        }
      } catch (error) {
        result = { ...base, status: "failed", code: error instanceof ChromiumBrowserControlError ? error.code : error instanceof ChromiumCommandTimeoutError ? "MP_BROWSER_ACTION_TIMEOUT" : "MP_BROWSER_RUNTIME_UNAVAILABLE",
          message: error instanceof ChromiumBrowserControlError ? error.message : error instanceof ChromiumCommandTimeoutError ? "Browser control timed out; the action may have taken effect." : "Browser control could not complete in the owned Profile; the action may have taken effect.",
          ...(error instanceof ChromiumBrowserControlError && error.data ? { data: error.data } : {}) };
      }
      const carrierResult = createCarrierResult(plan.requirements[0], result.status === "completed" ? "applied" : "failed", {
        actualValue: { action, status: result.status }
      });
      await input.events?.record(runtimeEvent(session, "control-action", result.status === "completed" ? "info" : "warning", `Runtime control ${action} ${result.status}.`, {
        action, actionPlanId: plan.id, status: result.status
      }, plan.createdAt));
      return { ...result, actionPlanId: plan.id, launchPlanId: session.planId, carrierResult };
    },
    async listByProfile(profileId) {
      return input.sessions.listByProfile(profileId);
    }
  };
}

export async function applyExecutionPlanWithCarriers(input: {
  readonly session: RuntimeSession;
  readonly plan: ExecutionPlan;
  readonly registry: CarrierExecutorRegistry;
  readonly runtime?: BrowserCarrierRuntimePort;
}): Promise<RuntimeLaunchResult> {
  const context: CarrierExecutionContext = {
    planId: input.plan.id,
    profileId: input.plan.profileId,
    target: input.plan.target,
    runtimeSessionId: input.session.id,
    ...(input.runtime ? { runtime: input.runtime } : {})
  };
  const carrierResults = await executeCarrierRequirements(input.registry, input.plan.requirements, context);
  const failed = carrierResults.filter((result) => result.status === "failed");
  const session = failed.length > 0
    ? failRuntimeSession(input.session, {
        reason: "failed-start",
        message: "One or more carrier requirements failed.",
        code: "MP_RUNTIME_CARRIER_FAILED"
      })
    : markRuntimeSessionRunning(input.session);

  return {
    session,
    carrierResults,
    events: [
      runtimeEvent(session, "carrier-results", failed.length > 0 ? "error" : "info", "Browser Carriers returned execution results.", {
        prepared: carrierResults.filter((result) => result.status === "prepared").length,
        applied: carrierResults.filter((result) => result.status === "applied").length,
        failed: failed.length,
        skipped: carrierResults.filter((result) => result.status === "skipped").length,
        unsupported: carrierResults.filter((result) => result.status === "unsupported").length
      })
    ]
  };
}

export function runtimeEventFromRequest(
  request: RuntimeLaunchRequest,
  kind: RuntimeEventKind,
  severity: RuntimeEvent["severity"],
  message: string
): RuntimeEvent {
  return {
    id: `${request.sessionId}:${kind}:${request.requestedAt.toISOString()}`,
    sessionId: request.sessionId,
    profileId: request.plan.profileId,
    planId: request.plan.id,
    kind,
    createdAt: request.requestedAt,
    severity,
    message
  };
}

export function assertRuntimeSessionMatchesRequest(session: RuntimeSession, request: RuntimeLaunchRequest): void {
  if (session.id !== request.sessionId || session.profileId !== request.plan.profileId || session.planId !== request.plan.id) {
    throw new RuntimeAdapterError("Runtime adapter returned a session outside the requested MaskPilot launch boundary.", [
      "session id, profile id, and plan id must match the launch request"
    ]);
  }
}

export function assertRuntimeSessionMatchesCurrent(session: RuntimeSession, current: RuntimeSession): void {
  if (session.id !== current.id || session.profileId !== current.profileId || session.planId !== current.planId) {
    throw new RuntimeAdapterError("Runtime adapter returned a session outside the tracked MaskPilot session boundary.", [
      "session id, profile id, and plan id must match the tracked session"
    ]);
  }
}

export async function requireRuntimeSession(repository: RuntimeSessionRepository, sessionId: RuntimeSessionId): Promise<RuntimeSession> {
  const session = await repository.read(sessionId);
  if (!session) {
    throw new RuntimeAdapterError("Runtime session was not found.", [`session not found: ${sessionId}`]);
  }

  return session;
}

export function requireRunningRuntimeSession(
  session: RuntimeSession | undefined,
  plan: BrowserControlExecutionPlan
): RuntimeSession {
  if (!session || session.status !== "running") {
    throw new RuntimeAdapterError("Runtime control requires a running MaskPilot profile session.", ["runtime is unavailable"]);
  }
  if (session.profileId !== plan.profileId || session.planId !== plan.control.launchPlanId || session.id !== plan.control.sessionId) {
    throw new RuntimeAdapterError("Runtime control request is attached to a different profile.", [
      "runtime control profileId must match the active session"
    ]);
  }

  return session;
}
