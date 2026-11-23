import { requireRunningRuntimeSession } from "./execution.js";
import { assertChromiumLaunchArguments, buildChromiumLaunchArgs } from "./launch-arguments.js";
import { type RuntimeAdapter, RuntimeAdapterError, RuntimeNativeConfigurationError, RuntimeProcessExitError, RuntimeNativeShutdownError, type RuntimeSession, type RuntimeSessionId, type RuntimeSessionRepository } from "./model.js";
import { attachRuntimeCdp, createRuntimeSession, failRuntimeSession, markRuntimeSessionRunning, stopRuntimeSession } from "./sessions.js";
import { type ChildProcess, spawn } from "node:child_process";
import { type ChromiumConnection, openChromiumConnection, withChromiumConnection, readChromiumInventory, isReadableChromiumPage, matchesChromiumDebuggerEndpoint, bindChromiumDebuggerCapability } from "./chromium-connection.js";
import { rm, access, mkdir } from "node:fs/promises";
import { collectChromiumBrowserSnapshot } from "./browser-snapshot.js";
import { executeChromiumCookieOperation } from "./browser-cookies.js";
import { assertBrowserControlExecutionPlan } from "../browser-bridge/index.js";
import { executeChromiumBrowserControl } from "./browser-control.js";
import { resolve, join, dirname } from "node:path";
import { resolveRuntimeProfileDirectory } from "./profile-directory.js";
import { writeChromiumRuntimeConfiguration, assertChromiumRuntimeConfigurationReady } from "./chromium-runtime-config.js";
import { acquireChromiumConfigurationDirectory, withChromiumConfigurationDirectory } from "./chromium-configuration-directory.js";
import { RUNTIME_CONFIGURATION_OWNERSHIP_CONTRACT } from "../browser-carriers/index.js";
import { writeChromiumProxyAuthentication, assertChromiumProxyAuthenticationReady } from "./chromium-proxy-auth.js";
import { PROXY_AUTHENTICATION_RUNTIME_CONTRACT } from "../browser-carriers/chromium-proxy-auth.js";
import type { RuntimePrivateInputProtection } from "./model.js";
import { createServer } from "node:net";
import { inspectChromiumProfile } from "./profile-inspection.js";
import { captureNativeProfile, restoreNativeProfile, discardNativeProfileTransfer, validateNativeProfileCompatibility } from "./profile-transfer.js";
import { capturePortableProfileStorage, restorePortableProfileStorage, validatePortableStorageCompatibility, describeProfileStorageRuntime, inspectPortableStorageCompatibility } from "./portable-profile-storage.js";
import { chromiumFixedLocationConfiguration, chromiumMobileConfiguration, chromiumDisplayConfiguration } from "../browser-carriers/chromium-runtime-config.js";
import { readChromiumFixedLocationGate } from "./chromium-geolocation.js";
import { readChromiumTimezoneStatus } from "./chromium-timezone.js";
import { readChromiumDoNotTrackStatus } from "./chromium-privacy.js";
import { assertChromiumCookieStoreReady } from "./chromium-cookie-store.js";
import { verifyChromiumRuntimeArtifact } from "./chromium-runtime-artifact.js";
import { requiredChromiumRuntimeContracts, chromiumMediaMetadataConfiguration, WINDOWS_STORAGE_RUNTIME_CONTRACT, WINDOWS_PROFILE_DIRECTORY_RUNTIME_CONTRACT, WINDOWS_NETWORK_SANDBOX_RUNTIME_CONTRACT, PRIVATE_DEBUGGER_RUNTIME_CONTRACT, NATIVE_SHUTDOWN_RUNTIME_CONTRACT, type ChromiumMediaMetadataConfiguration } from "../browser-carriers/index.js";
import { assertChromiumWindowsStorageReady } from "./chromium-windows-storage.js";
import { assertChromiumMediaMetadataReady } from "./chromium-media-metadata.js";
import { chromiumGraphicsConstraintsConfiguration, type ChromiumGraphicsConstraintsConfiguration } from "../browser-carriers/index.js";
import { assertChromiumGraphicsConstraintsReady } from "./chromium-graphics-constraints.js";
import { assertChromiumMobileReady, type ChromiumMobileReadinessExpectation } from "./chromium-mobile.js";
import { chromiumProcessEnvironment } from "./chromium-environment.js";
import { trackChromiumNativeShutdown, hasChromiumNativeShutdownAcknowledgement, waitForChromiumNativeShutdownResult, CHROMIUM_NORMAL_SHUTDOWN_GRACE_MS } from "./chromium-native-lifecycle.js";

