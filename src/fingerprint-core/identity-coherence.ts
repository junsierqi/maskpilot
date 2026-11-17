import type { FingerprintSchema, FingerprintValidationIssue } from "./model.js";

type OperatingSystem = "windows" | "macos" | "linux" | "android";

function userAgentSystems(value: unknown): OperatingSystem[] {
  if (typeof value !== "string") return [];
  const systems: OperatingSystem[] = [];
  if (/\bWindows NT\b/iu.test(value)) systems.push("windows");
  if (/\bMacintosh\b|\bMac OS X\b/iu.test(value)) systems.push("macos");
  // Android user agents legitimately contain Linux as well.
  if (/\bAndroid\b/iu.test(value)) systems.push("android");
  else if (/\bLinux\b/iu.test(value)) systems.push("linux");
  return systems;
}

function clientHintsSystem(value: unknown): OperatingSystem | undefined {
  if (typeof value !== "string") return undefined;
  switch (value.toLowerCase()) {
    case "windows": return "windows";
    case "macos": return "macos";
    case "linux": return "linux";
    case "android": return "android";
    default: return undefined;
  }
}

function navigatorSystem(value: unknown): OperatingSystem | undefined {
  if (typeof value !== "string") return undefined;
  if (/^(?:Win32|Win64|Windows)$/iu.test(value)) return "windows";
  if (/^(?:MacIntel|MacPPC|Mac68K)$/iu.test(value)) return "macos";
  if (/^Linux(?:\s|$)/iu.test(value)) return "linux";
  return undefined;
}

/** Validate known declarations without deriving or rewriting independent custom values. */
export function validateKnownIdentityCoherence(issues: FingerprintValidationIssue[], schema: FingerprintSchema): void {
  const systems = userAgentSystems(schema.browser.userAgent);
  if (systems.length > 1) {
    issues.push({ path: "schema.browser.userAgent", message: "must not declare conflicting operating systems" });
  }
  const ua = systems.length === 1 ? systems[0] : undefined;
  const hints = clientHintsSystem(schema.browser.clientHintsPlatform);
  if (ua && hints && ua !== hints) {
    issues.push({ path: "schema.browser.clientHintsPlatform", message: "must agree with the known user agent operating system" });
  }
  const platform = navigatorSystem(schema.hardware.platform);
  const compatible = (system: OperatingSystem) => platform === (system === "android" ? "linux" : system);
  if (platform && (ua && !compatible(ua) || hints && !compatible(hints))) {
    issues.push({ path: "schema.hardware.platform", message: "must agree with the known user agent and Client Hints operating systems" });
  }
}
