import { spawn, type ChildProcess } from "node:child_process";
import { access, mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { createServer } from "node:net";
import { writeChromiumRuntimeConfiguration } from "./chromium-runtime-config.js";
import { writeChromiumProxyAuthentication } from "./chromium-proxy-auth.js";
import type { ChromiumProxyCredentials } from "../browser-carriers/chromium-proxy-auth.js";
import { chromiumRenderingArgs, chromiumSwitchName } from "./chromium-launch-arguments.js";
import { resolveRuntimeProfileDirectory, type RuntimeProfileDirectoryBinding } from "./profile-directory.js";
import { chromiumDisplayConfiguration } from "../browser-carriers/chromium-runtime-config.js";
import { chromiumWebRtcLaunchArgs } from "../browser-carriers/chromium-network.js";
import { collectChromiumBrowserSnapshot, type RuntimeBrowserSnapshot } from "./browser-snapshot.js";
import { executeChromiumCookieOperation, type RuntimeCookieRequest, type RuntimeCookieResult } from "./browser-cookies.js";
import { openChromiumConnection, withChromiumConnection, type ChromiumConnection } from "./chromium-connection.js";
import { ChromiumBrowserControlError, executeChromiumBrowserControl } from "./browser-control.js";
import { assertBrowserControlExecutionPlan, type BrowserControlExecutionPlan, type ExecutionPlan, type ProfileBrowserAction } from "../browser-bridge/index.js";
import {
  executeCarrierRequirements,
  createCarrierResult,
  type CarrierExecutionContext,
  type CarrierExecutionResult,
  type BrowserCarrierRuntimePort,
  type CarrierExecutorRegistry
} from "../browser-carriers/index.js";

export const runtimeAdapterModule = "Runtime Adapter";
export { RuntimeProfileDirectoryError } from "./profile-directory.js";
export const RUNTIME_ADAPTER_SCHEMA_VERSION = 1 as const;

export type RuntimeSessionId = string;
export type RuntimeSessionStatus = "starting" | "running" | "stopping" | "stopped" | "failed" | "crashed" | "timeout";
export type RuntimeStopReason = "normal-stop" | "failed-start" | "carrier-failure" | "crash" | "timeout";
export type RuntimeAdapterKind = "chromium" | "playwright" | "puppeteer" | "desktop";
export type RuntimeEventKind = "launch-started" | "launch-failed" | "launch-ready" | "carrier-results" | "control-action" | "stopped" | "crashed" | "timeout";
export type RuntimeControlActionKind = ProfileBrowserAction["action"];

export interface RuntimeLaunchRequest {
  readonly sessionId: RuntimeSessionId;
  readonly plan: ExecutionPlan;
  readonly adapterKind: RuntimeAdapterKind;
  readonly executablePath?: string;
  readonly userDataDir?: string;
  readonly userDataRoot?: string;
  readonly profileDirectoryBindings?: readonly RuntimeProfileDirectoryBinding[];
  readonly downloadDirectory?: string;
  readonly runtimeConfigPath?: string;
  readonly proxyCredentials?: ChromiumProxyCredentials;
  readonly launchArgs?: readonly string[];
  readonly startupUrl?: string;
  readonly deferStartupUntilCarriers?: boolean;
  readonly cdpPort?: number;
  readonly requestedAt: Date;
}

export interface RuntimeSession {
  readonly id: RuntimeSessionId;
  readonly schemaVersion: typeof RUNTIME_ADAPTER_SCHEMA_VERSION;
  readonly profileId: string;
  readonly planId: string;
  readonly adapterKind: RuntimeAdapterKind;
  readonly targetBrowser: ExecutionPlan["target"];
  readonly status: RuntimeSessionStatus;
  readonly processId?: number;
  readonly cdpEndpoint?: string;
  readonly cdpPort?: number;
  readonly startedAt: Date;
  readonly downloadDirectory?: string;
  readonly updatedAt: Date;
  readonly directoryNotice?: string;
  readonly endedAt?: Date;
  readonly failure?: RuntimeFailure;
}

export interface RuntimeFailure {
  readonly reason: RuntimeStopReason;
  readonly message: string;
  readonly code?: string;
}

export interface RuntimeLaunchResult {
  readonly session: RuntimeSession;
  readonly carrierResults: readonly CarrierExecutionResult[];
  readonly events: readonly RuntimeEvent[];
}

export interface RuntimeEvent {
  readonly id: string;
  readonly sessionId: RuntimeSessionId;
  readonly profileId: string;
  readonly planId: string;
  readonly kind: RuntimeEventKind;
  readonly createdAt: Date;
  readonly severity: "info" | "warning" | "error";
  readonly message: string;
  readonly data?: Record<string, unknown>;
}

export interface RuntimeSessionRepository {
  readonly save: (session: RuntimeSession) => Promise<void>;
  readonly read: (sessionId: RuntimeSessionId) => Promise<RuntimeSession | undefined>;
  readonly listByProfile: (profileId: string) => Promise<readonly RuntimeSession[]>;
}

export interface RuntimeEventSink {
  readonly record: (event: RuntimeEvent) => Promise<void>;
}

export interface RuntimeControlRequest {
  readonly plan: BrowserControlExecutionPlan;
}

export interface RuntimeControlResult {
  readonly sessionId: RuntimeSessionId;
  readonly profileId: string;
  readonly action: RuntimeControlActionKind;
  readonly status: "completed" | "failed";
  readonly data?: Record<string, unknown>;
  readonly redactedFields: readonly string[];
  readonly message?: string;
  readonly code?: string;
  readonly actionPlanId?: string;
  readonly launchPlanId?: string;
  readonly carrierResult?: CarrierExecutionResult;
}

export interface RuntimeControlPort {
  readonly execute: (session: RuntimeSession, request: RuntimeControlRequest) => Promise<RuntimeControlResult>;
}

export interface RuntimeCdpAttachment {
  readonly sessionId: RuntimeSessionId;
  readonly cdpEndpoint: string;
  readonly attachedAt: Date;
  readonly status: "attached" | "failed";
  readonly message?: string;
}

export interface RuntimeAdapter {
  readonly kind: RuntimeAdapterKind;
  readonly launch: (request: RuntimeLaunchRequest) => Promise<RuntimeSession>;
  readonly shutdown: (sessionId: RuntimeSessionId, requestedAt: Date) => Promise<RuntimeSession>;
  readonly status: (sessionId: RuntimeSessionId) => Promise<RuntimeSession | undefined>;
  readonly attachCdp: (session: RuntimeSession, requestedAt: Date) => Promise<RuntimeCdpAttachment>;
  readonly carrierRuntime?: (session: RuntimeSession) => BrowserCarrierRuntimePort;
  readonly completeLaunch?: (session: RuntimeSession) => Promise<void>;
  readonly observe?: (session: RuntimeSession) => Promise<RuntimeBrowserSnapshot>;
  readonly cookies?: (session: RuntimeSession, request: RuntimeCookieRequest) => Promise<RuntimeCookieResult>;
  readonly control?: (session: RuntimeSession, plan: BrowserControlExecutionPlan) => Promise<Record<string, unknown>>;
}

export interface RuntimeExecutionBridge {
  readonly launch: (request: RuntimeLaunchRequest) => Promise<RuntimeLaunchResult>;
  readonly shutdown: (sessionId: RuntimeSessionId, requestedAt: Date) => Promise<RuntimeSession>;
  readonly status: (sessionId: RuntimeSessionId) => Promise<RuntimeSession | undefined>;
  readonly control: (request: RuntimeControlRequest) => Promise<RuntimeControlResult>;
  readonly listByProfile: (profileId: string) => Promise<readonly RuntimeSession[]>;
  readonly observe: (sessionId: RuntimeSessionId) => Promise<RuntimeBrowserSnapshot>;
  readonly cookies: (request: RuntimeCookieRequest) => Promise<RuntimeCookieResult>;
}

export function createInMemoryRuntimeSessionRepository(): RuntimeSessionRepository {
  const sessions = new Map<RuntimeSessionId, RuntimeSession>();

  return {
    async save(session) {
      sessions.set(session.id, session);
    },
    async read(sessionId) {
      return sessions.get(sessionId);
    },
    async listByProfile(profileId) {
      return Array.from(sessions.values()).filter((session) => session.profileId === profileId);
    }
  };
}

export function createChromiumProcessRuntimeAdapter(input: {
  readonly sessions?: RuntimeSessionRepository;
  readonly defaultExecutablePath?: string;
  readonly defaultUserDataRoot?: string;
  readonly defaultRuntimeConfigRoot?: string;
  readonly defaultStartupUrl?: string;
  readonly extraLaunchArgs?: readonly string[];
}): RuntimeAdapter {
  const processes = new Map<RuntimeSessionId, ChildProcess>();
  const knownSessions = new Map<RuntimeSessionId, RuntimeSession>();
  const managedConfigurations = new Map<RuntimeSessionId, string>();
  const managedProxyAuthentication = new Map<RuntimeSessionId, string>();
  const controlConnections = new Map<RuntimeSessionId, Promise<ChromiumConnection>>();
  const deferredStartup = new Map<RuntimeSessionId, string>();
  const permissionBindings = new Map<RuntimeSessionId, { readonly connection: ChromiumConnection; readonly release: () => void }>();
  const permissionConnectionFailures = new Map<RuntimeSessionId, Promise<void>>();
  const stoppingSessions = new Set<RuntimeSessionId>();

  function releasePermissionBinding(sessionId: string) {
    permissionBindings.get(sessionId)?.release();
    permissionBindings.delete(sessionId);
  }

  async function handlePermissionConnectionLoss(session: RuntimeSession, connection: ChromiumConnection) {
    if (permissionBindings.get(session.id)?.connection !== connection) return;
    releasePermissionBinding(session.id);
    const child = processes.get(session.id);
    if (!child || await waitForChromiumExit(child)) return;
    await terminateChromiumProcess(child);
    const current = knownSessions.get(session.id);
    if (current && current.status !== "stopped" && !stoppingSessions.has(session.id)) knownSessions.set(session.id, failRuntimeSession(current, {
      reason: "carrier-failure", code: "MP_RUNTIME_PERMISSION_CONNECTION_LOST", message: "Native permission connection was lost."
    }));
    await cleanupConfiguration(session.id);
  }

  function bindPermissionConnection(session: RuntimeSession, connection: ChromiumConnection) {
    if (permissionBindings.has(session.id)) return;
    const release = connection.onClose(() => {
      if (!stoppingSessions.has(session.id)) startPermissionConnectionFailure(session, connection);
    });
    permissionBindings.set(session.id, { connection, release });
  }

  function startPermissionConnectionFailure(session: RuntimeSession, connection: ChromiumConnection) {
    if (permissionConnectionFailures.has(session.id)) return;
    const failure = handlePermissionConnectionLoss(session, connection);
    permissionConnectionFailures.set(session.id, failure);
    void failure.then(() => {
      if (permissionConnectionFailures.get(session.id) === failure) permissionConnectionFailures.delete(session.id);
    }).catch(() => { /* Retain failed cleanup so status cannot authorize another launch. */ });
  }

  async function releaseControlConnection(sessionId: string): Promise<void> {
    releasePermissionBinding(sessionId);
    const pending = controlConnections.get(sessionId);
    controlConnections.delete(sessionId);
    try { (await pending)?.close(); }
    catch { /* Failed openings have no active connection to release. */ }
  }

  async function controlConnection(session: RuntimeSession): Promise<ChromiumConnection> {
    if (permissionConnectionFailures.has(session.id)) throw new Error("Native permission connection is unavailable.");
    const current = controlConnections.get(session.id);
    if (current) {
      const connection = await current;
      if (!connection.isClosed()) return connection;
      if (permissionBindings.has(session.id)) throw new Error("Native permission connection is unavailable.");
      if (controlConnections.get(session.id) !== current) return controlConnection(session);
      controlConnections.delete(session.id);
    }
    const opening = openChromiumConnection(session, "browser");
    controlConnections.set(session.id, opening);
    try {
      const connection = await opening;
      if (!processes.has(session.id)) {
        connection.close();
        throw new Error("The owned product process stopped during connection setup.");
      }
      return connection;
    } catch (error) {
      if (controlConnections.get(session.id) === opening) controlConnections.delete(session.id);
      throw error;
    }
  }

  async function cleanupConfiguration(sessionId: string) {
    deferredStartup.delete(sessionId);
    const authenticationPath = managedProxyAuthentication.get(sessionId);
    if (authenticationPath) {
      await rm(authenticationPath, { force: true });
      managedProxyAuthentication.delete(sessionId);
    }
    const path = managedConfigurations.get(sessionId);
    if (!path) return;
    await rm(path, { force: true });
    managedConfigurations.delete(sessionId);
  }

  return {
    kind: "chromium",
    carrierRuntime(session) {
      return {
        async setPermission(command) {
          const owned = knownSessions.get(session.id);
          if (!owned || owned.status !== "running" || owned.profileId !== session.profileId || owned.planId !== session.planId ||
              owned.processId !== session.processId || !processes.has(owned.id)) {
            throw new RuntimeAdapterError("Permission configuration requires an owned running browser.", ["owned runtime is unavailable"]);
          }
          const connection = await controlConnection(owned);
          bindPermissionConnection(owned, connection);
          await connection.send("Browser.setPermission", { ...command });
        }
      };
    },
    async completeLaunch(session) {
      const url = deferredStartup.get(session.id);
      if (url === undefined) return;
      const owned = knownSessions.get(session.id);
      if (!owned || owned.status !== "running" || owned.profileId !== session.profileId || owned.planId !== session.planId || !processes.has(owned.id)) {
        throw new RuntimeAdapterError("Startup navigation requires an owned running browser.", ["owned runtime is unavailable"]);
      }
      await withChromiumConnection(owned, "page", connection => connection.send("Page.navigate", { url }));
      deferredStartup.delete(session.id);
    },
    observe: collectChromiumBrowserSnapshot,
    cookies: executeChromiumCookieOperation,
    async control(session, plan) {
      assertBrowserControlExecutionPlan(plan);
      const owned = requireRunningRuntimeSession(knownSessions.get(session.id), plan);
      if (!processes.has(owned.id)) throw new RuntimeAdapterError("Browser control requires an owned active process.", ["owned process is unavailable"]);
      return executeChromiumBrowserControl(owned, plan, await controlConnection(owned));
    },
    async launch(request) {
      let child: ChildProcess | undefined;
      try {
        const executablePath = resolveRequiredPath(request.executablePath ?? input.defaultExecutablePath, "executablePath");
        if (request.userDataDir !== undefined && request.userDataRoot !== undefined) {
          throw new RuntimeAdapterError("Specify either an explicit user data directory or a Profile directory root.", ["userDataDir and userDataRoot are mutually exclusive"]);
        }
        const directory: { readonly path: string; readonly notice?: string } = request.userDataDir !== undefined
          ? { path: resolve(request.userDataDir) }
          : await resolveRuntimeProfileDirectory({ profileId: request.plan.profileId,
            userDataRoot: request.userDataRoot ?? input.defaultUserDataRoot ?? "runtime/profiles", bindings: request.profileDirectoryBindings });
        const userDataDir = directory.path;
        const launchArgs = [...(input.extraLaunchArgs ?? []), ...(request.launchArgs ?? [])];
        const requestedPort = [...launchArgs].reverse().find((arg) => arg.startsWith("--remote-debugging-port="))?.split("=")[1];
        if (requestedPort !== undefined && (!/^\d+$/u.test(requestedPort) || Number(requestedPort) > 65535)) {
          throw new RuntimeAdapterError("Remote debugging port is invalid.", ["port must be an integer between 0 and 65535"]);
        }
        const port = request.cdpPort ?? Number(requestedPort ?? 0);
        if (!Number.isInteger(port) || port < 0 || port > 65535) {
          throw new RuntimeAdapterError("Remote debugging port is invalid.", ["port must be an integer between 0 and 65535"]);
        }
        const cdpPort = await getAvailablePort(port);
        await access(executablePath);
        await mkdir(userDataDir, { recursive: true });
        const runtimeConfigPath = request.runtimeConfigPath
          ? resolve(request.runtimeConfigPath)
          : await writeChromiumRuntimeConfiguration(request.plan, input.defaultRuntimeConfigRoot ?? join(userDataDir, "maskpilot-config"));
        if (!request.runtimeConfigPath) managedConfigurations.set(request.sessionId, runtimeConfigPath);
        if (runtimeConfigPath) {
          await mkdir(dirname(runtimeConfigPath), { recursive: true });
          await access(runtimeConfigPath);
        }

        const proxyAuthenticationPath = await writeChromiumProxyAuthentication(request.plan, request.proxyCredentials, join(userDataDir, "maskpilot-auth"));
        if (proxyAuthenticationPath) managedProxyAuthentication.set(request.sessionId, proxyAuthenticationPath);
        const startupUrl = request.startupUrl ?? input.defaultStartupUrl ?? "about:blank";
        const args = buildChromiumLaunchArgs({
          plan: request.plan,
          profileId: request.plan.profileId,
          userDataDir,
          cdpPort,
          runtimeConfigPath,
          proxyAuthenticationPath,
          startupUrl: request.deferStartupUntilCarriers ? "about:blank" : startupUrl,
          extraArgs: launchArgs.filter((arg) => !arg.startsWith("--remote-debugging-port="))
        });
        child = spawn(executablePath, args, {
          detached: false,
          stdio: ["ignore", "ignore", "pipe"],
          windowsHide: false
        });
        const launchedProcess = child;
        await new Promise<void>((complete, reject) => {
          launchedProcess.once("spawn", complete);
          launchedProcess.once("error", reject);
        });
        await waitForChromiumReady(launchedProcess, cdpPort);

        const session = markRuntimeSessionRunning({
          ...createRuntimeSession({
            request: {
              ...request,
              cdpPort,
              runtimeConfigPath,
              downloadDirectory: resolve(request.downloadDirectory ?? join(userDataDir, "Downloads"))
            },
            processId: child.pid,
            cdpEndpoint: `http://127.0.0.1:${cdpPort}`
          }),
          ...(directory.notice ? { directoryNotice: directory.notice } : {})
        });

        knownSessions.set(request.sessionId, session);
        processes.set(request.sessionId, child);
        if (request.deferStartupUntilCarriers && startupUrl !== "about:blank") deferredStartup.set(request.sessionId, startupUrl);
        child.once("exit", () => {
          processes.delete(request.sessionId);
          void releaseControlConnection(request.sessionId);
          void cleanupConfiguration(request.sessionId).catch(() => {
            // Retain the path for a subsequent status/Stop cleanup attempt.
          });
        });

        return session;
      } catch (error) {
        try {
          if (child) await terminateChromiumProcess(child);
        } finally {
          await cleanupConfiguration(request.sessionId);
        }
        throw error;
      }
    },
    async shutdown(sessionId, requestedAt) {
      const session = await input.sessions?.read(sessionId) ?? knownSessions.get(sessionId);
      if (!session) {
        throw new RuntimeAdapterError("Runtime session was not found.", [`session not found: ${sessionId}`]);
      }
      const child = processes.get(sessionId);
      stoppingSessions.add(sessionId);
      try {
        if (child) await closeChromiumProcess(child, session);
        processes.delete(sessionId);
        await releaseControlConnection(sessionId);
        await cleanupConfiguration(sessionId);
        permissionConnectionFailures.delete(sessionId);
        const stopped = stopRuntimeSession(session, requestedAt);
        knownSessions.set(sessionId, stopped);
        return stopped;
      } catch (error) {
        const binding = permissionBindings.get(sessionId);
        if (binding?.connection.isClosed()) startPermissionConnectionFailure(session, binding.connection);
        else if (!binding) await releaseControlConnection(sessionId);
        throw error;
      } finally { stoppingSessions.delete(sessionId); }
    },
    async status(sessionId) {
      await permissionConnectionFailures.get(sessionId);
      const known = knownSessions.get(sessionId);
      const session = known?.failure?.code === "MP_RUNTIME_PERMISSION_CONNECTION_LOST" ? known : await input.sessions?.read(sessionId) ?? known;
      if (!session) return undefined;

      if (session.status !== "running" && session.status !== "starting") {
        return session;
      }

      const child = processes.get(sessionId);
      if (child && child.exitCode === null && child.signalCode === null) {
        knownSessions.set(sessionId, session);
        return session;
      }

      const stopped = stopRuntimeSession(session);
      await cleanupConfiguration(sessionId);
      knownSessions.set(sessionId, stopped);
      return stopped;
    },
    async attachCdp(session, requestedAt) {
      return attachRuntimeCdp(session, requestedAt);
    }
  };
}

async function waitForChromiumReady(child: ChildProcess, port: number): Promise<void> {
  const deadline = Date.now() + 10000;
  let output = "";
  let ownedEndpoint: string | undefined;
  const capture = (chunk: Buffer) => {
    output = `${output}${String(chunk)}`.slice(-8192);
    ownedEndpoint = output.match(/DevTools listening on (ws:\/\/[^\s]+\/devtools\/browser\/[^\s]+)/u)?.[1] ?? ownedEndpoint;
  };
  child.stderr?.on("data", capture);
  try {
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new RuntimeAdapterError("Chromium exited before runtime readiness.", ["product process exited before its debugging listener became ready"]);
      }
      if (ownedEndpoint && new URL(ownedEndpoint).port === String(port)) {
        try {
          const response = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(500) });
          if (response.ok && (await response.json() as { webSocketDebuggerUrl?: unknown }).webSocketDebuggerUrl === ownedEndpoint) return;
        } catch {
          // The product listener can still be starting after emitting its endpoint.
        }
      }
      await new Promise((complete) => setTimeout(complete, 50));
    }
  } finally {
    child.stderr?.off("data", capture);
  }
  throw new RuntimeAdapterError("Chromium runtime readiness timed out.", ["debugging listener did not become ready within 10 seconds"]);
}

