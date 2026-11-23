import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { join } from "node:path";
import { createProfile, type Profile, type ProfileApplicationService, type ProfileTransferExport, type ProfileTransferSummary } from "../../profile-core/index.js";
import { createFingerprint, assertValidFingerprint, fingerprintRecordHash, projectPortableFingerprintSchema, type Fingerprint, type FingerprintRepository } from "../../fingerprint-core/index.js";
import { createBrowserStorageReference, parseBrowserStorageBackup, parsePortableBrowserStorage, preparePortableBrowserStorage, parseCookieCompatibilityIssues, type CookieCompatibilityIssue, type PortableBrowserStorage, type BrowserStorageBackup, type BrowserStorageService } from "../../browser-storage/index.js";
import { createProxyConfig, toProxyBridgeInput, type ProxyConfig, type ProxyRepository, type ProxyManagementService } from "../../proxy-core/index.js";
import { createRuntimeSettings, assertValidRuntimeSettings, toRuntimeSettingsBridgeInput, type RuntimeSettings, type RuntimeSettingsRepository } from "../../runtime-settings/index.js";
import { createProfileStorageTransferPlan, createProfileStorageCleanupPlan, createProfileStorageInspectionPlan, createPortableProfileStorageImportPlan, type BrowserBridgeInput } from "../../browser-bridge/index.js";
import { NativeProfileTransferError, RuntimeCookieEncodingUnsupportedError, parseNativeProfileSnapshot, NATIVE_PROFILE_TRANSFER_MAX_BYTES, type NativeProfileSnapshot, type NativeProfileTransferRequest, type RuntimeAdapter } from "../../runtime-adapter/index.js";
import { sealTransferBytes, openTransferBytes, PORTABLE_TRANSFER_MAX_BYTES, TransferEnvelopeError, PersistenceCoordinationError, protectWindowsDirectory, transformWindowsProtectedData, type PersistenceCoordinator, type PersistenceRepository } from "../../persistence/index.js";
import type { ProfileTransferAudit } from "../../diagnostics-center/index.js";
import { AutomationInputValidationError, AutomationRouteUnavailableError } from "../model.js";
import { persistenceRecord } from "./records.js";

