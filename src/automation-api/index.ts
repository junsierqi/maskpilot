import { createProfile, parseProfileBrowserAction, ProfileRuntimeUnavailableError, ProfileBrowserActionError, PROFILE_BROWSER_ACTION_LIMITS, type Profile, type ProfileBrowserAction, type ProfileBrowserActionResult } from "../profile-core/index.js";
import { PROXY_CHECK_KINDS, PROXY_CHECK_LIMITS, PROXY_TYPES } from "../proxy-core/index.js";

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
  readonly listProfiles: () => Promise<readonly Profile[]>;
  readonly createProfile: (input: {
    readonly id: string;
    readonly name: string;
    readonly fingerprintId: string;
    readonly browserStorageId: string;
    readonly proxyId: string;
    readonly runtimeSettingsId: string;
  }) => Promise<Profile>;
  readonly updateProfile?: (profileId: string, input: {
    readonly name?: string;
    readonly fingerprintId?: string;
    readonly browserStorageId?: string;
    readonly proxyId?: string;
    readonly runtimeSettingsId?: string;
  }) => Promise<Profile>;
  readonly launchProfile?: (profileId: string) => Promise<unknown>;
  readonly stopProfile?: (profileId: string) => Promise<unknown>;
}

export interface AutomationFingerprintPort {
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

export function buildAutomationApiCapabilities(): AutomationApiCapabilities {
  const operations = buildAutomationApiOperations();

  return {
    schemaVersion: AUTOMATION_API_SCHEMA_VERSION,
    namespace: AUTOMATION_API_NAMESPACE,
    stability: "architecture-preview",
    compatibilityPolicy: "profile-driven-maskpilot-chromium-only",
    rawCdpPublicContract: false,
    externalBrowserLauncherContract: false,
    idempotency: {
      header: "Idempotency-Key",
      conflictStatus: 409,
      operations: operations.filter((operation) => operation.method === "POST").map((operation) => operation.id)
    },
    scopes: [
      "discovery:read",
      "management:read",
      "management:write",
      "profile:read",
      "profile:write",
      "fingerprint:read",
      "fingerprint:write",
      "launch:run",
      "diagnostics:read",
      "diagnostics:run",
      "browser-control:run",
      "agent:run"
    ],
    sharedBehaviorBoundary: {
      desktopUi: "renders-api-projections",
      automationApi: "routes-through-product-modules",
      modules: [
        "Profile Core",
        "Fingerprint Core",
        "Browser Storage",
        "Proxy Core",
        "Runtime Settings",
        "Browser Bridge",
        "Runtime Adapter",
        "Diagnostics Center",
        "Persistence Infrastructure",
        "Desktop UI"
      ]
    },
    operations,
    agentTools: buildAgentToolDefinitions(),
    localManagementApi: buildLocalManagementApiContract(),
    browserControlApi: buildBrowserControlApiContract(),
    agentToolApi: buildAgentToolApiContract(),
    sdkExamples: buildSdkContractExamples()
  };
}

export function buildAutomationApiOperations(): readonly AutomationApiOperation[] {
  return [
    operation({
      id: "capabilities.read",
      surface: "discovery",
      method: "GET",
      path: `${AUTOMATION_API_NAMESPACE}/capabilities`,
      scopes: ["discovery:read"],
      risk: "low",
      routeThrough: ["Profile Core", "Fingerprint Core", "Browser Bridge", "Diagnostics Center"],
      requestSchema: objectSchema({}),
      responseSchema: objectSchema({ capabilities: objectSchema({}) }),
      audit: auditPolicy("agent", "automation.capabilities.read", [])
    }),
    operation({
      id: "profile.create",
      surface: "management",
      method: "POST",
      path: `${AUTOMATION_API_NAMESPACE}/profiles`,
      scopes: ["profile:write"],
      risk: "medium",
      routeThrough: ["Profile Core", "Fingerprint Core"],
      requestSchema: objectSchema({
        profile: objectSchema({
          id: stringSchema(),
          name: stringSchema(),
          fingerprintId: stringSchema(),
          browserStorageId: stringSchema(),
          proxyId: stringSchema(),
          runtimeSettingsId: stringSchema()
        })
      }),
      responseSchema: objectSchema({ profile: profileProjectionSchema() }),
      audit: auditPolicy("profile", "profile.create", ["profile.proxy.password", "profile.notes"])
    }),
    operation({
      id: "profile.update",
      surface: "management",
      method: "PATCH",
      path: `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}`,
      scopes: ["profile:write"],
      risk: "medium",
      routeThrough: ["Profile Core"],
      requestSchema: objectSchema({ profile: objectSchema({}) }),
      responseSchema: objectSchema({ profile: profileProjectionSchema() }),
      audit: auditPolicy("profile", "profile.update", ["references.proxyId"])
    }),
    operation({
      id: "fingerprint.create",
      surface: "management",
      method: "POST",
      path: `${AUTOMATION_API_NAMESPACE}/fingerprints`,
      scopes: ["fingerprint:write"],
      risk: "medium",
      routeThrough: ["Fingerprint Core"],
      requestSchema: objectSchema({ fingerprint: objectSchema({}) }),
      responseSchema: objectSchema({ fingerprint: objectSchema({ id: stringSchema(), schemaVersion: numberSchema() }) }),
      audit: auditPolicy("fingerprint", "fingerprint.create", [])
    }),
    operation({
      id: "fingerprint.update",
      surface: "management",
      method: "PATCH",
      path: `${AUTOMATION_API_NAMESPACE}/fingerprints/{fingerprintId}`,
      scopes: ["fingerprint:write"],
      risk: "medium",
      routeThrough: ["Fingerprint Core"],
      requestSchema: objectSchema({ fingerprint: objectSchema({}) }),
      responseSchema: objectSchema({ fingerprint: objectSchema({ id: stringSchema(), schemaVersion: numberSchema() }) }),
      audit: auditPolicy("fingerprint", "fingerprint.update", [])
    }),
    operation({
      id: "proxy.create",
      surface: "management",
      method: "POST",
      path: `${AUTOMATION_API_NAMESPACE}/proxies`,
      scopes: ["management:write"],
      risk: "medium",
      routeThrough: ["Proxy Core"],
      requestSchema: objectSchema({ proxy: proxyInputSchema() }),
      responseSchema: objectSchema({ proxy: proxyProjectionSchema() }),
      audit: auditPolicy("proxy", "proxy.create", ["credentials.password"])
    }),
    operation({
      id: "proxy.update",
      surface: "management",
      method: "PATCH",
      path: `${AUTOMATION_API_NAMESPACE}/proxies/{proxyId}`,
      scopes: ["management:write"],
      risk: "medium",
      routeThrough: ["Proxy Core"],
      requestSchema: objectSchema({ proxy: proxyInputSchema() }),
      responseSchema: objectSchema({ proxy: proxyProjectionSchema() }),
      audit: auditPolicy("proxy", "proxy.update", ["credentials.password"])
    }),
    operation({
      id: "proxy.delete",
      surface: "management",
      method: "DELETE",
      path: `${AUTOMATION_API_NAMESPACE}/proxies/{proxyId}`,
      scopes: ["management:write"],
      risk: "medium",
      routeThrough: ["Proxy Core"],
      requestSchema: objectSchema({ proxyId: stringSchema() }),
      responseSchema: objectSchema({ proxy: objectSchema({ id: stringSchema(), status: stringSchema() }) }),
      audit: auditPolicy("proxy", "proxy.delete", [])
    }),
    operation({
      id: "proxy.check",
      surface: "management",
      method: "POST",
      path: `${AUTOMATION_API_NAMESPACE}/proxies/{proxyId}/check`,
      scopes: ["management:write"],
      risk: "medium",
      routeThrough: ["Proxy Core", "Diagnostics Center"],
      requestSchema: { ...objectSchema({
        kind: { type: "string", enum: PROXY_CHECK_KINDS, description: "Defaults to exit-ip only when omitted." },
        targetUrl: stringSchema("HTTP or HTTPS endpoint without embedded credentials; unsupported checker transports remain unverified."),
        timeoutMs: { type: "integer", minimum: PROXY_CHECK_LIMITS.minTimeoutMs, maximum: PROXY_CHECK_LIMITS.maxTimeoutMs }
      }), required: [], additionalProperties: true },
      responseSchema: objectSchema({ result: { ...objectSchema({
        proxyId: stringSchema(), kind: stringSchema(), status: { type: "string", enum: ["passed", "failed", "unverified"] },
        checkedAt: stringSchema(), latencyMs: numberSchema(), exitIp: stringSchema(), route: { ...objectSchema({}), additionalProperties: true },
        unavailableFacts: arraySchema(stringSchema()), message: stringSchema()
      }), required: ["proxyId", "kind", "status", "checkedAt"], additionalProperties: true } }),
      audit: auditPolicy("proxy", "proxy.check", [])
    }),
    operation({
      id: "profile.launch",
      surface: "management",
      method: "POST",
      path: `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/launch`,
      scopes: ["launch:run"],
      risk: "high",
      routeThrough: ["Profile Core", "Fingerprint Core", "Browser Bridge", "Diagnostics Center"],
      requestSchema: objectSchema({ profileId: stringSchema() }),
      responseSchema: profileOperationSchema(),
      audit: auditPolicy("launch", "profile.launch", ["runtime.userDataDir"])
    }),
    operation({
      id: "profile.stop",
      surface: "management",
      method: "POST",
      path: `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/stop`,
      scopes: ["launch:run"],
      risk: "medium",
      routeThrough: ["Profile Core", "Diagnostics Center"],
      requestSchema: objectSchema({ profileId: stringSchema() }),
      responseSchema: profileOperationSchema(),
      audit: auditPolicy("launch", "profile.stop", [])
    }),
    operation({
      id: "diagnostics.read",
      surface: "management",
      method: "GET",
      path: `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/diagnostics`,
      scopes: ["diagnostics:read"],
      risk: "low",
      routeThrough: ["Diagnostics Center"],
      requestSchema: objectSchema({ profileId: stringSchema() }),
      responseSchema: objectSchema({ reports: arraySchema(objectSchema({ id: stringSchema(), status: stringSchema() })) }),
      audit: auditPolicy("diagnostics", "diagnostics.read", [])
    }),
    operation({
      id: "diagnostics.run",
      surface: "management",
      method: "POST",
      path: `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/diagnostics`,
      scopes: ["diagnostics:run"],
      risk: "medium",
      routeThrough: ["Profile Core", "Browser Bridge", "Diagnostics Center"],
      requestSchema: objectSchema({ profileId: stringSchema() }),
      responseSchema: objectSchema({ report: objectSchema({ id: stringSchema(), status: stringSchema() }) }),
      audit: auditPolicy("diagnostics", "diagnostics.run", [])
    }),
    operation({
      id: "browserControl.pageState",
      surface: "browser-control",
      method: "POST",
      path: `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/browser-control`,
      scopes: ["browser-control:run"],
      risk: "low",
      routeThrough: ["Profile Core", "Browser Bridge", "Runtime Adapter", "Diagnostics Center"],
      requestSchema: objectSchema({ action: literalSchema("pageState") }),
      responseSchema: objectSchema({ pageState: objectSchema({ url: stringSchema(), title: stringSchema(), readyState: stringSchema() }) }),
      audit: auditPolicy("browser-control", "browser_control.page_state", [])
    }),
    ...buildBrowserControlApiContract().actions
      .filter((actionDefinition) => actionDefinition.name !== "pageState")
      .map((actionDefinition) => operation({
        id: actionDefinition.operationId,
        surface: "browser-control",
        method: "POST",
        path: `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/browser-control`,
        scopes: ["browser-control:run"],
        risk: actionDefinition.risk,
        routeThrough: ["Profile Core", "Browser Bridge", "Runtime Adapter", "Diagnostics Center"],
        requestSchema: actionDefinition.inputSchema,
        responseSchema: actionDefinition.outputSchema,
        audit: actionDefinition.audit
      }))
  ];
}

export function buildAgentToolDefinitions(): readonly AgentToolDefinition[] {
  return [
    agentTool("discoverCapabilities", "capabilities.read", false, "low", ["discovery:read"], ["capabilities.read"], "Return API capabilities.", objectSchema({ tool: literalSchema("discoverCapabilities") })),
    agentTool("createProfile", "profile.create", false, "medium", ["management:write", "profile:write"], ["profile.create"], "Create a profile through Profile Core.", objectSchema({ tool: literalSchema("createProfile"), profile: objectSchema({}) })),
    agentTool("selectProfile", "profile.list", false, "low", ["management:read", "profile:read"], ["profile.list"], "Select an existing profile by ID.", objectSchema({ tool: literalSchema("selectProfile"), profileId: stringSchema() })),
    agentTool(
      "updateFingerprint",
      "fingerprint.update",
      false,
      "medium",
      ["management:write", "fingerprint:write"],
      ["fingerprint.update"],
      "Update fingerprint data through Fingerprint Core.",
      objectSchema({ tool: literalSchema("updateFingerprint"), fingerprintId: stringSchema(), fingerprint: objectSchema({}) })
    ),
    agentTool("launchProfile", "profile.launch", false, "high", ["launch:run"], ["profile.launch"], "Launch a MaskPilot profile.", objectSchema({ tool: literalSchema("launchProfile"), profileId: stringSchema() })),
    agentTool("startProfile", "profile.launch", false, "high", ["launch:run"], ["profile.launch"], "Start a MaskPilot profile.", objectSchema({ tool: literalSchema("startProfile"), profileId: stringSchema() })),
    agentTool("inspectProfile", "profile.list", false, "low", ["management:read", "profile:read", "diagnostics:read"], ["profile.list", "diagnostics.read"], "Inspect profile metadata and diagnostics summaries.", objectSchema({ tool: literalSchema("inspectProfile"), profileId: stringSchema() })),
    agentTool("readDiagnostics", "diagnostics.read", false, "low", ["diagnostics:read"], ["diagnostics.read"], "Read diagnostics reports.", objectSchema({ tool: literalSchema("readDiagnostics"), profileId: stringSchema() })),
    agentTool("runDiagnostics", "diagnostics.run", false, "medium", ["diagnostics:run"], ["diagnostics.run"], "Run diagnostics through Diagnostics Center.", objectSchema({ tool: literalSchema("runDiagnostics"), profileId: stringSchema() })),
    agentTool(
      "capturePageState",
      "browserControl.pageState",
      true,
      "low",
      ["browser-control:run"],
      ["browserControl.pageState"],
      "Capture current page state.",
      objectSchema({ tool: literalSchema("capturePageState"), profileId: stringSchema() })
    ),
    agentTool(
      "captureScreenshot",
      "browserControl.screenshot",
      true,
      "medium",
      ["browser-control:run"],
      ["browserControl.screenshot"],
      "Capture a screenshot from a running profile.",
      objectSchema({ tool: literalSchema("captureScreenshot"), profileId: stringSchema(), fullPage: booleanSchema() })
    ),
    agentTool(
      "capturePageBundle",
      "browserControl.pageState",
      true,
      "medium",
      ["browser-control:run", "diagnostics:read"],
      ["browserControl.pageState", "browserControl.screenshot", "diagnostics.read"],
      "Capture page state, screenshot metadata, and diagnostics summary.",
      objectSchema({ tool: literalSchema("capturePageBundle"), profileId: stringSchema() })
    ),
    agentTool(
      "actOnPage",
      "browserControl.click",
      true,
      "medium",
      ["browser-control:run"],
      ["browserControl.navigate", "browserControl.waitForSelector", "browserControl.click", "browserControl.type"],
      "Run a bounded browser action.",
      objectSchema({ tool: literalSchema("actOnPage"), profileId: stringSchema(), action: stringSchema(), selector: stringSchema() }),
      ["navigate", "waitForSelector", "click", "type"]
    )
  ];
}

export function createAutomationAuditRecord(input: {
  readonly id: string;
  readonly operation: AutomationApiOperation;
  readonly actor: AutomationAuditRecord["actor"];
  readonly profileId?: string;
  readonly createdAt?: Date;
}): AutomationAuditRecord {
  return {
    id: input.id,
    operationId: input.operation.id,
    profileId: input.profileId,
    actor: input.actor,
    category: input.operation.audit.category,
    action: input.operation.audit.action,
    risk: input.operation.risk,
    createdAt: input.createdAt ?? new Date(),
    redactedFields: input.operation.audit.redactFields
  };
}

export function buildLocalManagementApiContract(): LocalManagementApiContract {
  const resources = buildLocalManagementResources();

  return {
    namespace: AUTOMATION_API_NAMESPACE,
    requestIdHeader: "x-maskpilot-request-id",
    tokenHeader: "x-maskpilot-token",
    errorModel: "structured-json",
    tokenScopeModel: "coarse-grained-local-token-scopes",
    idempotency: {
      header: "Idempotency-Key",
      replayHeader: "x-maskpilot-idempotency-replay",
      conflictStatus: 409,
      operations: ["profile.create", "fingerprint.update", "diagnostics.run", "profile.launch", "profile.stop"]
    },
    compatibility: {
      breakingChangesRequireNamespaceChange: true,
      additiveFieldsAllowed: true,
      rawCarrierActionsExposed: false
    },
    resources,
    endpoints: [
      managementEndpoint("GET", "/profiles", "profiles", "profile.list", ["management:read", "profile:read"], ["Profile Core"], "profile", "profile.list"),
      managementEndpoint("POST", "/profiles", "profiles", "profile.create", ["management:write", "profile:write"], ["Profile Core"], "profile", "profile.create"),
      managementEndpoint("PATCH", "/profiles/{profileId}", "profiles", "profile.update", ["management:write", "profile:write"], ["Profile Core"], "profile", "profile.update"),
      managementEndpoint("POST", "/profiles/{profileId}/launch", "profiles", "profile.launch", ["management:write", "launch:run"], ["Profile Core", "Browser Bridge", "Runtime Adapter", "Diagnostics Center"], "launch", "profile.launch"),
      managementEndpoint("POST", "/profiles/{profileId}/stop", "profiles", "profile.stop", ["management:write", "launch:run"], ["Profile Core", "Runtime Adapter", "Diagnostics Center"], "launch", "profile.stop"),
      managementEndpoint("GET", "/fingerprints", "fingerprints", "fingerprint.list", ["management:read", "fingerprint:read"], ["Fingerprint Core"], "fingerprint", "fingerprint.list"),
      managementEndpoint("POST", "/fingerprints", "fingerprints", "fingerprint.create", ["management:write", "fingerprint:write"], ["Fingerprint Core"], "fingerprint", "fingerprint.create"),
      managementEndpoint("PATCH", "/fingerprints/{fingerprintId}", "fingerprints", "fingerprint.update", ["management:write", "fingerprint:write"], ["Fingerprint Core"], "fingerprint", "fingerprint.update"),
      managementEndpoint("GET", "/fingerprint-templates", "fingerprintTemplates", "fingerprintTemplate.list", ["management:read", "fingerprint:read"], ["Fingerprint Core"], "fingerprint", "fingerprint_template.list"),
      managementEndpoint("GET", "/browser-storage/{browserStorageId}", "browserStorage", "browserStorage.read", ["management:read"], ["Browser Storage"], "storage", "browser_storage.read"),
      managementEndpoint("POST", "/browser-storage/{browserStorageId}/snapshots", "browserStorage", "browserStorage.saveSnapshot", ["management:write"], ["Browser Storage"], "storage", "browser_storage.save_snapshot"),
      managementEndpoint("DELETE", "/browser-storage/{browserStorageId}/snapshots/{snapshotId}", "browserStorage", "browserStorage.deleteSnapshot", ["management:write"], ["Browser Storage"], "storage", "browser_storage.delete_snapshot"),
      managementEndpoint("POST", "/browser-storage/{browserStorageId}/import-cookies", "browserStorage", "browserStorage.importCookies", ["management:write"], ["Browser Storage", "Runtime Adapter"], "storage", "browser_storage.import_cookies"),
      managementEndpoint("POST", "/browser-storage/{browserStorageId}/export-cookies", "browserStorage", "browserStorage.exportCookies", ["management:read"], ["Browser Storage", "Runtime Adapter"], "storage", "browser_storage.export_cookies"),
      managementEndpoint("POST", "/browser-storage/{browserStorageId}/clear", "browserStorage", "browserStorage.clear", ["management:write"], ["Browser Storage", "Runtime Adapter"], "storage", "browser_storage.clear"),
      managementEndpoint("GET", "/proxies", "proxies", "proxy.list", ["management:read"], ["Proxy Core"], "proxy", "proxy.list"),
      managementEndpoint("POST", "/proxies", "proxies", "proxy.create", ["management:write"], ["Proxy Core"], "proxy", "proxy.create"),
      managementEndpoint("PATCH", "/proxies/{proxyId}", "proxies", "proxy.update", ["management:write"], ["Proxy Core"], "proxy", "proxy.update"),
      managementEndpoint("DELETE", "/proxies/{proxyId}", "proxies", "proxy.delete", ["management:write"], ["Proxy Core"], "proxy", "proxy.delete"),
      managementEndpoint("POST", "/proxies/{proxyId}/check", "proxies", "proxy.check", ["management:write"], ["Proxy Core", "Diagnostics Center"], "proxy", "proxy.check"),
      managementEndpoint("POST", "/profiles/{profileId}/proxy", "proxies", "profile.proxy.bind", ["management:write"], ["Profile Core", "Proxy Core"], "proxy", "profile.proxy.bind"),
      managementEndpoint("GET", "/runtime-settings", "runtimeSettings", "runtimeSettings.list", ["management:read"], ["Runtime Settings"], "settings", "runtime_settings.list"),
      managementEndpoint("PATCH", "/runtime-settings/{runtimeSettingsId}", "runtimeSettings", "runtimeSettings.update", ["management:write"], ["Runtime Settings"], "settings", "runtime_settings.update"),
      managementEndpoint("GET", "/profiles/{profileId}/diagnostics", "diagnostics", "diagnostics.read", ["management:read", "diagnostics:read"], ["Diagnostics Center"], "diagnostics", "diagnostics.read"),
      managementEndpoint("POST", "/profiles/{profileId}/diagnostics", "diagnostics", "diagnostics.run", ["management:write", "diagnostics:run"], ["Profile Core", "Browser Bridge", "Diagnostics Center"], "diagnostics", "diagnostics.run"),
      managementEndpoint("GET", "/profiles/{profileId}/runtime-status", "profiles", "profile.runtimeStatus", ["management:read"], ["Profile Core", "Runtime Adapter"], "launch", "profile.runtime_status"),
      managementEndpoint("GET", "/profiles/{profileId}/launch-logs", "launchLogs", "launchLog.list", ["management:read"], ["Profile Core", "Persistence Infrastructure"], "launch", "launch_log.list"),
      managementEndpoint("GET", "/profiles/{profileId}/audit-events", "auditEvents", "auditEvent.list", ["management:read"], ["Persistence Infrastructure"], "audit", "audit_event.list")
    ]
  };
}

export function buildBrowserControlApiContract(): BrowserControlApiContract {
  return {
    endpoint: `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/browser-control`,
    attachment: "running-maskpilot-profile",
    rawCdpAllowed: false,
    externalBrowserAttachmentAllowed: false,
    arbitraryScriptAllowed: false,
    routeThrough: ["Profile Core", "Browser Bridge", "Runtime Adapter", "Diagnostics Center"],
    actions: [
      browserControlAction("listPages", "browserControl.listPages", "low", objectSchema({ action: literalSchema("listPages") }), objectSchema({ pages: arraySchema(objectSchema({ id: stringSchema(), url: stringSchema(), title: stringSchema() })) }), []),
      browserControlAction("pageState", "browserControl.pageState", "low", objectSchema({ action: literalSchema("pageState") }), objectSchema({ pageState: objectSchema({ url: stringSchema(), title: stringSchema(), readyState: stringSchema() }) }), []),
      browserControlAction("screenshot", "browserControl.screenshot", "medium", { ...objectSchema({ action: literalSchema("screenshot"), fullPage: booleanSchema() }), required: ["action"] }, objectSchema({ screenshot: objectSchema({ mimeType: literalSchema("image/png"), encoding: literalSchema("base64"), data: { type: "string", maxLength: 3 * 1024 * 1024 } }) }), ["screenshot.data"]),
      browserControlAction("navigate", "browserControl.navigate", "medium", objectSchema({ action: literalSchema("navigate"), url: browserActionStringSchema("url", false, "HTTP or HTTPS without embedded credentials.") }), objectSchema({ navigation: objectSchema({ url: stringSchema(), status: stringSchema() }) }), []),
      browserControlAction("waitForSelector", "browserControl.waitForSelector", "low", objectSchema({ action: literalSchema("waitForSelector"), selector: browserActionStringSchema("selector"), timeoutMs: { type: "integer", minimum: 0, maximum: PROFILE_BROWSER_ACTION_LIMITS.timeoutMs } }), objectSchema({ wait: objectSchema({ selector: stringSchema(), found: booleanSchema() }) }), []),
      browserControlAction("click", "browserControl.click", "medium", objectSchema({ action: literalSchema("click"), selector: browserActionStringSchema("selector") }), objectSchema({ input: objectSchema({ selector: stringSchema() }) }), []),
      browserControlAction("type", "browserControl.type", "high", objectSchema({ action: literalSchema("type"), selector: browserActionStringSchema("selector"), text: browserActionStringSchema("text", true) }), objectSchema({ input: objectSchema({ selector: stringSchema() }) }), ["input.text", "text", "typedText"]),
      browserControlAction("evaluateJson", "browserControl.evaluateJson", "high", objectSchema({ action: literalSchema("evaluateJson"), expression: browserActionStringSchema("expression", false, "Bounded DOM/native data query in an isolated reader world. At most 256 syntax nodes and 32 levels; functions, callbacks, constructors, assignments and page-defined globals are unsupported.") }), objectSchema({ evaluation: objectSchema({ type: stringSchema(), value: browserJsonValueSchema() }) }), ["expression", "evaluation.value", "rawEvaluation"]),
      browserControlAction("listDownloads", "browserControl.listDownloads", "low", objectSchema({ action: literalSchema("listDownloads") }), objectSchema({ downloads: arraySchema(objectSchema({ name: stringSchema(), size: numberSchema() })) }), [])
    ]
  };
}

export function buildAgentToolApiContract(): AgentToolApiContract {
  return {
    endpoint: `${AUTOMATION_API_NAMESPACE}/agent/run`,
    manifestVersion: 1,
    rawCdpAllowed: false,
    arbitraryScriptAllowed: false,
    externalBrowserLaunchAllowed: false,
    tools: buildAgentToolDefinitions()
  };
}

export function buildSdkContractExamples(): readonly SdkContractExample[] {
  return [
    sdkExample({
      id: "sdk.management.profile.create",
      kind: "management",
      title: "Create profile",
      operationId: "profile.create",
      method: "POST",
      path: `${AUTOMATION_API_NAMESPACE}/profiles`,
      requiredScopes: ["management:write", "profile:write"],
      request: {
        profile: {
          id: "profile_001",
          name: "Workspace profile",
          fingerprintId: "fingerprint_001",
          browserStorageId: "browser_storage_001",
          proxyId: "proxy_001",
          runtimeSettingsId: "runtime_settings_001"
        }
      },
      response: { profile: { id: "profile_001", status: "ready" } },
      notes: ["Profile paths are MaskPilot-managed. SDK examples must not launch external Chrome."]
    }),
    sdkExample({
      id: "sdk.browser-control.page-state",
      kind: "browser-control",
      title: "Capture page state",
      operationId: "browserControl.pageState",
      method: "POST",
      path: `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/browser-control`,
      requiredScopes: ["browser-control:run"],
      request: { action: "pageState" },
      response: { pageState: { url: "https://example.test", title: "Example", readyState: "complete" } },
      notes: ["Requires a running MaskPilot profile session.", "Raw CDP is not an SDK contract."]
    }),
    sdkExample({
      id: "sdk.agent.capture-page-bundle",
      kind: "agent-tool",
      title: "Capture page bundle",
      operationId: "capturePageBundle",
      method: "POST",
      path: `${AUTOMATION_API_NAMESPACE}/agent/run`,
      requiredScopes: ["browser-control:run", "diagnostics:read"],
      request: { tool: "capturePageBundle", profileId: "profile_001" },
      response: { result: { tool: "capturePageBundle", summary: "Captured page state, screenshot metadata, and diagnostics summary." } },
      notes: ["Agent tools wrap Management API, Browser Control API, and Diagnostics."]
    }),
    sdkExample({
      id: "sdk.diagnostics.read",
      kind: "diagnostics",
      title: "Read diagnostics",
      operationId: "diagnostics.read",
      method: "GET",
      path: `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/diagnostics`,
      requiredScopes: ["diagnostics:read"],
      request: {},
      response: { reports: [{ id: "diagnostic_001", status: "passed" }] },
      notes: ["Diagnostics reports separate planned, carrier, observed, operational, and acceptance records."]
    }),
    sdkExample({
      id: "sdk.error.forbidden",
      kind: "error",
      title: "Forbidden error",
      requiredScopes: [],
      request: {},
      response: createAutomationErrorResponse({
        code: "MP_AUTOMATION_FORBIDDEN",
        message: "Missing required scope.",
        status: 403,
        requestId: "request_001"
      }),
      notes: ["Errors use structured JSON and include request IDs."]
    }),
    sdkExample({
      id: "sdk.scope.browser-control",
      kind: "scope",
      title: "Browser Control scope",
      requiredScopes: ["browser-control:run"],
      request: { tokenScopes: ["browser-control:run"] },
      response: { allowed: true },
      notes: ["Scopes are coarse-grained local token scopes."]
    }),
    sdkExample({
      id: "sdk.idempotency.profile-create",
      kind: "idempotency",
      title: "Idempotent profile create",
      operationId: "profile.create",
      method: "POST",
      path: `${AUTOMATION_API_NAMESPACE}/profiles`,
      requiredScopes: ["management:write", "profile:write"],
      request: { headers: { "Idempotency-Key": "profile-create-001" } },
      response: { headers: { "x-maskpilot-idempotency-replay": "false" } },
      notes: ["Replay uses the same response when the request body matches."]
    })
  ];
}

export function createLocalAutomationService(options: LocalAutomationServiceOptions): LocalAutomationService {
  const idempotencyCache = new Map<string, { readonly bodyHash: string; readonly response: LocalAutomationResponse }>();
  const inFlight = new Map<string, { readonly bodyHash: string; readonly response: Promise<LocalAutomationResponse> }>();
  const requestIdFactory = options.requestIdFactory ?? (() => `request_${globalThis.crypto.randomUUID()}`);

  return {
    async handle(request) {
      const requestId = headerValue(request.headers, "x-maskpilot-request-id") ?? requestIdFactory();
      const responseHeaders = { "x-maskpilot-request-id": requestId };
      const route = routeLocalAutomationRequest(request);

      if (!route) {
        return localError("MP_AUTOMATION_NOT_FOUND", "Route not found.", 404, requestId, responseHeaders);
      }

      const token = headerValue(request.headers, "x-maskpilot-token");
      const tokenScopes = token ? options.tokenScopes[token] : undefined;

      if (!token || !tokenScopes) {
        return localError("MP_AUTOMATION_FORBIDDEN", "Unauthorized.", 401, requestId, responseHeaders);
      }

      const missingScope = route.requiredScopes.find((scope) => !tokenScopes.includes(scope));
      if (missingScope) {
        return localError("MP_AUTOMATION_FORBIDDEN", `Missing required scope: ${missingScope}.`, 403, requestId, responseHeaders);
      }

      const idempotencyKey = headerValue(request.headers, "idempotency-key");
      const idempotencyBodyHash = JSON.stringify(request.body ?? null);
      const cacheKey = idempotencyKey && request.method === "POST"
        ? JSON.stringify([token, request.method, request.path, route.operationId, idempotencyKey]) : undefined;

      const replay = (response: LocalAutomationResponse, repeated: boolean): LocalAutomationResponse => {
        const body = response.body && typeof response.body === "object" && !Array.isArray(response.body) ? response.body as Record<string, unknown> : undefined;
        const error = body?.error;
        return {
          ...response,
          body: response.status >= 400 && body && error && typeof error === "object"
            ? { ...body, requestId, error: { ...error, requestId } } : response.body,
          headers: { ...response.headers, ...responseHeaders, "x-maskpilot-idempotency-replay": String(repeated) }
        };
      };

      if (cacheKey) {
        const cached = idempotencyCache.get(cacheKey);
        if (cached) {
          if (cached.bodyHash !== idempotencyBodyHash) {
            return localError("MP_AUTOMATION_CONFLICT", "Idempotency key was already used with a different request body.", 409, requestId, responseHeaders);
          }

          return replay(cached.response, true);
        }
        const pending = inFlight.get(cacheKey);
        if (pending) {
          if (pending.bodyHash !== idempotencyBodyHash) {
            return localError("MP_AUTOMATION_CONFLICT", "Idempotency key is in use with a different request body.", 409, requestId, responseHeaders);
          }
          return replay(await pending.response, true);
        }
      }

      const execute = async (): Promise<LocalAutomationResponse> => {
        try {
          return await route.handle(options, request, responseHeaders);
        } catch (error) {
          if (error instanceof AutomationRouteUnavailableError || error instanceof ProfileRuntimeUnavailableError || (error instanceof ProfileBrowserActionError && error.kind === "unavailable")) {
            return localError("MP_AUTOMATION_UNAVAILABLE", error.message, 503, requestId, responseHeaders);
          }
          return localError(
            "MP_AUTOMATION_VALIDATION_FAILED",
            error instanceof Error ? error.message : "Request validation failed.",
            400, requestId, responseHeaders
          );
        }
      };
      if (!cacheKey) return execute();

      const response = Promise.resolve().then(execute);
      inFlight.set(cacheKey, { bodyHash: idempotencyBodyHash, response });
      try {
        const completed = await response;
        if (completed.status < 400) idempotencyCache.set(cacheKey, { bodyHash: idempotencyBodyHash, response: completed });
        return replay(completed, false);
      } finally {
        inFlight.delete(cacheKey);
      }
    }
  };
}

export function createInMemoryAutomationProfilePort(now: () => Date = () => new Date()): AutomationProfilePort {
  const profiles = new Map<string, Profile>();

  return {
    async listProfiles() {
      return Array.from(profiles.values());
    },
    async createProfile(input) {
      const profile = createProfile({
        id: input.id,
        name: input.name,
        references: {
          fingerprintId: input.fingerprintId,
          browserStorageId: input.browserStorageId,
          proxyId: input.proxyId,
          runtimeSettingsId: input.runtimeSettingsId
        },
        status: "ready",
        now: now()
      });

      profiles.set(profile.id, profile);
      return profile;
    }
  };
}

export function createAutomationErrorResponse(input: {
  readonly code: AutomationError["code"];
  readonly message: string;
  readonly status: number;
  readonly requestId: string;
  readonly details?: Readonly<Record<string, unknown>>;
}): AutomationErrorResponse {
  return {
    error: {
      code: input.code,
      message: input.message,
      status: input.status,
      requestId: input.requestId,
      details: input.details
    },
    message: input.message,
    requestId: input.requestId
  };
}

function operation(input: Omit<AutomationApiOperation, "status">): AutomationApiOperation {
  return {
    ...input,
    status: "available"
  };
}

function agentTool(
  name: AgentToolName,
  operationId: string,
  requiresRunningProfile: boolean,
  risk: AutomationApiRisk,
  requiredScopes: readonly AutomationApiScope[],
  wraps: readonly string[],
  outputSummary: string,
  inputSchema: JsonObjectSchema,
  allowedBrowserActions?: readonly BrowserControlActionName[]
): AgentToolDefinition {
  return {
    name,
    operationId,
    description: `Run ${operationId} through MaskPilot product boundaries.`,
    requiresRunningProfile,
    risk,
    requiredScopes,
    wraps,
    outputSummary,
    allowedBrowserActions,
    inputSchema
  };
}

function auditPolicy(
  category: AutomationAuditPolicy["category"],
  action: string,
  redactFields: readonly string[]
): AutomationAuditPolicy {
  return {
    category,
    action,
    required: true,
    redactFields
  };
}

function browserControlAction(
  name: BrowserControlActionName,
  operationId: string,
  risk: AutomationApiRisk,
  inputSchema: JsonObjectSchema,
  outputSchema: JsonObjectSchema,
  redactFields: readonly string[]
): BrowserControlActionDefinition {
  return {
    name,
    operationId,
    risk,
    requiresRunningProfile: true,
    inputSchema,
    outputSchema,
    audit: auditPolicy("browser-control", `browser_control.${name}`, redactFields)
  };
}

function sdkExample(input: Omit<SdkContractExample, "namespace" | "schemaVersion" | "sourceOfTruth">): SdkContractExample {
  return {
    ...input,
    namespace: AUTOMATION_API_NAMESPACE,
    schemaVersion: AUTOMATION_API_SCHEMA_VERSION,
    sourceOfTruth: "Automation API contract"
  };
}

type LocalRoute = {
  readonly operationId: string;
  readonly requiredScopes: readonly AutomationApiScope[];
  readonly handle: (
    options: LocalAutomationServiceOptions,
    request: LocalAutomationRequest,
    responseHeaders: Readonly<Record<string, string>>
  ) => Promise<LocalAutomationResponse>;
};

function routeLocalAutomationRequest(request: LocalAutomationRequest): LocalRoute | undefined {
  if (request.method === "GET" && request.path === `${AUTOMATION_API_NAMESPACE}/fingerprint-templates`) {
    return {
      operationId: "fingerprint.templates",
      requiredScopes: ["management:read", "fingerprint:read"],
      handle: async (options, _request, responseHeaders) => ok(200, responseHeaders, {
        items: await requirePort(options.fingerprintPort, "Fingerprint Core").list()
      })
    };
  }

  if (request.method === "GET" && request.path === `${AUTOMATION_API_NAMESPACE}/diagnostics`) {
    return {
      operationId: "diagnostics.list",
      requiredScopes: ["management:read", "diagnostics:read"],
      handle: async (options, _request, responseHeaders) => ok(200, responseHeaders, {
        items: await requirePort(requirePort(options.diagnosticsPort, "Diagnostics Center").list, "Diagnostics Center")()
      })
    };
  }

  if (request.method === "GET" && request.path === `${AUTOMATION_API_NAMESPACE}/launch-logs`) {
    return {
      operationId: "launchLog.listAll",
      requiredScopes: ["management:read"],
      handle: async (options, _request, responseHeaders) => ok(200, responseHeaders, {
        items: await requirePort(requirePort(options.operationalEvidencePort, "Persistence Infrastructure").listAllLaunchLogs, "Persistence Infrastructure")()
      })
    };
  }

  if (request.method === "GET" && request.path === `${AUTOMATION_API_NAMESPACE}/audit-events`) {
    return {
      operationId: "auditEvent.listAll",
      requiredScopes: ["management:read"],
      handle: async (options, _request, responseHeaders) => ok(200, responseHeaders, {
        items: await requirePort(requirePort(options.operationalEvidencePort, "Persistence Infrastructure").listAllAuditEvents, "Persistence Infrastructure")()
      })
    };
  }

  if (request.method === "GET" && request.path === `${AUTOMATION_API_NAMESPACE}/capabilities`) {
    return {
      operationId: "capabilities.read",
      requiredScopes: ["discovery:read"],
      handle: async (_options, _request, responseHeaders) => ok(200, responseHeaders, { capabilities: buildAutomationApiCapabilities() })
    };
  }

  if (request.method === "GET" && request.path === `${AUTOMATION_API_NAMESPACE}/profiles`) {
    return {
      operationId: "profile.list",
      requiredScopes: ["management:read", "profile:read"],
      handle: async (options, _request, responseHeaders) => ok(200, responseHeaders, { profiles: await options.profilePort.listProfiles() })
    };
  }

  if (request.method === "POST" && request.path === `${AUTOMATION_API_NAMESPACE}/profiles`) {
    return {
      operationId: "profile.create",
      requiredScopes: ["management:write", "profile:write"],
      handle: async (options, requestInput, responseHeaders) => {
        const body = assertProfileCreateBody(requestInput.body);
        const profile = await options.profilePort.createProfile(body);
        return ok(201, responseHeaders, { profile });
      }
    };
  }

  const profileUpdate = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}`);
  if (request.method === "PATCH" && profileUpdate) {
    return {
      operationId: "profile.update",
      requiredScopes: ["management:write", "profile:write"],
      handle: async (options, requestInput, responseHeaders) => {
        const body = assertProfileUpdateBody(requestInput.body);
        return ok(200, responseHeaders, {
          profile: await requirePort(options.profilePort.updateProfile, "Profile Core")(profileUpdate.profileId, body)
        });
      }
    };
  }

  const profileLaunch = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/launch`);
  if (request.method === "POST" && profileLaunch) {
    return {
      operationId: "profile.launch",
      requiredScopes: ["management:write", "launch:run"],
      handle: async (options, _request, responseHeaders) => {
        const profile = await options.profilePort.launchProfile?.(profileLaunch.profileId);
        return profileOperationResponse("launch", profileLaunch.profileId, profile, responseHeaders);
      }
    };
  }

  const profileStop = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/stop`);
  if (request.method === "POST" && profileStop) {
    return {
      operationId: "profile.stop",
      requiredScopes: ["management:write", "launch:run"],
      handle: async (options, _request, responseHeaders) => {
        const profile = await options.profilePort.stopProfile?.(profileStop.profileId);
        return profileOperationResponse("stop", profileStop.profileId, profile, responseHeaders);
      }
    };
  }

  if (request.method === "GET" && request.path === `${AUTOMATION_API_NAMESPACE}/fingerprints`) {
    return {
      operationId: "fingerprint.list",
      requiredScopes: ["management:read", "fingerprint:read"],
      handle: async (options, _request, responseHeaders) => ok(200, responseHeaders, {
        fingerprints: await requirePort(options.fingerprintPort, "Fingerprint Core").list()
      })
    };
  }

  if (request.method === "POST" && request.path === `${AUTOMATION_API_NAMESPACE}/fingerprints`) {
    return {
      operationId: "fingerprint.create",
      requiredScopes: ["management:write", "fingerprint:write"],
      handle: async (options, requestInput, responseHeaders) => ok(201, responseHeaders, {
        fingerprint: await requirePort(requirePort(options.fingerprintPort, "Fingerprint Core").create, "Fingerprint Core")(requestInput.body ?? {})
      })
    };
  }

  const fingerprintUpdate = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/fingerprints/{fingerprintId}`);
  if (request.method === "PATCH" && fingerprintUpdate) {
    return {
      operationId: "fingerprint.update",
      requiredScopes: ["management:write", "fingerprint:write"],
      handle: async (options, requestInput, responseHeaders) => ok(200, responseHeaders, {
        fingerprint: await requirePort(options.fingerprintPort, "Fingerprint Core").update(fingerprintUpdate.fingerprintId, requestInput.body ?? {})
      })
    };
  }

  const proxyCheck = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/proxies/{proxyId}/check`);
  if (request.method === "POST" && proxyCheck) {
    return {
      operationId: "proxy.check",
      requiredScopes: ["management:write"],
      handle: async (options, requestInput, responseHeaders) => {
        const body = requestInput.body === undefined ? {} : requestInput.body;
        if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Proxy check requires an object body.");
        return ok(200, responseHeaders, { result: await requirePort(options.proxyPort, "Proxy Core").check(proxyCheck.proxyId, body) });
      }
    };
  }

  const profileProxyBind = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/proxy`);
  if (request.method === "POST" && profileProxyBind) {
    return {
      operationId: "profile.proxy.bind",
      requiredScopes: ["management:write"],
      handle: async (options, requestInput, responseHeaders) => {
        const proxyId = stringField(bodyRecord(requestInput.body), "proxyId");
        return ok(200, responseHeaders, { binding: await requirePort(options.proxyPort, "Proxy Core").bindProfile(profileProxyBind.profileId, proxyId) });
      }
    };
  }

  if (request.method === "GET" && request.path === `${AUTOMATION_API_NAMESPACE}/proxies`) {
    return {
      operationId: "proxy.list",
      requiredScopes: ["management:read"],
      handle: async (options, _request, responseHeaders) => ok(200, responseHeaders, { proxies: await requirePort(options.proxyPort, "Proxy Core").list() })
    };
  }

  if (request.method === "POST" && request.path === `${AUTOMATION_API_NAMESPACE}/proxies`) {
    return {
      operationId: "proxy.create",
      requiredScopes: ["management:write"],
      handle: async (options, requestInput, responseHeaders) => ok(201, responseHeaders, { proxy: await requirePort(options.proxyPort, "Proxy Core").create(requestInput.body ?? {}) })
    };
  }

  const proxyUpdate = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/proxies/{proxyId}`);
  if (request.method === "PATCH" && proxyUpdate) {
    return {
      operationId: "proxy.update",
      requiredScopes: ["management:write"],
      handle: async (options, requestInput, responseHeaders) => ok(200, responseHeaders, {
        proxy: await requirePort(options.proxyPort, "Proxy Core").update(proxyUpdate.proxyId, requestInput.body ?? {})
      })
    };
  }

  if (request.method === "DELETE" && proxyUpdate) {
    return {
      operationId: "proxy.delete",
      requiredScopes: ["management:write"],
      handle: async (options, _requestInput, responseHeaders) => ok(200, responseHeaders, {
        proxy: await requirePort(options.proxyPort, "Proxy Core").delete(proxyUpdate.proxyId)
      })
    };
  }

  if (request.method === "GET" && request.path === `${AUTOMATION_API_NAMESPACE}/browser-storage`) {
    return {
      operationId: "browserStorage.list",
      requiredScopes: ["management:read"],
      handle: async (options, _request, responseHeaders) => {
        const items = await requirePort(requirePort(options.browserStoragePort, "Browser Storage").list, "Browser Storage")();
        return ok(200, responseHeaders, { browserStorage: items, items });
      }
    };
  }

  const browserStorage = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/browser-storage/{browserStorageId}`);
  if (request.method === "GET" && browserStorage) {
    return {
      operationId: "browserStorage.read",
      requiredScopes: ["management:read"],
      handle: async (options, _request, responseHeaders) => ok(200, responseHeaders, { browserStorage: await requirePort(options.browserStoragePort, "Browser Storage").read(browserStorage.browserStorageId) })
    };
  }

  const browserStorageSnapshot = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/browser-storage/{browserStorageId}/snapshots`);
  if (request.method === "POST" && browserStorageSnapshot) {
    return {
      operationId: "browserStorage.saveSnapshot",
      requiredScopes: ["management:write"],
      handle: async (options, requestInput, responseHeaders) => ok(200, responseHeaders, {
        snapshot: await requirePort(requirePort(options.browserStoragePort, "Browser Storage").saveSnapshot, "Browser Storage")(browserStorageSnapshot.browserStorageId, requestInput.body ?? {})
      })
    };
  }

  const browserStorageSnapshotDelete = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/browser-storage/{browserStorageId}/snapshots/{snapshotId}`);
  if (request.method === "DELETE" && browserStorageSnapshotDelete) {
    return {
      operationId: "browserStorage.deleteSnapshot",
      requiredScopes: ["management:write"],
      handle: async (options, _requestInput, responseHeaders) => ok(200, responseHeaders, {
        result: await requirePort(requirePort(options.browserStoragePort, "Browser Storage").deleteSnapshot, "Browser Storage")(browserStorageSnapshotDelete.browserStorageId, browserStorageSnapshotDelete.snapshotId)
      })
    };
  }

  const browserStorageImport = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/browser-storage/{browserStorageId}/import-cookies`);
  if (request.method === "POST" && browserStorageImport) {
    return {
      operationId: "browserStorage.importCookies",
      requiredScopes: ["management:write"],
      handle: async (options, requestInput, responseHeaders) => ok(202, responseHeaders, { result: await requirePort(options.browserStoragePort, "Browser Storage").importCookies(browserStorageImport.browserStorageId, requestInput.body ?? {}) })
    };
  }

  const browserStorageExport = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/browser-storage/{browserStorageId}/export-cookies`);
  if (request.method === "POST" && browserStorageExport) {
    return {
      operationId: "browserStorage.exportCookies",
      requiredScopes: ["management:read"],
      handle: async (options, requestInput, responseHeaders) => ok(200, responseHeaders, { result: await requirePort(options.browserStoragePort, "Browser Storage").exportCookies(browserStorageExport.browserStorageId, requestInput.body ?? {}) })
    };
  }

  const browserStorageClear = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/browser-storage/{browserStorageId}/clear`);
  if (request.method === "POST" && browserStorageClear) {
    return {
      operationId: "browserStorage.clear",
      requiredScopes: ["management:write"],
      handle: async (options, requestInput, responseHeaders) => ok(202, responseHeaders, { result: await requirePort(options.browserStoragePort, "Browser Storage").clear(browserStorageClear.browserStorageId, requestInput.body ?? {}) })
    };
  }

  if (request.method === "GET" && request.path === `${AUTOMATION_API_NAMESPACE}/runtime-settings`) {
    return {
      operationId: "runtimeSettings.list",
      requiredScopes: ["management:read"],
      handle: async (options, _request, responseHeaders) => {
        const items = await requirePort(options.runtimeSettingsPort, "Runtime Settings").list();
        return ok(200, responseHeaders, { runtimeSettings: items, items });
      }
    };
  }

  const runtimeSettingsUpdate = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/runtime-settings/{runtimeSettingsId}`);
  if (request.method === "PATCH" && runtimeSettingsUpdate) {
    return {
      operationId: "runtimeSettings.update",
      requiredScopes: ["management:write"],
      handle: async (options, requestInput, responseHeaders) => ok(200, responseHeaders, {
        runtimeSettings: await requirePort(options.runtimeSettingsPort, "Runtime Settings").update(runtimeSettingsUpdate.runtimeSettingsId, requestInput.body ?? {})
      })
    };
  }

  const diagnosticsRead = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/diagnostics`);
  if (request.method === "GET" && diagnosticsRead) {
    return {
      operationId: "diagnostics.read",
      requiredScopes: ["management:read", "diagnostics:read"],
      handle: async (options, _request, responseHeaders) => ok(200, responseHeaders, { reports: await requirePort(options.diagnosticsPort, "Diagnostics Center").read(diagnosticsRead.profileId) })
    };
  }

  if (request.method === "POST" && diagnosticsRead) {
    return {
      operationId: "diagnostics.run",
      requiredScopes: ["management:write", "diagnostics:run"],
      handle: async (options, requestInput, responseHeaders) => ok(202, responseHeaders, { report: await requirePort(options.diagnosticsPort, "Diagnostics Center").run(diagnosticsRead.profileId, requestInput.body ?? {}) })
    };
  }

  const runtimeStatus = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/runtime-status`);
  if (request.method === "GET" && runtimeStatus) {
    return {
      operationId: "profile.runtimeStatus",
      requiredScopes: ["management:read"],
      handle: async (options, _request, responseHeaders) => ok(200, responseHeaders, { status: await requirePort(options.runtimePort, "Runtime Adapter").status(runtimeStatus.profileId) })
    };
  }

  const browserControl = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/browser-control`);
  if (request.method === "POST" && browserControl) {
    return {
      operationId: "browserControl.run",
      requiredScopes: ["browser-control:run"],
      handle: async (options, requestInput, responseHeaders) => {
        const action = parseProfileBrowserAction(requestInput.body);
        const result = await requirePort(options.runtimePort, "Profile Core").control(
          browserControl.profileId, action, { requestId: responseHeaders["x-maskpilot-request-id"] }
        );
        if (result.action !== action.action || result.status !== "completed" || !result.data) throw new AutomationRouteUnavailableError("Browser control returned no matching completed action data.");
        return ok(200, responseHeaders, result.data);
      }
    };
  }

  const launchLogs = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/launch-logs`);
  if (request.method === "GET" && launchLogs) {
    return {
      operationId: "launchLog.list",
      requiredScopes: ["management:read"],
      handle: async (options, _request, responseHeaders) => ok(200, responseHeaders, { launchLogs: await requirePort(options.operationalEvidencePort, "Persistence Infrastructure").listLaunchLogs(launchLogs.profileId) })
    };
  }

  const auditEvents = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/audit-events`);
  if (request.method === "GET" && auditEvents) {
    return {
      operationId: "auditEvent.list",
      requiredScopes: ["management:read"],
      handle: async (options, _request, responseHeaders) => ok(200, responseHeaders, { auditEvents: await requirePort(options.operationalEvidencePort, "Persistence Infrastructure").listAuditEvents(auditEvents.profileId) })
    };
  }

  return undefined;
}

function profileResultStatus(profile: unknown): string {
  if (profile && typeof profile === "object" && "status" in profile && typeof profile.status === "string") return profile.status;
  return "accepted";
}

function profileOperationResponse(action: "launch" | "stop", profileId: string, profile: unknown, headers: Readonly<Record<string, string>>): LocalAutomationResponse {
  const status = profileResultStatus(profile);
  if (status !== "failed") return ok(202, headers, { profileId, profile, status });
  const failure = localError("MP_AUTOMATION_UNAVAILABLE", `Profile runtime ${action} failed.`, 503, headers["x-maskpilot-request-id"], headers);
  return { ...failure, body: { ...failure.body as Record<string, unknown>, profileId, profile, status } };
}

function ok(status: number, headers: Readonly<Record<string, string>>, body: unknown): LocalAutomationResponse {
  return {
    status,
    headers,
    body
  };
}

function localError(
  code: AutomationError["code"],
  message: string,
  status: number,
  requestId: string,
  headers: Readonly<Record<string, string>>
): LocalAutomationResponse {
  return {
    status,
    headers,
    body: createAutomationErrorResponse({ code, message, status, requestId })
  };
}

function headerValue(headers: Readonly<Record<string, string | undefined>> | undefined, name: string): string | undefined {
  const entry = Object.entries(headers ?? {}).find(([key]) => key.toLowerCase() === name.toLowerCase());
  return entry?.[1];
}

function assertProfileCreateBody(body: unknown): Parameters<AutomationProfilePort["createProfile"]>[0] {
  const profile = body && typeof body === "object" && "profile" in body
    ? (body as { readonly profile?: unknown }).profile
    : body;

  if (!profile || typeof profile !== "object") {
    throw new Error("Profile create request requires a profile object.");
  }

  const record = profile as Record<string, unknown>;

  return {
    id: stringField(record, "id"),
    name: stringField(record, "name"),
    fingerprintId: stringField(record, "fingerprintId"),
    browserStorageId: stringField(record, "browserStorageId"),
    proxyId: stringField(record, "proxyId"),
    runtimeSettingsId: stringField(record, "runtimeSettingsId")
  };
}

function assertProfileUpdateBody(body: unknown): NonNullable<Parameters<NonNullable<AutomationProfilePort["updateProfile"]>>[1]> {
  const profile = body && typeof body === "object" && "profile" in body
    ? (body as { readonly profile?: unknown }).profile
    : body;

  if (!profile || typeof profile !== "object") {
    throw new Error("Profile update request requires a profile object.");
  }

  const record = profile as Record<string, unknown>;
  const update: {
    name?: string;
    fingerprintId?: string;
    browserStorageId?: string;
    proxyId?: string;
    runtimeSettingsId?: string;
  } = {};

  for (const field of ["name", "fingerprintId", "browserStorageId", "proxyId", "runtimeSettingsId"] as const) {
    if (record[field] !== undefined) {
      update[field] = stringField(record, field);
    }
  }

  return update;
}

function bodyRecord(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object") {
    throw new Error("Request body must be an object.");
  }

  return body as Record<string, unknown>;
}

function stringField(record: Record<string, unknown>, field: string): string {
  const value = record[field];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Profile create request requires ${field}.`);
  }

  return value;
}

