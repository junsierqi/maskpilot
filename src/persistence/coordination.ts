import { createHash, randomUUID } from "node:crypto";
import type { PersistenceRepository } from "./model.js";

export interface PersistenceCoordinator {
  readonly run: <T>(scope: string, operation: () => Promise<T>) => Promise<T>;
}

export class PersistenceCoordinationError extends Error {
  constructor(message = "Persistence coordination is unavailable.", options?: ErrorOptions, readonly phase: "acquire" | "release" = "acquire") {
    super(message, options);
    this.name = "PersistenceCoordinationError";
  }
}

const registryKey = Symbol.for("maskpilot.persistence.activeCoordination");
const activeTokens: Set<string> = Reflect.get(globalThis, registryKey) ?? new Set<string>();
Reflect.set(globalThis, registryKey, activeTokens);
class CoordinationBusy extends Error {}

function ownerIsActive(pid: number, token: string): boolean {
  if (pid === process.pid) return activeTokens.has(token);
  try { process.kill(pid, 0); return true; }
  catch (error) { return !(error instanceof Error && "code" in error && error.code === "ESRCH"); }
}

/** Leases hold no data-file lock while the caller performs asynchronous work. */
export function createPersistenceCoordinator(repository: PersistenceRepository<Record<string, unknown>>, options: { readonly timeoutMs?: number } = {}): PersistenceCoordinator {
  const timeoutMs = options.timeoutMs ?? 5000;
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000) throw new Error("Coordination timeout must be between 1 and 30000 milliseconds.");
  return {
    async run(scope, operation) {
      if (typeof scope !== "string" || !scope.trim()) throw new Error("Coordination scope is required.");
      const id = `coordination:${createHash("sha256").update(scope).digest("hex")}`;
      const token = randomUUID();
      const deadline = Date.now() + timeoutMs;
      let acquired = false;
      activeTokens.add(token);
      try {
        while (!acquired) {
          let busy = false;
          try {
            await repository.mutate(id, current => {
              if (current) {
                const { kind, pid, token: ownerToken } = current.data;
                if (kind !== "coordinationLease" || !Number.isInteger(pid) || Number(pid) < 1 || typeof ownerToken !== "string" || !ownerToken) throw new PersistenceCoordinationError("Stored coordination lease is invalid.");
                if (ownerIsActive(Number(pid), ownerToken)) throw new CoordinationBusy();
              }
              const now = new Date();
              return { dataset: repository.dataset, id, version: 1, createdAt: now, updatedAt: now,
                data: { kind: "coordinationLease", pid: process.pid, token } };
            });
          } catch (error) {
            if (error instanceof CoordinationBusy) busy = true;
            else throw error instanceof PersistenceCoordinationError ? error : new PersistenceCoordinationError(undefined, { cause: error });
          }
          if (!busy) acquired = true;
          else {
            if (Date.now() >= deadline) throw new PersistenceCoordinationError("Timed out waiting for persistence coordination.");
            await new Promise(resolve => setTimeout(resolve, 10));
          }
        }
        return await operation();
      } finally {
        try {
          if (acquired) await repository.mutate(id, current => current?.data.token === token && current.data.pid === process.pid ? undefined : current);
        } catch (error) {
          throw new PersistenceCoordinationError("Persistence coordination release failed; the operation may have completed.", { cause: error }, "release");
        } finally { activeTokens.delete(token); }
      }
    }
  };
}
