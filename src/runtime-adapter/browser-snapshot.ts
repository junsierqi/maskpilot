import { createChromiumReaderContext, withChromiumConnection, type ChromiumConnection } from "./chromium-connection.js";
import { chromiumAutomationFlagNames } from "./chromium-launch-arguments.js";
import type { RuntimeSession } from "./model.js";
import { chromiumSnapshotExpression, CHROMIUM_ROOT_GEOMETRY_EXPRESSION, type RuntimeBrowserObservationRequest } from "./browser-snapshot-probes.js";
import { readChromiumFixedLocationGate } from "./chromium-geolocation.js";
import { readChromiumMobileState } from "./chromium-mobile.js";

export interface RuntimeBrowserSnapshot {
  readonly profileId: string;
  readonly sessionId: string;
  readonly planId: string;
  readonly collectedAt: string;
  readonly world?: "isolated-reader";
  readonly values: Readonly<Record<string, unknown>>;
  readonly unavailable: Readonly<Record<string, string>>;
}

export async function collectChromiumBrowserSnapshot(session: RuntimeSession, request: RuntimeBrowserObservationRequest = {}, safety: {
  readonly geolocationPermissions?: readonly (readonly [string, string])[];
} = {}): Promise<RuntimeBrowserSnapshot> {
  const fixedGeolocation = await readChromiumFixedLocationGate(session);
  return withChromiumConnection(session, "page", async (connection) => {
    const contextId = await createChromiumReaderContext(connection);
    const result = await connection.send<{ result?: { value?: unknown }; exceptionDetails?: unknown }>("Runtime.evaluate", {
      expression: chromiumSnapshotExpression(request, { fixedGeolocation, geolocationPermissions: safety.geolocationPermissions }), contextId, awaitPromise: true, returnByValue: true,
      timeout: 4000, silent: true, allowUnsafeEvalBlockedByCSP: false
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
      values.clientRects = await collectRootGeometry(connection, contextId);
    } catch { unavailable.clientRects = "Current document root geometry is unavailable in the isolated reader."; }
    try {
      await withChromiumConnection(session, "browser", async browser => {
        try { values.mobileState = await readChromiumMobileState(browser); }
        catch { unavailable.mobileState = "Native mobile parser receipt is unavailable in this package or connection."; }
        try {
          const command = await browser.send<{ arguments?: unknown }>("Browser.getBrowserCommandLine");
          const names = chromiumAutomationFlagNames(command.arguments);
          if (names === undefined) throw new Error();
          values.automationCommandLine = names;
        } catch { unavailable.automationCommandLine = "Native browser command-line observation is unavailable; launch flags were not changed."; }
      });
    } catch {
      unavailable.mobileState = "Native mobile parser connection is unavailable.";
      unavailable.automationCommandLine = "Native browser command-line observation is unavailable; launch flags were not changed.";
    }
    return { profileId: session.profileId, sessionId: session.id, planId: session.planId, collectedAt: new Date().toISOString(), world: "isolated-reader",
      values, unavailable };
  });
}

interface RootGeometry {
  readonly rect: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  readonly eligible: boolean;
}

async function collectRootGeometry(connection: ChromiumConnection, contextId: number): Promise<RootGeometry & {
  readonly baseline?: RootGeometry["rect"];
  readonly reason?: string;
}> {
  const read = async (): Promise<RootGeometry> => {
    const result = await connection.send<{ result?: { value?: RootGeometry }; exceptionDetails?: unknown }>("Runtime.evaluate", {
      expression: CHROMIUM_ROOT_GEOMETRY_EXPRESSION, contextId, returnByValue: true, timeout: 1000, silent: true, allowUnsafeEvalBlockedByCSP: false
    });
    const value = result.result?.value;
    if (result.exceptionDetails || !value?.rect || ![value.rect.x, value.rect.y, value.rect.width, value.rect.height].every(Number.isFinite)) throw new Error();
    return value;
  };
  const observed = await read();
  if (!observed.eligible) return { ...observed, reason: "Current root is transformed, zoomed or not an HTML box; no controlled baseline is claimed." };
  try {
    const document = await connection.send<{ root: { nodeId: number } }>("DOM.getDocument", { depth: 0 });
    const node = await connection.send<{ nodeId: number }>("DOM.querySelector", { nodeId: document.root.nodeId, selector: "html" });
    const box = async () => {
      const response = await connection.send<{ model?: { border?: number[] } }>("DOM.getBoxModel", { nodeId: node.nodeId });
      const quad = response.model?.border;
      if (!Array.isArray(quad) || quad.length !== 8 || !quad.every(Number.isFinite)) throw new Error();
      return quad;
    };
    const before = await box(), current = await read(), after = await box();
    if (!current.eligible || before.some((value, index) => value !== after[index])) return { ...current, reason: "Native layout changed during sampling; rectangle policy comparison is unavailable." };
    const xs = after.filter((_, index) => index % 2 === 0), ys = after.filter((_, index) => index % 2 === 1);
    const baseline = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
    if (baseline.width <= 0 || baseline.height <= 0) return { ...current, reason: "Current native box has no nonzero two-axis calibration area." };
    return { ...current, baseline };
  } catch { return { ...observed, reason: "Native inspector box baseline is unavailable; current public geometry is reported without a policy claim." }; }
}
