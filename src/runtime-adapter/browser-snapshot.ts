import { createChromiumReaderContext, withChromiumConnection } from "./chromium-connection.js";
import { chromiumAutomationFlagNames } from "./chromium-launch-arguments.js";
import type { RuntimeSession } from "./model.js";

export interface RuntimeBrowserSnapshot {
  readonly profileId: string;
  readonly sessionId: string;
  readonly planId: string;
  readonly collectedAt: string;
  readonly world?: "isolated-reader";
  readonly values: Readonly<Record<string, unknown>>;
  readonly unavailable: Readonly<Record<string, string>>;
}

// Read native wrappers without page-defined getters, navigation, or permission changes.
const snapshotExpression = `(async () => {
  const values = {}, unavailable = {};
  const read = (key, getter) => {
    try {
      const value = getter();
      if (value === undefined) unavailable[key] = "Browser capability is unavailable in this page context.";
      else values[key] = value;
    } catch { unavailable[key] = "Browser capability could not be read in this page context."; }
  };
  read("userAgent", () => navigator.userAgent);
  read("platform", () => navigator.platform);
  read("language", () => navigator.language);
  read("languages", () => Array.from(navigator.languages));
  read("timezone", () => Intl.DateTimeFormat().resolvedOptions().timeZone);
  read("concurrency", () => navigator.hardwareConcurrency);
  read("deviceMemory", () => navigator.deviceMemory);
  read("webdriver", () => navigator.webdriver);
  read("optionalHardwareApis", () => Object.fromEntries(["bluetooth", "hid", "serial", "usb"].map(key => [key, key in navigator])));
  read("screen", () => ({ width: screen.width, height: screen.height, deviceScaleFactor: devicePixelRatio }));
  read("clientHintsPlatform", () => navigator.userAgentData?.platform);
  let hintsTimeout;
  try {
    if (!navigator.userAgentData) throw new Error();
    values.clientHints = await Promise.race([
      navigator.userAgentData.getHighEntropyValues(["platformVersion", "architecture", "bitness"]),
      new Promise((_, reject) => { hintsTimeout = setTimeout(reject, 1000); })
    ]);
  } catch { unavailable.clientHints = "Client Hints high entropy values are unavailable in this page context."; }
  finally { clearTimeout(hintsTimeout); }
  return { values, unavailable };
})()`;

export async function collectChromiumBrowserSnapshot(session: RuntimeSession): Promise<RuntimeBrowserSnapshot> {
  return withChromiumConnection(session, "page", async (connection) => {
    const contextId = await createChromiumReaderContext(connection);
    const result = await connection.send<{ result?: { value?: unknown }; exceptionDetails?: unknown }>("Runtime.evaluate", {
      expression: snapshotExpression, contextId, awaitPromise: true, returnByValue: true,
      timeout: 2000, silent: true, allowUnsafeEvalBlockedByCSP: false
    });
    if (result.exceptionDetails || !result.result) throw new Error("Product browser evaluation failed.");
    const payload = result.result.value;
    if (!payload || typeof payload !== "object") throw new Error("Product browser returned an invalid snapshot.");
    const snapshot = payload as { values?: unknown; unavailable?: unknown };
    if (!snapshot.values || typeof snapshot.values !== "object" || Array.isArray(snapshot.values) ||
        !snapshot.unavailable || typeof snapshot.unavailable !== "object" || Array.isArray(snapshot.unavailable) ||
        Object.values(snapshot.unavailable).some((value) => typeof value !== "string")) {
      throw new Error("Product browser returned an invalid snapshot.");
    }
    const values = snapshot.values as Record<string, unknown>;
    const unavailable = snapshot.unavailable as Record<string, string>;
    try {
      const command = await withChromiumConnection(session, "browser", browser =>
        browser.send<{ arguments?: unknown }>("Browser.getBrowserCommandLine"));
      const names = chromiumAutomationFlagNames(command.arguments);
      if (names === undefined) unavailable.automationCommandLine = "Native browser command-line observation returned invalid data.";
      else values.automationCommandLine = names;
    } catch {
      unavailable.automationCommandLine = "Native browser command-line observation is unavailable; launch flags were not changed.";
    }
    return { profileId: session.profileId, sessionId: session.id, planId: session.planId, collectedAt: new Date().toISOString(), world: "isolated-reader",
      values, unavailable };
  });
}