function matchPath(path: string, pattern: string): Readonly<Record<string, string>> | undefined {
  const pathParts = path.split("/").filter(Boolean);
  const patternParts = pattern.split("/").filter(Boolean);

  if (pathParts.length !== patternParts.length) {
    return undefined;
  }

  const params: Record<string, string> = {};

  for (let index = 0; index < patternParts.length; index += 1) {
    const patternPart = patternParts[index];
    const pathPart = pathParts[index];

    if (patternPart.startsWith("{") && patternPart.endsWith("}")) {
      params[patternPart.slice(1, -1)] = decodeURIComponent(pathPart);
      continue;
    }

    if (patternPart !== pathPart) {
      return undefined;
    }
  }

  return params;
}

function requirePort<T>(port: T | undefined, owner: AutomationModuleRoute): T {
  if (!port) {
    throw new AutomationRouteUnavailableError(`${owner} port is not configured for this Automation API route.`);
  }

  return port;
}

export class AutomationRouteUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AutomationRouteUnavailableError";
  }
}

function buildLocalManagementResources(): readonly LocalManagementResourceBoundary[] {
  return [
    resourceBoundary("profiles", "Profile Core", "/profiles", "id", "profile:read", "profile:write", "profiles", ["references.proxyId", "notes"], "profile"),
    resourceBoundary("fingerprints", "Fingerprint Core", "/fingerprints", "id", "fingerprint:read", "fingerprint:write", "fingerprints", [], "fingerprint"),
    resourceBoundary("fingerprintTemplates", "Fingerprint Core", "/fingerprint-templates", "id", "fingerprint:read", undefined, "fingerprints", [], "fingerprint"),
    resourceBoundary("browserStorage", "Browser Storage", "/browser-storage", "id", "management:read", "management:write", "browserStorage", ["cookies.value", "sessionData.value"], "storage"),
    resourceBoundary("proxies", "Proxy Core", "/proxies", "id", "management:read", "management:write", "proxies", ["credentials.password"], "proxy"),
    resourceBoundary("runtimeSettings", "Runtime Settings", "/runtime-settings", "id", "management:read", "management:write", "runtimeSettings", ["paths.chromiumSourceRoot", "paths.chromiumBuildOutputRoot", "paths.productExecutablePath", "paths.executablePath", "paths.userDataRoot"], "settings"),
    resourceBoundary("diagnostics", "Diagnostics Center", "/diagnostics", "id", "diagnostics:read", "diagnostics:run", "diagnosticReports", ["network", "cookies"], "diagnostics"),
    resourceBoundary("launchLogs", "Profile Core", "/launch-logs", "id", "management:read", undefined, "launchLogs", ["runtime.userDataDir"], "launch"),
    resourceBoundary("auditEvents", "Persistence Infrastructure", "/audit-events", "id", "management:read", undefined, "auditEvents", ["payload"], "audit")
  ];
}

