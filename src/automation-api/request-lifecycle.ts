import { AutomationRouteUnavailableError } from "./model.js";

/** Transport admission and draining only; owning modules perform application shutdown. */
export function createRequestLifecycle(input: { readonly shutdown: () => Promise<void>; readonly drainTimeoutMs?: number }) {
  const drainTimeoutMs = input.drainTimeoutMs ?? 15000;
  if (!Number.isInteger(drainTimeoutMs) || drainTimeoutMs <= 0 || drainTimeoutMs > 2147483647) throw new Error("Request drain timeout must be a positive supported millisecond value.");
  const active = new Set<Promise<unknown>>();
  let state: "open" | "draining" | "closed" = "open";
  let closing: Promise<void> | undefined;
  return {
    get state() { return state; },
    run<T>(operation: () => Promise<T>): Promise<T> {
      if (state !== "open") return Promise.reject(new AutomationRouteUnavailableError("Local API is shutting down; new requests are unavailable."));
      const pending = Promise.resolve().then(operation);
      active.add(pending);
      void pending.then(() => active.delete(pending), () => active.delete(pending));
      return pending;
    },
    shutdown(): Promise<void> {
      if (closing) return closing;
      if (state === "closed") return Promise.resolve();
      state = "draining";
      closing = (async () => {
        let timer: ReturnType<typeof setTimeout> | undefined;
        try {
          await Promise.race([
            Promise.allSettled([...active]),
            new Promise<never>((_resolve, reject) => { timer = setTimeout(() => reject(new AutomationRouteUnavailableError("Accepted requests did not finish before the shutdown drain deadline. The service remains available.")), drainTimeoutMs); })
          ]);
        } finally { clearTimeout(timer); }
        await input.shutdown();
        state = "closed";
      })().catch(error => { state = "open"; throw error; }).finally(() => { closing = undefined; });
      return closing;
    }
  };
}
