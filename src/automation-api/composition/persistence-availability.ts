import { PersistenceProtectionError, WindowsPersistenceHostError, type PersistenceRepository } from "../../persistence/index.js";
import { AutomationRouteUnavailableError } from "../model.js";

/** Composition translates infrastructure availability without changing owner data or commands. */
export function adaptPersistenceAvailability(repository: PersistenceRepository): PersistenceRepository {
  async function run<T>(operation: () => Promise<T>): Promise<T> {
    try { return await operation(); }
    catch (error) {
      if (error instanceof PersistenceProtectionError || error instanceof WindowsPersistenceHostError) {
        throw new AutomationRouteUnavailableError("Persistence ownership or protected data is unavailable. Preserve stored data, refresh actual state and restore local access before retrying.");
      }
      throw error;
    }
  }
  return {
    dataset: repository.dataset,
    put: (record, options) => run(() => repository.put(record, options)),
    mutate: (id, transform) => run(() => repository.mutate(id, transform)),
    get: id => run(() => repository.get(id)),
    getRedacted: id => run(() => repository.getRedacted(id)),
    delete: id => run(() => repository.delete(id)),
    list: query => run(() => repository.list(query)),
    listRedacted: query => run(() => repository.listRedacted(query))
  };
}