type PortableRuntime = Omit<RuntimeSettings, "id" | "schemaVersion" | "profileId" | "paths" | "createdAt" | "updatedAt">;
interface Payload {
  readonly format: "maskpilot.profile/v1" | "maskpilot.profile/v2";
  readonly profile: { readonly id: string; readonly name: string; readonly annotations?: Profile["annotations"] };
  readonly fingerprint: Omit<Fingerprint, "createdAt" | "updatedAt">;
  readonly proxy: Omit<ProxyConfig, "id" | "schemaVersion" | "createdAt" | "updatedAt">;
  readonly runtime: PortableRuntime;
  readonly browserStorage: BrowserStorageBackup;
  readonly operationalRuntimeExclusions: readonly string[];
}
interface Decoded { readonly payload: Payload; readonly fingerprint: Fingerprint; readonly proxy: ProxyConfig; readonly runtime: RuntimeSettings; readonly native: NativeProfileSnapshot; readonly ignoredFields: readonly string[]; }
interface Journal {
  readonly kind: "profileTransferImport";
  readonly token: string;
  readonly importId: string;
  readonly packageHash: string;
  readonly profileId: string;
  readonly fingerprintId: string;
  readonly fingerprintCreated: boolean;
  readonly fingerprintHash?: string;
  readonly storageId: string;
  readonly proxyId: string;
  readonly settingsId: string;
  readonly userDataRoot: string;
  readonly executablePath: string;
  readonly transferMode?: "native" | "portable";
  readonly targetEngineProduct?: string;
  readonly skippedCookies?: readonly CookieCompatibilityIssue[];
  readonly ignoredFields?: readonly string[];
  readonly notRestored?: readonly string[];
}
interface Ports {
  readonly profiles: ProfileApplicationService;
  readonly fingerprints: FingerprintRepository;
  readonly storage: BrowserStorageService;
  readonly proxies: ProxyRepository;
  readonly proxyService: ProxyManagementService;
  readonly settings: RuntimeSettingsRepository;
  readonly adapter: RuntimeAdapter;
  readonly coordinator: PersistenceCoordinator;
  readonly journal: PersistenceRepository<Record<string, unknown>>;
  readonly configuration: (profileId: string, at: Date) => Promise<{ fingerprint: Fingerprint; proxy: ProxyConfig; runtimeSettings: RuntimeSettings; configuration: BrowserBridgeInput }>;
  readonly audit: (event: Omit<ProfileTransferAudit, "schemaVersion" | "kind">, intent?: boolean) => Promise<void>;
  readonly now: () => Date;
}
const scope = "profile-transfer-workspace";
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
const protection: NativeProfileTransferRequest["protection"] = {
  protect: value => transformWindowsProtectedData("protect", value, Buffer.alloc(0)),
  unprotect: value => transformWindowsProtectedData("unprotect", value, Buffer.alloc(0)),
  secureDirectory: path => protectWindowsDirectory(path)
};
function object(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value); }
function invalid(field = "transfer"): never { throw new AutomationInputValidationError("Complete Profile package or password is invalid, unsupported, or incompatible.", { field, reason: "profile-transfer-invalid" }); }
function record(input: unknown, fields: readonly string[]): Record<string, unknown> {
  if (!object(input) || Object.keys(input).some(k => !fields.includes(k))) invalid();
  return input;
}
function text(value: unknown, maximum = 4096): string { if (typeof value !== "string" || !value || value.length > maximum) invalid(); return value; }
function canonical(value: unknown): unknown { return JSON.parse(JSON.stringify(value)); }
function portableRuntime(settings: RuntimeSettings): { runtime: PortableRuntime; excluded: string[] } {
  const { id: _id, schemaVersion: _version, profileId: _owner, paths: _paths, createdAt: _created, updatedAt: _updated, ...runtime } = settings;
  const excluded: string[] = [];
  const extraArgs = runtime.launchArgs.extraArgs.filter(arg => {
    if (/^--remote-debugging-(?:port|pipe|address)(?:=|$)/u.test(arg)) { excluded.push(arg.split("=")[0]); return false; }
    return true;
  });
  if (runtime.extensionPolicy.allowedExtensionPaths.length) throw new AutomationInputValidationError("External extension paths cannot be included in a complete Profile package. Preserve them and resolve this dependency before export.", { reason: "profile-transfer-external-dependency", field: "extensionPolicy.allowedExtensionPaths" });
  return { runtime: { ...runtime, launchArgs: { ...runtime.launchArgs, extraArgs } }, excluded: [...new Set(excluded)] };
}
function decodePayload(input: unknown): Decoded {
  try {
    const raw = record(input, ["format", "profile", "fingerprint", "proxy", "runtime", "browserStorage", "operationalRuntimeExclusions"]);
    if (typeof raw.format !== "string" || !["maskpilot.profile/v1", "maskpilot.profile/v2"].includes(raw.format) || !Array.isArray(raw.operationalRuntimeExclusions)
        || raw.operationalRuntimeExclusions.some(x => typeof x !== "string" || !["--remote-debugging-port", "--remote-debugging-pipe", "--remote-debugging-address"].includes(x))) invalid();
    const fp = record(raw.fingerprint, ["id", "name", "status", "templateId", "schemaVersion", "schema"]);
    if (fp.schemaVersion !== 1) invalid("fingerprint");
    const projected = raw.format === "maskpilot.profile/v2" ? projectPortableFingerprintSchema(fp.schema) : { schema: fp.schema, ignoredFields: [] };
    const fingerprint = createFingerprint({ id: text(fp.id), name: text(fp.name), status: fp.status as Fingerprint["status"], templateId: fp.templateId as string | undefined, schema: projected.schema as Fingerprint["schema"] });
    if (!isDeepStrictEqual(canonical(fingerprint.schema), canonical(projected.schema))) invalid("fingerprint");
    const browserStorage = parseBrowserStorageBackup(raw.browserStorage), native = parseNativeProfileSnapshot(browserStorage.native);
    if ((raw.format === "maskpilot.profile/v2") !== (browserStorage.portable !== undefined)) invalid("browserStorage");
    const p = record(raw.profile, ["id", "name", "annotations"]);
    const validated = createProfile({ id: text(p.id), name: text(p.name), annotations: p.annotations, references: {
      fingerprintId: fingerprint.id, browserStorageId: browserStorage.sourceStorageId, proxyId: "transfer-proxy", runtimeSettingsId: "transfer-settings" } });
    if (validated.id !== browserStorage.sourceProfileId) invalid("browserStorage");
    const proxyInput = record(raw.proxy, ["name", "type", "host", "port", "credentials", "geoHint"]);
    const proxy = createProxyConfig({ ...proxyInput, id: "transfer-proxy" } as Parameters<typeof createProxyConfig>[0]);
    const runtimeInput = record(raw.runtime, ["target", "browserMajorVersion", "mode", "launchArgs", "extensionPolicy", "browserUiLocale", "certificateErrorPolicy", "startupUrl", "allowedCarriers"]);
    const runtime = createRuntimeSettings({ ...runtimeInput, id: "transfer-settings", paths: { userDataRoot: ".", downloadRoot: "." } } as Parameters<typeof createRuntimeSettings>[0]);
    if (runtime.extensionPolicy.allowedExtensionPaths.length) invalid("runtime");
    const payload = raw as unknown as Payload;
    return { payload: { ...payload, browserStorage, profile: { id: validated.id, name: validated.name, ...(validated.annotations ? { annotations: validated.annotations } : {}) } }, fingerprint, proxy, runtime, native, ignoredFields: ignoredFieldPaths(projected.ignoredFields) };
  } catch (error) { if (error instanceof AutomationInputValidationError) throw error; return invalid(); }
}
const originalPortableAreas = ["indexedDB", "cache", "serviceWorkers", "sessionData", "otherBrowserData"] as const;
const portableAreas = [...originalPortableAreas, "cookieTimestamps"] as const;
function restoredAreaReport(input: unknown, mode: "native" | "portable"): readonly string[] {
  if (input === undefined) return mode === "native" ? [] : [...originalPortableAreas];
  const encoded = JSON.stringify(input);
  if (!Array.isArray(input) || (mode === "native" ? encoded !== "[]" : ![JSON.stringify(originalPortableAreas), JSON.stringify(portableAreas)].includes(encoded))) invalid();
  return [...input] as string[];
}
function summary(decoded: Decoded, mode?: "native" | "portable", targetEngineProduct?: string, compatibilityToken?: string, skippedCookies: readonly CookieCompatibilityIssue[] = [], ignoredFields: readonly string[] = decoded.ignoredFields, notRestored?: readonly string[]): ProfileTransferSummary {
  const portable = decoded.payload.browserStorage.portable;
  return { profileName: decoded.payload.profile.name, fingerprintId: decoded.fingerprint.id, engineProduct: decoded.native.engineProduct,
    portableAvailable: !!portable, ...(portable ? { portableCookies: portable.cookies.length, appliedCookies: portable.cookies.length - skippedCookies.filter(issue => issue.area === "cookies").length, localStorageAreas: portable.localStorage.length } : {}),
    skippedCookies,
    ...(mode ? { transferMode: mode, targetEngineProduct, requiresCompatibilityAcknowledgement: mode === "portable" || ignoredFields.length > 0 || skippedCookies.length > 0,
      notRestored: notRestored ?? (mode === "portable" ? [...portableAreas] : []) } : {}),
    fingerprintIgnoredFields: ignoredFields, ...(compatibilityToken ? { compatibilityToken } : {}),
    files: decoded.native.files.length, directories: decoded.native.directories.length, rawBytes: decoded.native.rawBytes, maximumRawBytes: NATIVE_PROFILE_TRANSFER_MAX_BYTES,
    snapshots: decoded.payload.browserStorage.snapshots.length, initializationStatus: decoded.payload.browserStorage.initialization?.status,
    operationalExclusions: decoded.native.operationalExclusions, operationalRuntimeExclusions: decoded.payload.operationalRuntimeExclusions };
}
async function openInput(input: unknown, fields: readonly string[]): Promise<{ body: Record<string, unknown>; decoded: Decoded; packageHash: string }> {
  const body = record(input, fields), data = text(body.data, Math.ceil((PORTABLE_TRANSFER_MAX_BYTES + 1024 * 1024) / 3) * 4);
  if (data.length % 4 || /[^A-Za-z0-9+/=]/u.test(data)) invalid();
  const encrypted = Buffer.from(data, "base64"); if (encrypted.toString("base64") !== data) invalid();
  let plaintext: Buffer | undefined;
  try { plaintext = await openTransferBytes(encrypted, text(body.password, 1024)); return { body, decoded: decodePayload(JSON.parse(plaintext.toString("utf8"))), packageHash: createHash("sha256").update(encrypted).digest("hex") }; }
  catch { return invalid(); }
  finally { plaintext?.fill(0); }
}
function journalValue(value: Record<string, unknown>): Journal {
  const keys = ["kind", "token", "importId", "packageHash", "profileId", "fingerprintId", "fingerprintCreated", "fingerprintHash", "storageId", "proxyId", "settingsId", "userDataRoot", "executablePath", "transferMode", "targetEngineProduct", "skippedCookies", "ignoredFields", "notRestored"];
  record(value, keys);
  if (value.kind !== "profileTransferImport" || !uuid.test(String(value.token)) || !uuid.test(String(value.importId)) || !/^[a-f0-9]{64}$/u.test(String(value.packageHash)) || typeof value.fingerprintCreated !== "boolean") invalid();
  if (value.fingerprintCreated ? !/^[a-f0-9]{64}$/u.test(String(value.fingerprintHash)) : value.fingerprintHash !== undefined) invalid();
  if (value.transferMode !== undefined && (typeof value.transferMode !== "string" || !["native", "portable"].includes(value.transferMode))) invalid();
  if (value.targetEngineProduct !== undefined && !/^Chrome\/(?:122|149)\.[0-9]+\.[0-9]+\.[0-9]+$/u.test(text(value.targetEngineProduct))) invalid();
  if (value.skippedCookies !== undefined) parseCookieCompatibilityIssues(value.skippedCookies);
  if (value.ignoredFields !== undefined) ignoredFieldPaths(value.ignoredFields);
  if (value.notRestored !== undefined) restoredAreaReport(value.notRestored, value.transferMode === "portable" ? "portable" : "native");
  for (const k of keys.filter(k => !["kind", "fingerprintCreated", "fingerprintHash", "transferMode", "targetEngineProduct", "skippedCookies", "ignoredFields", "notRestored"].includes(k))) text(value[k], k.endsWith("Path") || k === "userDataRoot" ? 32768 : 4096);
  return value as unknown as Journal;
}
function ignoredFieldPaths(input: unknown): readonly string[] {
  if (!Array.isArray(input) || input.length > 16384 || input.some(path => typeof path !== "string" || path.length > 32768 || !/^schema(?:\.|\[)/u.test(path))) invalid();
  return [...input];
}

export function createProfileTransferService(ports: Ports) {
  async function runTransfer<T>(operation: () => Promise<T>): Promise<T> {
    try { return await ports.coordinator.run(scope, operation); }
    catch (error) {
      if (error instanceof PersistenceCoordinationError) throw new AutomationRouteUnavailableError(error.phase === "release"
        ? "Transfer outcome could not be confirmed after ownership release. Retry with the same import identifier."
        : "Profile transfer ownership is busy or unavailable; preserve the source and retry.", { reason: error.phase === "release" ? "profile-transfer-unconfirmed" : "profile-transfer-busy" });
      throw error;
    }
  }
  const transferKey = (token: string) => `profileTransfer:${token}`, receiptKey = (id: string) => `profileTransferResult:${id}`;
  const audit = (action: ProfileTransferAudit["action"], status: ProfileTransferAudit["status"], profileId: string, info?: ProfileTransferSummary) => ports.audit({
    id: `profile-transfer-${randomUUID()}`, profileId, action, status, occurredAt: ports.now(), ...(info ? { fileCount: info.files, rawBytes: info.rawBytes } : {})
  }, status === "started");
  async function fingerprintConflict(incoming: Fingerprint): Promise<boolean> {
    assertValidFingerprint(incoming);
    const existing = await ports.fingerprints.read(incoming.id);
    if (!existing) return false;
    const portable = (value: Fingerprint) => { const { createdAt: _created, updatedAt: _updated, ...fields } = value; return fields; };
    if (!isDeepStrictEqual(canonical(portable(existing)), canonical(portable(incoming)))) throw new AutomationInputValidationError("Stable Fingerprint ID already has different data. Preserve the existing resource before importing.", { reason: "profile-transfer-fingerprint-conflict", field: "fingerprintId" });
    return true;
  }
  async function targetSettings(id: unknown, decoded: Decoded, profileId: string, settingsId: string) {
    const blueprint = await ports.settings.read(text(id)); if (!blueprint) invalid("targetRuntimeSettingsId");
    assertValidRuntimeSettings(blueprint);
    let settings = createRuntimeSettings({ ...decoded.payload.runtime, id: settingsId, profileId, paths: blueprint.paths, now: ports.now() });
    const executable = settings.paths.productExecutablePath ?? settings.paths.executablePath;
    if (!executable) throw new AutomationRouteUnavailableError("A compatible owned product runtime is required for Profile import.");
    const runtime = await ports.adapter.describeProfileStorageRuntime?.(executable);
    const engineProduct = runtime?.engineProduct ?? decoded.native.engineProduct;
    const mode: "native" | "portable" = engineProduct === decoded.native.engineProduct ? "native" : "portable";
    const skippedCookies: CookieCompatibilityIssue[] = [];
    if (mode === "portable") {
      if (!decoded.payload.browserStorage.portable) throw new AutomationInputValidationError("This package lacks cross-version logical data. Export again with portable data enabled.", { reason: "profile-transfer-portable-missing" });
      if (!runtime?.portableStorage || !ports.adapter.inspectPortableProfileStorage || !ports.adapter.restorePortableProfileStorage) throw new AutomationInputValidationError("Select an updated owned runtime for cross-version transfer.", { reason: "profile-transfer-portable-runtime" });
      const facts = await ports.adapter.inspectPortableProfileStorage(decoded.payload.browserStorage.portable, executable);
      skippedCookies.push(...facts.unsupportedCookies.map(issue => ({ ...issue, area: "cookies" as const })));
    } else {
      if (!ports.adapter.validateProfileStorage) throw new AutomationRouteUnavailableError("Complete Native Profile import is unavailable.");
      await ports.adapter.validateProfileStorage(decoded.native, executable);
    }
    const initialization = decoded.payload.browserStorage.initialization;
    if (initialization?.status === "pending" && ports.adapter.inspectPortableProfileStorage) {
      const facts = await ports.adapter.inspectPortableProfileStorage({ format: "maskpilot.browser-storage/v1", cookies: initialization.cookies, localStorage: [] }, executable);
      skippedCookies.push(...facts.unsupportedCookies.map(issue => ({ ...issue, area: "initialization" as const })));
    }
    const prepared = preparePortableBrowserStorage(decoded.payload.browserStorage, skippedCookies);
    if (runtime) settings = createRuntimeSettings({ ...settings, browserMajorVersion: Number(engineProduct.split("/")[1]?.split(".")[0]), now: ports.now() });
    return { settings, mode, engineProduct, prepared, blueprintHash: createHash("sha256").update(JSON.stringify(canonical(blueprint))).digest("hex") };
  }
  function previewToken(packageHash: string, target: Awaited<ReturnType<typeof targetSettings>>, decoded: Decoded): string {
    return createHash("sha256").update(JSON.stringify([packageHash, target.blueprintHash,
      summary(decoded, target.mode, target.engineProduct, undefined, target.prepared.skippedCookies)])).digest("hex");
  }
  async function saveReceipt(journal: Journal) {
    const id = receiptKey(journal.importId), existing = await ports.journal.get(id);
    if (existing) {
      if (existing.data.kind !== "profileTransferResult" || existing.data.packageHash !== journal.packageHash || existing.data.profileId !== journal.profileId) invalid("importId");
      if (journal.transferMode && (existing.data.transferMode !== journal.transferMode || existing.data.targetEngineProduct !== journal.targetEngineProduct || JSON.stringify(existing.data.skippedCookies ?? []) !== JSON.stringify(journal.skippedCookies ?? []) || JSON.stringify(existing.data.ignoredFields ?? []) !== JSON.stringify(journal.ignoredFields ?? [])
          || JSON.stringify(restoredAreaReport(existing.data.notRestored, journal.transferMode)) !== JSON.stringify(restoredAreaReport(journal.notRestored, journal.transferMode)))) throw new AutomationRouteUnavailableError("Stored import receipt is inconsistent; preserve the imported Profile.", { reason: "profile-transfer-receipt-unavailable" });
      return;
    }
    await ports.journal.put(persistenceRecord("idempotencyRecords", id, { kind: "profileTransferResult", packageHash: journal.packageHash, profileId: journal.profileId,
      ...(journal.transferMode ? { transferMode: journal.transferMode, targetEngineProduct: journal.targetEngineProduct, skippedCookies: journal.skippedCookies ?? [], ignoredFields: journal.ignoredFields ?? [], notRestored: restoredAreaReport(journal.notRestored, journal.transferMode) } : {}) }), { ifAbsent: true });
  }
  async function rollback(journal: Journal) {
    await ports.profiles.withAbsentProfile(journal.profileId, async () => {
      if (!ports.adapter.discardProfileStorageTransfer) throw new AutomationRouteUnavailableError("Native transfer recovery is unavailable.");
      await ports.adapter.discardProfileStorageTransfer({ plan: createProfileStorageCleanupPlan({ profileId: journal.profileId, browserStorageId: journal.storageId, fingerprintId: journal.fingerprintId, transactionId: journal.token }),
        executablePath: journal.executablePath, userDataRoot: journal.userDataRoot, protection });
      await ports.storage.discardTransferData(createBrowserStorageReference({ id: journal.storageId, profileId: journal.profileId }));
      const settings = await ports.settings.read(journal.settingsId);
      if (settings) {
        if (settings.profileId !== journal.profileId) throw new AutomationRouteUnavailableError("Transfer recovery ownership is unavailable.");
        await ports.profiles.withUnboundResource("runtimeSettingsId", journal.settingsId, () => ports.settings.delete(journal.settingsId));
      }
      const removals: { field: "proxyId" | "fingerprintId"; id: string; remove: () => Promise<unknown> }[] = [];
      if (await ports.proxies.read(journal.proxyId)) removals.push({ field: "proxyId", id: journal.proxyId, remove: () => ports.proxyService.delete(journal.proxyId) });
      if (journal.fingerprintCreated && journal.fingerprintHash && await ports.fingerprints.read(journal.fingerprintId)) removals.push({ field: "fingerprintId", id: journal.fingerprintId, remove: async () => {
        if (!ports.fingerprints.deleteIfUnchanged) throw new AutomationRouteUnavailableError("Fingerprint rollback ownership verification is unavailable.");
        await ports.fingerprints.deleteIfUnchanged(journal.fingerprintId, journal.fingerprintHash!);
      } });
      for (const { field, id, remove } of removals) {
        try { await ports.profiles.withUnboundResource(field, id, remove); }
        catch (error) { if (!(error instanceof Error && "reason" in error && error.reason === "resource-in-use")) throw error; }
      }
    });
  }
  async function recoverPending(): Promise<boolean> {
    let blocked = false;
    try {
      for (const row of (await ports.journal.list()).records) {
        if (row.data.kind !== "profileTransferImport") continue;
        try {
          const journal = journalValue(row.data);
          if (row.id !== transferKey(journal.token)) invalid();
          if (await ports.profiles.read(journal.profileId)) {
            await ports.profiles.update(journal.profileId, {});
            await saveReceipt(journal);
          } else await rollback(journal);
          await audit("recovery", "completed", journal.profileId);
          await ports.journal.delete(row.id);
        } catch { blocked = true; }
      }
    } catch { blocked = true; }
    return !blocked;
  }
  async function recover() {
    try { await runTransfer(recoverPending); } catch { /* Existing Profiles remain usable; import rechecks under its scope. */ }
  }
  return {
    ready: recover,
    async exportProfile(profileId: string, input: unknown): Promise<ProfileTransferExport> {
      const body = record(input, ["password", "includePortable"]), password = text(body.password, 1024);
      if (body.includePortable !== undefined && typeof body.includePortable !== "boolean") invalid("includePortable");
      // Use the infrastructure validator before reading any native secret material.
      try { await sealTransferBytes(Buffer.alloc(0), password); } catch { return invalid("password"); }
      return ports.profiles.withInactiveProfile(profileId, async profile => {
        await audit("export", "started", profileId);
        try {
          const before = await ports.configuration(profileId, ports.now()), storage = await ports.storage.readReference(profile.references.browserStorageId);
          if (!storage || !ports.adapter.captureProfileStorage) throw new AutomationRouteUnavailableError("Complete native Profile export is unavailable.");
          const runtime = portableRuntime(before.runtimeSettings);
          const plan = createProfileStorageTransferPlan(before.configuration, "export");
          const request: NativeProfileTransferRequest = {
            plan, ...(body.includePortable === true ? { inspectionPlan: createProfileStorageInspectionPlan(plan, randomUUID()) } : {}), userDataRoot: before.runtimeSettings.paths.userDataRoot,
            executablePath: before.runtimeSettings.paths.productExecutablePath ?? before.runtimeSettings.paths.executablePath ?? "", protection
          };
          if (body.includePortable === true && (!ports.adapter.capturePortableProfileStorage || !ports.adapter.describeProfileStorageRuntime || !(await ports.adapter.describeProfileStorageRuntime(request.executablePath)).portableStorage)) {
            throw new AutomationInputValidationError("Export with cross-version data requires an updated source runtime.", { reason: "profile-transfer-portable-runtime" });
          }
          let portable: PortableBrowserStorage | undefined;
          const backup = await ports.storage.captureBackup(storage, async () => {
            const native = await ports.adapter.captureProfileStorage!(request);
            if (body.includePortable === true) {
              portable = parsePortableBrowserStorage(await ports.adapter.capturePortableProfileStorage!(request, native));
            }
            return native;
          });
          const browserStorage = parseBrowserStorageBackup({ ...backup, ...(portable ? { portable } : {}) });
          const { createdAt: _created, updatedAt: _updated, ...fingerprint } = before.fingerprint;
          const { id: _proxyId, schemaVersion: _proxyVersion, createdAt: _proxyCreated, updatedAt: _proxyUpdated, ...proxy } = before.proxy;
          const payload: Payload = { format: portable ? "maskpilot.profile/v2" : "maskpilot.profile/v1", profile: { id: profile.id, name: profile.name, ...(profile.annotations ? { annotations: profile.annotations } : {}) },
            fingerprint, proxy, runtime: runtime.runtime, browserStorage, operationalRuntimeExclusions: runtime.excluded };
          const after = await ports.configuration(profileId, ports.now());
          if (!isDeepStrictEqual(before.fingerprint, after.fingerprint) || !isDeepStrictEqual(before.proxy, after.proxy) || !isDeepStrictEqual(before.runtimeSettings, after.runtimeSettings)) {
            throw new AutomationRouteUnavailableError("Profile resources changed during export; source data was preserved. Retry after changes settle.");
          }
          const decoded = decodePayload(payload), info = summary(decoded), plaintext = Buffer.from(JSON.stringify(payload)); let sealed: Buffer;
          try { sealed = await sealTransferBytes(plaintext, password); } finally { plaintext.fill(0); }
          await audit("export", "completed", profileId, info);
          return { filename: `maskpilot-profile-${createHash("sha256").update(profileId).digest("hex").slice(0, 16)}.mpprofile`, data: sealed.toString("base64"), summary: info };
        } catch (error) {
          await audit("export", "failed", profileId);
          if (error instanceof AutomationRouteUnavailableError || error instanceof AutomationInputValidationError) throw error;
          if (error instanceof RuntimeCookieEncodingUnsupportedError) throw new AutomationRouteUnavailableError(error.message, { reason: "native-cookie-encoding-unsupported" });
          if (error instanceof NativeProfileTransferError) throw new AutomationRouteUnavailableError(error.message, { reason: error.reason });
          if (error instanceof TransferEnvelopeError) return invalid();
          throw new AutomationRouteUnavailableError("Complete Profile export could not be confirmed; source data was preserved.");
        }
      });
    },
    async previewProfileImport(input: unknown): Promise<ProfileTransferSummary> {
      const { body, decoded, packageHash } = await openInput(input, ["data", "password", "targetRuntimeSettingsId"]);
      await fingerprintConflict(decoded.fingerprint);
      if (body.targetRuntimeSettingsId !== undefined) {
        const target = await targetSettings(body.targetRuntimeSettingsId, decoded, "preview-profile", "preview-settings");
        return summary(decoded, target.mode, target.engineProduct, previewToken(packageHash, target, decoded), target.prepared.skippedCookies);
      }
      return summary(decoded);
    },
    async importProfile(input: unknown): Promise<{ profile: Profile; summary: ProfileTransferSummary }> {
      const { body, decoded, packageHash } = await openInput(input, ["data", "password", "targetRuntimeSettingsId", "importId", "name", "acceptCompatibilityWarnings", "compatibilityToken"]);
      if (body.acceptCompatibilityWarnings !== undefined && typeof body.acceptCompatibilityWarnings !== "boolean") invalid("acceptCompatibilityWarnings");
      if (!ports.adapter.restoreProfileStorage || !ports.adapter.discardProfileStorageTransfer) throw new AutomationRouteUnavailableError("Complete native Profile import/recovery is unavailable.");
      const importId = text(body.importId); if (!uuid.test(importId)) invalid("importId");
      return runTransfer(async () => {
        if (!await recoverPending()) throw new AutomationRouteUnavailableError("A pending Profile transfer needs ownership recovery. Existing Profiles were preserved.", { reason: "profile-transfer-recovery-pending" });
        const receipt = await ports.journal.get(receiptKey(importId));
        if (receipt) {
          if (receipt.data.kind !== "profileTransferResult" || receipt.data.packageHash !== packageHash) invalid("importId");
          if ((receipt.data.transferMode !== undefined && (typeof receipt.data.transferMode !== "string" || !["native", "portable"].includes(receipt.data.transferMode)))
              || (receipt.data.targetEngineProduct !== undefined && (typeof receipt.data.targetEngineProduct !== "string" || !/^Chrome\/(?:122|149)\.[0-9]+\.[0-9]+\.[0-9]+$/u.test(receipt.data.targetEngineProduct)))) {
            throw new AutomationRouteUnavailableError("Stored import receipt is unavailable; preserve the imported Profile.", { reason: "profile-transfer-receipt-unavailable" });
          }
          const profile = await ports.profiles.read(text(receipt.data.profileId));
          if (!profile) throw new AutomationInputValidationError("The already imported Profile was removed. Start a new import instead of recreating it implicitly.", { field: "importId", reason: "profile-transfer-removed" });
          const mode = receipt.data.transferMode === "portable" ? "portable" : "native";
          let skipped: readonly CookieCompatibilityIssue[], ignored: readonly string[], notRestored: readonly string[];
          try {
            skipped = preparePortableBrowserStorage(decoded.payload.browserStorage, receipt.data.skippedCookies ?? []).skippedCookies;
            ignored = receipt.data.ignoredFields === undefined ? decoded.ignoredFields : ignoredFieldPaths(receipt.data.ignoredFields);
            notRestored = restoredAreaReport(receipt.data.notRestored, mode);
          } catch { throw new AutomationRouteUnavailableError("Stored import compatibility report is unavailable; preserve the imported Profile.", { reason: "profile-transfer-receipt-unavailable" }); }
          return { profile, summary: summary(decoded, mode, typeof receipt.data.targetEngineProduct === "string" ? receipt.data.targetEngineProduct : decoded.native.engineProduct, undefined, skipped, ignored, notRestored) };
        }
        const reused = await fingerprintConflict(decoded.fingerprint), profileId = `imported-${randomUUID()}`, token = randomUUID();
        const storageId = `storage-${randomUUID()}`, proxyId = `proxy-${randomUUID()}`, settingsId = `settings-${randomUUID()}`;
        const target = await targetSettings(body.targetRuntimeSettingsId, decoded, profileId, settingsId), settings = target.settings, now = ports.now();
        const info = summary(decoded, target.mode, target.engineProduct, undefined, target.prepared.skippedCookies);
        if (info.requiresCompatibilityAcknowledgement && (body.acceptCompatibilityWarnings !== true || body.compatibilityToken !== previewToken(packageHash, target, decoded))) {
          throw new AutomationInputValidationError("Review and acknowledge the current compatibility report before importing.", { reason: "profile-transfer-compatibility-review" });
        }
        if (body.compatibilityToken !== undefined && body.compatibilityToken !== previewToken(packageHash, target, decoded)) throw new AutomationInputValidationError("Selected target settings changed; refresh the import preview.", { reason: "profile-transfer-compatibility-review" });
        const name = body.name === undefined ? decoded.payload.profile.name : text(body.name);
        const proposed = createProfile({ id: profileId, name, status: "ready", annotations: decoded.payload.profile.annotations, references: { fingerprintId: decoded.fingerprint.id, browserStorageId: storageId, proxyId, runtimeSettingsId: settingsId }, now });
        const storage = createBrowserStorageReference({ id: storageId, profileId, now });
        const proxy = createProxyConfig({ ...decoded.payload.proxy, id: proxyId, now });
        let journal: Journal = { kind: "profileTransferImport", token, importId, packageHash, profileId, fingerprintId: decoded.fingerprint.id, fingerprintCreated: false,
          storageId, proxyId, settingsId, userDataRoot: settings.paths.userDataRoot, executablePath: settings.paths.productExecutablePath ?? settings.paths.executablePath ?? "", transferMode: target.mode, targetEngineProduct: target.engineProduct, skippedCookies: target.prepared.skippedCookies, ignoredFields: decoded.ignoredFields, notRestored: info.notRestored };
        await audit("import", "started", profileId);
        await ports.journal.put(persistenceRecord("idempotencyRecords", transferKey(token), { ...journal }), { ifAbsent: true });
        try {
          const profile = await ports.profiles.create({ ...proposed, now }, { async apply() {
            if (!reused) {
              await ports.fingerprints.create(decoded.fingerprint);
              journal = { ...journal, fingerprintCreated: true, fingerprintHash: fingerprintRecordHash(decoded.fingerprint) };
              await ports.journal.put(persistenceRecord("idempotencyRecords", transferKey(token), { ...journal }));
            }
            await ports.settings.save(settings);
            await ports.proxyService.create({ ...proxy, now });
            await ports.storage.saveReference(storage);
            const configuration: BrowserBridgeInput = { profileId, fingerprint: decoded.fingerprint, browserStorage: { id: storageId }, proxy: toProxyBridgeInput(proxy), runtimeSettings: toRuntimeSettingsBridgeInput(settings), requestedAt: now };
            if (!ports.adapter.restoreProfileStorage) throw new AutomationRouteUnavailableError("Complete native Profile import is unavailable.");
            await ports.storage.restoreBackup(storage, target.prepared.backup, native => (target.mode === "portable" ? ports.adapter.restorePortableProfileStorage! : ports.adapter.restoreProfileStorage!)({
              plan: target.mode === "portable" ? createPortableProfileStorageImportPlan(configuration, token) : createProfileStorageTransferPlan(configuration, "import", token), executablePath: journal.executablePath, userDataRoot: journal.userDataRoot,
              downloadDirectory: join(settings.paths.downloadRoot, `profile-${createHash("sha256").update(profileId).digest("hex")}`), protection
            }, target.mode === "portable" ? target.prepared.portable! : native));
          } });
          await audit("import", "completed", profileId, info);
          await saveReceipt(journal);
          await ports.journal.delete(transferKey(token));
          return { profile, summary: info };
        } catch {
          const committed = await ports.profiles.read(profileId);
          if (!committed) {
            try { await rollback(journal); await ports.journal.delete(transferKey(token)); }
            catch { await audit("import", "unconfirmed", profileId); throw new AutomationRouteUnavailableError("Profile import cleanup could not be confirmed. Source and pending target data were preserved for recovery.", { reason: "profile-transfer-recovery-pending", profileId }); }
          }
          await audit("import", committed ? "unconfirmed" : "failed", profileId);
          throw new AutomationRouteUnavailableError(committed ? "Profile import may have completed. Refresh before retrying; the same import identifier will recover its result." : "Profile import failed and its unpublished target was rolled back. Source and uncertain reusable resources were preserved.", { reason: committed ? "profile-transfer-unconfirmed" : "profile-transfer-rolled-back", profileId });
        }
      });
    }
  };
}
