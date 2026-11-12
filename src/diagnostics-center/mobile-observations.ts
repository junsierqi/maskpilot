import { chromiumMobileRasterExpectation } from "../browser-bridge/index.js";
import { createBrowserObservation, type BrowserObservation, type BrowserObservationProbe } from "./index.js";

export function mobileObservation(input: {
  readonly probe: BrowserObservationProbe; readonly values: Readonly<Record<string, unknown>>;
  readonly unavailable: Readonly<Record<string, string>>; readonly source: string; readonly display?: unknown;
}): BrowserObservation {
  const { probe, values, unavailable, source } = input;
  const state = record(values.mobileState), actual = record(values.mobile);
  const missing = (message: string) => createBrowserObservation(probe, { status: "unverified", actualValue: { parser: values.mobileState, browser: values.mobile }, evidenceSource: source, message });
  if (!state || typeof state.valid !== "boolean" || typeof state.configured !== "boolean") return missing(unavailable.mobileState ?? "Native mobile parser facts are missing or malformed.");
  if (!state.valid) return missing("The running native mobile configuration is invalid; its execution mode cannot be accepted.");
  const mode = state.configured ? "android" : "native";
  if (probe.requirementId === "mobile.mode") {
    return createBrowserObservation(probe, { actualValue: mode, evidenceSource: source + "; native parser receipt only",
      ...(probe.expectedValue === "native" && mode === "native" ? { status: "partial" as const } : {}),
      message: mode !== probe.expectedValue ? "Running native mobile mode differs from the current saved intent; restart is required."
        : mode === "native" ? "No owned Android mode is configured. Actual native backend behavior and physical-phone identity are not established."
        : "Native Android mode is configured; layout, input and model application require separate observations." });
  }
  if (!state.configured) return createBrowserObservation(probe, { status: "failed", actualValue: { mode }, evidenceSource: source, message: "The current saved Android intent is not configured in this running browser." });
  const intent = record(probe.expectedValue), display = record(input.display), screen = record(actual?.screen), orientation = record(actual?.orientation);
  const layout = record(actual?.layout), visual = record(actual?.visual), hints = record(values.clientHints);
  const flags = ["coarse", "fine", "anyCoarse", "anyFine", "hover", "anyHover", "deviceWidth", "deviceHeight"];
  if (!intent || intent.mode !== "android" || typeof intent.model !== "string" || !positive(display?.width) || !positive(display?.height) || !positive(display?.deviceScaleFactor)) return missing("Mobile expectations are incomplete or unsupported.");
  if (!actual || !screen || !orientation || !layout || !visual || !Number.isInteger(actual.maxTouchPoints) || Number(actual.maxTouchPoints) < 0 ||
      !flags.every(key => typeof actual[key] === "boolean") || !positive(actual.deviceScaleFactor) ||
      !positive(screen.width) || !positive(screen.height) || typeof orientation.type !== "string" || !Number.isInteger(orientation.angle) ||
      !positive(layout.width) || !positive(layout.height) || !positive(visual.width) || !positive(visual.height) || !positive(visual.scale)) return missing(unavailable.mobile ?? "Native mobile browser observations are incomplete or malformed.");
  if (values.clientHintsModelPolicy === false) return missing("Current native document policy denies the model Client Hint; no model value is substituted.");
  if (!hints || typeof hints.model !== "string") return missing(unavailable.clientHints ?? "Native high-entropy model is unavailable in this document or context.");
  const scale = Number(display.deviceScaleFactor), raster = chromiumMobileRasterExpectation({ width: Number(display.width), height: Number(display.height), deviceScaleFactor: scale });
  const widthPixels = Number(visual.width) * Number(visual.scale) * scale, heightPixels = Number(visual.height) * Number(visual.scale) * scale;
  const portrait = intent.orientation === "portrait";
  const matches = hints.model === intent.model && actual.maxTouchPoints === intent.maxTouchPoints &&
    actual.coarse === true && actual.fine === false && actual.anyCoarse === true && actual.anyFine === false && actual.hover === false && actual.anyHover === false &&
    actual.deviceWidth === true && actual.deviceHeight === true && actual.deviceScaleFactor === scale && screen.width === display.width && screen.height === display.height &&
    orientation.type === (portrait ? "portrait-primary" : "landscape-primary") && orientation.angle === (portrait ? 0 : 90) &&
    Math.abs(widthPixels - raster.width) <= raster.widthPrecision && Math.abs(heightPixels - raster.height) <= raster.heightPrecision;
  return createBrowserObservation(probe, { status: matches ? "passed" : "failed", actualValue: { parser: state, model: hints.model, browser: actual }, evidenceSource: source,
    message: matches ? "Actual native model, touch/pointer/hover, screen/orientation and ceiled raster geometry match Android intent. Other contexts, gestures, headers and physical backends require separate active acceptance."
      : "Actual native model or mobile browser values differ from the current saved Android intent. Raw native values are retained; no configured values replace them." });
}
function record(value: unknown): Record<string, unknown> | undefined { return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined; }
function positive(value: unknown): value is number { return typeof value === "number" && Number.isFinite(value) && value > 0; }
