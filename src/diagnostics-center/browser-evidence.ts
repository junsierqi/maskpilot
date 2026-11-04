import type { ExecutionPlan } from "../browser-bridge/index.js";
import { buildBrowserObservationProbes, createBrowserObservation, type BrowserObservation } from "./index.js";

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

export function observationsFromBrowserSnapshot(
  plan: ExecutionPlan,
  snapshot?: BrowserEvidenceSnapshot,
  unavailableReason = "No running product browser session is available."
): readonly BrowserObservation[] {
  const belongsToProfile = snapshot?.profileId === plan.profileId;
  return buildBrowserObservationProbes(plan).map((probe) => {
    const key = snapshotFields[probe.requirementId];
    const collection = snapshot?.world === "isolated-reader" ? "native isolated-reader page snapshot" : "page snapshot";
    const source = belongsToProfile
      ? `Runtime Adapter ${collection}; session ${snapshot.sessionId}; runtime plan ${snapshot.planId}; collected ${snapshot.collectedAt}`
      : "Runtime Adapter page observation unavailable";
    if (!snapshot || !belongsToProfile || !key || snapshot.values[key] === undefined) {
      return createBrowserObservation(probe, {
        status: "unverified", evidenceSource: source,
        message: !snapshot ? unavailableReason : !belongsToProfile ? "Browser snapshot belongs to a different Profile."
          : !key ? "This requirement needs a context, capability, or endpoint probe outside the current page snapshot."
          : snapshot.unavailable[key] ?? "Browser did not return this observable."
      });
    }
    const actualValue = key === "clientHints" ? normalizeClientHints(snapshot.values[key]) : snapshot.values[key];
    return createBrowserObservation(probe, { actualValue, evidenceSource: source });
  });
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