async function terminateChromiumProcess(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
  await new Promise<void>((complete, reject) => {
    const release = () => { clearTimeout(timeout); child.off("exit", onExit); };
    const onExit = () => { release(); complete(); };
    const timeout = setTimeout(() => {
      release();
      reject(new RuntimeAdapterError("Chromium shutdown timed out.", ["product process did not exit within 5 seconds"]));
    }, 5000);
    child.once("exit", onExit);
    try {
      if (!child.kill()) {
        // Native kill can report an already-dead process before its exit callback arrives.
        // Keep the bounded listener; a false result alone proves neither success nor failure.
        if (child.exitCode !== null || child.signalCode !== null) onExit();
      }
    } catch {
      release();
      reject(new RuntimeAdapterError("Chromium termination failed.", ["owned process did not accept termination"]));
    }
  });
}

async function closeChromiumProcess(child: ChildProcess, session: RuntimeSession): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return;
  try {
    await withChromiumConnection(session, "browser", (connection) => connection.send("Browser.close"));
  } catch {
    // Browser.close can close its own connection before acknowledging the command.
  }
  if (!await waitForChromiumExit(child)) await terminateChromiumProcess(child);
}

async function waitForChromiumExit(child: ChildProcess): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) return true;
  return new Promise<boolean>((complete) => {
    const onExit = () => { clearTimeout(timeout); complete(true); };
    const timeout = setTimeout(() => { child.off("exit", onExit); complete(false); }, 3000);
    child.once("exit", onExit);
  });
}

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
    async observe(sessionId) {
      const session = await input.adapter.status(sessionId);
      if (!session || session.status !== "running") throw new Error("No running product browser session is available.");
      if (!input.adapter.observe) throw new Error("Runtime Adapter does not provide browser observations.");
      const snapshot = await input.adapter.observe(session);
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
      const deferStartup = input.adapter.completeLaunch && request.plan.requirements.some(requirement => requirement.kind === "cdp");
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
        catch {
          const failed = failRuntimeSession(result.session, { reason: "failed-start", message: "Product startup navigation failed.", code: "MP_RUNTIME_STARTUP_FAILED" });
          result = { ...result, session: failed, events: [...result.events, runtimeEvent(failed, "launch-failed", "error", "Product startup navigation failed.")] };
        }
      }
      await input.sessions.save(result.session);
      if (result.session.status !== "running") await input.adapter.shutdown(result.session.id, request.requestedAt);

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
      await input.events?.record(runtimeEvent(stopped, "stopped", "info", "MaskPilot runtime session stopped.", undefined, requestedAt));
      return stopped;
    },
    async status(sessionId) {
      const stored = await input.sessions.read(sessionId);
      const live = await input.adapter.status(sessionId);
      if (live) {
        await input.sessions.save(live);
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
        result = { ...base, status: "failed", code: error instanceof ChromiumBrowserControlError ? error.code : "MP_BROWSER_RUNTIME_UNAVAILABLE",
          message: error instanceof ChromiumBrowserControlError ? error.message : "Browser control could not complete in the owned Profile; the action may have taken effect." };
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

export function createRuntimeSession(input: {
  readonly request: RuntimeLaunchRequest;
  readonly processId?: number;
  readonly cdpEndpoint?: string;
}): RuntimeSession {
  return {
    id: input.request.sessionId,
    schemaVersion: RUNTIME_ADAPTER_SCHEMA_VERSION,
    profileId: input.request.plan.profileId,
    planId: input.request.plan.id,
    adapterKind: input.request.adapterKind,
    targetBrowser: input.request.plan.target,
    status: "starting",
    processId: input.processId,
    cdpEndpoint: input.cdpEndpoint,
    cdpPort: input.request.cdpPort,
    downloadDirectory: input.request.downloadDirectory,
    startedAt: input.request.requestedAt,
    updatedAt: input.request.requestedAt
  };
}

export function buildChromiumLaunchArgs(input: {
  readonly plan?: ExecutionPlan;
  readonly profileId: string;
  readonly userDataDir: string;
  readonly cdpPort: number;
  readonly runtimeConfigPath?: string;
  readonly proxyAuthenticationPath?: string;
  readonly startupUrl: string;
  readonly extraArgs?: readonly string[];
}): readonly string[] {
  const launchPolicy = input.plan?.requirements.find((requirement) => requirement.id === "runtime.launch")?.expectedValue as {
    readonly headless?: boolean;
    readonly browserUiLocale?: string;
    readonly certificateErrorPolicy?: string;
  } | undefined;
  const display = input.plan ? chromiumDisplayConfiguration(input.plan, "display.viewport") : undefined;
  const webRtcArgs = chromiumWebRtcLaunchArgs(input.plan);
  for (const argument of input.extraArgs ?? []) {
    const name = chromiumSwitchName(argument);
    if (webRtcArgs.length && (name === "webrtc-ip-handling-policy" || name === "force-webrtc-ip-handling-policy")) {
      throw new RuntimeLaunchBindingError(name);
    }
    if (name === "user-data-dir" || name === "maskpilot-profile-id" || name === "maskpilot-runtime-config" || name === "maskpilot-renderer-config" || name === "maskpilot-proxy-auth-config" || name === "maskpilot-network-config") {
      throw new RuntimeLaunchBindingError(name);
    }
    if (input.proxyAuthenticationPath && name && ["proxy-server", "proxy-pac-url", "proxy-auto-detect", "no-proxy-server", "proxy-bypass-list"].includes(name)) {
      throw new RuntimeAdapterError("An authenticated Profile proxy route cannot be replaced by extra launch arguments.", ["proxy routing is assigned by Browser Bridge"]);
    }
    if (display && name === "force-device-scale-factor") {
      throw new RuntimeAdapterError("Profile device scale cannot be replaced by an extra launch argument.", ["display scale is owned by Fingerprint Core"]);
    }
  }
  return [
    `--user-data-dir=${input.userDataDir}`,
    `--remote-debugging-port=${input.cdpPort}`,
    `--maskpilot-profile-id=${input.profileId}`,
    ...(input.runtimeConfigPath ? [`--maskpilot-runtime-config=${input.runtimeConfigPath}`] : []),
    ...(input.proxyAuthenticationPath ? [`--maskpilot-proxy-auth-config=${input.proxyAuthenticationPath}`] : []),
    "--no-first-run",
    "--no-default-browser-check",
    "--disable-background-networking",
    ...(launchPolicy?.headless ? ["--headless=new"] : []),
    ...(launchPolicy?.browserUiLocale ? [`--lang=${launchPolicy.browserUiLocale}`] : []),
    ...(launchPolicy?.certificateErrorPolicy === "ignore" ? ["--ignore-certificate-errors"] : []),
    ...(display ? [`--window-size=${display.width},${display.height}`, `--force-device-scale-factor=${display.deviceScaleFactor}`] : []),
    ...proxyLaunchArgs(input.plan),
    ...webRtcArgs,
    ...chromiumRenderingArgs(input.extraArgs ?? [], launchPolicy?.headless === true),
    input.startupUrl
  ];
}

export function proxyLaunchArgs(plan: ExecutionPlan | undefined): readonly string[] {
  const requirement = plan?.requirements.find((entry) => entry.id === "network.proxy" && entry.kind === "proxy");
  const endpoint = proxyEndpointFromRequirement(requirement?.expectedValue);
  return endpoint ? [`--proxy-server=${endpoint}`] : [];
}

function proxyEndpointFromRequirement(value: unknown): string | undefined {
  if (!value || typeof value !== "object") return undefined;
  const endpoint = (value as { readonly endpoint?: unknown }).endpoint;
  if (typeof endpoint !== "string") return undefined;
  const trimmed = endpoint.trim();
  if (!trimmed) return undefined;

  try {
    const parsed = new URL(trimmed);
    if (!["http:", "https:", "socks5:"].includes(parsed.protocol) || !parsed.hostname || (parsed.protocol === "socks5:" && !parsed.port)) return undefined;
    parsed.username = "";
    parsed.password = "";
    parsed.pathname = "";
    parsed.search = "";
    parsed.hash = "";
    return parsed.toString().replace(/\/$/u, "");
  } catch {
    return undefined;
  }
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

export function markRuntimeSessionRunning(session: RuntimeSession, now = new Date()): RuntimeSession {
  return {
    ...session,
    status: "running",
    updatedAt: now
  };
}

export function stopRuntimeSession(session: RuntimeSession, now = new Date()): RuntimeSession {
  return {
    ...session,
    status: "stopped",
    updatedAt: now,
    endedAt: now,
    failure: undefined
  };
}

export function failRuntimeSession(session: RuntimeSession, failure: RuntimeFailure, now = new Date()): RuntimeSession {
  return {
    ...session,
    status: failure.reason === "timeout" ? "timeout" : failure.reason === "crash" ? "crashed" : "failed",
    updatedAt: now,
    endedAt: now,
    failure
  };
}

export function runtimeEvent(
  session: RuntimeSession,
  kind: RuntimeEventKind,
  severity: RuntimeEvent["severity"],
  message: string,
  data?: Record<string, unknown>,
  now = new Date()
): RuntimeEvent {
  const redactedData = data ? redactRecord(data) : undefined;

  return {
    id: `${session.id}:${kind}:${now.toISOString()}`,
    sessionId: session.id,
    profileId: session.profileId,
    planId: session.planId,
    kind,
    createdAt: now,
    severity,
    message,
    data: redactedData?.data
  };
}

export function attachRuntimeCdp(session: RuntimeSession, requestedAt = new Date()): RuntimeCdpAttachment {
  if (!session.cdpEndpoint) {
    return {
      sessionId: session.id,
      cdpEndpoint: "",
      attachedAt: requestedAt,
      status: "failed",
      message: "Runtime session has no CDP endpoint."
    };
  }

  return {
    sessionId: session.id,
    cdpEndpoint: session.cdpEndpoint,
    attachedAt: requestedAt,
    status: "attached"
  };
}

function runtimeEventFromRequest(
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

function assertRuntimeSessionMatchesRequest(session: RuntimeSession, request: RuntimeLaunchRequest): void {
  if (session.id !== request.sessionId || session.profileId !== request.plan.profileId || session.planId !== request.plan.id) {
    throw new RuntimeAdapterError("Runtime adapter returned a session outside the requested MaskPilot launch boundary.", [
      "session id, profile id, and plan id must match the launch request"
    ]);
  }
}

function assertRuntimeSessionMatchesCurrent(session: RuntimeSession, current: RuntimeSession): void {
  if (session.id !== current.id || session.profileId !== current.profileId || session.planId !== current.planId) {
    throw new RuntimeAdapterError("Runtime adapter returned a session outside the tracked MaskPilot session boundary.", [
      "session id, profile id, and plan id must match the tracked session"
    ]);
  }
}

async function requireRuntimeSession(repository: RuntimeSessionRepository, sessionId: RuntimeSessionId): Promise<RuntimeSession> {
  const session = await repository.read(sessionId);
  if (!session) {
    throw new RuntimeAdapterError("Runtime session was not found.", [`session not found: ${sessionId}`]);
  }

  return session;
}

function requireRunningRuntimeSession(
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

function redactRecord(data: Record<string, unknown>): { readonly data: Record<string, unknown>; readonly redactedFields: readonly string[] } {
  const redactedFields: string[] = [];
  const redacted = redactValue(data, [], redactedFields) as Record<string, unknown>;

  return {
    data: redacted,
    redactedFields
  };
}

function redactValue(value: unknown, path: readonly string[], redactedFields: string[]): unknown {
  if (Array.isArray(value)) {
    return value.map((item, index) => redactValue(item, [...path, String(index)], redactedFields));
  }

  if (!value || typeof value !== "object") {
    return value;
  }

  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, entry]) => {
    const nextPath = [...path, key];
    if (isSensitiveRuntimeField(key)) {
      redactedFields.push(nextPath.join("."));
      return [key, "[REDACTED]"];
    }

    return [key, redactValue(entry, nextPath, redactedFields)];
  }));
}

function isSensitiveRuntimeField(field: string): boolean {
  return /password|credential|token|cookie|secret|typedText|rawCdpPayload|userDataDir|cdpEndpoint|value/iu.test(field);
}

function resolveRequiredPath(value: string | undefined, field: string): string {
  if (!value?.trim()) {
    throw new RuntimeAdapterError("Runtime Adapter cannot launch without a required local path.", [`${field} is required`]);
  }

  return resolve(value);
}

async function getAvailablePort(requestedPort = 0): Promise<number> {
  return new Promise((resolvePort, rejectPort) => {
    const server = createServer();
    server.on("error", rejectPort);
    server.listen(requestedPort, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : undefined;
      server.close((error) => {
        if (error) {
          rejectPort(error);
          return;
        }

        if (!port) {
          rejectPort(new RuntimeAdapterError("Runtime Adapter could not allocate a CDP port.", ["cdpPort allocation failed"]));
          return;
        }

        resolvePort(port);
      });
    });
  });
}

export class RuntimeAdapterError extends Error {
  constructor(
    message: string,
    readonly issues: readonly string[]
  ) {
    super(message);
    this.name = "RuntimeAdapterError";
  }
}

export class RuntimeLaunchBindingError extends RuntimeAdapterError {
  readonly code = "MP_RUNTIME_OWNED_ARGUMENT";

  constructor(name: "user-data-dir" | "maskpilot-profile-id" | "maskpilot-runtime-config" | "maskpilot-renderer-config" | "maskpilot-proxy-auth-config" | "maskpilot-network-config" | "webrtc-ip-handling-policy" | "force-webrtc-ip-handling-policy") {
    super(`Runtime-owned Profile binding --${name} cannot be replaced. Remove this extra launch argument.`, [`${name} is assigned by Runtime Adapter`]);
  }
}
