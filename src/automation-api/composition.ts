import { createExecutionPlan } from "../browser-bridge/index.js";
import { createCarrierExecutorRegistry, createRuntimeScriptCarrierExecutor } from "../browser-carriers/index.js";
import {
  createBrowserStorageReference,
  createBrowserStorageService,
  createInMemoryBrowserStorageRepository,
  type BrowserStorageReference,
  type BrowserStorageService
} from "../browser-storage/index.js";
import {
  createDiagnosticsRunner,
  createInMemoryDiagnosticReportRepository,
  type DiagnosticApiProjection,
  type DiagnosticsRunner
} from "../diagnostics-center/index.js";
import {
  createFingerprint,
  createFingerprintRecord,
  updateFingerprintRecord,
  type Fingerprint,
  type FingerprintRepository
} from "../fingerprint-core/index.js";
import { createInMemoryPersistenceRepositories } from "../persistence/index.js";
import {
  createProfileApplicationService,
  type Profile,
  type ProfileApplicationService,
  type ProfileLaunchIntent,
  type ProfileOperationRecord,
  type ProfileRepository,
  type ProfileRuntimePort,
  type ProfileStopIntent
} from "../profile-core/index.js";
import {
  createInMemoryProxyRepository,
  createProxyManagementService,
  toProxyBridgeInput,
  type ProxyCheckerPort,
  type ProxyManagementService,
  type ProxyOperationRecord
} from "../proxy-core/index.js";
import {
  createInMemoryRuntimeSessionRepository,
  createRuntimeExecutionBridge,
  createRuntimeSession,
  stopRuntimeSession,
  type RuntimeAdapter,
  type RuntimeExecutionBridge
} from "../runtime-adapter/index.js";
import {
  createRuntimeSettings,
  toRuntimeSettingsBridgeInput,
  type RuntimeSettings,
  type RuntimePathPolicy,
  type RuntimeSettingsRepository
} from "../runtime-settings/index.js";

