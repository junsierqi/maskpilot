import { createOperationalEvidence } from "./operational-evidence.js";
import { adaptPersistenceAvailability } from "./persistence-availability.js";
import { type MaskPilotApplication } from "./model.js";
import { createProfileManagement, createProfileReferenceResolver } from "./profile-management.js";
import { createProfileTransferService } from "./profile-transfer.js";
import { persistenceRecord } from "./records.js";
import { createPersistentBrowserStorageRepository, createPersistentDiagnosticReportRepository, createPersistentFingerprintRepository, createPersistentProfileRepository, createPersistentProxyRepository, createPersistentRuntimeSettingsRepository } from "./repositories.js";
import { normalizeFingerprintCreate, normalizeFingerprintUpdate, normalizeRuntimeSettingsUpdate, updateRuntimeSettingsRecord, withFingerprintErrorBoundary } from "./resource-inputs.js";
import { listFingerprints, requireFingerprint, requireProfile, requireRuntimeSettings, toFingerprintProjection } from "./resources.js";
import { createUnconfiguredRuntimeAdapter } from "./unconfigured-runtime.js";
import { type RuntimeAdapter, createInMemoryRuntimeSessionRepository, createRuntimeExecutionBridge, RuntimeLaunchBindingError, RuntimeProfileDirectoryError, RuntimeCookieStoreUnavailableError, RuntimeCookieEncodingUnsupportedError, PortableCookieCompatibilityError, RuntimeArtifactVerificationError, RuntimeProcessExitError, RuntimeNativeShutdownError, RuntimeNativeConfigurationError, type RuntimeControlResult, runtimeNavigationOutcome } from "../../runtime-adapter/index.js";
import { type RuntimePathPolicy, RUNTIME_SETTINGS_REDACTION_PATHS, inspectRuntimeSettings, toRuntimeSettingsBridgeInput } from "../../runtime-settings/index.js";
import { type ProxyCheckerPort, createProxyManagementService, toProxyBridgeInput } from "../../proxy-core/index.js";
import { createPersistenceRepositories, buildSensitiveFieldRules, createPersistenceCoordinator, PersistenceCoordinationError } from "../../persistence/index.js";
import { createBrowserStorageService, type BrowserCookie, type BrowserStorageReference, parseLiveCookies, parseCookieClearAreas } from "../../browser-storage/index.js";
import { createDefaultCarrierExecutorRegistry, type CarrierExecutionResult } from "../../browser-carriers/index.js";
import { createDiagnosticsRunner, createRuntimeEventEvidence, type RuntimeEventEvidenceRecord } from "../../diagnostics-center/index.js";
import { observationsFromBrowserSnapshot, browserObservationSelection } from "../../diagnostics-center/browser-evidence.js";
import { type ProfileRuntimePort, PROFILE_ANNOTATION_REDACTION_PATHS, createProfileApplicationService, ProfileRuntimeUnavailableError, type ProfileBrowserActionResult } from "../../profile-core/index.js";
import { AutomationRouteUnavailableError } from "../model.js";
import { buildBrowserControlApiContract } from "../browser-control-contract.js";
import { createBrowserControlExecutionPlan, createStartupNavigationExecutionPlan, createExecutionPlan, ChromiumIdentityTextError } from "../../browser-bridge/index.js";
import { randomUUID, createHash } from "node:crypto";
import { shutdownOwnedProfiles } from "./shutdown.js";
import { join } from "node:path";
import { ChromiumProxyAuthenticationError } from "../../browser-carriers/chromium-proxy-auth.js";
import { createFingerprintRecord, updateFingerprintRecord, deleteFingerprintRecord } from "../../fingerprint-core/index.js";
import { type BrowserControlExecutionEvidence, serializeBrowserControlAudit, createBrowserControlAudit, parseBrowserControlExecutionEvidence } from "../../diagnostics-center/browser-control-audit.js";

