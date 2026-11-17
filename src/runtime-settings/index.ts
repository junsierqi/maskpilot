import { RuntimeSettingsValidationError } from "./errors.js";
import { parseStartupUrl } from "./startup.js";
import { assertRuntimeLaunchArgumentsSafe, runtimeLaunchArgumentSafetyIssue } from "./launch-safety.js";
export { assertRuntimeLaunchArgumentsSafe } from "./launch-safety.js";
export { RuntimeSettingsValidationError, RuntimeSettingsRecordError } from "./errors.js";
export { parseStartupUrl, MAX_STARTUP_URL_LENGTH, RUNTIME_SETTINGS_REDACTION_PATHS } from "./startup.js";
export * from "./model.js";
export { restoreRuntimeSettings, serializeRuntimeSettings, inspectRuntimeSettings, mergeStoredRuntimeSettings, assertRuntimeSettingsReplacement, restoreRuntimeSettingsReference } from "./records.js";
import { mergeStoredRuntimeSettings, restoreRuntimeSettings, restoreRuntimeSettingsReference } from "./records.js";
import { RUNTIME_SETTINGS_SCHEMA_VERSION, type RuntimeSettings, type RuntimeSettingsId, type RuntimeSettingsProfileId, type BrowserTarget, type RuntimeMode, type CertificateErrorPolicy, type RuntimePathPolicy, type RuntimeLaunchArgsPolicy, type RuntimeExtensionPolicy, type RuntimeCarrierCategory, type RuntimeSettingsUpdate, type RuntimeSettingsReference, type RuntimeArgDecisionRecord, type RuntimeSettingsBridgeInput } from "./model.js";
import { parseRuntimeSettingsUpdate, assertRuntimeSettingsData, MUTABLE_SETTINGS_KEYS } from "./validation.js";
export { parseRuntimeSettingsUpdate, RUNTIME_SETTINGS_LIMITS } from "./validation.js";
export function createRuntimeSettings(input: {
  readonly id: RuntimeSettingsId;
  readonly profileId?: RuntimeSettingsProfileId;
  readonly target?: BrowserTarget;
  readonly browserMajorVersion?: number;
  readonly mode?: RuntimeMode;
  readonly paths: RuntimePathPolicy;
  readonly launchArgs?: Partial<RuntimeLaunchArgsPolicy>;
  readonly extensionPolicy?: Partial<RuntimeExtensionPolicy>;
  readonly browserUiLocale?: string;
  readonly certificateErrorPolicy?: CertificateErrorPolicy;
  readonly startupUrl?: unknown;
  readonly allowedCarriers?: readonly RuntimeCarrierCategory[];
  readonly now?: Date;
}): RuntimeSettings {
  const now = input.now ?? new Date();
  const supplied = parseRuntimeSettingsUpdate(Object.fromEntries(MUTABLE_SETTINGS_KEYS.filter(key => Object.hasOwn(input, key)).map(key => [key, input[key]])));
  const settings: RuntimeSettings = {
    id: input.id,
    schemaVersion: RUNTIME_SETTINGS_SCHEMA_VERSION,
    profileId: input.profileId,
    target: supplied.target ?? "chromium",
    browserMajorVersion: supplied.browserMajorVersion,
    mode: supplied.mode ?? "headful",
    paths: { ...input.paths, ...supplied.paths },
    launchArgs: {
      allowlist: supplied.launchArgs?.allowlist ?? defaultLaunchArgAllowlist(),
      denylist: supplied.launchArgs?.denylist ?? defaultLaunchArgDenylist(),
      extraArgs: supplied.launchArgs?.extraArgs ?? []
    },
    extensionPolicy: {
      mode: supplied.extensionPolicy?.mode ?? "disabled",
      allowedExtensionIds: supplied.extensionPolicy?.allowedExtensionIds ?? [],
      allowedExtensionPaths: supplied.extensionPolicy?.allowedExtensionPaths ?? []
    },
    browserUiLocale: supplied.browserUiLocale,
    certificateErrorPolicy: supplied.certificateErrorPolicy ?? "default",
    startupUrl: parseStartupUrl(supplied.startupUrl),
    allowedCarriers: supplied.allowedCarriers ?? ["patch", "hook", "inject", "cdp", "args", "proxy", "config-only", "diagnostic-only"],
    createdAt: now,
    updatedAt: now
  };

  assertValidRuntimeSettings(settings);
  return restoreRuntimeSettings(settings);
}