export interface MaskPilotApplication {
  readonly profiles: ProfileApplicationService;
  readonly browserStorage: BrowserStorageService;
  readonly proxies: ProxyManagementService;
  readonly fingerprints: {
    readonly list: () => Promise<readonly Fingerprint[]>;
    readonly create: (input: unknown) => Promise<Fingerprint>;
    readonly update: (fingerprintId: string, input: unknown) => Promise<Fingerprint>;
  };
  readonly diagnostics: DiagnosticsRunner;
  readonly runtime: RuntimeExecutionBridge;
  readonly listProfiles: () => Promise<readonly Profile[]>;
  readonly seedProfileResources: (input: SeedProfileResourcesInput) => Promise<SeedProfileResourcesResult>;
  readonly diagnosticsForProfile: (profileId: string) => Promise<readonly DiagnosticApiProjection[]>;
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
  readonly writeRuntimeConfig?: (input: {
    readonly profileId: string;
    readonly fingerprint: Fingerprint;
    readonly runtimeSettings: RuntimeSettings;
  }) => Promise<string | undefined>;
  readonly proxyChecker?: ProxyCheckerPort;
} = {}): MaskPilotApplication {
  const now = input.now ?? (() => new Date());
  const profilesRepository = createInMemoryProfileRepository();
  const fingerprintsRepository = createInMemoryFingerprintRepository();
  const runtimeSettingsRepository = createInMemoryRuntimeSettingsRepository();
  const browserStorage = createBrowserStorageService({
    repository: createInMemoryBrowserStorageRepository()
  });
  const proxyRepository = createInMemoryProxyRepository();
  const proxies = createProxyManagementService({
    repository: proxyRepository,
    checker: input.proxyChecker,
    operations: {
      async record(operation) {
        proxyOperations.push(operation);
      }
    }
  });
  const diagnostics = createDiagnosticsRunner({
    repository: createInMemoryDiagnosticReportRepository()
  });
  const runtimeSessions = createInMemoryRuntimeSessionRepository();
  const runtime = createRuntimeExecutionBridge({
    adapter: input.runtimeAdapter ?? createComposedRuntimeAdapter(runtimeSessions),
    carrierRegistry: createCarrierExecutorRegistry([
      createRuntimeScriptCarrierExecutor("hook"),
      createRuntimeScriptCarrierExecutor("inject")
    ]),
    sessions: runtimeSessions
  });
  const persistenceRepositories = createInMemoryPersistenceRepositories();
  const profileOperations: ProfileOperationRecord[] = [];
  const proxyOperations: ProxyOperationRecord[] = [];
  const profileRuntimePort: ProfileRuntimePort = {
    async launch(intent) {
      const profile = await requireProfile(profilesRepository, intent.profileId);
      const fingerprint = await requireFingerprint(fingerprintsRepository, intent.references.fingerprintId);
      const runtimeSettings = await requireRuntimeSettings(runtimeSettingsRepository, intent.references.runtimeSettingsId);
      const proxy = await proxyRepository.read(intent.references.proxyId);
      const runtimeSettingsBridgeInput = toRuntimeSettingsBridgeInput(runtimeSettings);
      const runtimeConfigPath = await input.writeRuntimeConfig?.({
        profileId: intent.profileId,
        fingerprint,
        runtimeSettings
      });
      const plan = createExecutionPlan({
        profileId: intent.profileId,
        fingerprint: {
          id: fingerprint.id,
          schemaVersion: fingerprint.schemaVersion,
          schema: fingerprint.schema
        },
        browserStorage: {
          id: intent.references.browserStorageId
        },
        proxy: proxy ? toProxyBridgeInput(proxy) : undefined,
        runtimeSettings: runtimeSettingsBridgeInput,
        requestedAt: intent.requestedAt
      });
      const launch = await runtime.launch({
        sessionId: `${intent.profileId}:runtime:${intent.requestedAt.toISOString()}`,
        plan,
        adapterKind: "chromium",
        executablePath: runtimeSettings.paths.productExecutablePath ?? runtimeSettings.paths.executablePath,
        userDataDir: `${runtimeSettings.paths.userDataRoot}/${intent.profileId}`,
        runtimeConfigPath,
        launchArgs: [...runtimeSettingsBridgeInput.filteredArgs, ...(input.runtimeLaunchArgs ?? [])],
        requestedAt: intent.requestedAt
      });

      await diagnostics.run({
        plan,
        carrierResults: launch.carrierResults,
        createdAt: intent.requestedAt
      });

      return launch.session.status === "running"
        ? { status: "running", message: "Profile launched through composed MaskPilot services." }
        : { status: "failed", message: launch.session.failure?.message ?? "Runtime launch failed.", errorCode: launch.session.failure?.code };
    },
    async stop(intent) {
      const sessions = await runtime.listByProfile(intent.profileId);
      const active = sessions.find((session) => session.status === "running" || session.status === "starting");
      if (!active) {
        return { status: "failed", message: "No active runtime session.", errorCode: "MP_RUNTIME_NOT_RUNNING" };
      }

      await runtime.shutdown(active.id, intent.requestedAt);
      return { status: "stopped", message: "Profile stopped through composed MaskPilot services." };
    },
    async status(profileId) {
      const sessions = await runtime.listByProfile(profileId);
      const active = sessions.find((session) => session.status === "running" || session.status === "starting");
      if (!active) return undefined;

      const live = await runtime.status(active.id);
      if (!live) return undefined;
      if (live.status === "running" || live.status === "starting") return "running";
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
    const fingerprint = createFingerprint({
      id: seed.fingerprintId,
      name: `${seed.profileName} fingerprint`,
      status: "ready",
      now: createdAt
    });
    await fingerprintsRepository.create(fingerprint);
    const browserStorageReference = createBrowserStorageReference({
      id: seed.browserStorageId,
      profileId: seed.profileId,
      now: createdAt
    });
    await browserStorage.saveReference(browserStorageReference);
    await proxies.create({
      id: seed.proxyId,
      name: `${seed.profileName} proxy`,
      type: "http",
      host: "127.0.0.1",
      port: 18080,
      now: createdAt
    });
    await proxies.bindProfile({
      profileId: seed.profileId,
      proxyId: seed.proxyId,
      now: createdAt
    });
    const runtimeSettings = createRuntimeSettings({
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
    await runtimeSettingsRepository.save(runtimeSettings);
    await persistenceRepositories.proxies.put({
      dataset: "proxies",
      id: seed.proxyId,
      version: 1,
      data: { profileId: seed.profileId },
      createdAt,
      updatedAt: createdAt
    });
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
    browserStorage,
    proxies,
    fingerprints: {
      list: () => listFingerprints(fingerprintsRepository),
      create: (input) => createFingerprintRecord(fingerprintsRepository, normalizeFingerprintCreate(input)),
      update: (fingerprintId, update) => updateFingerprintRecord(fingerprintsRepository, fingerprintId, normalizeFingerprintUpdate(update))
    },
    diagnostics,
    runtime,
    listProfiles: () => Promise.resolve().then(() => listProfiles(profilesRepository)),
    seedProfileResources,
    diagnosticsForProfile: (profileId) => diagnostics.listByProfile(profileId),
    operations: {
      profile: profileOperations,
      proxy: proxyOperations
    }
  };
}

function createComposedRuntimeAdapter(sessions: ReturnType<typeof createInMemoryRuntimeSessionRepository>): RuntimeAdapter {
  return {
    kind: "chromium",
    async launch(request) {
      return createRuntimeSession({
        request,
        processId: 1,
        cdpEndpoint: "ws://127.0.0.1:9222/devtools/browser/maskpilot"
      });
    },
    async shutdown(sessionId, requestedAt) {
      const session = await sessions.read(sessionId);
      if (!session) {
        throw new Error(`Runtime session not found: ${sessionId}`);
      }

      return stopRuntimeSession(session, requestedAt);
    },
    async status() {
      return undefined;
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
    id: body.id === undefined ? `fingerprint-${Date.now()}` : String(body.id),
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

function createInMemoryRuntimeSettingsRepository(): RuntimeSettingsRepository {
  const settings = new Map<string, RuntimeSettings>();

  return {
    async save(record) {
      settings.set(record.id, record);
    },
    async read(id) {
      return settings.get(id);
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
