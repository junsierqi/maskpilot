import type { ExecutionPlan } from "../browser-bridge/index.js";
import { HIGH_SIGNAL_API_IDS, chromiumUserAgentMajor } from "../fingerprint-core/index.js";
import { buildBrowserObservationProbes, createBrowserObservation, type BrowserObservation } from "./index.js";
import { chromiumDiagnosticExpectations, CHROMIUM_DIAGNOSTIC_SAMPLE, type ChromiumDiagnosticExpectations } from "./chromium-diagnostic-samples.js";
import { fingerprintObservation } from "./fingerprint-observations.js";

export interface BrowserEvidenceSnapshot {
  readonly profileId: string;
  readonly sessionId: string;
  readonly planId: string;
  readonly collectedAt: string;
  readonly world?: "isolated-reader";
  readonly values: Readonly<Record<string, unknown>>;
  readonly unavailable: Readonly<Record<string, string>>;
}

const snapshotFields: Readonly<Record<string, string>> = {
  "identity.userAgent": "userAgent",
  "identity.browserMajor": "userAgent",
  "identity.platform": "platform",
  "identity.clientHintsPlatform": "clientHintsPlatform",
  "identity.clientHintsMetadata": "clientHints",
  "locale.primary": "language",
  "locale.languages": "languages",
  "locale.timezone": "timezone",
  "hardware.concurrency": "concurrency",
  "hardware.deviceMemory": "deviceMemory",
  "display.screen": "screen"
};

/** Select reads from Bridge intent; composition adapts this projection to the runtime port. */
export function browserObservationSelection(plan: ExecutionPlan): { readonly fontFamilies: readonly string[]; readonly permissionNames: readonly string[]; readonly sample: typeof CHROMIUM_DIAGNOSTIC_SAMPLE } {
  const fonts = plan.requirements.find(requirement => requirement.id === "fontText.expectedFamilies")?.expectedValue;
  const permissions = plan.requirements.find(requirement => requirement.id === "capabilities.permissions")?.expectedValue;
  return {
    sample: CHROMIUM_DIAGNOSTIC_SAMPLE,
    fontFamilies: Array.isArray(fonts) ? fonts.filter((value): value is string => typeof value === "string") : [],
    permissionNames: Array.isArray(permissions) ? [...new Set(permissions.flatMap(value => value && typeof value === "object" && typeof value.name === "string" ? [value.name] : []))] : []
  };
}

