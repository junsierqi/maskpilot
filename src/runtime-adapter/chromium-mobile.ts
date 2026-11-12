import { createChromiumReaderContext, type ChromiumConnection } from "./chromium-connection.js";
import { ANDROID_MOBILE_RUNTIME_CONTRACT, CHROMIUM_CAPABILITIES_METHOD } from "../browser-carriers/index.js";
import type { ChromiumDisplayConfiguration } from "../browser-carriers/chromium-runtime-config.js";
import type { RequirementPayloads } from "../browser-bridge/requirement-values.js";
import { chromiumMobileRasterExpectation } from "../browser-bridge/chromium-numbers.js";
import { CHROMIUM_MOBILE_OBSERVATION_EXPRESSION } from "./chromium-mobile-observation.js";
import { RuntimeNativeConfigurationError } from "./model.js";

export interface ChromiumMobileState {
  readonly valid: boolean;
  readonly configured: boolean;
}

/** Native parser facts only; target viewport, identity and input need independent reads. */
export async function readChromiumMobileState(connection: ChromiumConnection): Promise<ChromiumMobileState> {
  const state = await connection.send<ChromiumMobileState>("Browser.getMaskPilotMobileState");
  if (!state || typeof state !== "object" || Array.isArray(state) ||
      typeof state.valid !== "boolean" || typeof state.configured !== "boolean") {
    throw new Error("Native mobile capability response is invalid.");
  }
  return { valid: state.valid, configured: state.configured };
}

/** Native renderer getter, independent of parser reflection and webpage API exposure. */
export async function readChromiumNativeMobileModel(connection: ChromiumConnection): Promise<string> {
  const value = await connection.send<{ model?: unknown }>("Page.getMaskPilotMobileModel");
  if (!value || typeof value !== "object" || Array.isArray(value) || typeof value.model !== "string") {
    throw new Error("Native renderer mobile model response is invalid.");
  }
  return value.model;
}

export interface ChromiumMobileReadinessExpectation {
  readonly mobile: RequirementPayloads["mobile.android"];
  readonly display: ChromiumDisplayConfiguration;
}

/** Confirm real native application independently of the manifest and parser receipt. */
export async function assertChromiumMobileReady(connection: ChromiumConnection, expected: ChromiumMobileReadinessExpectation): Promise<void> {
  const fail = (reason: "unsupported" | "mismatch" | "unavailable"): never => { throw new RuntimeNativeConfigurationError(reason, "mobile.android"); };
  try {
    const capabilities = await connection.send<{ contracts?: unknown }>(CHROMIUM_CAPABILITIES_METHOD);
    if (!capabilities || !Array.isArray(capabilities.contracts) || capabilities.contracts.length > 32 ||
        !capabilities.contracts.every(value => typeof value === "string" && /^[a-z0-9-]+\/v[1-9][0-9]*$/u.test(value))) return fail("unavailable");
    if (!capabilities.contracts.includes(ANDROID_MOBILE_RUNTIME_CONTRACT)) return fail("unsupported");
    const state = await readChromiumMobileState(connection);
    if (!state.valid || !state.configured) return fail("mismatch");
    const contextId = await createChromiumReaderContext(connection);
    if (await readChromiumNativeMobileModel(connection) !== expected.mobile.model) return fail("mismatch");
    const response = await connection.send<{ result?: { value?: unknown }; exceptionDetails?: unknown }>("Runtime.evaluate", {
      expression: CHROMIUM_MOBILE_OBSERVATION_EXPRESSION, contextId, returnByValue: true,
      timeout: 1500, silent: true, allowUnsafeEvalBlockedByCSP: false
    });
    if (response.exceptionDetails) return fail("unavailable");
    const actual = record(response.result?.value), screen = record(actual?.screen), orientation = record(actual?.orientation);
    const layout = record(actual?.layout), visual = record(actual?.visual);
    const positive = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;
    const flags = ["coarse", "fine", "anyCoarse", "anyFine", "hover", "anyHover", "deviceWidth", "deviceHeight"];
    if (!actual || !screen || !orientation || !layout || !visual ||
        !flags.every(key => typeof actual[key] === "boolean") ||
        !Number.isInteger(actual.maxTouchPoints) || Number(actual.maxTouchPoints) < 0 ||
        !positive(actual.deviceScaleFactor) || !positive(screen.width) || !positive(screen.height) ||
        typeof orientation.type !== "string" || !Number.isInteger(orientation.angle) ||
        !positive(layout.width) || !positive(layout.height) ||
        !positive(visual.width) || !positive(visual.height) || !positive(visual.scale)) return fail("unavailable");
    const portrait = expected.mobile.orientation === "portrait", display = expected.display;
    const raster = chromiumMobileRasterExpectation(display);
    const geometryMatches = Math.abs(Number(visual.width) * Number(visual.scale) * display.deviceScaleFactor - raster.width) <= raster.widthPrecision &&
      Math.abs(Number(visual.height) * Number(visual.scale) * display.deviceScaleFactor - raster.height) <= raster.heightPrecision;
    if (actual.maxTouchPoints !== expected.mobile.maxTouchPoints || actual.coarse !== true || actual.fine !== false ||
        actual.anyCoarse !== true || actual.anyFine !== false || actual.hover !== false || actual.anyHover !== false ||
        actual.deviceWidth !== true || actual.deviceHeight !== true ||
        actual.deviceScaleFactor !== display.deviceScaleFactor || screen.width !== display.width || screen.height !== display.height ||
        orientation.type !== (portrait ? "portrait-primary" : "landscape-primary") || orientation.angle !== (portrait ? 0 : 90) || !geometryMatches) return fail("mismatch");
  } catch (error) {
    if (error instanceof RuntimeNativeConfigurationError) throw error;
    fail("unavailable");
  }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}
