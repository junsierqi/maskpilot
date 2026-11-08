import { randomUUID } from "node:crypto";
import { type ProfileApplicationService, type ProfileReferences, type Profile, mergeProfileAnnotations, ProfileValidationError, ProfileRuntimeUnavailableError } from "../../profile-core/index.js";
import { type FingerprintRepository, createFingerprint, assertValidFingerprint } from "../../fingerprint-core/index.js";
import { type BrowserStorageService, createBrowserStorageReference, assertBrowserStorageIsolation, parseLiveCookies } from "../../browser-storage/index.js";
import { type ProxyRepository, type ProxyManagementService, bindProxyToProfile, createProxyConfig, proxyFromConnectionUrl, assertValidProxy } from "../../proxy-core/index.js";
import { type RuntimeSettingsRepository, type RuntimePathPolicy, createRuntimeSettings, assertValidRuntimeSettings, assertRuntimeSettingsProfile, parseStartupUrl, mergeRuntimeSettings, type RuntimeSettings } from "../../runtime-settings/index.js";
import { updateRuntimeSettingsRecord } from "./resource-inputs.js";
import type { SeedProfileResourcesInput, SeedProfileResourcesResult, MaskPilotApplication } from "./model.js";

interface Resources {
  readonly fingerprints: FingerprintRepository;
  readonly storage: BrowserStorageService;
  readonly proxies: ProxyRepository;
  readonly settings: RuntimeSettingsRepository;
}

interface PlannedReferences {
  readonly proxyId?: string;
  readonly runtimeSettingsId?: string;
}

export function createProfileReferenceResolver(resources: Resources) {
  async function read(profileId: string, references: ProfileReferences, planned: PlannedReferences = {}) {
    const [fingerprint, storage, proxy, settings] = await Promise.all([
      resources.fingerprints.read(references.fingerprintId), resources.storage.readReference(references.browserStorageId),
      planned.proxyId === references.proxyId ? undefined : resources.proxies.read(references.proxyId),
      planned.runtimeSettingsId === references.runtimeSettingsId ? undefined : resources.settings.read(references.runtimeSettingsId)
    ]).catch(() => { throw new ProfileRuntimeUnavailableError("Bound resource data is unavailable; refresh before retrying."); });
    if (!fingerprint || fingerprint.id !== references.fingerprintId) throw new ProfileValidationError("Bound Fingerprint is unavailable.", ["references.fingerprintId must resolve"], "resource-invalid");
    if (!storage || storage.id !== references.browserStorageId) throw new ProfileValidationError("Bound Browser Storage is unavailable.", ["references.browserStorageId must resolve"], "resource-invalid");
    if (planned.runtimeSettingsId !== references.runtimeSettingsId && (!settings || settings.id !== references.runtimeSettingsId)) throw new ProfileValidationError("Bound Runtime Settings is unavailable.", ["references.runtimeSettingsId must resolve"], "resource-invalid");
    if (planned.proxyId !== references.proxyId && (!proxy || proxy.id !== references.proxyId)) throw new ProfileValidationError("Bound Proxy is unavailable.", ["references.proxyId must resolve"], "resource-invalid");
    try {
      assertValidFingerprint(fingerprint);
      assertBrowserStorageIsolation(storage, profileId);
      if (settings) { assertValidRuntimeSettings(settings);assertRuntimeSettingsProfile(settings, profileId); }
      if (proxy) assertValidProxy(proxy);
    } catch (error) {
      throw new ProfileValidationError(error instanceof Error ? error.message : "Bound resource is invalid.", ["references must resolve valid owned resources"], "resource-invalid");
    }
    return { fingerprint, storage, proxy, settings };
  }
  return {
    async resolve(profileId: string, references: ProfileReferences) {
      const result = await read(profileId, references);
      if (!result.proxy || !result.settings) throw new ProfileRuntimeUnavailableError("Bound configuration is unavailable.");
      return { ...result, proxy: result.proxy, settings: result.settings };
    },
    async validate(profileId: string, references: ProfileReferences, planned?: PlannedReferences) { await read(profileId, references, planned); }
  };
}

