import type { PersistenceRepository } from "../../persistence/index.js";
import { type RuntimeSettingsRepository, RuntimeSettingsValidationError, RuntimeSettingsRecordError, restoreRuntimeSettings, serializeRuntimeSettings,
  inspectRuntimeSettings, mergeStoredRuntimeSettings, assertRuntimeSettingsReplacement, restoreRuntimeSettingsReference } from "../../runtime-settings/index.js";
import { AutomationRouteUnavailableError } from "../model.js";
import { persistenceRecord, runtimeSettingsKey, runtimeSettingsBindingKey } from "./records.js";

export function createPersistentRuntimeSettingsRepository(repository: PersistenceRepository<Record<string, unknown>>): RuntimeSettingsRepository {
  type Stored = Awaited<ReturnType<typeof repository.list>>["records"][number];
  function data(record: Stored, kind: "settings" | "binding") {
    if (record.version !== 1 || record.data.kind !== kind) throw new RuntimeSettingsRecordError([{ field: "record", code: "immutable-record", message: "Runtime Settings envelope is unsupported." }]);
    const { kind: ignored, ...owned } = record.data; return owned;
  }
  function settingsId(record: Stored): string {
    if (!record.id.startsWith("settings:") || !record.id.slice("settings:".length)) throw new RuntimeSettingsRecordError([{ field: "id", code: "immutable-record", message: "Runtime Settings identity is invalid." }]);
    return record.id.slice("settings:".length);
  }
  function binding(record: Stored) {
    const reference = restoreRuntimeSettingsReference(data(record, "binding"));
    if (record.id !== runtimeSettingsBindingKey(reference.profileId)) throw new RuntimeSettingsRecordError([{ field: "binding", code: "immutable-record", message: "Runtime Settings binding identity is invalid." }]);
    return reference;
  }
  async function safe<T>(operation: () => Promise<T>, write = false): Promise<T> {
    try { return await operation(); }
    catch (error) {
      if (error instanceof RuntimeSettingsValidationError) throw error;
      throw new AutomationRouteUnavailableError(error instanceof RuntimeSettingsRecordError
        ? "Runtime Settings are invalid or unsupported. Open Settings to inspect supported repairs."
        : write ? "Runtime Settings may have been saved but storage is unavailable. Refresh before retrying." : "Runtime Settings storage is unavailable or corrupt.",
      { reason: "runtime-settings-unavailable", outcome: write && !(error instanceof RuntimeSettingsRecordError) ? "uncertain" : "not-started" });
    }
  }
  return {
    update: (id, patch, updatedAt) => safe(async () => {
      const saved = await repository.mutate(runtimeSettingsKey(id), current => {
        if (!current) throw new RuntimeSettingsRecordError([{ field: "record", code: "immutable-record", message: "Runtime Settings are missing." }]);
        const updated = mergeStoredRuntimeSettings(data(current, "settings"), patch, updatedAt, id);
        return persistenceRecord("runtimeSettings", current.id, { kind: "settings", ...serializeRuntimeSettings(updated) }, updated.createdAt, updated.updatedAt);
      });
      if (!saved) throw new Error("Runtime Settings update was not acknowledged.");
      return restoreRuntimeSettings(data(saved, "settings"), id);
    }, true),
    save: settings => safe(async () => {
      const next = restoreRuntimeSettings(settings);
      await repository.mutate(runtimeSettingsKey(next.id), current => {
        if (current) assertRuntimeSettingsReplacement(restoreRuntimeSettings(data(current, "settings"), next.id), next);
        return persistenceRecord("runtimeSettings", runtimeSettingsKey(next.id), { kind: "settings", ...serializeRuntimeSettings(next) }, next.createdAt, next.updatedAt);
      });
    }, true),
    read: id => safe(async () => {
      const record = await repository.get(runtimeSettingsKey(id));
      return record ? restoreRuntimeSettings(data(record, "settings"), id) : undefined;
    }),
    list: () => safe(async () => {
      const records = await repository.list(), result = [];
      for (const record of records.records) {
        if (record.data.kind === "binding") { binding(record); continue; }
        result.push(restoreRuntimeSettings(data(record, "settings"), settingsId(record)));
      }
      return result;
    }),
    inspectList: () => safe(async () => {
      const records = await repository.list(), result = [];
      for (const record of records.records) {
        if (record.data.kind === "binding") { binding(record); continue; }
        result.push(inspectRuntimeSettings(data(record, "settings"), settingsId(record)));
      }
      return result;
    }),
    delete: id => safe(() => repository.delete(runtimeSettingsKey(id)), true),
    bindProfile: reference => safe(async () => {
      const checked = restoreRuntimeSettingsReference(reference);
      await repository.put(persistenceRecord("runtimeSettings", runtimeSettingsBindingKey(checked.profileId), { kind: "binding", ...checked }));
    }, true),
    readProfileReference: profileId => safe(async () => {
      const record = await repository.get(runtimeSettingsBindingKey(profileId));
      return record ? binding(record) : undefined;
    })
  };
}