export function createChromiumProcessRuntimeAdapter(input: {
  readonly sessions?: RuntimeSessionRepository;
  readonly defaultExecutablePath?: string;
  readonly defaultUserDataRoot?: string;
  readonly defaultRuntimeConfigRoot?: string;
  readonly defaultStartupUrl?: string;
  readonly extraLaunchArgs?: readonly string[];
  readonly privateInputProtection?: RuntimePrivateInputProtection;
  readonly validateLaunchArguments?: (arguments_: readonly string[]) => void;
  readonly protectOwnedDirectory?: (path: string, cache?: boolean) => Promise<void>;
}): RuntimeAdapter {
  const processes = new Map<RuntimeSessionId, ChildProcess>();
  const knownSessions = new Map<RuntimeSessionId, RuntimeSession>();
  const managedConfigurations = new Map<RuntimeSessionId, string>();
  const managedProxyAuthentication = new Map<RuntimeSessionId, string>();
  const controlConnections = new Map<RuntimeSessionId, Promise<ChromiumConnection>>();
  const deferredStartup = new Map<RuntimeSessionId, string>();
  const pendingTimezones = new Map<RuntimeSessionId, string>();
  const pendingDoNotTrack = new Map<RuntimeSessionId, "1" | null>();
  const pendingMediaMetadata = new Map<RuntimeSessionId, ChromiumMediaMetadataConfiguration>();
  const pendingGraphicsConstraints = new Map<RuntimeSessionId, ChromiumGraphicsConstraintsConfiguration>();
  const mobileConfigurations = new Map<RuntimeSessionId, ChromiumMobileReadinessExpectation>();
  const permissionBindings = new Map<RuntimeSessionId, { readonly connection: ChromiumConnection; readonly release: () => void; readonly geolocation: Map<string, string> }>();
  const permissionConnectionFailures = new Map<RuntimeSessionId, Promise<void>>();
  const processFinalizations = new Map<RuntimeSessionId, Promise<void>>();
  const stoppingSessions = new Set<RuntimeSessionId>();

  function releasePermissionBinding(sessionId: string) {
    permissionBindings.get(sessionId)?.release();
    permissionBindings.delete(sessionId);
  }

  async function handlePermissionConnectionLoss(session: RuntimeSession, connection: ChromiumConnection) {
    if (permissionBindings.get(session.id)?.connection !== connection) return;
    releasePermissionBinding(session.id);
    const child = processes.get(session.id);
    const started = Date.now();
    if (!child || await waitForChromiumExit(child)) return;
    if (hasChromiumNativeShutdownAcknowledgement(child) && await waitForChromiumExit(child,
      Math.max(1, CHROMIUM_NORMAL_SHUTDOWN_GRACE_MS - (Date.now() - started)))) return;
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
    permissionBindings.set(session.id, { connection, release, geolocation: new Map() });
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

  const cleanupConfiguration = createChromiumConfigurationCleanup(async (sessionId) => {
    deferredStartup.delete(sessionId);
    pendingTimezones.delete(sessionId);
    pendingDoNotTrack.delete(sessionId);
    pendingMediaMetadata.delete(sessionId);
    pendingGraphicsConstraints.delete(sessionId);
    mobileConfigurations.delete(sessionId);
    const authenticationPath = managedProxyAuthentication.get(sessionId);
    if (authenticationPath) {
      await rm(authenticationPath, { force: true });
      managedProxyAuthentication.delete(sessionId);
    }
    const path = managedConfigurations.get(sessionId);
    if (!path) return;
    await withChromiumConfigurationDirectory(dirname(path), () => rm(path, { force: true }));
    managedConfigurations.delete(sessionId);
  });

  return {
    kind: "chromium",
    captureProfileStorage: request => captureNativeProfile(request),
    capturePortableProfileStorage,
    describeProfileStorageRuntime,
    restorePortableProfileStorage,
    validatePortableProfileStorage: validatePortableStorageCompatibility,
    inspectPortableProfileStorage: inspectPortableStorageCompatibility,
    validateProfileStorage: (snapshot, executablePath) => validateNativeProfileCompatibility(snapshot, executablePath),
    discardProfileStorageTransfer: request => discardNativeProfileTransfer(request),
    restoreProfileStorage: (request, snapshot) => restoreNativeProfile(request, snapshot),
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
          if (command.permission.name === "geolocation") permissionBindings.get(owned.id)?.geolocation.set(command.origin ?? "*", command.setting);
        }
      };
    },
    async completeLaunch(session) {
      const url = deferredStartup.get(session.id);
      const timezone = pendingTimezones.get(session.id);
      const owned = knownSessions.get(session.id);
      if (!owned || owned.status !== "running" || owned.profileId !== session.profileId || owned.planId !== session.planId || !processes.has(owned.id)) {
        throw new RuntimeAdapterError("Startup navigation requires an owned running browser.", ["owned runtime is unavailable"]);
      }
      if (timezone !== undefined) {
        const status = await readChromiumTimezoneStatus(owned, timezone);
        if (status !== "applied") throw new RuntimeNativeConfigurationError(status);
        pendingTimezones.delete(session.id);
      }
      const mobile = mobileConfigurations.get(session.id);
      if (mobile) await withChromiumConnection(owned, "page", connection => assertChromiumMobileReady(connection, mobile));
      await withChromiumConnection(owned, "browser", assertChromiumCookieStoreReady);
      const doNotTrack = pendingDoNotTrack.get(session.id);
      if (doNotTrack !== undefined) {
        const status = await readChromiumDoNotTrackStatus(owned, doNotTrack);
        if (status !== "applied") throw new RuntimeNativeConfigurationError(status, "privacy.doNotTrack");
        pendingDoNotTrack.delete(session.id);
      }
      const mediaMetadata = pendingMediaMetadata.get(session.id);
      if (mediaMetadata) {
        await withChromiumConnection(owned, "browser", connection => assertChromiumMediaMetadataReady(connection, mediaMetadata));
        pendingMediaMetadata.delete(session.id);
      }
      const constraints = pendingGraphicsConstraints.get(session.id);
      if (constraints) {
        await withChromiumConnection(owned, "browser", connection => assertChromiumGraphicsConstraintsReady(connection, constraints));
        pendingGraphicsConstraints.delete(session.id);
      }
      if (url === undefined) return;
      await withChromiumConnection(owned, "page", connection => connection.send("Page.navigate", { url }));
      deferredStartup.delete(session.id);
    },
    async observe(session, request) {
      const owned = knownSessions.get(session.id);
      if (!owned || owned.status !== "running" || owned.profileId !== session.profileId || owned.planId !== session.planId ||
          owned.processId !== session.processId || !processes.has(owned.id)) throw new Error("Runtime Adapter observation requires an owned running browser.");
      const binding = permissionBindings.get(owned.id);
      return collectChromiumBrowserSnapshot(owned, request, { geolocationPermissions: binding && !binding.connection.isClosed() ? [...binding.geolocation] : [] });
    },
    inspectProfile: request => inspectChromiumProfile({ ...request, executablePath: request.executablePath ?? input.defaultExecutablePath }),
    cookies: executeChromiumCookieOperation,
    async control(session, plan) {
      assertBrowserControlExecutionPlan(plan);
      const owned = requireRunningRuntimeSession(knownSessions.get(session.id), plan);
      if (!processes.has(owned.id)) throw new RuntimeAdapterError("Browser control requires an owned active process.", ["owned process is unavailable"]);
      return executeChromiumBrowserControl(owned, plan, await controlConnection(owned), { mobileInput: mobileConfigurations.has(owned.id) });
    },
    async launch(request) {
      let child: ChildProcess | undefined;
      let releaseConfigurationDirectory: (() => void) | undefined;
      try {
        const fixedLocation = chromiumFixedLocationConfiguration(request.plan);
        const mediaMetadata = chromiumMediaMetadataConfiguration(request.plan);
        const constraints = chromiumGraphicsConstraintsConfiguration(request.plan);
        const nativeMobile = chromiumMobileConfiguration(request.plan);
        let mobile: ChromiumMobileReadinessExpectation | undefined;
        if (nativeMobile) {
          const display = chromiumDisplayConfiguration(request.plan);
          if (!display) throw new RuntimeAdapterError("Native mobile display is missing.", ["shared native display configuration is unavailable"]);
          mobile = { mobile: nativeMobile, display };
        }
        const doNotTrack = request.plan.requirements.find(requirement => requirement.id === "privacy.doNotTrack")?.expectedValue;
        if (doNotTrack !== undefined && doNotTrack !== null && doNotTrack !== "1") {
          throw new RuntimeAdapterError("Do Not Track configuration is invalid.", ["native Do Not Track intent is unsupported"]);
        }
        const timezone = request.plan.requirements.find(requirement => requirement.id === "locale.timezone")?.expectedValue;
        if (timezone !== undefined && (typeof timezone !== "string" || !timezone.trim())) {
          throw new RuntimeAdapterError("Timezone configuration is invalid.", ["native timezone intent must be a nonempty string"]);
        }
        const executablePath = resolveRequiredPath(request.executablePath ?? input.defaultExecutablePath, "executablePath");
        const launchArgs = [...(input.extraLaunchArgs ?? []), ...(request.launchArgs ?? [])];
        assertChromiumLaunchArguments({ plan: request.plan, extraArgs: launchArgs,
          hasProxyAuthentication: Boolean(request.proxyCredentials), validateLaunchArguments: input.validateLaunchArguments });
        const requestedPort = [...launchArgs].reverse().find((arg) => arg.startsWith("--remote-debugging-port="))?.split("=")[1];
        if (requestedPort !== undefined && (!/^\d+$/u.test(requestedPort) || Number(requestedPort) > 65535)) {
          throw new RuntimeAdapterError("Remote debugging port is invalid.", ["port must be an integer between 0 and 65535"]);
        }
        const port = request.cdpPort ?? Number(requestedPort ?? 0);
        if (!Number.isInteger(port) || port < 0 || port > 65535) {
          throw new RuntimeAdapterError("Remote debugging port is invalid.", ["port must be an integer between 0 and 65535"]);
        }
        const verifiedExecutablePath = await verifyChromiumRuntimeArtifact(executablePath, [...requiredChromiumRuntimeContracts(request.plan), RUNTIME_CONFIGURATION_OWNERSHIP_CONTRACT,
          ...(process.platform === "win32" ? [WINDOWS_STORAGE_RUNTIME_CONTRACT, WINDOWS_PROFILE_DIRECTORY_RUNTIME_CONTRACT, WINDOWS_NETWORK_SANDBOX_RUNTIME_CONTRACT, PRIVATE_DEBUGGER_RUNTIME_CONTRACT, NATIVE_SHUTDOWN_RUNTIME_CONTRACT] : []),
          ...(request.proxyCredentials ? [PROXY_AUTHENTICATION_RUNTIME_CONTRACT] : [])]);
        if (request.userDataDir !== undefined && request.userDataRoot !== undefined) {
          throw new RuntimeAdapterError("Specify either an explicit user data directory or a Profile directory root.", ["userDataDir and userDataRoot are mutually exclusive"]);
        }
        if (process.platform === "win32" && !input.protectOwnedDirectory) {
          throw new RuntimeAdapterError("Private browser directory protection is unavailable.", ["restore the configured Windows directory protection provider"]);
        }
        const directory: { readonly path: string; readonly notice?: string } = request.userDataDir !== undefined
          ? { path: resolve(request.userDataDir) }
          : await resolveRuntimeProfileDirectory({ profileId: request.plan.profileId,
            userDataRoot: request.userDataRoot ?? input.defaultUserDataRoot ?? "runtime/profiles", bindings: request.profileDirectoryBindings });
        const userDataDir = directory.path;
        const cdpPort = await getAvailablePort(port);
        await access(executablePath);
        await mkdir(userDataDir, { recursive: true });
        if (process.platform === "win32") {
          await input.protectOwnedDirectory!(userDataDir);
        }
        const configurationDirectory = input.defaultRuntimeConfigRoot ?? join(userDataDir, "maskpilot-config");
        if (!request.runtimeConfigPath) {
          releaseConfigurationDirectory = await acquireChromiumConfigurationDirectory(configurationDirectory);
          if (process.platform === "win32" && input.defaultRuntimeConfigRoot) {
            await mkdir(input.defaultRuntimeConfigRoot, { recursive: true });
            await input.protectOwnedDirectory!(resolve(input.defaultRuntimeConfigRoot), false);
          }
        }
        const runtimeConfigPath = request.runtimeConfigPath ? resolve(request.runtimeConfigPath)
          : await writeChromiumRuntimeConfiguration(request.plan, configurationDirectory);
        if (!request.runtimeConfigPath) managedConfigurations.set(request.sessionId, runtimeConfigPath);
        if (runtimeConfigPath) {
          await mkdir(dirname(runtimeConfigPath), { recursive: true });
          await access(runtimeConfigPath);
        }

        const proxyAuthenticationPath = await writeChromiumProxyAuthentication(request.plan, request.proxyCredentials, join(userDataDir, "maskpilot-auth"), input.privateInputProtection);
        if (proxyAuthenticationPath) managedProxyAuthentication.set(request.sessionId, proxyAuthenticationPath);
        const startupUrl = request.startupUrl ?? input.defaultStartupUrl ?? "about:blank";
        const args = buildChromiumLaunchArgs({
          plan: request.plan,
          profileId: request.plan.profileId,
          userDataDir,
          cdpPort,
          runtimeConfigPath,
          proxyAuthenticationPath,
          validateLaunchArguments: input.validateLaunchArguments,
          startupUrl: process.platform === "win32" || request.deferStartupUntilCarriers || fixedLocation || doNotTrack !== undefined || mediaMetadata || constraints || mobile ? "about:blank" : startupUrl,
          extraArgs: launchArgs.filter((arg) => !arg.startsWith("--remote-debugging-port="))
        });
        child = spawn(verifiedExecutablePath, args, {
          detached: false,
          stdio: ["ignore", "ignore", "pipe"],
          env: chromiumProcessEnvironment(),
          windowsHide: false
        });
        const launchedProcess = child;
        await new Promise<void>((complete, reject) => {
          launchedProcess.once("spawn", complete);
          launchedProcess.once("error", reject);
        });
        launchedProcess.once("exit", (code, signal) => {
          const pending = (async () => {
            const nativeResult = code === 0 && signal === null ? await waitForChromiumNativeShutdownResult(launchedProcess) : undefined;
            const current = knownSessions.get(request.sessionId);
            if (current && ["starting", "running", "stopping"].includes(current.status)) {
              const normal = code === 0 && signal === null;
              const confirmed = nativeResult === undefined || nativeResult === "complete";
              knownSessions.set(request.sessionId, normal && confirmed ? stopRuntimeSession(current)
                : failRuntimeSession(current, normal
                  ? { reason: "carrier-failure", code: "MP_RUNTIME_NATIVE_SHUTDOWN_UNCONFIRMED", message: new RuntimeNativeShutdownError().message }
                  : { reason: "crash", code: "MP_RUNTIME_ABNORMAL_EXIT", message: new RuntimeProcessExitError().message }));
            }
            processes.delete(request.sessionId);
            void releaseControlConnection(request.sessionId).catch(() => { /* Status/Stop retries retained cleanup. */ });
            void cleanupConfiguration(request.sessionId).catch(() => { /* Retain the path for a subsequent cleanup attempt. */ });
          })();
          processFinalizations.set(request.sessionId, pending);
          void pending.then(() => {
            if (processFinalizations.get(request.sessionId) === pending) processFinalizations.delete(request.sessionId);
          }).catch(() => { /* Retain unavailable finalization instead of inferring a normal stop. */ });
        });
        await waitForChromiumReady(launchedProcess, cdpPort, { requireNativeShutdownResult: process.platform === "win32" });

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
          ...(directory.notice ? { directoryNotice: directory.notice, directoryNoticeCode: "existing-directory-not-adopted" as const } : {})
        });

        await withChromiumConnection(session, "browser", connection => assertChromiumRuntimeConfigurationReady(connection, Boolean(mobile)));
        releaseConfigurationDirectory?.(); releaseConfigurationDirectory = undefined;
        if (process.platform === "win32") await withChromiumConnection(session, "browser", assertChromiumWindowsStorageReady);
        if (proxyAuthenticationPath) await withChromiumConnection(session, "browser", assertChromiumProxyAuthenticationReady);
        if (fixedLocation) {
          if (await readChromiumFixedLocationGate(session) !== true) throw new RuntimeAdapterError(
            "Runtime Adapter cannot confirm the native fixed-location provider; startup was cancelled.", ["native fixed-location acknowledgement is unavailable"]);
        }
        if (!request.deferStartupUntilCarriers && (doNotTrack === "1" || doNotTrack === null)) {
          const status = await readChromiumDoNotTrackStatus(session, doNotTrack);
          if (status !== "applied") throw new RuntimeNativeConfigurationError(status, "privacy.doNotTrack");
        }
        if (!request.deferStartupUntilCarriers && mediaMetadata) await withChromiumConnection(session, "browser", connection => assertChromiumMediaMetadataReady(connection, mediaMetadata));
        if (!request.deferStartupUntilCarriers && constraints) await withChromiumConnection(session, "browser", connection => assertChromiumGraphicsConstraintsReady(connection, constraints));
        if (!request.deferStartupUntilCarriers && mobile) await withChromiumConnection(session, "page", connection => assertChromiumMobileReady(connection, mobile));
        if (!request.deferStartupUntilCarriers && (process.platform === "win32" || fixedLocation || doNotTrack !== undefined || mediaMetadata || constraints || mobile) && startupUrl !== "about:blank") {
          const navigation = await withChromiumConnection(session, "page", connection => connection.send<{ errorText?: string }>("Page.navigate", { url: startupUrl }));
          if (navigation.errorText) throw new RuntimeAdapterError("Runtime Adapter native configuration startup navigation failed.", ["startup navigation is unavailable"]);
        }
        if (launchedProcess.exitCode !== null || launchedProcess.signalCode !== null) throw new RuntimeProcessExitError();
        knownSessions.set(request.sessionId, session);
        if (mobile) mobileConfigurations.set(request.sessionId, mobile);
        processes.set(request.sessionId, child);
        if (typeof timezone === "string") pendingTimezones.set(request.sessionId, timezone);
        if (request.deferStartupUntilCarriers && (doNotTrack === null || doNotTrack === "1")) pendingDoNotTrack.set(request.sessionId, doNotTrack);
        if (request.deferStartupUntilCarriers && mediaMetadata) pendingMediaMetadata.set(request.sessionId, mediaMetadata);
        if (request.deferStartupUntilCarriers && constraints) pendingGraphicsConstraints.set(request.sessionId, constraints);
        if (request.deferStartupUntilCarriers && startupUrl !== "about:blank") deferredStartup.set(request.sessionId, startupUrl);
        return session;
      } catch (error) {
        try {
          if (child) await terminateChromiumProcess(child);
        } finally {
          releaseConfigurationDirectory?.(); releaseConfigurationDirectory = undefined;
          await cleanupConfiguration(request.sessionId);
        }
        throw error;
      }
    },
    async shutdown(sessionId, requestedAt) {
      const stored = await input.sessions?.read(sessionId);
      await processFinalizations.get(sessionId);
      const session = knownSessions.get(sessionId) ?? stored;
      if (!session) {
        throw new RuntimeAdapterError("Runtime session was not found.", [`session not found: ${sessionId}`]);
      }
      const child = processes.get(sessionId);
      stoppingSessions.add(sessionId);
      try {
        if (session.failure?.code === "MP_RUNTIME_NATIVE_SHUTDOWN_UNCONFIRMED") {
          await releaseControlConnection(sessionId); await cleanupConfiguration(sessionId);
          throw new RuntimeNativeShutdownError();
        }
        if (session.status === "crashed") {
          await releaseControlConnection(sessionId); await cleanupConfiguration(sessionId);
          throw new RuntimeProcessExitError();
        }
        if (!child && ["starting", "running", "stopping"].includes(session.status)) {
          throw new RuntimeAdapterError("Runtime Adapter cannot confirm native process ownership for shutdown.", ["owned process outcome is unavailable"]);
        }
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
        if (child && (child.exitCode !== null || child.signalCode !== null)) await cleanupConfiguration(sessionId);
        throw error;
      } finally { stoppingSessions.delete(sessionId); }
    },
    async status(sessionId) {
      await permissionConnectionFailures.get(sessionId);
      const stored = await input.sessions?.read(sessionId);
      await processFinalizations.get(sessionId);
      const session = knownSessions.get(sessionId) ?? stored;
      if (!session) return undefined;

      if (session.status !== "running" && session.status !== "starting") {
        await releaseControlConnection(sessionId); await cleanupConfiguration(sessionId);
        return session;
      }

      const child = processes.get(sessionId);
      if (child && child.exitCode === null && child.signalCode === null) {
        knownSessions.set(sessionId, session);
        return session;
      }

      if (!child) throw new RuntimeAdapterError("Runtime Adapter cannot confirm the native process outcome.", ["owned process outcome is unavailable"]);
      const stopped = child.exitCode === 0 && child.signalCode === null ? stopRuntimeSession(session)
        : failRuntimeSession(session, { reason: "crash", code: "MP_RUNTIME_ABNORMAL_EXIT", message: new RuntimeProcessExitError().message });
      await cleanupConfiguration(sessionId);
      knownSessions.set(sessionId, stopped);
      return stopped;
    },
    async attachCdp(session, requestedAt) {
      return attachRuntimeCdp(session, requestedAt);
    }
  };
}