export function mergeRuntimeSettings(current: RuntimeSettings, update: RuntimeSettingsUpdate, updatedAt: Date): RuntimeSettings {
  return mergeStoredRuntimeSettings(current, update, updatedAt, current.id);
}

export function bindRuntimeSettingsToProfile(input: {
  readonly profileId: RuntimeSettingsProfileId;
  readonly runtimeSettingsId: RuntimeSettingsId;
}): RuntimeSettingsReference { return restoreRuntimeSettingsReference(input); }

export function assertRuntimeSettingsProfile(settings: RuntimeSettings, profileId: RuntimeSettingsProfileId): void {
  if (settings.profileId && settings.profileId !== profileId) throw new RuntimeSettingsValidationError("Runtime Settings belongs to a different Profile.", ["profileId must match the owning Profile"]);
}

export function filterRuntimeArgs(settings: RuntimeSettings): readonly RuntimeArgDecisionRecord[] {
  return settings.launchArgs.extraArgs.map((arg) => {
    const safetyIssue = runtimeLaunchArgumentSafetyIssue(arg);
    if (safetyIssue) return { arg, decision: "blocked", reason: safetyIssue };
    if (matchesArgPolicy(arg, settings.launchArgs.denylist)) {
      return {
        arg,
        decision: "blocked",
        reason: "Argument matches Runtime Settings denylist."
      };
    }

    if (!matchesArgPolicy(arg, settings.launchArgs.allowlist)) {
      return {
        arg,
        decision: "blocked",
        reason: "Argument is not covered by Runtime Settings allowlist."
      };
    }

    return {
      arg,
      decision: "allowed",
      reason: "Argument matches Runtime Settings allowlist."
    };
  });
}

export function toRuntimeSettingsBridgeInput(settings: RuntimeSettings): RuntimeSettingsBridgeInput {
  assertRuntimeLaunchArgumentsSafe(settings.launchArgs.extraArgs);
  return {
    id: settings.id,
    target: settings.target,
    headless: settings.mode === "headless",
    browserMajorVersion: settings.browserMajorVersion,
    allowedCarriers: settings.allowedCarriers,
    browserUiLocale: settings.browserUiLocale,
    certificateErrorPolicy: settings.certificateErrorPolicy,
    startupUrl: settings.startupUrl,
    filteredArgs: filterRuntimeArgs(settings)
      .filter((decision) => decision.decision === "allowed")
      .map((decision) => decision.arg)
  };
}

export function defaultLaunchArgAllowlist(): readonly string[] {
  return [
    "--disable-features=*",
    "--enable-features=*",
    "--force-webrtc-ip-handling-policy=*",
    "--lang=*",
    "--window-size=*",
    "--user-data-dir=*",
    "--remote-debugging-port=*"
  ];
}

export function defaultLaunchArgDenylist(): readonly string[] {
  return [
    "--disable-web-security",
    "--no-sandbox",
    "--ignore-certificate-errors-spki-list=*",
    "--load-extension=*",
    "--proxy-server=*"
  ];
}

export function assertValidRuntimeSettings(settings: RuntimeSettings): void { assertRuntimeSettingsData(settings); }

function matchesArgPolicy(arg: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => {
    if (pattern.endsWith("*")) {
      return arg.startsWith(pattern.slice(0, -1));
    }

    return arg === pattern;
  });
}
