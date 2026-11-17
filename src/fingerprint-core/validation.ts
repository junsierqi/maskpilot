import { defaultSchema } from "./defaults.js";
import { mergeLocation, validateLocation } from "./location.js";
import { validateMediaMetadata } from "./media-metadata.js";
import { validateGraphicsConstraints } from "./graphics-constraints.js";
import { mergeMobile, validateMobile } from "./mobile.js";
import { validateKnownIdentityCoherence } from "./identity-coherence.js";
import { type BrowserVersionProfile, type Fingerprint, type FingerprintSchema, FingerprintValidationError, type FingerprintValidationIssue, type MediaProfile, type PartialFingerprintSchema } from "./model.js";

export function assertValidFingerprint(fingerprint: Fingerprint): void {
  const issues = validateFingerprint(fingerprint);

  if (issues.length > 0) {
    throw new FingerprintValidationError("Fingerprint is invalid.", issues);
  }
}

export function validateFingerprint(fingerprint: Fingerprint): readonly FingerprintValidationIssue[] {
  const issues: FingerprintValidationIssue[] = [];

  requireText(issues, "id", fingerprint.id);
  requireText(issues, "name", fingerprint.name);
  if (fingerprint.schemaVersion !== 1) issues.push({ path: "schemaVersion", message: "must be supported schema version 1" });
  if (fingerprint.templateId !== undefined && typeof fingerprint.templateId !== "string") issues.push({ path: "templateId", message: "must be a string when provided" });
  requireOneOf(issues, "status", fingerprint.status, ["draft", "ready", "archived"]);
  if (!validateSchemaShape(issues, fingerprint.schema, false)) return issues;
  requireOneOf(issues, "schema.privacy.doNotTrack", fingerprint.schema.privacy.doNotTrack, ["native", "enabled", "disabled"]);
  validateMediaMetadata(issues, fingerprint.schema);
  validateGraphicsConstraints(issues, fingerprint.schema.graphicsConstraints);
  validateMobile(issues, fingerprint.schema);
  validateKnownIdentityCoherence(issues, fingerprint.schema);
  requireOneOf(issues, "schema.browser.browserFamily", fingerprint.schema.browser.browserFamily, ["chromium"]);
  requirePositiveInteger(issues, "schema.browser.majorVersion", fingerprint.schema.browser.majorVersion);
  requireText(issues, "schema.browser.userAgent", fingerprint.schema.browser.userAgent);
  requireText(issues, "schema.browser.clientHintsPlatform", fingerprint.schema.browser.clientHintsPlatform);
  validateClientHints(issues, fingerprint.schema.browser);
  requireText(issues, "schema.locale.locale", fingerprint.schema.locale.locale);
  requireStringList(issues, "schema.locale.languages", fingerprint.schema.locale.languages);
  validateLocaleLanguages(issues, fingerprint.schema.locale.locale, fingerprint.schema.locale.languages);
  requireText(issues, "schema.locale.timezone", fingerprint.schema.locale.timezone);
  if (typeof fingerprint.schema.locale.timezone === "string" && fingerprint.schema.locale.timezone.trim()) {
    try { resolveTimezone(fingerprint.schema.locale.timezone); }
    catch (error) {
      if (!(error instanceof FingerprintValidationError)) throw error;
      issues.push(...error.issues);
    }
  }
  requirePositiveInteger(issues, "schema.display.width", fingerprint.schema.display.width);
  validateLocation(issues, fingerprint.schema.location);
  requirePositiveInteger(issues, "schema.display.height", fingerprint.schema.display.height);
  requirePositiveNumber(issues, "schema.display.deviceScaleFactor", fingerprint.schema.display.deviceScaleFactor);
  requirePositiveInteger(issues, "schema.hardware.concurrency", fingerprint.schema.hardware.concurrency);
  requirePositiveNumber(issues, "schema.hardware.deviceMemory", fingerprint.schema.hardware.deviceMemory);
  requireText(issues, "schema.hardware.platform", fingerprint.schema.hardware.platform);
  requireText(issues, "schema.graphics.webglVendor", fingerprint.schema.graphics.webglVendor);
  requireText(issues, "schema.graphics.webglRenderer", fingerprint.schema.graphics.webglRenderer);
  if (fingerprint.schema.graphics.canvasNoiseSeed !== undefined && typeof fingerprint.schema.graphics.canvasNoiseSeed !== "string") {
    issues.push({ path: "schema.graphics.canvasNoiseSeed", message: "must be a string when provided" });
  }
  requireOneOf(issues, "schema.graphics.canvasNoise", fingerprint.schema.graphics.canvasNoise, ["off", "stable"]);
  requireOneOf(issues, "schema.graphics.audioNoise", fingerprint.schema.graphics.audioNoise, ["off", "stable"]);
  requireOneOf(issues, "schema.graphics.webgpu", fingerprint.schema.graphics.webgpu, ["disabled", "report-only"]);
  requireStringList(issues, "schema.fontText.expectedFamilies", fingerprint.schema.fontText.expectedFamilies);
  requireOneOf(issues, "schema.fontText.clientRects", fingerprint.schema.fontText.clientRects, ["native", "stable-noise", "diagnostic-only"]);
  requireOneOf(issues, "schema.media.plugins", fingerprint.schema.media.plugins, ["real", "hidden"]);
  requireOneOf(issues, "schema.media.pdfViewer", fingerprint.schema.media.pdfViewer, ["real", "hidden"]);
  for (const { enabled } of mediaBooleanPolicyMappings) {
    if (fingerprint.schema.media[enabled] !== undefined && typeof fingerprint.schema.media[enabled] !== "boolean") {
      issues.push({ path: `schema.media.${enabled}`, message: "must be a boolean" });
    }
  }
  requireOneOf(issues, "schema.media.mediaDevices", fingerprint.schema.media.mediaDevices, ["real", "empty", "metadata"]);
  requireOneOf(issues, "schema.media.speechVoices", fingerprint.schema.media.speechVoices, ["real", "empty", "custom"]);
  requireOneOf(issues, "schema.media.highSignalApis", fingerprint.schema.media.highSignalApis, ["real", "hidden", "diagnostic-only"]);
  requireOneOf(issues, "schema.network.webRtc", fingerprint.schema.network.webRtc, ["default", "block", "relay-only"]);
  requireOneOf(issues, "schema.network.portGuard", fingerprint.schema.network.portGuard, ["off", "block-localhost"]);
  const ports = fingerprint.schema.network.portAllowlist;
  if (!Array.isArray(ports)) {
    issues.push({ path: "schema.network.portAllowlist", message: "must be an array of ports" });
  } else {
    for (const port of ports) {
      if (!Number.isInteger(port) || port <= 0 || port > 65535) {
        issues.push({ path: "schema.network.portAllowlist", message: "ports must be integers from 1 through 65535" });
        break;
      }
    }
  }
  const permissions = fingerprint.schema.capabilities.permissions;
  if (!Array.isArray(permissions)) {
    issues.push({ path: "schema.capabilities.permissions", message: "must be an array of permission records" });
  } else {
    for (const permission of permissions) {
      if (!isSchemaRecord(permission)) {
        issues.push({ path: "schema.capabilities.permissions", message: "must contain permission records" });
        continue;
      }
      requireText(issues, "schema.capabilities.permissions.name", permission.name);
      requireOneOf(issues, "schema.capabilities.permissions.state", permission.state, ["default", "granted", "denied", "prompt"]);
      if (permission.origin !== undefined && (typeof permission.origin !== "string" || !permission.origin.trim())) {
        issues.push({ path: "schema.capabilities.permissions.origin", message: "origin must be non-empty when provided" });
      }
    }
  }

  return issues;
}