export function createChromiumConfigurationCleanup(
  operation: (sessionId: RuntimeSessionId) => Promise<void>
): (sessionId: RuntimeSessionId) => Promise<void> {
  const inFlight = new Map<RuntimeSessionId, Promise<void>>();
  return (sessionId) => {
    const current = inFlight.get(sessionId);
    if (current) return current;

    // Native exit and explicit Stop share the actual release, including its failure.
    const pending = Promise.resolve().then(() => operation(sessionId));
    inFlight.set(sessionId, pending);
    const release = () => {
      if (inFlight.get(sessionId) === pending) inFlight.delete(sessionId);
    };
    void pending.then(release, release);
    return pending;
  };
}

export async function waitForChromiumReady(child: ChildProcess, port: number, options: { readonly requireNativeShutdownResult?: boolean } = {}): Promise<void> {
  const deadline = Date.now() + 10000;
  const origin = new URL(`http://127.0.0.1:${port}`);
  let output = "";
  let ownedEndpoint: string | undefined;
  let capabilityBound = false;
  const capture = (chunk: Buffer) => {
    output = `${output}${String(chunk)}`.slice(-8192);
    ownedEndpoint = output.match(/DevTools listening on (ws:\/\/[^\s]+\/devtools\/browser\/[^\s]+)/u)?.[1] ?? ownedEndpoint;
  };
  child.stderr?.on("data", capture);
  try {
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) {
        if (child.exitCode !== 0 || child.signalCode !== null) throw new RuntimeProcessExitError();
        throw new RuntimeAdapterError("Chromium exited before runtime readiness.", ["product process exited before its debugging listener became ready"]);
      }
      if (ownedEndpoint && matchesChromiumDebuggerEndpoint(ownedEndpoint, origin, "browser")) {
        if (!capabilityBound) {
          const releaseCapability = bindChromiumDebuggerCapability(origin, ownedEndpoint);
          if (child.exitCode !== null || child.signalCode !== null) releaseCapability();
          else {
            child.once("exit", releaseCapability);
            trackChromiumNativeShutdown(child, ownedEndpoint, options.requireNativeShutdownResult === true);
          }
          capabilityBound = true;
        }
        try {
          const remaining = () => Math.max(1, Math.min(500, deadline - Date.now()));
          const version = await readChromiumInventory(origin, "/json/version", remaining()) as { webSocketDebuggerUrl?: unknown };
          if (version?.webSocketDebuggerUrl === ownedEndpoint) {
            const pages = await readChromiumInventory(origin, "/json/list", remaining());
            if (child.exitCode === null && child.signalCode === null && Array.isArray(pages) && pages.some(page => isReadableChromiumPage(page) &&
                matchesChromiumDebuggerEndpoint(page.webSocketDebuggerUrl, origin, "page"))) return;
          }
        } catch {
          // Browser discovery may precede creation of the first readable page.
        }
      }
      await new Promise((complete) => setTimeout(complete, 50));
    }
  } finally {
    child.stderr?.off("data", capture);
  }
  throw new RuntimeAdapterError("Chromium runtime readiness timed out.", ["debugging listener did not become ready within 10 seconds"]);
}

