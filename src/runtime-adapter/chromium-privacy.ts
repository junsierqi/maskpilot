import { createChromiumReaderContext, withChromiumConnection } from "./chromium-connection.js";
import type { RuntimeSession } from "./model.js";

/** Native acknowledgement before any configured startup navigation. No request is sent. */
export async function readChromiumDoNotTrackStatus(session: RuntimeSession, expected: "1" | null): Promise<"applied" | "mismatch" | "unavailable"> {
  try {
    return await withChromiumConnection(session, "page", async connection => {
      const contextId = await createChromiumReaderContext(connection);
      const response = await connection.send<{ result?: { value?: unknown }; exceptionDetails?: unknown }>("Runtime.evaluate", {
        contextId, expression: "navigator.doNotTrack", returnByValue: true, timeout: 1500,
        silent: true, allowUnsafeEvalBlockedByCSP: false
      });
      if (response.exceptionDetails || !response.result || !Object.hasOwn(response.result, "value")) return "unavailable";
      const actual = response.result.value;
      if (actual !== null && actual !== "1") return "unavailable";
      return actual === expected ? "applied" : "mismatch";
    });
  } catch { return "unavailable"; }
}