export function resolveTimezone(timezone: string): string {
  try {
    if (typeof timezone !== "string" || !timezone.trim()) throw new Error("Timezone is required.");
    const canonical = new Intl.DateTimeFormat("en", { timeZone: timezone }).resolvedOptions().timeZone;
    // Newer Intl versions also accept numeric offsets; the product contract is named IANA zones.
    if (/^[+-]/u.test(canonical)) throw new Error("A named timezone is required.");
    return canonical;
  }
  catch {
    throw new FingerprintValidationError("Fingerprint timezone is invalid.", [
      { path: "schema.locale.timezone", message: "must be a supported IANA timezone identifier" }
    ]);
  }
}

export function validateClientHints(issues: FingerprintValidationIssue[], browser: BrowserVersionProfile): void {
  if (browser.clientHintsPlatformVersion !== undefined && (typeof browser.clientHintsPlatformVersion !== "string" || !/^(?:\d+(?:\.\d+){0,2})?$/u.test(browser.clientHintsPlatformVersion))) {
    issues.push({ path: "schema.browser.clientHintsPlatformVersion", message: "must be an empty string or a numeric platform version" });
  }
  if (browser.clientHintsArchitecture !== undefined) requireOneOf(issues, "schema.browser.clientHintsArchitecture", browser.clientHintsArchitecture, ["", "x86", "arm"]);
  if (browser.clientHintsBitness !== undefined) requireOneOf(issues, "schema.browser.clientHintsBitness", browser.clientHintsBitness, ["", "32", "64"]);
  if (browser.clientHintsMobile !== undefined && typeof browser.clientHintsMobile !== "boolean") {
    issues.push({ path: "schema.browser.clientHintsMobile", message: "must be a boolean" });
  }
  if (browser.clientHintsBrands !== undefined && (!Array.isArray(browser.clientHintsBrands) || browser.clientHintsBrands.some((item) => !item || typeof item.brand !== "string" || !item.brand.trim() || typeof item.version !== "string" || !item.version.trim()))) {
    issues.push({ path: "schema.browser.clientHintsBrands", message: "must be an array of nonempty brand and version strings" });
  }
}

