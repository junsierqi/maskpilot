import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import { createBrowserControlExecutionPlan, createExecutionPlan } from "../browser-bridge/index.js";
import { browserControlAuditProjection, createBrowserControlAudit, parseBrowserControlExecutionEvidence, serializeBrowserControlAudit, type BrowserControlExecutionEvidence } from "../diagnostics-center/browser-control-audit.js";
import { AutomationRouteUnavailableError, buildBrowserControlApiContract } from "./index.js";
import { createDefaultCarrierExecutorRegistry, type CarrierExecutionResult } from "../browser-carriers/index.js";
import { ChromiumProxyAuthenticationError } from "../browser-carriers/chromium-proxy-auth.js";
import {
  createBrowserStorageReference,
  createBrowserStorageService,
  assertCookieSnapshotOwner,
  mergeCookieSnapshot,
  parseLiveCookies,
  parseCookieClearAreas,
  type BrowserStorageActionResult,
  type BrowserStorageRepository,
  type BrowserStorageReference,
  type BrowserStorageService,
  type BrowserCookie,
  type CookieSnapshot
} from "../browser-storage/index.js";
import {
  createDiagnosticsRunner,
  type DiagnosticApiProjection,
  type DiagnosticReportRepository,
  type DiagnosticsRunner
} from "../diagnostics-center/index.js";
import { observationsFromBrowserSnapshot } from "../diagnostics-center/browser-evidence.js";
import { deserializeDiagnosticReport, serializeDiagnosticReport } from "../diagnostics-center/report-storage.js";
import {
  createFingerprint,
  createFingerprintRecord,
  updateFingerprintRecord,
  type Fingerprint,
  type FingerprintRepository
} from "../fingerprint-core/index.js";
import { createInMemoryPersistenceRepositories } from "../persistence/index.js";
import {
  createPersistenceRepositories,
  type PersistenceDataset,
  type PersistenceRepository
} from "../persistence/index.js";
import {
  createProfileApplicationService,
  createProfile,
  type Profile,
  type ProfileApplicationService,
  type ProfileLaunchIntent,
  type ProfileOperationRecord,
  type ProfileRepository,
  type ProfileRuntimePort,
  type ProfileBrowserActionResult,
  type ProfileStopIntent
} from "../profile-core/index.js";
import {
  createProxyManagementService,
  toProxyBridgeInput,
  type ProxyCheckResult,
  type ProxyConfig,
  type ProxyProfileBinding,
  type ProxyCheckerPort,
  type ProxyManagementService,
  type ProxyOperationRecord,
  type ProxyRepository
} from "../proxy-core/index.js";
import {
  createInMemoryRuntimeSessionRepository,
  createRuntimeExecutionBridge,
  RuntimeLaunchBindingError,
  RuntimeProfileDirectoryError,
  type RuntimeAdapter,
  type RuntimeControlResult,
  type RuntimeExecutionBridge
} from "../runtime-adapter/index.js";
import {
  createRuntimeSettings,
  toRuntimeSettingsBridgeInput,
  type RuntimeSettings,
  type RuntimePathPolicy,
  type RuntimeSettingsReference,
  type RuntimeSettingsRepository
} from "../runtime-settings/index.js";

export interface MaskPilotApplication {
  readonly controlBrowserForProfile: (profileId: string, input: unknown, requestId?: string) => Promise<ProfileBrowserActionResult>;
  readonly browserControlAuditEvents: (profileId?: string) => Promise<readonly Record<string, unknown>[]>;
  readonly profiles: ProfileApplicationService;
  readonly browserStorage: BrowserStorageService;
  readonly proxies: ProxyManagementService;
  readonly fingerprints: {
    readonly list: () => Promise<readonly Fingerprint[]>;
    readonly create: (input: unknown) => Promise<Fingerprint>;
    readonly update: (fingerprintId: string, input: unknown) => Promise<Fingerprint>;
  };
  readonly runtimeSettings: {
    readonly list: () => Promise<readonly RuntimeSettings[]>;
    readonly read: (runtimeSettingsId: string) => Promise<RuntimeSettings | undefined>;
    readonly update: (runtimeSettingsId: string, input: unknown) => Promise<RuntimeSettings>;
  };
  readonly diagnostics: DiagnosticsRunner;
  readonly runtime: RuntimeExecutionBridge;
  readonly listProfiles: () => Promise<readonly Profile[]>;
  readonly seedProfileResources: (input: SeedProfileResourcesInput) => Promise<SeedProfileResourcesResult>;
  readonly runDiagnosticsForProfile: (profileId: string) => Promise<DiagnosticApiProjection>;
  readonly diagnosticsForProfile: (profileId: string) => Promise<readonly DiagnosticApiProjection[]>;
  readonly importCookiesForStorage: (browserStorageId: string, cookies: unknown) => Promise<BrowserStorageActionResult>;
  readonly exportCookiesForStorage: (browserStorageId: string) => Promise<CookieSnapshot>;
  readonly clearCookiesForStorage: (browserStorageId: string, areas: unknown) => Promise<BrowserStorageActionResult>;
  readonly operations: {
    readonly profile: readonly ProfileOperationRecord[];
    readonly proxy: readonly ProxyOperationRecord[];
  };
}

export interface SeedProfileResourcesInput {
  readonly profileId: string;
  readonly profileName: string;
  readonly fingerprintId: string;
  readonly browserStorageId: string;
  readonly proxyId: string;
  readonly runtimeSettingsId: string;
  readonly defaultProxyType?: "direct" | "http";
  readonly now?: Date;
}