export function observationsFromBrowserSnapshot(
  plan: ExecutionPlan,
  snapshot?: BrowserEvidenceSnapshot,
  unavailableReason = "No running product browser session is available."
): readonly BrowserObservation[] {
  const belongsToProfile = snapshot?.profileId === plan.profileId;
  let calibration: ChromiumDiagnosticExpectations | undefined;
  try { calibration = chromiumDiagnosticExpectations(plan); }
  catch { /* Invalid native sample intent remains unavailable, never a configuration-derived pass. */ }
  const observations = buildBrowserObservationProbes(plan).map((probe) => {
    if (probe.requirementId === "media.highSignalApis") {
      const expectedValue = probe.expectedValue === "hidden"
        ? Object.fromEntries(HIGH_SIGNAL_API_IDS.map(id => [id, false])) : undefined;
      const nativeProbe = { ...probe, expectedValue };
      const source = belongsToProfile && snapshot.world === "isolated-reader"
        ? `Runtime Adapter native isolated-reader optional hardware API snapshot; session ${snapshot.sessionId}; runtime plan ${snapshot.planId}; collected ${snapshot.collectedAt}`
        : "Runtime Adapter native optional hardware API observation unavailable";
      const value = belongsToProfile ? snapshot.values.optionalHardwareApis : undefined;
      if (!snapshot || !belongsToProfile || snapshot.world !== "isolated-reader" || !value ||
          typeof value !== "object" || Array.isArray(value) ||
          !HIGH_SIGNAL_API_IDS.every(id => typeof (value as Record<string, unknown>)[id] === "boolean") ||
          !["real", "hidden", "diagnostic-only"].includes(String(probe.expectedValue))) {
        return createBrowserObservation(nativeProbe, { status: "unverified", evidenceSource: source,
          message: !snapshot ? unavailableReason : !belongsToProfile ? "Browser snapshot belongs to a different Profile."
            : "Native optional hardware API inventory is unavailable or invalid in this reader context." });
      }
      const actualValue = Object.fromEntries(HIGH_SIGNAL_API_IDS.map(id => [id, (value as Record<string, boolean>)[id]]));
      return createBrowserObservation(nativeProbe, { actualValue, evidenceSource: source,
        ...(probe.expectedValue === "hidden" ? {} : { status: "partial" }),
        message: probe.expectedValue === "hidden"
          ? "Current-page native Bluetooth, HID, Serial and USB presence is compared with the configured hidden catalog."
          : "Read-only current-page native availability; this policy does not force optional interfaces to exist." });
    }
    const key = snapshotFields[probe.requirementId];
    const collection = snapshot?.world === "isolated-reader" ? "native isolated-reader page snapshot" : "page snapshot";
    const source = belongsToProfile
      ? `Runtime Adapter ${collection}; session ${snapshot.sessionId}; runtime plan ${snapshot.planId}; collected ${snapshot.collectedAt}`
      : "Runtime Adapter page observation unavailable";
    const extended = fingerprintObservation({ probe, values: belongsToProfile && snapshot.world === "isolated-reader" ? snapshot.values : {},
      unavailable: belongsToProfile && snapshot.world === "isolated-reader" ? snapshot.unavailable : {}, source, calibration });
    if (extended) {
      if (!snapshot || !belongsToProfile || snapshot.world !== "isolated-reader") return createBrowserObservation(probe, {
        status: "unverified", evidenceSource: source, message: !snapshot ? unavailableReason : !belongsToProfile
          ? "Browser snapshot belongs to a different Profile." : "Native fingerprint probes require the owned isolated reader; main-world values are not substituted." });
      return extended;
    }
    if (!snapshot || !belongsToProfile || snapshot.world !== "isolated-reader" || !key || snapshot.values[key] === undefined) {
      return createBrowserObservation(probe, {
        status: "unverified", evidenceSource: source,
        message: !snapshot ? unavailableReason : !belongsToProfile ? "Browser snapshot belongs to a different Profile."
          : snapshot.world !== "isolated-reader" ? "Native fingerprint probes require the owned isolated reader; main-world values are not substituted."
          : !key ? "This requirement needs a context, capability, or endpoint probe outside the current page snapshot."
          : snapshot.unavailable[key] ?? "Browser did not return this observable."
      });
    }
    if (probe.requirementId === "identity.browserMajor") {
      const actualValue = chromiumUserAgentMajor(snapshot.values[key]);
      return createBrowserObservation(probe, { actualValue, evidenceSource: source,
        ...(actualValue === undefined ? { status: "unverified" as const } : {}),
        message: actualValue === undefined
          ? "Observed user agent has no single valid Chrome/Chromium version token; version coherence is unverified."
          : `Observed Chromium user-agent major ${actualValue === probe.expectedValue ? "matches" : "differs from"} the configured major. This does not identify the underlying engine build.` });
    }
    const actualValue = key === "clientHints" ? normalizeClientHints(snapshot.values[key]) : snapshot.values[key];
    return createBrowserObservation(probe, { actualValue, evidenceSource: source });
  });
  return [...observations, ...automationObservations(plan, snapshot, unavailableReason)];
}

function automationObservations(
  plan: ExecutionPlan,
  snapshot: BrowserEvidenceSnapshot | undefined,
  unavailableReason: string
): readonly BrowserObservation[] {
  const belongsToProfile = snapshot?.profileId === plan.profileId;
  const pageSource = snapshot?.world === "isolated-reader" ? "native isolated-reader page snapshot" : "page snapshot";
  const commandSource = snapshot?.world === "isolated-reader" ? "native Browser.getBrowserCommandLine flag projection" : "browser-command flag snapshot";
  const observe = (observable: string, field: string, valid: (value: unknown) => boolean, collection: string): BrowserObservation => {
    const value = belongsToProfile ? snapshot.values[field] : undefined;
    const available = value !== undefined && valid(value);
    return {
      bridgeGroup: "Capability Bridge", category: "automation", observable,
      evidenceSource: belongsToProfile
        ? `Runtime Adapter ${collection}; session ${snapshot.sessionId}; runtime plan ${snapshot.planId}; collected ${snapshot.collectedAt}`
        : "Runtime Adapter automation observation unavailable",
      actualValue: available ? (Array.isArray(value) ? [...value] : value) : undefined,
      status: available ? "partial" : "unverified",
      comparison: available ? "diagnostic-only" : "missing",
      message: available ? "Read-only automation observation; no configured fingerprint expectation or automation-resistance result is assigned."
        : !snapshot ? unavailableReason : !belongsToProfile ? "Browser snapshot belongs to a different Profile."
        : snapshot.unavailable[field] ?? "Browser did not return a valid automation observable."
    };
  };
  return [
    observe("navigator.webdriver", "webdriver", value => typeof value === "boolean", pageSource),
    observe("automation command-line flags", "automationCommandLine",
      value => Array.isArray(value) && Array.from(value).every(name => typeof name === "string"), commandSource)
  ];
}

function normalizeClientHints(value: unknown): unknown {
  if (!value || typeof value !== "object" || Array.isArray(value)) return value;
  const hints = value as Record<string, unknown>;
  return {
    brands: Array.isArray(hints.brands) ? hints.brands.map((brand) => ({ brand: brand?.brand, version: brand?.version })) : hints.brands,
    platform: hints.platform,
    platformVersion: hints.platformVersion,
    architecture: hints.architecture,
    bitness: hints.bitness,
    mobile: hints.mobile
  };
}
