export const runtimeSettingsModule = "Runtime Settings";
export const RUNTIME_SETTINGS_SCHEMA_VERSION = 1 as const;

export type RuntimeSettingsId = string;
export type RuntimeSettingsProfileId = string;
export const RUNTIME_SETTING_ENUMS = {
  target: ["chromium"], mode: ["headful", "headless"], certificateErrorPolicy: ["default", "ignore"],
  carrier: ["patch", "hook", "inject", "cdp", "args", "proxy", "config-only", "diagnostic-only"], extensionMode: ["disabled", "allowlist"]
} as const;
export type BrowserTarget = typeof RUNTIME_SETTING_ENUMS.target[number];
export type RuntimeMode = typeof RUNTIME_SETTING_ENUMS.mode[number];
export type ExtensionPolicyMode = typeof RUNTIME_SETTING_ENUMS.extensionMode[number];
export type CertificateErrorPolicy = typeof RUNTIME_SETTING_ENUMS.certificateErrorPolicy[number];
export type RuntimeCarrierCategory = typeof RUNTIME_SETTING_ENUMS.carrier[number];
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
  readonly startupUrl?: string;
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
  readonly startupUrl?: string;
  readonly filteredArgs: readonly string[];
}

export interface RuntimeSettingsUpdate {
  readonly target?: BrowserTarget;
  readonly browserMajorVersion?: number;
  readonly mode?: RuntimeMode;
  readonly paths?: Partial<RuntimePathPolicy>;
  readonly launchArgs?: Partial<RuntimeLaunchArgsPolicy>;
  readonly extensionPolicy?: Partial<RuntimeExtensionPolicy>;
  readonly browserUiLocale?: string;
  readonly certificateErrorPolicy?: CertificateErrorPolicy;
  readonly allowedCarriers?: readonly RuntimeCarrierCategory[];
  readonly startupUrl?: unknown;
}

export interface RuntimeSettingsRepository {
  readonly inspectList?: () => Promise<readonly RuntimeSettingsInspection[]>;
  readonly update?: (id: RuntimeSettingsId, patch: RuntimeSettingsUpdate, updatedAt: Date) => Promise<RuntimeSettings>;
  readonly save: (settings: RuntimeSettings) => Promise<void>;
  readonly read: (id: RuntimeSettingsId) => Promise<RuntimeSettings | undefined>;
  readonly list: () => Promise<readonly RuntimeSettings[]>;
  readonly delete: (id: RuntimeSettingsId) => Promise<void>;
  readonly bindProfile: (reference: RuntimeSettingsReference) => Promise<void>;
  readonly readProfileReference: (profileId: RuntimeSettingsProfileId) => Promise<RuntimeSettingsReference | undefined>;
}

export interface RuntimeSettingsIssue {
  readonly field: string;
  readonly code: "invalid-type" | "invalid-value" | "unknown-field" | "immutable-record";
  readonly message: string;
}

export type RuntimeSettingsInspection =
  | { readonly id: string; readonly status: "valid"; readonly settings: RuntimeSettings }
  | { readonly id: string; readonly profileId?: string; readonly status: "invalid"; readonly issues: readonly RuntimeSettingsIssue[]; readonly canRepair: boolean; readonly editable: Readonly<Record<string, unknown>> };
