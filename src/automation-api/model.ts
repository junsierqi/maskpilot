import { type ProfileBrowserAction, type Profile, type ProfileBrowserActionResult } from "../profile-core/index.js";

export const automationApiModule = "Automation API";

export const AUTOMATION_API_SCHEMA_VERSION = 1 as const;

export const AUTOMATION_API_NAMESPACE = "/v1" as const;

export type AutomationApiSurface = "management" | "browser-control" | "agent-tool" | "discovery";

export type AutomationApiOperationStatus = "available" | "planned";

export type AutomationApiRisk = "low" | "medium" | "high";

export type AutomationApiMethod = "GET" | "POST" | "PATCH" | "DELETE";

export type AutomationApiScope =
  | "discovery:read"
  | "management:read"
  | "management:write"
  | "profile:read"
  | "profile:write"
  | "fingerprint:read"
  | "fingerprint:write"
  | "launch:run"
  | "diagnostics:read"
  | "diagnostics:run"
  | "browser-control:run"
  | "agent:run";

export type AutomationModuleRoute =
  | "Profile Core"
  | "Fingerprint Core"
  | "Browser Storage"
  | "Proxy Core"
  | "Runtime Settings"
  | "Browser Bridge"
  | "Runtime Adapter"
  | "Diagnostics Center"
  | "Persistence Infrastructure"
  | "Desktop UI";

export type LocalManagementResourceId =
  | "profiles"
  | "fingerprints"
  | "fingerprintTemplates"
  | "browserStorage"
  | "proxies"
  | "runtimeSettings"
  | "diagnostics"
  | "launchLogs"
  | "auditEvents";

export type BrowserControlActionName = ProfileBrowserAction["action"];

export interface JsonObjectSchema {
  readonly type: "object";
  readonly required?: readonly string[];
  readonly additionalProperties: boolean;
  readonly properties: Readonly<Record<string, JsonSchema>>;
}

export type JsonSchema =
  | JsonObjectSchema
  | { readonly anyOf: readonly JsonSchema[]; readonly description?: string }
  | {
      readonly type: "string" | "number" | "integer" | "boolean" | "array" | "null";
      readonly enum?: readonly string[];
      readonly items?: JsonSchema;
      readonly description?: string;
      readonly minimum?: number;
      readonly maximum?: number;
      readonly maxLength?: number;
      readonly minLength?: number;
    };

export interface AutomationApiOperation {
  readonly id: string;
  readonly status: AutomationApiOperationStatus;
  readonly surface: AutomationApiSurface;
  readonly method: AutomationApiMethod;
  readonly path: string;
  readonly scopes: readonly AutomationApiScope[];
  readonly risk: AutomationApiRisk;
  readonly routeThrough: readonly AutomationModuleRoute[];
  readonly requestSchema: JsonObjectSchema;
  readonly responseSchema: JsonObjectSchema;
  readonly audit: AutomationAuditPolicy;
}

export interface AutomationAuditPolicy {
  readonly category:
    | "profile"
    | "fingerprint"
    | "launch"
    | "diagnostics"
    | "browser-control"
    | "agent"
    | "storage"
    | "proxy"
    | "settings"
    | "audit";
  readonly action: string;
  readonly required: true;
  readonly redactFields: readonly string[];
}

export interface AutomationApiCapabilities {
  readonly schemaVersion: typeof AUTOMATION_API_SCHEMA_VERSION;
  readonly namespace: typeof AUTOMATION_API_NAMESPACE;
  readonly stability: "architecture-preview";
  readonly compatibilityPolicy: "profile-driven-maskpilot-chromium-only";
  readonly rawCdpPublicContract: false;
  readonly externalBrowserLauncherContract: false;
  readonly idempotency: {
    readonly header: "Idempotency-Key";
    readonly conflictStatus: 409;
    readonly operations: readonly string[];
  };
  readonly scopes: readonly AutomationApiScope[];
  readonly sharedBehaviorBoundary: {
    readonly desktopUi: "renders-api-projections";
    readonly automationApi: "routes-through-product-modules";
    readonly modules: readonly AutomationModuleRoute[];
  };
  readonly operations: readonly AutomationApiOperation[];
  readonly agentTools: readonly AgentToolDefinition[];
  readonly localManagementApi: LocalManagementApiContract;
  readonly browserControlApi: BrowserControlApiContract;
  readonly agentToolApi: AgentToolApiContract;
  readonly sdkExamples: readonly SdkContractExample[];
}

