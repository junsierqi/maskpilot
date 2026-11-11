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
  function liveLease(current: Awaited<ReturnType<typeof repository.get>>): boolean {
    if (!current) return false;
    const { kind, pid, token } = current.data;
    if (kind !== "coordinationLease" || !Number.isInteger(pid) || Number(pid) < 1 || typeof token !== "string" || !token) {
      throw new PersistenceCoordinationError("Stored coordination lease is invalid.");
    }
    return ownerIsActive(Number(pid), token);
  }
  const pending = new Map<string, Map<symbol, () => boolean>>();
  async function reserveTurn(scope: string, deadline: number): Promise<() => void> {
    const existing = pending.get(scope);
    const queue = existing ?? new Map<symbol, () => boolean>();
    const release = () => {
      for (;;) {
        const next = queue.entries().next();
        if (next.done) { pending.delete(scope); return; }
        const [ticket, resume] = next.value;
        queue.delete(ticket);
        if (resume()) return;
      }
    };
    if (!existing) { pending.set(scope, queue); return release; }
    return new Promise<() => void>((resolve, reject) => {
      const ticket = Symbol();
      const timer = setTimeout(() => {
        queue.delete(ticket);
        reject(new PersistenceCoordinationError("Timed out waiting for persistence coordination."));
      }, Math.max(0, deadline - Date.now()));
      queue.set(ticket, () => {
        clearTimeout(timer);
        if (Date.now() >= deadline) {
          reject(new PersistenceCoordinationError("Timed out waiting for persistence coordination."));
          return false;
        }
        resolve(release);
        return true;
      });
    });
  }
  const timeoutMs = options.timeoutMs ?? 5000;
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000) throw new Error("Coordination timeout must be between 1 and 30000 milliseconds.");
  return {
    async run(scope, operation) {
      if (typeof scope !== "string" || !scope.trim()) throw new Error("Coordination scope is required.");
      const id = `coordination:${createHash("sha256").update(scope).digest("hex")}`;
      const token = randomUUID();
      const deadline = Date.now() + timeoutMs;
      let acquired = false;
      let releaseTurn: (() => void) | undefined;
      try {
        releaseTurn = await reserveTurn(scope, deadline);
        activeTokens.add(token);
        while (!acquired) {
          if (Date.now() >= deadline) throw new PersistenceCoordinationError("Timed out waiting for persistence coordination.");
          let busy = false;
          try {
            // Busy readers must not compete with the owner for the shared write lock.
            if (liveLease(await repository.get(id))) throw new CoordinationBusy();
            await repository.mutate(id, current => {
              if (Date.now() >= deadline) throw new PersistenceCoordinationError("Timed out waiting for persistence coordination.");
              // The read is only a contention hint; this atomic check owns acquisition.
              if (liveLease(current)) throw new CoordinationBusy();
              const now = new Date();
              return { dataset: repository.dataset, id, version: 1, createdAt: now, updatedAt: now,
                data: { kind: "coordinationLease", pid: process.pid, token } };
            });
          } catch (error) {
            if (error instanceof CoordinationBusy) busy = true;
            else throw error instanceof PersistenceCoordinationError ? error : new PersistenceCoordinationError(undefined, { cause: error });
          }
          if (!busy) {
            acquired = true;
            if (Date.now() >= deadline) throw new PersistenceCoordinationError("Timed out waiting for persistence coordination.");
          }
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
        } finally {
          activeTokens.delete(token);
          releaseTurn?.();
        }
      }
    }
  };
}
