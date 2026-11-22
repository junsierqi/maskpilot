import { type ProfileBrowserActionResult, type ProfileApplicationService, type Profile } from "../../profile-core/index.js";
import { type BrowserStorageService, type BrowserStorageActionResult, type CookieSnapshot, type BrowserStorageReference } from "../../browser-storage/index.js";
import { type ProxyManagementService, type ProxyProfileBinding } from "../../proxy-core/index.js";
import type { FingerprintManagementProjection } from "./resources.js";
import type { Fingerprint } from "../../fingerprint-core/index.js";
import { type RuntimeSettings, type RuntimeSettingsInspection } from "../../runtime-settings/index.js";
import { type DiagnosticsRunner, type DiagnosticApiProjection, type DiagnosticSummary } from "../../diagnostics-center/index.js";
import { type RuntimeExecutionBridge } from "../../runtime-adapter/index.js";

export interface MaskPilotApplication {
  readonly ready?: () => Promise<void>;
  readonly exportProfile: (profileId: string, input: unknown) => Promise<import("../../profile-core/index.js").ProfileTransferExport>;
  readonly previewProfileImport: (input: unknown) => Promise<import("../../profile-core/index.js").ProfileTransferSummary>;
  readonly importProfile: (input: unknown) => Promise<{ readonly profile: Profile; readonly summary: import("../../profile-core/index.js").ProfileTransferSummary }>;
  readonly shutdown: () => Promise<{ readonly terminalProfileIds: readonly string[] }>;
  readonly controlBrowserForProfile: (profileId: string, input: unknown, requestId?: string) => Promise<ProfileBrowserActionResult>;
  readonly browserControlAuditEvents: (profileId?: string) => Promise<readonly Record<string, unknown>[]>;
  readonly profiles: ProfileApplicationService;
  readonly browserStorage: BrowserStorageService;
  readonly proxies: ProxyManagementService;
  readonly fingerprints: {
    readonly delete: (fingerprintId: string) => Promise<{ readonly id: string; readonly status: string }>;
    readonly list: () => Promise<readonly FingerprintManagementProjection[]>;
    readonly create: (input: unknown) => Promise<FingerprintManagementProjection>;
    readonly update: (fingerprintId: string, input: unknown) => Promise<FingerprintManagementProjection>;
  };
  readonly runtimeSettings: {
    readonly listForManagement: () => Promise<readonly RuntimeSettingsInspection[]>;
    readonly list: () => Promise<readonly RuntimeSettings[]>;
    readonly read: (runtimeSettingsId: string) => Promise<RuntimeSettings | undefined>;
    readonly update: (runtimeSettingsId: string, input: unknown) => Promise<RuntimeSettings>;
  };
  readonly diagnostics: DiagnosticsRunner;
  readonly runtime: RuntimeExecutionBridge;
  readonly listProfiles: () => Promise<readonly Profile[]>;
  readonly seedProfileResources: (input: SeedProfileResourcesInput) => Promise<SeedProfileResourcesResult>;
  readonly updateProfile: (profileId: string, input: { readonly name?: string; readonly references?: Partial<Profile["references"]>; readonly initialCookies?: unknown; readonly quickProxy?: unknown; readonly proxyMode?: "direct"; readonly annotations?: unknown; readonly startupUrl?: unknown }) => Promise<Profile>;
  readonly bindProxyForProfile: (profileId: string, proxyId: string) => Promise<ProxyProfileBinding>;
  readonly deleteProxy: (proxyId: string) => Promise<{ readonly id: string; readonly status: string }>;
  readonly runDiagnosticsForProfile: (profileId: string) => Promise<DiagnosticApiProjection>;
  readonly diagnosticSummaries: (profileIds: readonly string[]) => Promise<ReadonlyMap<string, DiagnosticSummary>>;
  readonly diagnosticsForProfile: (profileId: string) => Promise<readonly DiagnosticApiProjection[]>;
  readonly importCookiesForStorage: (browserStorageId: string, cookies: unknown) => Promise<BrowserStorageActionResult>;
  readonly exportCookiesForStorage: (browserStorageId: string, transfer?: Parameters<BrowserStorageService["exportCookies"]>[0]["transfer"]) => ReturnType<BrowserStorageService["exportCookies"]>;
  readonly clearCookiesForStorage: (browserStorageId: string, areas: unknown) => Promise<BrowserStorageActionResult>;
  readonly operationalEvidence: {
    readonly auditEvents: (profileId?: string) => Promise<readonly Record<string, unknown>[]>;
    readonly launchLogs: (profileId?: string) => Promise<readonly Record<string, unknown>[]>;
  };
}

export interface SeedProfileResourcesInput {
  readonly annotations?: unknown;
  readonly startupUrl?: unknown;
  readonly profileId: string;
  readonly profileName: string;
  readonly fingerprintId: string;
  readonly browserStorageId: string;
  readonly proxyId: string;
  readonly runtimeSettingsId: string;
  readonly defaultProxyType?: "direct" | "http";
  readonly initialCookies?: unknown;
  readonly quickProxy?: unknown;
  readonly now?: Date;
}

export interface SeedProfileResourcesResult {
  readonly profile: Profile;
  readonly fingerprint: Fingerprint;
  readonly browserStorage: BrowserStorageReference;
  readonly runtimeSettings: RuntimeSettings;
}