export interface SeedProfileResourcesResult {
  readonly profile: Profile;
  readonly fingerprint: Fingerprint;
  readonly browserStorage: BrowserStorageReference;
  readonly runtimeSettings: RuntimeSettings;
}

export function createMaskPilotApplication(input: {
  readonly now?: () => Date;
  readonly runtimeAdapter?: RuntimeAdapter;
  readonly runtimePaths?: Partial<RuntimePathPolicy> & { readonly runtimeConfigRoot?: string };
  readonly runtimeLaunchArgs?: readonly string[];
  readonly proxyChecker?: ProxyCheckerPort;
  readonly persistenceRoot?: string;
} = {}): MaskPilotApplication {
  const now = input.now ?? (() => new Date());
  const persistenceRepositories = input.persistenceRoot
    ? createPersistenceRepositories({ backend: "file-store", fileStoreRoot: input.persistenceRoot })
    : createInMemoryPersistenceRepositories();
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
        proxyOperations.push(operation);
      }
    }
  });
  const runtimeSessions = createInMemoryRuntimeSessionRepository();
  const runtime = createRuntimeExecutionBridge({
    adapter: input.runtimeAdapter ?? createUnconfiguredRuntimeAdapter(),
    carrierRegistry: createDefaultCarrierExecutorRegistry(),
    sessions: runtimeSessions
  });
  const carrierEvidence = new Map<string, readonly CarrierExecutionResult[]>();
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
            snapshot = await runtime.observe(active.id);
          } catch (error) {
            unavailableReason = error instanceof Error && /^(?:No |The |Runtime Adapter |Product browser |Browser observation )/u.test(error.message)
              ? error.message : "Product browser observation failed because the connection or page response was unavailable.";
          }
        }
        return {
          carrierResults: request.carrierResults ?? (active ? carrierEvidence.get(active.id) : undefined),
          observations: observationsFromBrowserSnapshot(request.plan, snapshot, unavailableReason)
        };
      }
    }
  });
  const profileOperations: ProfileOperationRecord[] = [];
  const proxyOperations: ProxyOperationRecord[] = [];
  async function activeSessionId(profileId: string): Promise<string> {
    const profile = await profiles.read(profileId);
    if (!profile) throw new Error("Profile was not found.");
    const sessions = await runtime.listByProfile(profileId);
    for (const session of [...sessions].reverse()) {
      if (session.status !== "running") continue;
      const live = await runtime.status(session.id);
      if (live?.status === "running") return live.id;
    }
    throw new AutomationRouteUnavailableError("Live operations require a running MaskPilot Profile.");
  }
  async function runCookieOperation(profileId: string, operation: "import" | "export" | "clear", cookies?: readonly BrowserCookie[]) {
    const sessionId = await activeSessionId(profileId);
    try {
      return await runtime.cookies({ sessionId, profileId, operation, cookies });
    } catch {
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
    async control(intent) {
      const sessionId = await activeSessionId(intent.profileId);
      const session = await runtime.status(sessionId);
      if (!session || session.status !== "running") throw new AutomationRouteUnavailableError("Browser control requires a running Profile.");
      const { configuration } = await configurationForProfile(intent.profileId, intent.requestedAt);
      const plan = createBrowserControlExecutionPlan({ configuration, intent, actionId: randomUUID(), sessionId, launchPlanId: session.planId });
      return runtime.control({ plan });
    },
    async launch(intent) {
      const { runtimeSettings, runtimeSettingsBridgeInput, configuration, plan, proxy } = await createPlanForProfile(intent.profileId, intent.requestedAt);
      const profileDirectoryBindings = await Promise.all((await listProfiles(profilesRepository)).map(async profile => {
        const settings = await runtimeSettingsRepository.read(profile.references.runtimeSettingsId);
        return { profileId: profile.id, userDataRoot: settings?.paths.userDataRoot ?? runtimeSettings.paths.userDataRoot };
      }));
      let launch: Awaited<ReturnType<typeof runtime.launch>>;
      try {
        launch = await runtime.launch({
          sessionId: `${intent.profileId}:runtime:${intent.requestedAt.toISOString()}`,
          plan,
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
        if (error instanceof RuntimeLaunchBindingError || error instanceof RuntimeProfileDirectoryError || error instanceof ChromiumProxyAuthenticationError) {
          return { status: "failed", message: error.message, errorCode: error.code };
        }
        throw error;
      }
      carrierEvidence.set(launch.session.id, launch.carrierResults);

      try {
        await diagnostics.run({
          plan,
          carrierResults: launch.carrierResults,
          createdAt: intent.requestedAt
        });
      } catch (error) {
        try {
          await runtime.shutdown(launch.session.id, intent.requestedAt);
        } finally {
          carrierEvidence.delete(launch.session.id);
        }
        throw error;
      }

      return launch.session.status === "running"
        ? { status: "running", message: ["Profile launched through composed MaskPilot services.", launch.session.directoryNotice].filter(Boolean).join(" ") }
        : { status: "failed", message: launch.session.failure?.message ?? "Runtime launch failed.", errorCode: launch.session.failure?.code };
    },
    async stop(intent) {
      const sessions = await runtime.listByProfile(intent.profileId);
      const active = sessions.find((session) => session.status === "running" || session.status === "starting");
      if (!active) {
        return { status: "failed", message: "No active runtime session.", errorCode: "MP_RUNTIME_NOT_RUNNING" };
      }

      await runtime.shutdown(active.id, intent.requestedAt);
      carrierEvidence.delete(active.id);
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
      if (live.status === "stopped") return "stopped";
      if (live.status === "crashed") return "crashed";
      if (live.status === "failed" || live.status === "timeout") return "failed";
      return undefined;
    }
  };
  const profiles = createProfileApplicationService({
    profiles: profilesRepository,
    runtime: profileRuntimePort,
    operations: {
      async record(operation) {
        profileOperations.push(operation);
      }
    }
  });
  async function seedProfileResources(seed: SeedProfileResourcesInput): Promise<SeedProfileResourcesResult> {
    const createdAt = seed.now ?? now();
    createProfile({ id: seed.profileId, name: seed.profileName, status: "ready", now: createdAt, references: {
      fingerprintId: seed.fingerprintId, browserStorageId: seed.browserStorageId, proxyId: seed.proxyId, runtimeSettingsId: seed.runtimeSettingsId
    } });
    const [existingProfile, existingStorage, existingSettings, existingFingerprint, existingProxy] = await Promise.all([
      profiles.read(seed.profileId), browserStorage.readReference(seed.browserStorageId), runtimeSettingsRepository.read(seed.runtimeSettingsId),
      fingerprintsRepository.read(seed.fingerprintId), proxyRepository.read(seed.proxyId)
    ]);
    if (existingProfile) throw new Error("Profile already exists.");
    if (existingStorage && existingStorage.profileId !== seed.profileId) throw new Error("Browser Storage belongs to a different Profile.");
    if (existingSettings?.profileId && existingSettings.profileId !== seed.profileId) throw new Error("Runtime Settings belongs to a different Profile.");
    const fingerprint = existingFingerprint ?? createFingerprint({
      id: seed.fingerprintId,
      name: `${seed.profileName} fingerprint`,
      status: "ready",
      now: createdAt
    });
    if (!existingFingerprint) await fingerprintsRepository.create(fingerprint);
    const browserStorageReference = existingStorage ?? createBrowserStorageReference({
      id: seed.browserStorageId,
      profileId: seed.profileId,
      now: createdAt
    });
    if (!existingStorage) await browserStorage.saveReference(browserStorageReference);
    if (!existingProxy) await proxies.create({
      id: seed.proxyId,
      name: `${seed.profileName} proxy`,
      type: seed.defaultProxyType ?? "direct",
      host: seed.defaultProxyType === "http" ? "127.0.0.1" : "",
      port: seed.defaultProxyType === "http" ? 18080 : 0,
      now: createdAt
    });
    await proxies.bindProfile({
      profileId: seed.profileId,
      proxyId: seed.proxyId,
      now: createdAt
    });
    const runtimeSettings = existingSettings ?? createRuntimeSettings({
      id: seed.runtimeSettingsId,
      profileId: seed.profileId,
      paths: {
        userDataRoot: input.runtimePaths?.userDataRoot ?? "runtime/profiles",
        downloadRoot: input.runtimePaths?.downloadRoot ?? "runtime/downloads",
        chromiumSourceRoot: input.runtimePaths?.chromiumSourceRoot,
        chromiumBuildOutputRoot: input.runtimePaths?.chromiumBuildOutputRoot,
        productExecutablePath: input.runtimePaths?.productExecutablePath,
        executablePath: input.runtimePaths?.executablePath
      },
      now: createdAt
    });
    if (!existingSettings) await runtimeSettingsRepository.save(runtimeSettings);
    const profile = await profiles.create({
      id: seed.profileId,
      name: seed.profileName,
      status: "ready",
      references: {
        fingerprintId: seed.fingerprintId,
        browserStorageId: seed.browserStorageId,
        proxyId: seed.proxyId,
        runtimeSettingsId: seed.runtimeSettingsId
      },
      now: createdAt
    });

    return {
      profile,
      fingerprint,
      browserStorage: browserStorageReference,
      runtimeSettings
    };
  }

  return {
    profiles,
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
        if (["MP_BROWSER_RUNTIME_UNAVAILABLE", "MP_BROWSER_DOWNLOADS_UNAVAILABLE"].includes(result.code ?? "")) throw new AutomationRouteUnavailableError(result.message ?? "Browser control is unavailable.");
        throw new Error(result.message ?? "Browser control failed.");
      }
      return result;
    },
    async browserControlAuditEvents(profileId) {
      try {
        const records = await persistenceRepositories.auditEvents.list(profileId ? { profileId } : undefined);
        return records.records.filter(record => record.data.kind === "browser-control").map(record => browserControlAuditProjection(record.data));
      } catch {
        throw new AutomationRouteUnavailableError("Browser control audit storage is unavailable or corrupt.");
      }
    },
    browserStorage,
    importCookiesForStorage: async (browserStorageId, cookies) => browserStorage.importCookies({ reference: await requireBoundStorage(browserStorageId), cookies: parseLiveCookies(cookies) }),
    exportCookiesForStorage: async (browserStorageId) => {
      const reference = await requireBoundStorage(browserStorageId);
      return browserStorage.exportCookies({ reference, snapshotId: `${reference.profileId}-export-${randomUUID()}`, snapshotName: "Exported browser cookies" });
    },
    clearCookiesForStorage: async (browserStorageId, areas) => browserStorage.clear({ reference: await requireBoundStorage(browserStorageId), areas: parseCookieClearAreas(areas) }),
    proxies,
    fingerprints: {
      list: () => listFingerprints(fingerprintsRepository),
      create: (input) => createFingerprintRecord(fingerprintsRepository, normalizeFingerprintCreate(input)),
      update: (fingerprintId, update) => updateFingerprintRecord(fingerprintsRepository, fingerprintId, normalizeFingerprintUpdate(update))
    },
    runtimeSettings: {
      list: () => runtimeSettingsRepository.list(),
      read: (runtimeSettingsId) => runtimeSettingsRepository.read(runtimeSettingsId),
      update: (runtimeSettingsId, update) => updateRuntimeSettingsRecord(runtimeSettingsRepository, runtimeSettingsId, normalizeRuntimeSettingsUpdate(update), now())
    },
    diagnostics,
    runtime,
    listProfiles: () => Promise.resolve().then(() => listProfiles(profilesRepository)),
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
    diagnosticsForProfile: (profileId) => diagnostics.listByProfile(profileId),
    operations: {
      profile: profileOperations,
      proxy: proxyOperations
    }
  };

  async function createPlanForProfile(profileId: string, requestedAt: Date) {
    const configured = await configurationForProfile(profileId, requestedAt);
    return { ...configured, plan: createExecutionPlan(configured.configuration) };
  }

  async function configurationForProfile(profileId: string, requestedAt: Date) {
    const profile = await requireProfile(profilesRepository, profileId);
    const fingerprint = await requireFingerprint(fingerprintsRepository, profile.references.fingerprintId);
    const runtimeSettings = await requireRuntimeSettings(runtimeSettingsRepository, profile.references.runtimeSettingsId);
    const proxy = await proxyRepository.read(profile.references.proxyId);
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
      proxy: proxy ? toProxyBridgeInput(proxy) : undefined,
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

function createPersistentProfileRepository(repository: PersistenceRepository<Record<string, unknown>>): ProfileRepository & { readonly list: () => Promise<readonly Profile[]> } {
  return {
    async create(profile) {
      await repository.put(persistenceRecord("profiles", profile.id, serializeProfile(profile), profile.createdAt, profile.updatedAt), { ifAbsent: true });
    },
    async read(id) {
      const record = await repository.get(id);
      return record ? deserializeProfile(record.data) : undefined;
    },
    async update(profile) {
      await repository.put(persistenceRecord("profiles", profile.id, serializeProfile(profile), profile.createdAt, profile.updatedAt));
    },
    async delete(id) {
      await repository.delete(id);
    },
    async list() {
      const result = await repository.list();
      return result.records.map((record) => deserializeProfile(record.data));
    }
  };
}

function createPersistentFingerprintRepository(repository: PersistenceRepository<Record<string, unknown>>): FingerprintRepository & { readonly list: () => Promise<readonly Fingerprint[]> } {
  return {
    async create(fingerprint) {
      await repository.put(persistenceRecord("fingerprints", fingerprint.id, serializeFingerprint(fingerprint), fingerprint.createdAt, fingerprint.updatedAt), { ifAbsent: true });
    },
    async read(id) {
      const record = await repository.get(id);
      return record ? deserializeFingerprint(record.data) : undefined;
    },
    async update(fingerprint) {
      await repository.put(persistenceRecord("fingerprints", fingerprint.id, serializeFingerprint(fingerprint), fingerprint.createdAt, fingerprint.updatedAt));
    },
    async delete(id) {
      await repository.delete(id);
    },
    async list() {
      const result = await repository.list();
      return result.records.map((record) => deserializeFingerprint(record.data));
    }
  };
}

function createPersistentBrowserStorageRepository(repository: PersistenceRepository<Record<string, unknown>>): BrowserStorageRepository {
  return {
    async saveReference(reference) {
      const existing = await repository.get(browserStorageReferenceKey(reference.id));
      if (existing && existing.data.profileId !== reference.profileId) throw new Error("Browser Storage belongs to a different Profile.");
      await repository.put(persistenceRecord("browserStorage", browserStorageReferenceKey(reference.id), {
        kind: "reference",
        ...serializeBrowserStorageReference(reference)
      }, reference.createdAt, reference.updatedAt), { ifAbsent: !existing });
    },
    async readReference(id) {
      const record = await repository.get(browserStorageReferenceKey(id));
      return record ? deserializeBrowserStorageReference(record.data) : undefined;
    },
    async listReferences() {
      const result = await repository.list();
      return result.records
        .filter((record) => record.data.kind === "reference")
        .map((record) => deserializeBrowserStorageReference(record.data));
    },
    async saveCookieSnapshot(snapshot) {
      const saved = await repository.mutate(browserStorageSnapshotKey(snapshot.id), current => {
        if (current && current.data.kind !== "cookieSnapshot") throw new Error("Stored Cookie snapshot has an invalid record kind.");
        const value = mergeCookieSnapshot(current ? deserializeCookieSnapshot(current.data) : undefined, snapshot);
        return persistenceRecord("browserStorage", browserStorageSnapshotKey(value.id), {
          kind: "cookieSnapshot", ...serializeCookieSnapshot(value)
        }, value.createdAt, value.updatedAt);
      });
      if (!saved) throw new Error("Cookie snapshot update did not produce a record.");
      return deserializeCookieSnapshot(saved.data);
    },
    async listCookieSnapshots(profileId) {
      const result = await repository.list({ profileId });
      return result.records
        .filter((record) => record.data.kind === "cookieSnapshot")
        .map((record) => deserializeCookieSnapshot(record.data));
    },
    async deleteCookieSnapshot(id, reference) {
      await repository.mutate(browserStorageSnapshotKey(id), current => {
        if (current) {
          if (current.data.kind !== "cookieSnapshot") throw new Error("Stored Cookie snapshot has an invalid record kind.");
          assertCookieSnapshotOwner(deserializeCookieSnapshot(current.data), reference);
        }
        return undefined;
      });
    },
    async deleteByProfile(profileId) {
      const result = await repository.list({ profileId });
      await Promise.all(result.records.map(record => repository.mutate(record.id, current => current?.data.profileId === profileId ? undefined : current)));
    }
  };
}

function createPersistentProxyRepository(repository: PersistenceRepository<Record<string, unknown>>): ProxyRepository {
  return {
    async save(proxy) {
      await repository.put(persistenceRecord("proxies", proxyKey(proxy.id), {
        kind: "proxy",
        ...serializeProxy(proxy)
      }, proxy.createdAt, proxy.updatedAt));
    },
    async read(id) {
      const record = await repository.get(proxyKey(id));
      return record ? deserializeProxy(record.data) : undefined;
    },
    async list() {
      const result = await repository.list();
      return result.records
        .filter((record) => record.data.kind === "proxy")
        .map((record) => deserializeProxy(record.data));
    },
    async delete(id) {
      await repository.delete(proxyKey(id));
      await repository.delete(proxyCheckKey(id));
      const bindings = await repository.list();
      await Promise.all(bindings.records
        .filter((record) => record.data.kind === "binding" && record.data.proxyId === id)
        .map((record) => repository.delete(record.id)));
    },
    async bindProfile(binding) {
      await repository.put(persistenceRecord("proxies", proxyBindingKey(binding.profileId), {
        kind: "binding",
        ...serializeProxyBinding(binding)
      }, binding.boundAt, binding.boundAt));
    },
    async unbindProfile(profileId) {
      await repository.delete(proxyBindingKey(profileId));
    },
    async readBinding(profileId) {
      const record = await repository.get(proxyBindingKey(profileId));
      return record ? deserializeProxyBinding(record.data) : undefined;
    },
    async listBindings(proxyId) {
      const result = await repository.list();
      return result.records
        .filter((record) => record.data.kind === "binding" && record.data.proxyId === proxyId)
        .map((record) => deserializeProxyBinding(record.data));
    },
    async saveCheckResult(result) {
      await repository.put(persistenceRecord("proxies", proxyCheckKey(result.proxyId), {
        kind: "check",
        ...serializeProxyCheckResult(result)
      }, result.checkedAt, result.checkedAt));
    },
    async readLastCheck(proxyId) {
      const record = await repository.get(proxyCheckKey(proxyId));
      return record ? deserializeProxyCheckResult(record.data) : undefined;
    }
  };
}

function createPersistentRuntimeSettingsRepository(repository: PersistenceRepository<Record<string, unknown>>): RuntimeSettingsRepository {
  return {
    async save(settings) {
      const existing = await repository.get(runtimeSettingsKey(settings.id));
      if (existing && existing.data.profileId !== settings.profileId) throw new Error("Runtime Settings belongs to a different Profile.");
      await repository.put(persistenceRecord("runtimeSettings", runtimeSettingsKey(settings.id), {
        kind: "settings",
        ...serializeRuntimeSettings(settings)
      }, settings.createdAt, settings.updatedAt), { ifAbsent: !existing });
    },
    async read(id) {
      const record = await repository.get(runtimeSettingsKey(id));
      return record ? deserializeRuntimeSettings(record.data) : undefined;
    },
    async list() {
      const result = await repository.list();
      return result.records
        .filter((record) => record.data.kind === "settings")
        .map((record) => deserializeRuntimeSettings(record.data));
    },
    async delete(id) {
      await repository.delete(runtimeSettingsKey(id));
    },
    async bindProfile(reference) {
      await repository.put(persistenceRecord("runtimeSettings", runtimeSettingsBindingKey(reference.profileId), {
        kind: "binding",
        ...reference
      }));
    },
    async readProfileReference(profileId) {
      const record = await repository.get(runtimeSettingsBindingKey(profileId));
      return record ? record.data as unknown as RuntimeSettingsReference : undefined;
    }
  };
}

function createPersistentDiagnosticReportRepository(repository: PersistenceRepository<Record<string, unknown>>): DiagnosticReportRepository {
  return {
    async save(report) {
      await repository.put(persistenceRecord("diagnosticReports", report.id, serializeDiagnosticReport(report), report.createdAt, report.createdAt));
    },
    async read(id) {
      const record = await repository.get(id);
      return record ? deserializeDiagnosticReport(record.data) : undefined;
    },
    async listByProfile(profileId) {
      const result = await repository.list({ profileId });
      return result.records.map((record) => deserializeDiagnosticReport(record.data));
    }
  };
}

function createUnconfiguredRuntimeAdapter(): RuntimeAdapter {
  return {
    kind: "chromium",
    async launch() {
      throw new Error("Runtime Adapter is not configured.");
    },
    async shutdown() {
      throw new Error("Runtime Adapter is not configured.");
    },
    async status() {
      return undefined;
    },
    async attachCdp(session, requestedAt) {
      return {
        sessionId: session.id,
        cdpEndpoint: "",
        attachedAt: requestedAt,
        status: "failed"
      };
    }
  };
}

function createInMemoryProfileRepository(): ProfileRepository {
  const profiles = new Map<string, Profile>();

  return {
    async create(profile) {
      profiles.set(profile.id, profile);
    },
    async read(id) {
      return profiles.get(id);
    },
    async update(profile) {
      profiles.set(profile.id, profile);
    },
    async delete(id) {
      profiles.delete(id);
    },
    async list() {
      return Array.from(profiles.values());
    }
  } as ProfileRepository & { readonly list: () => Promise<readonly Profile[]> };
}

function createInMemoryFingerprintRepository(): FingerprintRepository {
  const fingerprints = new Map<string, Fingerprint>();

  return {
    async create(fingerprint) {
      fingerprints.set(fingerprint.id, fingerprint);
    },
    async read(id) {
      return fingerprints.get(id);
    },
    async update(fingerprint) {
      fingerprints.set(fingerprint.id, fingerprint);
    },
    async delete(id) {
      fingerprints.delete(id);
    },
    async list() {
      return Array.from(fingerprints.values());
    }
  } as FingerprintRepository & { readonly list: () => Promise<readonly Fingerprint[]> };
}

function normalizeFingerprintCreate(input: unknown) {
  const record = input && typeof input === "object" && "fingerprint" in input
    ? (input as { readonly fingerprint?: unknown }).fingerprint
    : input;
  const body = record && typeof record === "object" ? record as Record<string, unknown> : {};
  return {
    id: body.id === undefined ? `fingerprint-${randomUUID()}` : String(body.id),
    name: body.name === undefined ? "New Fingerprint" : String(body.name),
    schema: body.schema && typeof body.schema === "object" ? body.schema as Parameters<typeof createFingerprintRecord>[1]["schema"] : undefined,
    templateId: body.templateId === undefined ? undefined : String(body.templateId),
    status: "ready" as const
  };
}

function normalizeFingerprintUpdate(input: unknown) {
  const record = input && typeof input === "object" && "fingerprint" in input
    ? (input as { readonly fingerprint?: unknown }).fingerprint
    : input;
  const body = record && typeof record === "object" ? record as Record<string, unknown> : {};
  return {
    ...(body.name === undefined ? {} : { name: String(body.name) }),
    ...(body.schema && typeof body.schema === "object" ? { schema: body.schema as Parameters<typeof updateFingerprintRecord>[2]["schema"] } : {}),
    ...(body.templateId === undefined ? {} : { templateId: String(body.templateId) })
  };
}

function normalizeRuntimeSettingsUpdate(input: unknown) {
  const record = input && typeof input === "object" && "runtimeSettings" in input
    ? (input as { readonly runtimeSettings?: unknown }).runtimeSettings
    : input;
  const body = record && typeof record === "object" ? record as Record<string, unknown> : {};
  const paths = body.paths && typeof body.paths === "object" ? body.paths as Record<string, unknown> : undefined;
  const launchArgs = body.launchArgs && typeof body.launchArgs === "object" ? body.launchArgs as Record<string, unknown> : undefined;
  const extensionPolicy = body.extensionPolicy && typeof body.extensionPolicy === "object" ? body.extensionPolicy as Record<string, unknown> : undefined;

  return {
    ...(body.target === undefined ? {} : { target: String(body.target) }),
    ...(body.browserMajorVersion === undefined ? {} : { browserMajorVersion: Number(body.browserMajorVersion) }),
    ...(body.mode === undefined ? {} : { mode: String(body.mode) }),
    ...(paths === undefined ? {} : {
      paths: {
        ...(paths.userDataRoot === undefined ? {} : { userDataRoot: String(paths.userDataRoot) }),
        ...(paths.downloadRoot === undefined ? {} : { downloadRoot: String(paths.downloadRoot) }),
        ...(paths.chromiumSourceRoot === undefined ? {} : { chromiumSourceRoot: optionalString(paths.chromiumSourceRoot) }),
        ...(paths.chromiumBuildOutputRoot === undefined ? {} : { chromiumBuildOutputRoot: optionalString(paths.chromiumBuildOutputRoot) }),
        ...(paths.productExecutablePath === undefined ? {} : { productExecutablePath: optionalString(paths.productExecutablePath) }),
        ...(paths.executablePath === undefined ? {} : { executablePath: optionalString(paths.executablePath) })
      }
    }),
    ...(launchArgs === undefined ? {} : {
      launchArgs: {
        ...(launchArgs.allowlist === undefined ? {} : { allowlist: stringArray(launchArgs.allowlist) }),
        ...(launchArgs.denylist === undefined ? {} : { denylist: stringArray(launchArgs.denylist) }),
        ...(launchArgs.extraArgs === undefined ? {} : { extraArgs: stringArray(launchArgs.extraArgs) })
      }
    }),
    ...(extensionPolicy === undefined ? {} : {
      extensionPolicy: {
        ...(extensionPolicy.mode === undefined ? {} : { mode: normalizeExtensionPolicyMode(extensionPolicy.mode) }),
        ...(extensionPolicy.allowedExtensionIds === undefined ? {} : { allowedExtensionIds: stringArray(extensionPolicy.allowedExtensionIds) }),
        ...(extensionPolicy.allowedExtensionPaths === undefined ? {} : { allowedExtensionPaths: stringArray(extensionPolicy.allowedExtensionPaths) })
      }
    }),
    ...(body.browserUiLocale === undefined ? {} : { browserUiLocale: optionalString(body.browserUiLocale) }),
    ...(body.certificateErrorPolicy === undefined ? {} : { certificateErrorPolicy: String(body.certificateErrorPolicy) }),
    ...(body.allowedCarriers === undefined ? {} : { allowedCarriers: stringArray(body.allowedCarriers) })
  };
}

async function updateRuntimeSettingsRecord(
  repository: RuntimeSettingsRepository,
  runtimeSettingsId: string,
  update: ReturnType<typeof normalizeRuntimeSettingsUpdate>,
  updatedAt: Date
): Promise<RuntimeSettings> {
  const current = await requireRuntimeSettings(repository, runtimeSettingsId);
  const next = createRuntimeSettings({
    id: current.id,
    profileId: current.profileId,
    target: (update.target ?? current.target) as Parameters<typeof createRuntimeSettings>[0]["target"],
    browserMajorVersion: update.browserMajorVersion ?? current.browserMajorVersion,
    mode: (update.mode ?? current.mode) as Parameters<typeof createRuntimeSettings>[0]["mode"],
    paths: {
      ...current.paths,
      ...(update.paths ?? {})
    },
    launchArgs: {
      ...current.launchArgs,
      ...(update.launchArgs ?? {})
    },
    extensionPolicy: {
      ...current.extensionPolicy,
      ...(update.extensionPolicy ?? {})
    },
    browserUiLocale: update.browserUiLocale ?? current.browserUiLocale,
    certificateErrorPolicy: (update.certificateErrorPolicy ?? current.certificateErrorPolicy) as Parameters<typeof createRuntimeSettings>[0]["certificateErrorPolicy"],
    allowedCarriers: (update.allowedCarriers ?? current.allowedCarriers) as Parameters<typeof createRuntimeSettings>[0]["allowedCarriers"],
    now: current.createdAt
  });
  const saved: RuntimeSettings = {
    ...next,
    createdAt: current.createdAt,
    updatedAt
  };
  await repository.save(saved);
  return saved;
}

function createInMemoryRuntimeSettingsRepository(): RuntimeSettingsRepository {
  const settings = new Map<string, RuntimeSettings>();

  return {
    async save(record) {
      settings.set(record.id, record);
    },
    async read(id) {
      return settings.get(id);
    },
    async list() {
      return Array.from(settings.values());
    },
    async delete(id) {
      settings.delete(id);
    },
    async bindProfile() {
      return undefined;
    },
    async readProfileReference() {
      return undefined;
    }
  };
}

async function listProfiles(repository: ProfileRepository): Promise<readonly Profile[]> {
  const typedRepository = repository as ProfileRepository & { readonly list?: () => Promise<readonly Profile[]> };
  if (typedRepository.list) {
    return typedRepository.list();
  }

  return [];
}

async function listFingerprints(repository: FingerprintRepository): Promise<readonly Fingerprint[]> {
  const typedRepository = repository as FingerprintRepository & { readonly list?: () => Promise<readonly Fingerprint[]> };
  if (typedRepository.list) {
    return typedRepository.list();
  }

  return [];
}

async function requireProfile(repository: ProfileRepository, id: string): Promise<Profile> {
  const profile = await repository.read(id);
  if (!profile) throw new Error(`Profile not found: ${id}`);
  return profile;
}

async function requireFingerprint(repository: FingerprintRepository, id: string): Promise<Fingerprint> {
  const fingerprint = await repository.read(id);
  if (!fingerprint) throw new Error(`Fingerprint not found: ${id}`);
  return fingerprint;
}

async function requireRuntimeSettings(repository: RuntimeSettingsRepository, id: string): Promise<RuntimeSettings> {
  const settings = await repository.read(id);
  if (!settings) throw new Error(`Runtime Settings not found: ${id}`);
  return settings;
}

function optionalString(value: unknown): string | undefined {
  const text = String(value ?? "").trim();
  return text ? text : undefined;
}

function normalizeExtensionPolicyMode(value: unknown): "disabled" | "allowlist" {
  return value === "allowlist" ? "allowlist" : "disabled";
}

function stringArray(value: unknown): readonly string[] {
  if (Array.isArray(value)) {
    return value.map((entry) => String(entry)).filter((entry) => entry.trim());
  }

  if (typeof value === "string") {
    return value
      .split(/\r?\n|,/u)
      .map((entry) => entry.trim())
      .filter(Boolean);
  }

  return [];
}

function persistenceRecord(
  dataset: PersistenceDataset,
  id: string,
  data: Record<string, unknown>,
  createdAt = new Date(),
  updatedAt = createdAt
) {
  return {
    dataset,
    id,
    version: 1,
    data,
    createdAt,
    updatedAt
  };
}

function serializeProfile(profile: Profile): Record<string, unknown> {
  return {
    ...profile,
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString()
  };
}

function deserializeProfile(data: Record<string, unknown>): Profile {
  return {
    id: String(data.id),
    name: String(data.name),
    status: data.status as Profile["status"],
    references: data.references as Profile["references"],
    createdAt: dateFrom(data.createdAt),
    updatedAt: dateFrom(data.updatedAt)
  };
}

function serializeFingerprint(fingerprint: Fingerprint): Record<string, unknown> {
  return {
    ...fingerprint,
    createdAt: fingerprint.createdAt.toISOString(),
    updatedAt: fingerprint.updatedAt.toISOString()
  };
}

function deserializeFingerprint(data: Record<string, unknown>): Fingerprint {
  return {
    id: String(data.id),
    name: String(data.name),
    status: data.status as Fingerprint["status"],
    templateId: typeof data.templateId === "string" ? data.templateId : undefined,
    schemaVersion: 1,
    schema: data.schema as Fingerprint["schema"],
    createdAt: dateFrom(data.createdAt),
    updatedAt: dateFrom(data.updatedAt)
  };
}

function serializeBrowserStorageReference(reference: BrowserStorageReference): Record<string, unknown> {
  return {
    ...reference,
    createdAt: reference.createdAt.toISOString(),
    updatedAt: reference.updatedAt.toISOString()
  };
}

function deserializeBrowserStorageReference(data: Record<string, unknown>): BrowserStorageReference {
  return {
    id: String(data.id),
    profileId: String(data.profileId),
    schemaVersion: 1,
    isolationKey: String(data.isolationKey),
    createdAt: dateFrom(data.createdAt),
    updatedAt: dateFrom(data.updatedAt)
  };
}

function serializeCookieSnapshot(snapshot: CookieSnapshot): Record<string, unknown> {
  return {
    ...snapshot,
    createdAt: snapshot.createdAt.toISOString(),
    updatedAt: snapshot.updatedAt.toISOString()
  };
}

function deserializeCookieSnapshot(data: Record<string, unknown>): CookieSnapshot {
  return {
    id: String(data.id),
    browserStorageId: String(data.browserStorageId),
    profileId: String(data.profileId),
    name: String(data.name),
    cookies: data.cookies as CookieSnapshot["cookies"],
    createdAt: dateFrom(data.createdAt),
    updatedAt: dateFrom(data.updatedAt)
  };
}

function serializeProxy(proxy: ProxyConfig): Record<string, unknown> {
  return {
    ...proxy,
    createdAt: proxy.createdAt.toISOString(),
    updatedAt: proxy.updatedAt.toISOString()
  };
}

function deserializeProxy(data: Record<string, unknown>): ProxyConfig {
  return {
    id: String(data.id),
    schemaVersion: 1,
    name: typeof data.name === "string" ? data.name : undefined,
    type: data.type as ProxyConfig["type"],
    host: String(data.host),
    port: Number(data.port),
    credentials: data.credentials as ProxyConfig["credentials"],
    geoHint: data.geoHint as ProxyConfig["geoHint"],
    createdAt: dateFrom(data.createdAt),
    updatedAt: dateFrom(data.updatedAt)
  };
}

function serializeProxyBinding(binding: ProxyProfileBinding): Record<string, unknown> {
  return {
    ...binding,
    boundAt: binding.boundAt.toISOString()
  };
}

function deserializeProxyBinding(data: Record<string, unknown>): ProxyProfileBinding {
  return {
    profileId: String(data.profileId),
    proxyId: String(data.proxyId),
    boundAt: dateFrom(data.boundAt)
  };
}

function serializeProxyCheckResult(result: ProxyCheckResult): Record<string, unknown> {
  return {
    ...result,
    checkedAt: result.checkedAt.toISOString()
  };
}

function deserializeProxyCheckResult(data: Record<string, unknown>): ProxyCheckResult {
  return {
    proxyId: String(data.proxyId),
    kind: data.kind as ProxyCheckResult["kind"],
    status: data.status as ProxyCheckResult["status"],
    checkedAt: dateFrom(data.checkedAt),
    latencyMs: typeof data.latencyMs === "number" ? data.latencyMs : undefined,
    exitIp: typeof data.exitIp === "string" ? data.exitIp : undefined,
    route: data.route as ProxyCheckResult["route"],
    geoFact: data.geoFact as ProxyCheckResult["geoFact"],
    unavailableFacts: data.unavailableFacts as ProxyCheckResult["unavailableFacts"],
    message: typeof data.message === "string" ? data.message : undefined
  };
}

function serializeRuntimeSettings(settings: RuntimeSettings): Record<string, unknown> {
  return {
    ...settings,
    createdAt: settings.createdAt.toISOString(),
    updatedAt: settings.updatedAt.toISOString()
  };
}

function deserializeRuntimeSettings(data: Record<string, unknown>): RuntimeSettings {
  return {
    id: String(data.id),
    schemaVersion: 1,
    profileId: typeof data.profileId === "string" ? data.profileId : undefined,
    target: data.target as RuntimeSettings["target"],
    browserMajorVersion: typeof data.browserMajorVersion === "number" ? data.browserMajorVersion : undefined,
    mode: data.mode as RuntimeSettings["mode"],
    paths: data.paths as RuntimeSettings["paths"],
    launchArgs: data.launchArgs as RuntimeSettings["launchArgs"],
    extensionPolicy: data.extensionPolicy as RuntimeSettings["extensionPolicy"],
    browserUiLocale: typeof data.browserUiLocale === "string" ? data.browserUiLocale : undefined,
    certificateErrorPolicy: data.certificateErrorPolicy as RuntimeSettings["certificateErrorPolicy"],
    allowedCarriers: data.allowedCarriers as RuntimeSettings["allowedCarriers"],
    createdAt: dateFrom(data.createdAt),
    updatedAt: dateFrom(data.updatedAt)
  };
}

function browserStorageReferenceKey(id: string): string {
  return `reference:${id}`;
}

function browserStorageSnapshotKey(id: string): string {
  return `snapshot:${id}`;
}

function proxyKey(id: string): string {
  return `proxy:${id}`;
}

function proxyBindingKey(profileId: string): string {
  return `binding:${profileId}`;
}

function proxyCheckKey(proxyId: string): string {
  return `check:${proxyId}`;
}

function runtimeSettingsKey(id: string): string {
  return `settings:${id}`;
}

function runtimeSettingsBindingKey(profileId: string): string {
  return `binding:${profileId}`;
}

function dateFrom(value: unknown): Date {
  return value instanceof Date ? value : new Date(String(value));
}
