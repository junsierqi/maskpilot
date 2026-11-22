import { browserStorageReferenceKey, browserStorageSnapshotKey, deserializeBrowserStorageReference, deserializeCookieSnapshot, deserializeFingerprint, deserializeProfile, deserializeProxy, deserializeProxyBinding, deserializeProxyCheckResult, persistenceRecord, proxyBindingKey, proxyCheckKey, proxyKey, runtimeSettingsBindingKey, runtimeSettingsKey, serializeBrowserStorageReference, serializeCookieSnapshot, serializeFingerprint, serializeProfile, serializeProxy, serializeProxyBinding, serializeProxyCheckResult } from "./records.js";
import { type PersistenceRepository, PersistenceRecordConflictError } from "../../persistence/index.js";
import { AutomationRouteUnavailableError } from "../model.js";
import { type ProfileRepository, type Profile } from "../../profile-core/index.js";
import { type FingerprintRepository, type Fingerprint } from "../../fingerprint-core/index.js";
import { type BrowserStorageRepository, mergeCookieSnapshot, assertCookieSnapshotOwner, renameCookieSnapshot } from "../../browser-storage/index.js";
import { type ProxyRepository } from "../../proxy-core/index.js";
import { type DiagnosticReportRepository } from "../../diagnostics-center/index.js";
import { serializeDiagnosticReport, deserializeDiagnosticReport } from "../../diagnostics-center/report-storage.js";
import { deserializeCookieInitialization, serializeCookieInitialization } from "./records.js";
import { mergeCookieInitialization, acknowledgeCookieInitialization } from "../../browser-storage/index.js";
import { fingerprintRecordHash } from "../../fingerprint-core/index.js";