export type AgentToolName =
  | "discoverCapabilities"
  | "createProfile"
  | "selectProfile"
  | "updateFingerprint"
  | "launchProfile"
  | "startProfile"
  | "inspectProfile"
  | "readDiagnostics"
  | "runDiagnostics"
  | "capturePageState"
  | "captureScreenshot"
  | "capturePageBundle"
  | "actOnPage";

export interface AgentToolDefinition {
  readonly name: AgentToolName;
  readonly operationId: string;
  readonly description: string;
  readonly requiresRunningProfile: boolean;
  readonly risk: AutomationApiRisk;
  readonly requiredScopes: readonly AutomationApiScope[];
  readonly wraps: readonly string[];
  readonly outputSummary: string;
  readonly allowedBrowserActions?: readonly BrowserControlActionName[];
  readonly inputSchema: JsonObjectSchema;
}

export interface AutomationError {
  readonly code:
    | "MP_AUTOMATION_VALIDATION_FAILED"
    | "MP_AUTOMATION_FORBIDDEN"
    | "MP_AUTOMATION_NOT_FOUND"
    | "MP_AUTOMATION_CONFLICT"
    | "MP_AUTOMATION_UNAVAILABLE";
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

export interface AutomationErrorResponse {
  readonly profileId?: string;
  readonly profile?: Profile;
  readonly status?: string;
  readonly error: AutomationError & {
    readonly status: number;
    readonly requestId: string;
  };
  readonly message: string;
  readonly requestId: string;
}

export interface LocalManagementResourceBoundary {
  readonly id: LocalManagementResourceId;
  readonly owner: AutomationModuleRoute;
  readonly path: string;
  readonly primaryKey: string;
  readonly scopes: {
    readonly read: AutomationApiScope;
    readonly write?: AutomationApiScope;
  };
  readonly persistenceDataset?: string;
  readonly sensitiveFields: readonly string[];
  readonly auditCategory: AutomationAuditPolicy["category"];
}

export interface LocalManagementApiContract {
  readonly namespace: typeof AUTOMATION_API_NAMESPACE;
  readonly requestIdHeader: "x-maskpilot-request-id";
  readonly tokenHeader: "x-maskpilot-token";
  readonly errorModel: "structured-json";
  readonly tokenScopeModel: "coarse-grained-local-token-scopes";
  readonly idempotency: {
    readonly header: "Idempotency-Key";
    readonly replayHeader: "x-maskpilot-idempotency-replay";
    readonly conflictStatus: 409;
    readonly operations: readonly string[];
  };
  readonly compatibility: {
    readonly breakingChangesRequireNamespaceChange: true;
    readonly additiveFieldsAllowed: true;
    readonly rawCarrierActionsExposed: false;
  };
  readonly resources: readonly LocalManagementResourceBoundary[];
  readonly endpoints: readonly {
    readonly method: AutomationApiMethod;
    readonly path: string;
    readonly resource: LocalManagementResourceId;
    readonly operationId: string;
    readonly scopes: readonly AutomationApiScope[];
    readonly routeThrough: readonly AutomationModuleRoute[];
    readonly audit: AutomationAuditPolicy;
  }[];
}

export interface BrowserControlActionDefinition {
  readonly name: BrowserControlActionName;
  readonly operationId: string;
  readonly risk: AutomationApiRisk;
  readonly requiresRunningProfile: true;
  readonly inputSchema: JsonObjectSchema;
  readonly outputSchema: JsonObjectSchema;
  readonly audit: AutomationAuditPolicy;
}

export interface BrowserControlApiContract {
  readonly endpoint: `${typeof AUTOMATION_API_NAMESPACE}/profiles/{profileId}/browser-control`;
  readonly attachment: "running-maskpilot-profile";
  readonly rawCdpAllowed: false;
  readonly externalBrowserAttachmentAllowed: false;
  readonly arbitraryScriptAllowed: false;
  readonly routeThrough: readonly AutomationModuleRoute[];
  readonly actions: readonly BrowserControlActionDefinition[];
}

export interface AgentToolApiContract {
  readonly endpoint: `${typeof AUTOMATION_API_NAMESPACE}/agent/run`;
  readonly manifestVersion: 1;
  readonly rawCdpAllowed: false;
  readonly arbitraryScriptAllowed: false;
  readonly externalBrowserLaunchAllowed: false;
  readonly tools: readonly AgentToolDefinition[];
}

export type SdkExampleKind = "management" | "browser-control" | "agent-tool" | "diagnostics" | "error" | "scope" | "idempotency";

export interface SdkContractExample {
  readonly id: string;
  readonly kind: SdkExampleKind;
  readonly namespace: typeof AUTOMATION_API_NAMESPACE;
  readonly schemaVersion: typeof AUTOMATION_API_SCHEMA_VERSION;
  readonly title: string;
  readonly operationId?: string;
  readonly method?: AutomationApiMethod;
  readonly path?: string;
  readonly requiredScopes: readonly AutomationApiScope[];
  readonly request: unknown;
  readonly response: unknown;
  readonly notes: readonly string[];
  readonly sourceOfTruth: "Automation API contract";
}

export interface LocalAutomationRequest {
  readonly method: AutomationApiMethod;
  readonly path: string;
  readonly headers?: Readonly<Record<string, string | undefined>>;
  readonly body?: unknown;
}

export interface LocalAutomationResponse {
  readonly status: number;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: unknown;
}

export interface AutomationProfilePort {
  readonly exportProfile?: (profileId: string, input: unknown) => Promise<unknown>;
  readonly previewProfileImport?: (input: unknown) => Promise<unknown>;
  readonly importProfile?: (input: unknown) => Promise<unknown>;
  readonly deleteProfile?: (profileId: string) => Promise<void>;
  readonly listProfiles: () => Promise<readonly Profile[]>;
  readonly createProfile: (input: {
    readonly id: string;
    readonly name: string;
    readonly fingerprintId: string;
    readonly browserStorageId: string;
    readonly proxyId: string;
    readonly runtimeSettingsId: string;
    readonly annotations?: unknown;
    readonly startupUrl?: unknown;
    readonly initialCookies?: unknown;
    readonly quickProxy?: unknown;
  }) => Promise<Profile>;
  readonly updateProfile?: (profileId: string, input: {
    readonly name?: string;
    readonly fingerprintId?: string;
    readonly browserStorageId?: string;
    readonly proxyId?: string;
    readonly runtimeSettingsId?: string;
    readonly annotations?: unknown;
    readonly startupUrl?: unknown;
    readonly initialCookies?: unknown;
    readonly quickProxy?: unknown;
    readonly proxyMode?: "direct";
  }) => Promise<Profile>;
  readonly launchProfile?: (profileId: string) => Promise<unknown>;
  readonly stopProfile?: (profileId: string) => Promise<unknown>;
}

export interface AutomationFingerprintPort {
  readonly delete?: (fingerprintId: string) => Promise<unknown>;
  readonly list: () => Promise<unknown>;
  readonly create?: (input: unknown) => Promise<unknown>;
  readonly update: (fingerprintId: string, input: unknown) => Promise<unknown>;
}

export interface AutomationProxyPort {
  readonly list: () => Promise<unknown>;
  readonly create: (input: unknown) => Promise<unknown>;
  readonly update: (proxyId: string, input: unknown) => Promise<unknown>;
  readonly delete: (proxyId: string) => Promise<unknown>;
  readonly check: (proxyId: string, input: unknown) => Promise<unknown>;
  readonly bindProfile: (profileId: string, proxyId: string) => Promise<unknown>;
}

export interface AutomationBrowserStoragePort {
  readonly list?: () => Promise<unknown>;
  readonly read: (browserStorageId: string) => Promise<unknown>;
  readonly saveSnapshot?: (browserStorageId: string, input: unknown) => Promise<unknown>;
  readonly convertTransfer?: (browserStorageId: string, input: unknown) => Promise<unknown>;
  readonly renameSnapshot?: (browserStorageId: string, snapshotId: string, input: unknown) => Promise<unknown>;
  readonly deleteSnapshot?: (browserStorageId: string, snapshotId: string) => Promise<unknown>;
  readonly importCookies: (browserStorageId: string, input: unknown) => Promise<unknown>;
  readonly exportCookies: (browserStorageId: string, input: unknown) => Promise<unknown>;
  readonly clear: (browserStorageId: string, input: unknown) => Promise<unknown>;
}

export interface AutomationRuntimeSettingsPort {
  readonly list: () => Promise<unknown>;
  readonly update: (runtimeSettingsId: string, input: unknown) => Promise<unknown>;
}

export interface AutomationDiagnosticsPort {
  readonly list?: () => Promise<unknown>;
  readonly read: (profileId: string) => Promise<unknown>;
  readonly run: (profileId: string, input: unknown) => Promise<unknown>;
}

export interface AutomationRuntimePort {
  readonly status: (profileId: string) => Promise<unknown>;
  readonly control: (profileId: string, input: unknown, context?: { readonly requestId: string }) => Promise<ProfileBrowserActionResult>;
}

export interface AutomationOperationalEvidencePort {
  readonly listAllLaunchLogs?: () => Promise<unknown>;
  readonly listAllAuditEvents?: () => Promise<unknown>;
  readonly listLaunchLogs: (profileId: string) => Promise<unknown>;
  readonly listAuditEvents: (profileId: string) => Promise<unknown>;
}

export interface LocalAutomationServiceOptions {
  readonly profilePort: AutomationProfilePort;
  readonly fingerprintPort?: AutomationFingerprintPort;
  readonly proxyPort?: AutomationProxyPort;
  readonly browserStoragePort?: AutomationBrowserStoragePort;
  readonly runtimeSettingsPort?: AutomationRuntimeSettingsPort;
  readonly diagnosticsPort?: AutomationDiagnosticsPort;
  readonly runtimePort?: AutomationRuntimePort;
  readonly operationalEvidencePort?: AutomationOperationalEvidencePort;
  readonly tokenScopes: Readonly<Record<string, readonly AutomationApiScope[]>>;
  readonly requestIdFactory?: () => string;
}

export interface LocalAutomationService {
  readonly preflight?: (request: LocalAutomationRequest) => LocalAutomationResponse | undefined;
  readonly handle: (request: LocalAutomationRequest) => Promise<LocalAutomationResponse>;
}

export interface AutomationAuditRecord {
  readonly id: string;
  readonly operationId: string;
  readonly profileId?: string;
  readonly actor: "local-user" | "sdk" | "agent";
  readonly category: AutomationAuditPolicy["category"];
  readonly action: string;
  readonly risk: AutomationApiRisk;
  readonly createdAt: Date;
  readonly redactedFields: readonly string[];
}

export class AutomationRouteUnavailableError extends Error {
  constructor(message: string, readonly details?: Readonly<Record<string, unknown>>) {
    super(message);
    this.name = "AutomationRouteUnavailableError";
  }
}

/** A completed owner command whose optional display reads could not be confirmed. */
export class AutomationProfileProjectionUnavailableError extends AutomationRouteUnavailableError {
  readonly profile: Profile;
  constructor(profile: Profile, fields: readonly ("diagnostics" | "runtimeSettings" | "proxy")[]) {
    super("The Profile command result is known, but some display details are unavailable. Restore access and refresh before retrying.",
      { reason: "profile-projection-unavailable", commandResult: "known", unavailableFields: [...fields] });
    this.name = "AutomationProfileProjectionUnavailableError";
    this.profile = structuredClone(profile);
  }
}

/** A port adapter's safe validation problem, independent of its owning module. */
export class AutomationInputValidationError extends Error {
  constructor(message: string, readonly details?: Readonly<Record<string, unknown>>) {
    super(message);
    this.name = "AutomationInputValidationError";
  }
}