function resourceBoundary(
  id: LocalManagementResourceId,
  owner: AutomationModuleRoute,
  path: string,
  primaryKey: string,
  readScope: AutomationApiScope,
  writeScope: AutomationApiScope | undefined,
  persistenceDataset: string,
  sensitiveFields: readonly string[],
  auditCategory: LocalManagementResourceBoundary["auditCategory"]
): LocalManagementResourceBoundary {
  return {
    id,
    owner,
    path: `${AUTOMATION_API_NAMESPACE}${path}`,
    primaryKey,
    scopes: {
      read: readScope,
      write: writeScope
    },
    persistenceDataset,
    sensitiveFields,
    auditCategory
  };
}

function managementEndpoint(
  method: AutomationApiMethod,
  path: string,
  resource: LocalManagementResourceId,
  operationId: string,
  scopes: readonly AutomationApiScope[],
  routeThrough: readonly AutomationModuleRoute[],
  category: AutomationAuditPolicy["category"],
  action: string
): LocalManagementApiContract["endpoints"][number] {
  return {
    method,
    path: `${AUTOMATION_API_NAMESPACE}${path}`,
    resource,
    operationId,
    scopes,
    routeThrough,
    audit: {
      category,
      action,
      required: true,
      redactFields: []
    }
  };
}