export function mergeFingerprintSchema(
  base: FingerprintSchema,
  override: PartialFingerprintSchema | undefined
): FingerprintSchema {
  if (override === undefined) {
    return base;
  }

  const issues: FingerprintValidationIssue[] = [];
  if (!validateSchemaShape(issues, override, true)) {
    throw new FingerprintValidationError("Fingerprint is invalid.", issues);
  }

  return {
    mobile: mergeMobile(base?.mobile, override.mobile),
    graphicsConstraints: { ...base?.graphicsConstraints, ...override.graphicsConstraints },
    privacy: { ...base?.privacy, ...override.privacy },
    mediaMetadata: { ...base?.mediaMetadata, ...override.mediaMetadata },
    browser: { ...base?.browser, ...override.browser },
    locale: {
      ...base?.locale,
      ...override.locale,
      languages: override.locale?.languages === undefined ? base?.locale?.languages : override.locale.languages
    },
    display: { ...base?.display, ...override.display },
    location: mergeLocation(base?.location, override.location),
    hardware: { ...base?.hardware, ...override.hardware },
    graphics: { ...base?.graphics, ...override.graphics },
    fontText: {
      ...base?.fontText,
      ...override.fontText,
      expectedFamilies: override.fontText?.expectedFamilies === undefined ? base?.fontText?.expectedFamilies : override.fontText.expectedFamilies
    },
    media: { ...base?.media, ...normalizeMediaPolicies(override.media) },
    network: {
      ...base?.network,
      ...override.network,
      portAllowlist: override.network?.portAllowlist === undefined ? base?.network?.portAllowlist : override.network.portAllowlist
    },
    capabilities: {
      ...base?.capabilities,
      ...override.capabilities,
      permissions: override.capabilities?.permissions === undefined ? base?.capabilities?.permissions : override.capabilities.permissions
    }
  };
}