export async function terminateChromiumProcess(child: ChildProcess): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null || !child.pid) return false;
  return new Promise<boolean>((complete, reject) => {
    let terminationAccepted = false;
    const release = () => { clearTimeout(timeout); child.off("exit", onExit); };
    const onExit = () => { release(); queueMicrotask(() => complete(terminationAccepted)); };
    const timeout = setTimeout(() => {
      release();
      reject(new RuntimeAdapterError("Chromium shutdown timed out.", ["product process did not exit within 5 seconds"]));
    }, 5000);
    child.once("exit", onExit);
    try {
      terminationAccepted = child.kill();
      if (!terminationAccepted) {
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

export async function closeChromiumProcess(child: ChildProcess, session: RuntimeSession): Promise<void> {
  if (child.exitCode === null && child.signalCode === null) {
    try {
      await withChromiumConnection(session, "browser", (connection) => connection.send("Browser.close"));
    } catch {
      // Browser.close can close its own connection before acknowledging the command.
    }
    // Native Network Service cleanup permits a 10-second Cookie/cache flush.
    // Leave bounded headroom for remaining teardown without extending fault cleanup.
    if (!await waitForChromiumExit(child, CHROMIUM_NORMAL_SHUTDOWN_GRACE_MS)) {
      if (await terminateChromiumProcess(child)) throw new RuntimeProcessExitError("forced-termination");
    }
  }
  if (child.exitCode !== 0 || child.signalCode !== null) throw new RuntimeProcessExitError();
  const nativeResult = await waitForChromiumNativeShutdownResult(child);
  if (nativeResult !== undefined && nativeResult !== "complete") throw new RuntimeNativeShutdownError();
}

export async function waitForChromiumExit(child: ChildProcess, timeoutMs = 3000): Promise<boolean> {
  if (child.exitCode !== null || child.signalCode !== null) return true;
  return new Promise<boolean>((complete) => {
    const onExit = () => { clearTimeout(timeout); complete(true); };
    const timeout = setTimeout(() => { child.off("exit", onExit); complete(false); }, timeoutMs);
    child.once("exit", onExit);
  });
}

export function resolveRequiredPath(value: string | undefined, field: string): string {
  if (!value?.trim()) {
    throw new RuntimeAdapterError("Runtime Adapter cannot launch without a required local path.", [`${field} is required`]);
  }

  return resolve(value);
}

export async function getAvailablePort(requestedPort = 0): Promise<number> {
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
