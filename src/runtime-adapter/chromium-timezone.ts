import { createChromiumReaderContext, withChromiumConnection } from "./chromium-connection.js";
import type { RuntimeSession } from "./model.js";

export type ChromiumTimezoneStatus = "applied" | "unsupported" | "mismatch" | "unavailable";

/** Explicit-zone lookup is independent of the configured native default timezone. */
export async function readChromiumTimezoneStatus(session: RuntimeSession, timezone: string): Promise<ChromiumTimezoneStatus> {
  try {
    return await withChromiumConnection(session, "page", async connection => {
      const contextId = await createChromiumReaderContext(connection);
      const response = await connection.send<{ result?: { value?: unknown }; exceptionDetails?: unknown }>("Runtime.evaluate", {
        contextId, returnByValue: true, timeout: 1500, silent: true, allowUnsafeEvalBlockedByCSP: false,
        expression: `(() => {
          let canonical;
          try { canonical = new Intl.DateTimeFormat("en", { timeZone: ${JSON.stringify(timezone)} }).resolvedOptions().timeZone; }
          catch (error) { if (error instanceof RangeError) return { supported: false }; throw error; }
          return { supported: true, canonical, actual: Intl.DateTimeFormat().resolvedOptions().timeZone };
        })()`
      });
      if (response.exceptionDetails) return "unavailable";
      const value = response.result?.value;
      if (!value || typeof value !== "object" || Array.isArray(value)) return "unavailable";
      const result = value as Record<string, unknown>;
      if (result.supported === false) return "unsupported";
      if (result.supported !== true || typeof result.canonical !== "string" || !result.canonical ||
          typeof result.actual !== "string" || !result.actual) return "unavailable";
      return result.canonical === result.actual ? "applied" : "mismatch";
    });
  } catch { return "unavailable"; }
}