export function createMaskPilotApplication(input: {
  readonly now?: () => Date;
  readonly runtimeAdapter?: RuntimeAdapter;
  readonly runtimePaths?: Partial<RuntimePathPolicy> & { readonly runtimeConfigRoot?: string };
  readonly runtimeLaunchArgs?: readonly string[];
  readonly proxyChecker?: ProxyCheckerPort;
  readonly persistenceRoot?: string;
} = {}): MaskPilotApplication {
  const now = input.now ?? (() => new Date());
  const rules = [
    ...buildSensitiveFieldRules(),
    ...PROFILE_ANNOTATION_REDACTION_PATHS.map(path => ({ dataset:"profiles" as const, path, policy:"redacted" as const, reason:"Profile-owned annotation data is excluded from redacted exports." })),
    ...RUNTIME_SETTINGS_REDACTION_PATHS.map(path => ({ dataset:"runtimeSettings" as const, path, policy:"redacted" as const, reason:"Configured startup URLs are excluded from redacted exports." }))
  ];
  const rawRepositories = createPersistenceRepositories({ backend: input.persistenceRoot ? "file-store" : "memory", fileStoreRoot: input.persistenceRoot, rules });
  const persistenceRepositories = Object.fromEntries(Object.entries(rawRepositories).map(([dataset, repository]) => [dataset, adaptPersistenceAvailability(repository)])) as typeof rawRepositories;
  const operationalEvidence = createOperationalEvidence(persistenceRepositories.auditEvents);
  const profilesRepository = createPersistentProfileRepository(persistenceRepositories.profiles);
  const fingerprintsRepository = createPersistentFingerprintRepository(persistenceRepositories.fingerprints);
  const runtimeSettingsRepository = createPersistentRuntimeSettingsRepository(persistenceRepositories.runtimeSettings);
  const browserStorage = createBrowserStorageService({
    repository: createPersistentBrowserStorageRepository(persistenceRepositories.browserStorage),
    runtime: {
      async importCookies(profileId, cookies) {
        await runCookieOperation(profileId, "import", cookies);
      },
      async exportCookies(profileId) {
        return (await runCookieOperation(profileId, "export")).cookies;
      },
      async clear(plan) {
        await runCookieOperation(plan.profileId, "clear");
        return { planId: plan.id, profileId: plan.profileId, operation: plan.operation, areas: plan.areas, status: "completed" };
      }
    }
  });
  const proxyRepository = createPersistentProxyRepository(persistenceRepositories.proxies);
  const proxies = createProxyManagementService({
    repository: proxyRepository,
    checker: input.proxyChecker,
    operations: {
      async record(operation) {
        await operationalEvidence.recordProxy(operation);
      }
    }
  });
  const runtimeSessions = createInMemoryRuntimeSessionRepository();
  const runtimeAdapter = input.runtimeAdapter ?? createUnconfiguredRuntimeAdapter();
  const runtime = createRuntimeExecutionBridge({
    adapter: runtimeAdapter,
    carrierRegistry: createDefaultCarrierExecutorRegistry(),
    sessions: runtimeSessions
  });
  const carrierEvidence = new Map<string, readonly CarrierExecutionResult[]>();
  const startupEvidence = new Map<string, RuntimeEventEvidenceRecord>();
  const diagnostics = createDiagnosticsRunner({
    repository: createPersistentDiagnosticReportRepository(persistenceRepositories.diagnosticReports),
    evidenceProvider: {
      async collect(request) {
        const sessions = await runtime.listByProfile(request.plan.profileId);
        const active = sessions.find((session) => session.status === "running");
        let snapshot;
        let unavailableReason = "No running product browser session is available.";
        if (active) {
          try {
            snapshot = await runtime.observe(active.id, browserObservationSelection(request.plan));
          } catch (error) {
            unavailableReason = error instanceof Error && /^(?:No |The |Runtime Adapter |Product browser |Browser observation )/u.test(error.message)
              ? error.message : "Product browser observation failed because the connection or page response was unavailable.";
          }
        }
        return {
          carrierResults: request.carrierResults ?? (active ? carrierEvidence.get(active.id) : undefined),
          runtimeEvents: request.runtimeEvents ?? (active && startupEvidence.has(active.id) ? [startupEvidence.get(active.id)!] : undefined),
          observations: observationsFromBrowserSnapshot(request.plan, snapshot, unavailableReason)
        };
      }
    }
  });
  async function activeSessionId(profileId: string): Promise<string> {
    const profile = await profiles.read(profileId);
    if (!profile) throw new Error("Profile was not found.");
    const sessions = await runtime.listByProfile(profileId);
    for (const session of [...sessions].reverse()) {
      if (session.status !== "running") continue;
      const live = await runtime.status(session.id);
      if (live?.status === "running") return live.id;
    }
    throw new AutomationRouteUnavailableError("Live operations require a running MaskPilot Profile.", { reason: "runtime-not-running", outcome: "not-started" });
  }
  async function runCookieOperation(profileId: string, operation: "import" | "export" | "clear", cookies?: readonly BrowserCookie[]) {
    const sessionId = await activeSessionId(profileId);
    try {
      return await runtime.cookies({ sessionId, profileId, operation, cookies });
    } catch (error) {
      if (error instanceof RuntimeCookieStoreUnavailableError) throw new AutomationRouteUnavailableError(error.message,
        { reason: "native-cookie-store-unavailable", outcome: "not-started" });
      if (operation === "export" && error instanceof RuntimeCookieEncodingUnsupportedError) throw new AutomationRouteUnavailableError(error.message,
        { reason: error.reason === "runtime" ? "native-cookie-encoding-runtime-unsupported" : "native-cookie-encoding-unsupported", outcome: "not-started" });
      if (operation === "import" && error instanceof PortableCookieCompatibilityError) throw new AutomationRouteUnavailableError(error.message,
        { reason: "native-cookie-policy-unsupported", outcome: "not-started" });
      throw new AutomationRouteUnavailableError("Live Cookie operation could not complete in the running Profile.");
    }
  }
  async function requireBoundStorage(browserStorageId: string): Promise<BrowserStorageReference> {
    const reference = await browserStorage.readReference(browserStorageId);
    if (!reference) throw new Error("Browser Storage was not found.");
    const profile = await profiles.read(reference.profileId);
    if (!profile || profile.references.browserStorageId !== reference.id) throw new Error("Browser Storage is not bound to the owning Profile.");
    return reference;
  }
  const profileRuntimePort: ProfileRuntimePort = {
    async failureDetails(profileId) {
      const latest = (await runtime.listByProfile(profileId)).at(-1);
      if (latest?.failure?.code !== "MP_RUNTIME_NATIVE_SHUTDOWN_UNCONFIRMED") return undefined;
      const error = new RuntimeNativeShutdownError();
      return { message: error.message, errorCode: error.code };
    },
    async inspectUntracked(profile) {
      const settings = await runtimeSettingsRepository.read(profile.references.runtimeSettingsId);
      if (!settings || settings.profileId && settings.profileId !== profile.id || !runtimeAdapter.inspectProfile) return { state: "unavailable" };
      const result = await runtimeAdapter.inspectProfile({ profileId: profile.id, executablePath: settings.paths.productExecutablePath ?? settings.paths.executablePath, userDataRoot: settings.paths.userDataRoot });
      return { state: result.state === "active" ? "unowned" : result.state };
    },
    async control(intent) {
      const sessionId = await activeSessionId(intent.profileId);
      const session = await runtime.status(sessionId);
      if (!session || session.status !== "running") throw new AutomationRouteUnavailableError("Browser control requires a running Profile.");
      const { configuration } = await configurationForProfile(intent.profileId, intent.requestedAt);
      const plan = createBrowserControlExecutionPlan({ configuration, intent, actionId: randomUUID(), sessionId, launchPlanId: session.planId });
      return runtime.control({ plan });
    },
    async launch(intent) {
      let prepared: Awaited<ReturnType<typeof createPlanForProfile>>;
      try { prepared = await createPlanForProfile(intent.profileId, intent.requestedAt); }
      catch (error) {
        if (error instanceof ChromiumIdentityTextError) return { status: "failed", message: error.message, errorCode: error.code, context: { field: error.field } };
        throw error;
      }
      const { runtimeSettings, runtimeSettingsBridgeInput, configuration, plan, proxy } = prepared;
      const sessionId = `${intent.profileId}:runtime:${intent.requestedAt.toISOString()}`;
      const startupPlan = createStartupNavigationExecutionPlan({ configuration, sessionId, launchPlanId: plan.id, actionId: randomUUID(), requestedAt: intent.requestedAt });
      const profileDirectoryBindings = await Promise.all((await profiles.list()).map(async profile => {
        const settings = await runtimeSettingsRepository.read(profile.references.runtimeSettingsId);
        return { profileId: profile.id, userDataRoot: settings?.paths.userDataRoot ?? runtimeSettings.paths.userDataRoot };
      }));
      let launch: Awaited<ReturnType<typeof runtime.launch>>;
      try {
        launch = await runtime.launch({
          sessionId,
          plan,
          ...(startupPlan ? { startupUrl: "about:blank" } : {}),
          proxyCredentials: configuration.proxy?.requiresAuthentication && proxy?.credentials ? {
            planId: plan.id, profileId: plan.profileId, proxyId: proxy.id, endpoint: configuration.proxy.endpoint, ...proxy.credentials
          } : undefined,
          adapterKind: "chromium",
          executablePath: runtimeSettings.paths.productExecutablePath ?? runtimeSettings.paths.executablePath,
          userDataRoot: runtimeSettings.paths.userDataRoot,
          profileDirectoryBindings,
          downloadDirectory: join(runtimeSettings.paths.downloadRoot, `profile-${createHash("sha256").update(intent.profileId).digest("hex")}`),
          launchArgs: [...runtimeSettingsBridgeInput.filteredArgs, ...(input.runtimeLaunchArgs ?? [])],
          requestedAt: intent.requestedAt
        });
      } catch (error) {
        if (error instanceof RuntimeLaunchBindingError || error instanceof RuntimeProfileDirectoryError || error instanceof RuntimeCookieStoreUnavailableError || error instanceof RuntimeArtifactVerificationError || error instanceof ChromiumProxyAuthenticationError || error instanceof RuntimeNativeConfigurationError || error instanceof RuntimeProcessExitError || error instanceof RuntimeNativeShutdownError) {
          return { status: "failed", message: error.message, errorCode: error.code, context: error instanceof RuntimeLaunchBindingError ? { binding: error.bindingName } : error instanceof RuntimeProfileDirectoryError ? { reason: error.reason } : undefined };
        }
        throw error;
      }
      carrierEvidence.set(launch.session.id, launch.carrierResults);

      let navigationPending = false;
      try {
        const reference = startupPlan && launch.session.status === "running" ? await requireBoundStorage(configuration.browserStorage.id) : undefined;
        const initialization = reference ? await browserStorage.initialization.prepare(reference, intent.requestedAt) : undefined;
        let startupResult: RuntimeControlResult | undefined;
        let nativeErrorPage = false;
        if (startupPlan && launch.session.status === "running") {
          navigationPending = true;
          startupResult = await runtime.control({ plan: startupPlan });
          nativeErrorPage = runtimeNavigationOutcome(startupResult)?.status === "error-page";
          if (startupResult.status === "completed" || nativeErrorPage) navigationPending = false;
        }
        if (startupResult && startupPlan) startupEvidence.set(launch.session.id, createRuntimeEventEvidence({
            id: `${startupPlan.id}:navigation`, runtimeSessionId: launch.session.id, profileId: intent.profileId, planId: plan.id,
            kind: "startup-navigation", severity: startupResult.status === "completed" ? "info" : "error",
            message: nativeErrorPage ? "Configured startup reached a native network-error page." : startupResult.status === "completed" ? "Configured startup navigation completed through owned browser control." : "Configured startup navigation failed through owned browser control.",
            data: { actionPlanId: startupPlan.id, status: startupResult.status }, createdAt: now()
          }));
        await diagnostics.run({
          plan,
          carrierResults: launch.carrierResults,
          createdAt: intent.requestedAt
        });
        if (startupResult?.status === "failed" && !nativeErrorPage) throw new Error("Configured startup navigation failed.");
        if (launch.session.status === "running") {
          if (startupPlan) {
            const live = await runtime.status(launch.session.id);
            if (live?.status !== "running") { navigationPending = true;throw new Error("Owned browser closed during startup."); }
            if (reference && initialization) await browserStorage.initialization.acknowledge(reference, initialization, intent.requestedAt);
          } else {
            const reference = await requireBoundStorage(configuration.browserStorage.id);
            await browserStorage.initialization.apply(reference, intent.requestedAt);
          }
        }
      } catch (error) {
        try {
          await runtime.shutdown(launch.session.id, intent.requestedAt);
        } finally {
          carrierEvidence.delete(launch.session.id);
          startupEvidence.delete(launch.session.id);
        }
        if (navigationPending) return { status: "failed", message: "Configured startup navigation failed; check the URL and network before retrying.", errorCode: "MP_PROFILE_STARTUP_NAVIGATION_FAILED" };
        throw error;
      }

      return launch.session.status === "running"
        ? { status: "running", message: ["Profile launched through composed MaskPilot services.", launch.session.directoryNotice].filter(Boolean).join(" "), context: launch.session.directoryNoticeCode ? { notice: launch.session.directoryNoticeCode } : undefined }
        : { status: "failed", message: launch.session.failure?.message ?? "Runtime launch failed.", errorCode: launch.session.failure?.code };
    },
    async stop(intent) {
      const sessions = await runtime.listByProfile(intent.profileId);
      const active = sessions.find((session) => session.status === "running" || session.status === "starting");
      if (!active) {
        throw new ProfileRuntimeUnavailableError("No owned runtime session is available for Stop.");
      }

      try { await runtime.shutdown(active.id, intent.requestedAt); }
      catch (error) {
        if (error instanceof RuntimeNativeShutdownError) {
          carrierEvidence.delete(active.id); startupEvidence.delete(active.id);
          return { status: "failed", message: error.message, errorCode: error.code };
        }
        if (!(error instanceof RuntimeProcessExitError)) throw error;
        carrierEvidence.delete(active.id); startupEvidence.delete(active.id);
        return { status: "crashed", message: error.message, errorCode: error.code };
      }
      carrierEvidence.delete(active.id);
      startupEvidence.delete(active.id);
      return { status: "stopped", message: "Profile stopped through composed MaskPilot services." };
    },
    async status(profileId) {
      const sessions = await runtime.listByProfile(profileId);
      const active = sessions.find((session) => session.status === "running" || session.status === "starting");
      if (!active) return undefined;

      const live = await runtime.status(active.id);
      if (!live) return undefined;
      if (live.status === "running" || live.status === "starting") return "running";
      carrierEvidence.delete(active.id);
      startupEvidence.delete(active.id);
      if (live.status === "stopped") return "stopped";
      if (live.status === "crashed") return "crashed";
      if (live.status === "failed" || live.status === "timeout") return "failed";
      return undefined;
    }
  };
  const referenceResolver = createProfileReferenceResolver({ fingerprints: fingerprintsRepository, storage: browserStorage, proxies: proxyRepository, settings: runtimeSettingsRepository });
  const coordinator = createPersistenceCoordinator(persistenceRepositories.idempotencyRecords);
  const profiles = createProfileApplicationService({
    profiles: profilesRepository,
    runtime: profileRuntimePort,
    resources: {
      validate: referenceResolver.validate,
      committed: profile => proxies.bindProfile({ profileId: profile.id, proxyId: profile.references.proxyId, now: profile.updatedAt }).then(() => undefined),
      removed: profile => proxies.unbindProfile(profile.id)
    },
    coordination: {
      async run(scope, operation) {
        try { return await coordinator.run(scope, operation); }
        catch (error) {
          if (error instanceof PersistenceCoordinationError) throw new ProfileRuntimeUnavailableError(error.phase === "release" ? "Profile changes may have been saved; refresh before retrying." : "Profile management is busy or unavailable.", { cause: error });
          throw error;
        }
      }
    },
    operations: {
      async record(operation) {
        await operationalEvidence.recordProfile(operation);
      }
    }
  });
  const profileManagement = createProfileManagement({ profiles, fingerprints: fingerprintsRepository, storage: browserStorage,
    proxies: proxyRepository, settings: runtimeSettingsRepository, proxyService: proxies, references: referenceResolver,
    paths: input.runtimePaths, now });
  const seedProfileResources = profileManagement.seed;

  const profileTransfer = createProfileTransferService({ profiles, fingerprints: fingerprintsRepository, storage: browserStorage,
    proxies: proxyRepository, proxyService: proxies, settings: runtimeSettingsRepository, adapter: runtimeAdapter, coordinator,
    journal: persistenceRepositories.idempotencyRecords, configuration: configurationForProfile,
    audit: (event, intent) => operationalEvidence.recordTransfer(event, intent), now });

  return {
    ready: profileTransfer.ready,
    exportProfile: profileTransfer.exportProfile,
    previewProfileImport: profileTransfer.previewProfileImport,
    importProfile: profileTransfer.importProfile,
    shutdown: () => shutdownOwnedProfiles(profiles, runtime),
    profiles,
    updateProfile: profileManagement.update,
    bindProxyForProfile: profileManagement.bindProxy,
    deleteProxy: profileManagement.deleteProxy,
    async controlBrowserForProfile(profileId, input, requestId) {
      const createdAt = now();
      const name = input && typeof input === "object" ? (input as { action?: unknown }).action : undefined;
      const definition = buildBrowserControlApiContract().actions.find(candidate => candidate.name === name);
      const action = definition?.name ?? "invalid";
      const audit = { id: `browser-control-${randomUUID()}`, profileId, action: `browserControl.${action}`, requestId, createdAt,
        risk: definition?.risk ?? "low" };
      async function record(status: "started" | "completed" | "failed", execution?: BrowserControlExecutionEvidence) {
        const updatedAt = now();
        const data = serializeBrowserControlAudit(createBrowserControlAudit({ ...audit, status, updatedAt, execution }));
        try {
          await persistenceRepositories.auditEvents.put(persistenceRecord("auditEvents", audit.id, data, createdAt, updatedAt));
        } catch {
          throw new AutomationRouteUnavailableError(status === "started"
            ? "Browser control audit storage is unavailable; the action was not started."
            : "Browser control audit update failed; the action may have taken effect.");
        }
      }
      await record("started");
      let result: ProfileBrowserActionResult;
      try {
        await profiles.reconcileStatus(profileId);
        result = await profiles.controlBrowser(profileId, input, createdAt);
      } catch (error) {
        await record("failed");
        throw error;
      }
      let execution: BrowserControlExecutionEvidence;
      try {
        const runtimeResult = result as Partial<RuntimeControlResult>;
        execution = parseBrowserControlExecutionEvidence({ sessionId: runtimeResult.sessionId, launchPlanId: runtimeResult.launchPlanId,
          actionPlanId: runtimeResult.actionPlanId, carrier: runtimeResult.carrierResult?.kind, carrierStatus: runtimeResult.carrierResult?.status });
      } catch {
        await record("failed");
        throw new AutomationRouteUnavailableError("Browser control execution evidence is unavailable; the action may have taken effect.");
      }
      await record(result.status, execution);
      if (result.status === "failed") {
        if (result.code === "MP_BROWSER_ACTION_TIMEOUT") throw new AutomationRouteUnavailableError(result.message ?? "Browser control timed out; the action may have taken effect.", { reason: "browser-control-timeout", outcome: "unconfirmed" });
        if (["MP_BROWSER_RUNTIME_UNAVAILABLE", "MP_BROWSER_DOWNLOADS_UNAVAILABLE"].includes(result.code ?? "")) throw new AutomationRouteUnavailableError(result.message ?? "Browser control is unavailable.");
        throw new Error(result.message ?? "Browser control failed.");
      }
      return result;
    },
    browserControlAuditEvents: async profileId => (await operationalEvidence.auditEvents(profileId)).filter(event => event.category === "browser-control"),
    browserStorage,
    importCookiesForStorage: async (browserStorageId, cookies) => browserStorage.importCookies({ reference: await requireBoundStorage(browserStorageId), cookies: parseLiveCookies(cookies) }),
    exportCookiesForStorage: async (browserStorageId, transfer?: { readonly format: unknown; readonly origin?: unknown }) => {
      const reference = await requireBoundStorage(browserStorageId);
      return browserStorage.exportCookies({ reference, snapshotId: `${reference.profileId}-export-${randomUUID()}`, snapshotName: "Exported browser cookies", transfer });
    },
    clearCookiesForStorage: async (browserStorageId, areas) => browserStorage.clear({ reference: await requireBoundStorage(browserStorageId), areas: parseCookieClearAreas(areas) }),
    proxies,
    fingerprints: {
      delete: fingerprintId => profiles.withUnboundResource("fingerprintId", fingerprintId, async () => {
        await deleteFingerprintRecord(fingerprintsRepository, fingerprintId);
        return { id: fingerprintId, status: "deleted" };
      }),
      list: () => withFingerprintErrorBoundary(async () => (await listFingerprints(fingerprintsRepository)).map(toFingerprintProjection)),
      create: (input) => withFingerprintErrorBoundary(async () => toFingerprintProjection(await createFingerprintRecord(fingerprintsRepository, normalizeFingerprintCreate(input)))),
      update: (fingerprintId, update) => withFingerprintErrorBoundary(async () => toFingerprintProjection(await updateFingerprintRecord(fingerprintsRepository, fingerprintId, normalizeFingerprintUpdate(update))))
    },
    runtimeSettings: {
      listForManagement: async () => runtimeSettingsRepository.inspectList ? runtimeSettingsRepository.inspectList() : (await runtimeSettingsRepository.list()).map(settings => inspectRuntimeSettings(settings, settings.id)),
      list: () => runtimeSettingsRepository.list(),
      read: (runtimeSettingsId) => runtimeSettingsRepository.read(runtimeSettingsId),
      update: (runtimeSettingsId, update) => updateRuntimeSettingsRecord(runtimeSettingsRepository, runtimeSettingsId, normalizeRuntimeSettingsUpdate(update), now())
    },
    diagnostics,
    runtime,
    listProfiles: () => profiles.list(),
    seedProfileResources,
    runDiagnosticsForProfile: async (profileId) => {
      await profiles.reconcileStatus(profileId);
      const requestedAt = now();
      const { plan } = await createPlanForProfile(profileId, requestedAt);
      const report = await diagnostics.run({
        plan,
        createdAt: requestedAt,
        requestedBy: "local-user"
      });
      const projection = await diagnostics.read(report.id);
      if (!projection) throw new Error(`Diagnostic report not found after run: ${report.id}`);
      return projection;
    },
    async diagnosticSummaries(profileIds) {
      try { return await diagnostics.summariesByProfile(profileIds); }
      catch { throw new AutomationRouteUnavailableError("Diagnostic summary storage is unavailable, corrupt or unsupported."); }
    },
    diagnosticsForProfile: (profileId) => diagnostics.listByProfile(profileId),
    operationalEvidence
  };

  async function createPlanForProfile(profileId: string, requestedAt: Date) {
    const configured = await configurationForProfile(profileId, requestedAt);
    return { ...configured, plan: createExecutionPlan(configured.configuration) };
  }

  async function configurationForProfile(profileId: string, requestedAt: Date) {
    const profile = await requireProfile(profilesRepository, profileId);
    const { fingerprint, settings: runtimeSettings, proxy } = await referenceResolver.resolve(profileId, profile.references);
    if (!proxy) throw new ProfileRuntimeUnavailableError("Configured Proxy is unavailable.");
    const runtimeSettingsBridgeInput = toRuntimeSettingsBridgeInput(runtimeSettings);
    const configuration = {
      profileId,
      fingerprint: {
        id: fingerprint.id,
        schemaVersion: fingerprint.schemaVersion,
        schema: fingerprint.schema
      },
      browserStorage: {
        id: profile.references.browserStorageId
      },
      proxy: toProxyBridgeInput(proxy),
      runtimeSettings: runtimeSettingsBridgeInput,
      requestedAt
    };

    return {
      fingerprint,
      proxy,
      runtimeSettings,
      runtimeSettingsBridgeInput,
      configuration
    };
  }
}