export function isSchemaRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function validateSchemaShape(issues: FingerprintValidationIssue[], schema: unknown, partial: boolean): boolean {
  if (!isSchemaRecord(schema)) {
    issues.push({ path: "schema", message: "must be an object" });
    return false;
  }
  let valid = true;
  if (Object.keys(schema).some(group => !Object.hasOwn(defaultSchema, group))) {
    issues.push({ path: "schema", message: "contains an unsupported schema group" });
    valid = false;
  }
  for (const group of Object.keys(defaultSchema)) {
    if (partial && schema[group] === undefined) continue;
    if (!isSchemaRecord(schema[group])) {
      issues.push({ path: `schema.${group}`, message: "must be an object" });
      valid = false;
    }
  }
  return valid;
}

export const mediaBooleanPolicyMappings = [
  { enabled: "pluginsEnabled", policy: "plugins", disabled: "hidden" },
  { enabled: "pdfViewerEnabled", policy: "pdfViewer", disabled: "hidden" },
  { enabled: "mediaDevicesEnabled", policy: "mediaDevices", disabled: "empty" }
] as const;

export function normalizeMediaPolicies(media: Partial<MediaProfile> | undefined, defaultWhenMissing = false): Partial<MediaProfile> | undefined {
  if (!media || typeof media !== "object" || Array.isArray(media)) return media;
  let normalized = media;
  for (const { enabled, policy, disabled } of mediaBooleanPolicyMappings) {
    if (Object.hasOwn(media, policy)) continue;
    const value = media[enabled];
    if (value === undefined && !defaultWhenMissing) continue;
    if (value !== undefined && typeof value !== "boolean") continue;
    normalized = { ...normalized, [policy]: value === false ? disabled : "real" };
  }
  return normalized;
}

function isNativeLanguageTag(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z]{1,8}(?:-[A-Za-z0-9]{1,8})*$/u.test(value);
}

function validateLocaleLanguages(issues: FingerprintValidationIssue[], primary: unknown, languages: unknown): void {
  // Native NavigatorLanguage splits/trims preferences and returns their first token.
  // Reject values it would rewrite, rather than silently changing explicit input.
  const validPrimary = isNativeLanguageTag(primary);
  if (typeof primary === "string" && primary.trim() && !validPrimary) {
    issues.push({ path: "schema.locale.locale", message: "must be a hyphen-separated ASCII language tag without surrounding whitespace" });
  }
  if (!Array.isArray(languages) || languages.length === 0 || languages.some(value => typeof value !== "string" || !value.trim())) return;
  if (!languages.every(isNativeLanguageTag)) {
    issues.push({ path: "schema.locale.languages", message: "must contain hyphen-separated ASCII language tags without surrounding whitespace" });
  } else if (validPrimary && primary !== languages[0]) {
    issues.push({ path: "schema.locale.locale", message: "must exactly match the first entry in languages; update both fields together" });
  }
}

export function requireText(issues: FingerprintValidationIssue[], path: string, value: unknown): void {
  if (typeof value !== "string" || !value.trim()) {
    issues.push({ path, message: "must be a non-empty string" });
  }
}

export function requireStringList(issues: FingerprintValidationIssue[], path: string, value: unknown): void {
  if (!Array.isArray(value) || value.length === 0 || value.some((item) => typeof item !== "string" || !item.trim())) {
    issues.push({ path, message: "must contain non-empty strings" });
  }
}

export function requirePositiveInteger(issues: FingerprintValidationIssue[], path: string, value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    issues.push({ path, message: "must be a positive safe integer" });
  }
}

export function requirePositiveNumber(issues: FingerprintValidationIssue[], path: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    issues.push({ path, message: "must be a positive number" });
  }
}

export function requireOneOf(
  issues: FingerprintValidationIssue[],
  path: string,
  value: unknown,
  allowedValues: readonly string[]
): void {
  if (typeof value !== "string" || !allowedValues.includes(value)) {
    issues.push({ path, message: `must be one of ${allowedValues.join(", ")}` });
  }
}