export function createProfileManagement(input: Resources & {
  readonly profiles: ProfileApplicationService;
  readonly proxyService: ProxyManagementService;
  readonly references: ReturnType<typeof createProfileReferenceResolver>;
  readonly paths?: Partial<RuntimePathPolicy>;
  readonly now: () => Date;
}) {
  type StartupChange = { readonly kind: "clone" | "update"; readonly settings: RuntimeSettings };
  async function planStartup(profile: Profile, startupUrl: string | undefined, allowMissing: boolean, now: Date): Promise<StartupChange | undefined> {
    const existing = await input.settings.read(profile.references.runtimeSettingsId);
    if (!existing) {
      if (allowMissing) return undefined;
      throw new ProfileValidationError("Bound Runtime Settings is unavailable.", ["references.runtimeSettingsId must resolve"], "resource-invalid");
    }
    assertValidRuntimeSettings(existing);assertRuntimeSettingsProfile(existing, profile.id);
    if (existing.profileId) return { kind: "update", settings: mergeRuntimeSettings(existing, { startupUrl }, now) };
    return { kind: "clone", settings: createRuntimeSettings({ ...existing, id: `runtime-settings-${randomUUID()}`, profileId: profile.id, startupUrl, now }) };
  }

  async function seed(seed: SeedProfileResourcesInput): Promise<SeedProfileResourcesResult> {
    const now = seed.now ?? input.now();
    const annotations = mergeProfileAnnotations(undefined, seed.annotations);
    const startupUrl = parseStartupUrl(seed.startupUrl);
    const hasStartup = seed.startupUrl !== undefined;
    let startupChange: StartupChange | undefined;
    const cookies = seed.initialCookies === undefined ? undefined : parseLiveCookies(seed.initialCookies);
    const quick = seed.quickProxy === undefined ? undefined : proxyFromConnectionUrl(seed.quickProxy, `proxy-${randomUUID()}`, now);
    const references = { fingerprintId: seed.fingerprintId, browserStorageId: seed.browserStorageId, proxyId: quick?.id ?? seed.proxyId, runtimeSettingsId: seed.runtimeSettingsId };
    let prepared: Omit<SeedProfileResourcesResult, "profile"> | undefined;
    const profile = await input.profiles.create({ id: seed.profileId, name: seed.profileName, status: "ready", annotations, references, now }, {
      async resolveReferences(_current, next) {
        if (!hasStartup) return undefined;
        startupChange = await planStartup(next, startupUrl, true, now);
        return startupChange?.kind === "clone" ? { runtimeSettingsId: startupChange.settings.id } : undefined;
      },
      async apply(_current, next) {
        const references = next.references;
        const [existingFingerprint, existingStorage, existingProxy, existingSettings] = await Promise.all([
          input.fingerprints.read(references.fingerprintId), input.storage.readReference(references.browserStorageId),
          input.proxies.read(references.proxyId), input.settings.read(references.runtimeSettingsId)
        ]);
        if (existingStorage) assertBrowserStorageIsolation(existingStorage, seed.profileId);
        if (existingSettings) assertRuntimeSettingsProfile(existingSettings, seed.profileId);
        const fingerprint = existingFingerprint ?? createFingerprint({ id: references.fingerprintId, name: `${seed.profileName} fingerprint`, status: "ready", now });
        const storage = existingStorage ?? createBrowserStorageReference({ id: references.browserStorageId, profileId: seed.profileId, now });
        let settings = startupChange?.settings ?? existingSettings ?? createRuntimeSettings({ id: references.runtimeSettingsId, profileId: seed.profileId,
          paths: { userDataRoot: input.paths?.userDataRoot ?? "runtime/profiles", downloadRoot: input.paths?.downloadRoot ?? "runtime/downloads",
            chromiumSourceRoot: input.paths?.chromiumSourceRoot, chromiumBuildOutputRoot: input.paths?.chromiumBuildOutputRoot,
            productExecutablePath: input.paths?.productExecutablePath, executablePath: input.paths?.executablePath }, startupUrl, now });
        const proxy = existingProxy ?? quick ?? createProxyConfig({ id: references.proxyId, name: `${seed.profileName} proxy`, type: seed.defaultProxyType ?? "direct",
          host: seed.defaultProxyType === "http" ? "127.0.0.1" : "", port: seed.defaultProxyType === "http" ? 18080 : 0, now });
        assertValidFingerprint(fingerprint);assertValidProxy(proxy);assertValidRuntimeSettings(settings);
        if (!existingStorage) await input.storage.saveReference(storage);
        if (startupChange?.kind === "update") settings = await updateRuntimeSettingsRecord(input.settings, settings.id, { startupUrl }, now);
        else if (!existingSettings) await input.settings.save(settings);
        prepared = { fingerprint, browserStorage: storage, runtimeSettings: settings };
        if (!existingFingerprint) await input.fingerprints.create(fingerprint);
        if (!existingProxy) await input.proxyService.create({ ...proxy, now });
        if (cookies !== undefined) await input.storage.initialization.schedule(storage, cookies, randomUUID(), now);
      }
    });
    if (!prepared) throw new Error("Profile resource preparation did not complete.");
    return { profile, ...prepared };
  }

  async function update(profileId: string, update: Parameters<MaskPilotApplication["updateProfile"]>[1]) {
    const now = input.now();
    const annotations = update.annotations;
    const startupUrl = parseStartupUrl(update.startupUrl);
    const hasStartup = update.startupUrl !== undefined;
    let startupChange: StartupChange | undefined;
    const cookies = update.initialCookies === undefined ? undefined : parseLiveCookies(update.initialCookies);
    const quick = update.quickProxy === undefined ? undefined : proxyFromConnectionUrl(update.quickProxy, `proxy-${randomUUID()}`, now);
    const current = !quick && update.proxyMode === "direct" ? await input.profiles.read(profileId) : undefined;
    const existingDirect = current ? await input.proxies.read(current.references.proxyId) : undefined;
    const reusableDirect = existingDirect?.type === "direct" ? existingDirect : undefined;
    const direct = !quick && update.proxyMode === "direct" && !reusableDirect ? createProxyConfig({ id: `proxy-${randomUUID()}`, name: "Direct connection", type: "direct", host: "", port: 0, now }) : undefined;
    const plannedProxy = quick ?? direct;
    const references = plannedProxy || reusableDirect ? { ...update.references, proxyId: (plannedProxy ?? reusableDirect)!.id } : update.references;
    return input.profiles.update(profileId, { name: update.name, annotations, references, now }, {
      requiresInactiveRuntime: cookies !== undefined || hasStartup,
      async resolveReferences(_current, next) {
        if (!hasStartup) return undefined;
        startupChange = await planStartup(next, startupUrl, false, now);
        return startupChange?.kind === "clone" ? { runtimeSettingsId: startupChange.settings.id } : undefined;
      },
      async apply(_current, next) {
        await input.references.validate(profileId, next.references, { proxyId: plannedProxy?.id, runtimeSettingsId: startupChange?.kind === "clone" ? startupChange.settings.id : undefined });
        if (reusableDirect && (await input.proxies.read(reusableDirect.id))?.type !== "direct") throw new ProfileValidationError("Direct Proxy selection changed; refresh before retrying.", ["references.proxyId must resolve a direct configuration"]);
        if (startupChange?.kind === "clone") await input.settings.save(startupChange.settings);
        else if (startupChange) await updateRuntimeSettingsRecord(input.settings, startupChange.settings.id, { startupUrl }, now);
        if (plannedProxy) await input.proxyService.create({ ...plannedProxy, now });
        if (cookies !== undefined) {
          const storage = await input.storage.readReference(next.references.browserStorageId);
          if (!storage) throw new Error("Browser Storage is unavailable.");
          await input.storage.initialization.schedule(storage, cookies, randomUUID(), now);
        }
      }
    });
  }

  return {
    seed,
    update,
    async bindProxy(profileId: string, proxyId: string) {
      const profile = await update(profileId, { references: { proxyId } });
      return bindProxyToProfile({ profileId, proxyId: profile.references.proxyId, now: profile.updatedAt });
    },
    deleteProxy: (id: string) => input.profiles.withUnboundResource("proxyId", id, async () => {
      await input.proxyService.delete(id);
      return { id, status: "deleted" };
    })
  };
}