function proxyInputSchema(): JsonObjectSchema {
  return { ...objectSchema({
    id: stringSchema("Creation identifier; update routes retain their path identifier."), name: stringSchema(), type: { type: "string", enum: PROXY_TYPES },
    host: stringSchema(), port: { type: "integer", minimum: 0, maximum: 65535, description: "Zero applies only to direct configuration; proxy endpoints require 1 through 65535." },
    credentials: { ...objectSchema({ username: stringSchema(), password: stringSchema("Write input only; omitting the credentials object preserves the pair, an explicit object replaces it, and an empty object clears it.") }), required: [], additionalProperties: true,
      anyOf: [objectSchema({}), { ...objectSchema({ username: stringSchema() }), additionalProperties: true }, { ...objectSchema({ password: stringSchema() }), additionalProperties: true }]
    }
  }), required: [], additionalProperties: true };
}

function proxyProjectionSchema(): JsonObjectSchema {
  return { ...objectSchema({
    id: stringSchema(), name: stringSchema(), type: stringSchema(), host: stringSchema(), port: numberSchema(),
    username: stringSchema(), hasPassword: booleanSchema(), lastCheck: { ...objectSchema({}), additionalProperties: true }
  }), required: ["id", "type", "host", "port", "hasPassword"], additionalProperties: true };
}

