export const runtimeSettingsModule = "Runtime Settings";
export const RUNTIME_SETTINGS_SCHEMA_VERSION = 1 as const;

export type RuntimeSettingsId = string;
export type RuntimeSettingsProfileId = string;
export type BrowserTarget = "chromium";
export type RuntimeMode = "headful" | "headless";
export type ExtensionPolicyMode = "disabled" | "allowlist";
export type CertificateErrorPolicy = "default" | "ignore";
export type RuntimeCarrierCategory = "patch" | "hook" | "inject" | "cdp" | "args" | "proxy" | "config-only" | "diagnostic-only";
export type RuntimeArgDecision = "allowed" | "blocked";

export interface RuntimePathPolicy {
  readonly chromiumSourceRoot?: string;
  readonly chromiumBuildOutputRoot?: string;
  readonly productExecutablePath?: string;
  readonly executablePath?: string;
  readonly userDataRoot: string;
  readonly downloadRoot: string;
}

export interface RuntimeLaunchArgsPolicy {
  readonly allowlist: readonly string[];
  readonly denylist: readonly string[];
  readonly extraArgs: readonly string[];
}

export interface RuntimeExtensionPolicy {
  readonly mode: ExtensionPolicyMode;
  readonly allowedExtensionIds: readonly string[];
  readonly allowedExtensionPaths: readonly string[];
}

export interface RuntimeSettings {
  readonly id: RuntimeSettingsId;
  readonly schemaVersion: typeof RUNTIME_SETTINGS_SCHEMA_VERSION;
  readonly profileId?: RuntimeSettingsProfileId;
  readonly target: BrowserTarget;
  readonly browserMajorVersion?: number;
  readonly mode: RuntimeMode;
  readonly paths: RuntimePathPolicy;
  readonly launchArgs: RuntimeLaunchArgsPolicy;
  readonly extensionPolicy: RuntimeExtensionPolicy;
  readonly browserUiLocale?: string;
  readonly certificateErrorPolicy: CertificateErrorPolicy;
  readonly allowedCarriers: readonly RuntimeCarrierCategory[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface RuntimeSettingsReference {
  readonly profileId: RuntimeSettingsProfileId;
  readonly runtimeSettingsId: RuntimeSettingsId;
}

export interface RuntimeArgDecisionRecord {
  readonly arg: string;
  readonly decision: RuntimeArgDecision;
  readonly reason: string;
}

export interface RuntimeSettingsBridgeInput {
  readonly id: RuntimeSettingsId;
  readonly target: BrowserTarget;
  readonly headless: boolean;
  readonly browserMajorVersion?: number;
  readonly allowedCarriers: readonly RuntimeCarrierCategory[];
  readonly browserUiLocale?: string;
  readonly certificateErrorPolicy: CertificateErrorPolicy;
  readonly filteredArgs: readonly string[];
}

export interface RuntimeSettingsRepository {
  readonly save: (settings: RuntimeSettings) => Promise<void>;
  readonly read: (id: RuntimeSettingsId) => Promise<RuntimeSettings | undefined>;
  readonly list: () => Promise<readonly RuntimeSettings[]>;
  readonly delete: (id: RuntimeSettingsId) => Promise<void>;
  readonly bindProfile: (reference: RuntimeSettingsReference) => Promise<void>;
  readonly readProfileReference: (profileId: RuntimeSettingsProfileId) => Promise<RuntimeSettingsReference | undefined>;
}

export class RuntimeSettingsValidationError extends Error {
  constructor(
    message: string,
    readonly issues: readonly string[]
  ) {
    super(message);
    this.name = "RuntimeSettingsValidationError";
  }
}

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
  readonly allowedCarriers?: readonly RuntimeCarrierCategory[];
  readonly now?: Date;
}): RuntimeSettings {
  const now = input.now ?? new Date();
  const settings: RuntimeSettings = {
    id: input.id,
    schemaVersion: RUNTIME_SETTINGS_SCHEMA_VERSION,
    profileId: input.profileId,
    target: input.target ?? "chromium",
    browserMajorVersion: input.browserMajorVersion,
    mode: input.mode ?? "headful",
    paths: input.paths,
    launchArgs: {
      allowlist: input.launchArgs?.allowlist ?? defaultLaunchArgAllowlist(),
      denylist: input.launchArgs?.denylist ?? defaultLaunchArgDenylist(),
      extraArgs: input.launchArgs?.extraArgs ?? []
    },
    extensionPolicy: {
      mode: input.extensionPolicy?.mode ?? "disabled",
      allowedExtensionIds: input.extensionPolicy?.allowedExtensionIds ?? [],
      allowedExtensionPaths: input.extensionPolicy?.allowedExtensionPaths ?? []
    },
    browserUiLocale: input.browserUiLocale,
    certificateErrorPolicy: input.certificateErrorPolicy ?? "default",
    allowedCarriers: input.allowedCarriers ?? ["patch", "hook", "inject", "cdp", "args", "proxy", "config-only", "diagnostic-only"],
    createdAt: now,
    updatedAt: now
  };

  assertValidRuntimeSettings(settings);
  return settings;
}

export function bindRuntimeSettingsToProfile(input: {
  readonly profileId: RuntimeSettingsProfileId;
  readonly runtimeSettingsId: RuntimeSettingsId;
}): RuntimeSettingsReference {
  return {
    profileId: input.profileId,
    runtimeSettingsId: input.runtimeSettingsId
  };
}

export function filterRuntimeArgs(settings: RuntimeSettings): readonly RuntimeArgDecisionRecord[] {
  return settings.launchArgs.extraArgs.map((arg) => {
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
  return {
    id: settings.id,
    target: settings.target,
    headless: settings.mode === "headless",
    browserMajorVersion: settings.browserMajorVersion,
    allowedCarriers: settings.allowedCarriers,
    browserUiLocale: settings.browserUiLocale,
    certificateErrorPolicy: settings.certificateErrorPolicy,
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

function assertValidRuntimeSettings(settings: RuntimeSettings): void {
  const issues = [
    settings.id.trim() ? undefined : "id is required",
    settings.paths.userDataRoot.trim() ? undefined : "paths.userDataRoot is required",
    settings.paths.downloadRoot.trim() ? undefined : "paths.downloadRoot is required",
    optionalNonEmptyText("paths.chromiumSourceRoot", settings.paths.chromiumSourceRoot),
    optionalNonEmptyText("paths.chromiumBuildOutputRoot", settings.paths.chromiumBuildOutputRoot),
    optionalNonEmptyText("paths.productExecutablePath", settings.paths.productExecutablePath),
    optionalNonEmptyText("paths.executablePath", settings.paths.executablePath),
    settings.browserMajorVersion === undefined || Number.isInteger(settings.browserMajorVersion)
      ? undefined
      : "browserMajorVersion must be an integer",
    settings.browserMajorVersion === undefined || settings.browserMajorVersion > 0
      ? undefined
      : "browserMajorVersion must be positive"
  ].filter((issue): issue is string => issue !== undefined);

  if (issues.length > 0) {
    throw new RuntimeSettingsValidationError("Runtime Settings are invalid.", issues);
  }
}

function matchesArgPolicy(arg: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => {
    if (pattern.endsWith("*")) {
      return arg.startsWith(pattern.slice(0, -1));
    }

    return arg === pattern;
  });
}

function optionalNonEmptyText(path: string, value: string | undefined): string | undefined {
  return value === undefined || value.trim() ? undefined : `${path} must not be empty when provided`;
}