export function createPersistentProfileRepository(repository: PersistenceRepository<Record<string, unknown>>): ProfileRepository & { readonly list: () => Promise<readonly Profile[]> } {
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

export function createPersistentFingerprintRepository(repository: PersistenceRepository<Record<string, unknown>>): FingerprintRepository & { readonly list: () => Promise<readonly Fingerprint[]> } {
  return {
    async deleteIfUnchanged(id, recordHash) {
      if (!/^[a-f0-9]{64}$/u.test(recordHash)) throw new Error("Fingerprint removal receipt is invalid.");
      let removed = false;
      await repository.mutate(id, current => {
        if (!current || fingerprintRecordHash(deserializeFingerprint(current.data, current.id)) !== recordHash) return current;
        removed = true; return undefined;
      });
      return removed;
    },
    async create(fingerprint) {
      await repository.put(persistenceRecord("fingerprints", fingerprint.id, serializeFingerprint(fingerprint), fingerprint.createdAt, fingerprint.updatedAt), { ifAbsent: true });
    },
    async read(id) {
      const record = await repository.get(id);
      return record ? deserializeFingerprint(record.data, record.id) : undefined;
    },
    async mutate(id, transform) {
      const saved = await repository.mutate(id, current => {
        const updated = transform(current ? deserializeFingerprint(current.data, current.id) : undefined);
        return persistenceRecord("fingerprints", updated.id, serializeFingerprint(updated), updated.createdAt, updated.updatedAt);
      });
      if (!saved) throw new Error("Fingerprint update was not acknowledged.");
      return deserializeFingerprint(saved.data, saved.id);
    },
    async delete(id) {
      await repository.delete(id);
    },
    async list() {
      const result = await repository.list();
      return result.records.map((record) => deserializeFingerprint(record.data, record.id));
    }
  };
}

export function createPersistentBrowserStorageRepository(repository: PersistenceRepository<Record<string, unknown>>): BrowserStorageRepository {
  const initializationKey = (id: string) => `initialCookies:${id}`;
  return {
    initialization: {
      async read(id) {
        const record = await repository.get(initializationKey(id));
        if (!record) return undefined;
        if (record.data.kind !== "cookieInitialization") throw new Error("Stored Cookie initialization has an invalid kind.");
        const value = deserializeCookieInitialization(record.data);
        if (value.browserStorageId !== id) throw new Error("Stored Cookie initialization has a different Storage ID.");
        return value;
      },
      async save(record) {
        await repository.mutate(initializationKey(record.browserStorageId), current => {
          if (current && current.data.kind !== "cookieInitialization") throw new Error("Stored Cookie initialization has an invalid kind.");
          const value = mergeCookieInitialization(current ? deserializeCookieInitialization(current.data) : undefined, record);
          return persistenceRecord("browserStorage", initializationKey(value.browserStorageId), { kind: "cookieInitialization", ...serializeCookieInitialization(value) }, value.createdAt, value.updatedAt);
        });
      },
      async acknowledge(reference, generation, now) {
        await repository.mutate(initializationKey(reference.id), current => {
          if (!current) throw new Error("Cookie initialization disappeared before acknowledgement.");
          if (current.data.kind !== "cookieInitialization") throw new Error("Stored Cookie initialization has an invalid kind.");
          const value = acknowledgeCookieInitialization(deserializeCookieInitialization(current.data), reference, generation, now);
          if (!value) throw new Error("Cookie initialization acknowledgement did not produce a record.");
          return persistenceRecord("browserStorage", current.id, { kind: "cookieInitialization", ...serializeCookieInitialization(value) }, value.createdAt, value.updatedAt);
        });
      }
    },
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
    async renameCookieSnapshot(id, reference, name, now) {
      const saved = await repository.mutate(browserStorageSnapshotKey(id), current => {
        if (current && current.data.kind !== "cookieSnapshot") throw new Error("Stored Cookie snapshot has an invalid record kind.");
        const value = renameCookieSnapshot(current ? deserializeCookieSnapshot(current.data) : undefined, id, reference, name, now);
        return persistenceRecord("browserStorage", browserStorageSnapshotKey(id), { kind: "cookieSnapshot", ...serializeCookieSnapshot(value) }, value.createdAt, value.updatedAt);
      });
      if (!saved) throw new Error("Cookie snapshot metadata update was not acknowledged.");
      return deserializeCookieSnapshot(saved.data);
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

export function createPersistentProxyRepository(repository: PersistenceRepository<Record<string, unknown>>): ProxyRepository {
  async function safe<T>(operation: () => Promise<T>, write = false): Promise<T> {
    try { return await operation(); }
    catch (error) {
      if (error instanceof PersistenceRecordConflictError) throw error;
      throw new AutomationRouteUnavailableError(write
        ? "Proxy changes may have been saved but storage is unavailable. Refresh before retrying."
        : "Proxy storage is unavailable or corrupt.", { reason: "proxy-storage-unavailable", outcome: write ? "uncertain" : "not-started" });
    }
  }
  return {
    async save(proxy, options) {
      return safe(async () => {
        await repository.put(persistenceRecord("proxies", proxyKey(proxy.id), {
          kind: "proxy",
          ...serializeProxy(proxy)
        }, proxy.createdAt, proxy.updatedAt), { ifAbsent: options?.ifAbsent });
      }, true);
    },
    async read(id) {
      return safe(async () => {
        const record = await repository.get(proxyKey(id));
        return record ? deserializeProxy(record.data) : undefined;
      });
    },
    async list() {
      return safe(async () => {
        const result = await repository.list();
        return result.records
          .filter((record) => record.data.kind === "proxy")
          .map((record) => deserializeProxy(record.data));
      });
    },
    async delete(id) {
      return safe(async () => {
        await repository.delete(proxyKey(id));
        await repository.delete(proxyCheckKey(id));
        const bindings = await repository.list();
        await Promise.all(bindings.records
          .filter((record) => record.data.kind === "binding" && record.data.proxyId === id)
          .map((record) => repository.delete(record.id)));
      }, true);
    },
    async bindProfile(binding) {
      return safe(async () => {
        await repository.put(persistenceRecord("proxies", proxyBindingKey(binding.profileId), {
          kind: "binding",
          ...serializeProxyBinding(binding)
        }, binding.boundAt, binding.boundAt));
      }, true);
    },
    async unbindProfile(profileId) {
      return safe(async () => {
        await repository.delete(proxyBindingKey(profileId));
      }, true);
    },
    async readBinding(profileId) {
      return safe(async () => {
        const record = await repository.get(proxyBindingKey(profileId));
        return record ? deserializeProxyBinding(record.data) : undefined;
      });
    },
    async listBindings(proxyId) {
      return safe(async () => {
        const result = await repository.list();
        return result.records
          .filter((record) => record.data.kind === "binding" && record.data.proxyId === proxyId)
          .map((record) => deserializeProxyBinding(record.data));
      });
    },
    async saveCheckResult(result) {
      return safe(async () => {
        await repository.put(persistenceRecord("proxies", proxyCheckKey(result.proxyId), {
          kind: "check",
          ...serializeProxyCheckResult(result)
        }, result.checkedAt, result.checkedAt));
      }, true);
    },
    async readLastCheck(proxyId) {
      return safe(async () => {
        const record = await repository.get(proxyCheckKey(proxyId));
        return record ? deserializeProxyCheckResult(record.data) : undefined;
      });
    }
  };
}

export { createPersistentRuntimeSettingsRepository } from "./runtime-settings-repository.js";

export function createPersistentDiagnosticReportRepository(repository: PersistenceRepository<Record<string, unknown>>): DiagnosticReportRepository {
  function decode(record: Awaited<ReturnType<typeof repository.list>>["records"][number]) {
    const report = deserializeDiagnosticReport(record.data);
    if (record.version !== 1 || record.id !== report.id) throw new Error("Stored diagnostic report envelope is corrupt or unsupported.");
    return report;
  }
  return {
    async list() { return (await repository.list()).records.map(decode); },
    async save(report) {
      await repository.put(persistenceRecord("diagnosticReports", report.id, serializeDiagnosticReport(report), report.createdAt, report.createdAt));
    },
    async read(id) {
      const record = await repository.get(id);
      return record ? decode(record) : undefined;
    },
    async listByProfile(profileId) {
      const result = await repository.list({ profileId });
      return result.records.map(decode);
    }
  };
}