function profileProjectionSchema(): JsonObjectSchema {
  return objectSchema({
    id: stringSchema(),
    name: stringSchema(),
    status: stringSchema(),
    references: {
      ...objectSchema({
        workspaceId: stringSchema(), fingerprintId: stringSchema(), browserStorageId: stringSchema(),
        proxyId: stringSchema(), runtimeSettingsId: stringSchema()
      }),
      required: ["fingerprintId", "browserStorageId", "proxyId", "runtimeSettingsId"]
    },
    createdAt: stringSchema(),
    updatedAt: stringSchema(),
    availableActions: arraySchema({ type: "string", enum: ["launch", "stop"] })
  });
}

function profileOperationSchema(): JsonObjectSchema {
  return objectSchema({ profileId: stringSchema(), profile: profileProjectionSchema(), status: stringSchema() });
}

function objectSchema(properties: Readonly<Record<string, JsonSchema>>): JsonObjectSchema {
  return {
    type: "object",
    required: Object.keys(properties),
    additionalProperties: false,
    properties
  };
}

function browserActionStringSchema(field: "selector" | "text" | "url" | "expression", empty = false, description?: string): JsonSchema {
  return { type: "string", maxLength: PROFILE_BROWSER_ACTION_LIMITS[field], minLength: empty ? 0 : 1, description };
}

function browserJsonValueSchema(): JsonSchema {
  return {
    anyOf: [stringSchema(), numberSchema(), booleanSchema(), { type: "null" }, { type: "array" }, { type: "object", additionalProperties: true, properties: {} }],
    description: "Authorized JSON value, bounded to 16384 serialized UTF-8 bytes; excluded from audit persistence."
  };
}

function stringSchema(description?: string): JsonSchema {
  return { type: "string", description };
}

function numberSchema(description?: string): JsonSchema {
  return { type: "number", description };
}

function booleanSchema(description?: string): JsonSchema {
  return { type: "boolean", description };
}

function arraySchema(items: JsonSchema): JsonSchema {
  return { type: "array", items };
}

function literalSchema(value: string): JsonSchema {
  return { type: "string", enum: [value] };
}
