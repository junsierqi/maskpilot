import { withChromiumConnection } from "./chromium-connection.js";
import type { RuntimeSession } from "./model.js";

/** Actual browser-only local instrumentation; intent or a missing gate never authorizes a read. */
export async function readChromiumFixedLocationGate(session: RuntimeSession): Promise<boolean | undefined> {
  try {
    return await withChromiumConnection(session, "browser", async browser => {
      const result = await browser.send<{ histogram?: { count?: number; sum?: number } }>("Browser.getHistogram", { name: "MaskPilot.Geolocation.FixedProvider", delta: false });
      const count = result.histogram?.count, sum = result.histogram?.sum;
      return typeof count === "number" && Number.isSafeInteger(count) && count > 0 && (sum === 0 || sum === count) ? sum === count : undefined;
    });
  } catch { return undefined; }
}
