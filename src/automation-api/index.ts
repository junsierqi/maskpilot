export const automationApiModule = "Automation API";
export const AUTOMATION_API_SCHEMA_VERSION = 1 as const;
export const AUTOMATION_API_NAMESPACE = "/v1" as const;

export type AutomationApiSurface = "management" | "browser-control" | "agent-tool" | "discovery";
export type AutomationApiOperationStatus = "available" | "planned";
export type AutomationApiRisk = "low" | "medium" | "high";
export type AutomationApiMethod = "GET" | "POST" | "PATCH" | "DELETE";
export type AutomationApiScope =
  | "discovery:read"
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
  | "Browser Bridge"
  | "Diagnostics Center"
  | "Desktop UI";

export interface JsonObjectSchema {
  readonly type: "object";
  readonly required?: readonly string[];
  readonly additionalProperties: boolean;
  readonly properties: Readonly<Record<string, JsonSchema>>;
}

export type JsonSchema =
  | JsonObjectSchema
  | {
      readonly type: "string" | "number" | "boolean" | "array";
      readonly enum?: readonly string[];
      readonly items?: JsonSchema;
      readonly description?: string;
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
  readonly category: "profile" | "fingerprint" | "launch" | "diagnostics" | "browser-control" | "agent";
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
}

export type AgentToolName =
  | "discoverCapabilities"
  | "createProfile"
  | "updateFingerprint"
  | "launchProfile"
  | "readDiagnostics"
  | "runDiagnostics"
  | "capturePageState";

export interface AgentToolDefinition {
  readonly name: AgentToolName;
  readonly operationId: string;
  readonly description: string;
  readonly requiresRunningProfile: boolean;
  readonly risk: AutomationApiRisk;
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
      modules: ["Profile Core", "Fingerprint Core", "Browser Bridge", "Diagnostics Center", "Desktop UI"]
    },
    operations,
    agentTools: buildAgentToolDefinitions()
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
      responseSchema: objectSchema({ profile: objectSchema({ id: stringSchema(), status: stringSchema() }) }),
      audit: auditPolicy("profile", "profile.create", ["profile.proxy.password", "profile.notes"])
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
      id: "profile.launch",
      surface: "management",
      method: "POST",
      path: `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/launch`,
      scopes: ["launch:run"],
      risk: "high",
      routeThrough: ["Profile Core", "Fingerprint Core", "Browser Bridge", "Diagnostics Center"],
      requestSchema: objectSchema({ profileId: stringSchema() }),
      responseSchema: objectSchema({
        profileId: stringSchema(),
        executionPlanId: stringSchema(),
        diagnosticsStatus: stringSchema()
      }),
      audit: auditPolicy("launch", "profile.launch", ["runtime.userDataDir"])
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
      path: `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/browser-control/page-state`,
      scopes: ["browser-control:run"],
      risk: "low",
      routeThrough: ["Profile Core", "Browser Bridge", "Diagnostics Center"],
      requestSchema: objectSchema({ profileId: stringSchema() }),
      responseSchema: objectSchema({ pageState: objectSchema({ url: stringSchema(), title: stringSchema() }) }),
      audit: auditPolicy("browser-control", "browser_control.page_state", [])
    })
  ];
}

export function buildAgentToolDefinitions(): readonly AgentToolDefinition[] {
  return [
    agentTool("discoverCapabilities", "capabilities.read", false, "low", objectSchema({ tool: literalSchema("discoverCapabilities") })),
    agentTool("createProfile", "profile.create", false, "medium", objectSchema({ tool: literalSchema("createProfile"), profile: objectSchema({}) })),
    agentTool(
      "updateFingerprint",
      "fingerprint.update",
      false,
      "medium",
      objectSchema({ tool: literalSchema("updateFingerprint"), fingerprintId: stringSchema(), fingerprint: objectSchema({}) })
    ),
    agentTool("launchProfile", "profile.launch", false, "high", objectSchema({ tool: literalSchema("launchProfile"), profileId: stringSchema() })),
    agentTool("readDiagnostics", "diagnostics.read", false, "low", objectSchema({ tool: literalSchema("readDiagnostics"), profileId: stringSchema() })),
    agentTool("runDiagnostics", "diagnostics.run", false, "medium", objectSchema({ tool: literalSchema("runDiagnostics"), profileId: stringSchema() })),
    agentTool(
      "capturePageState",
      "browserControl.pageState",
      true,
      "low",
      objectSchema({ tool: literalSchema("capturePageState"), profileId: stringSchema() })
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
  inputSchema: JsonObjectSchema
): AgentToolDefinition {
  return {
    name,
    operationId,
    description: `Run ${operationId} through MaskPilot product boundaries.`,
    requiresRunningProfile,
    risk,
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

function objectSchema(properties: Readonly<Record<string, JsonSchema>>): JsonObjectSchema {
  return {
    type: "object",
    required: Object.keys(properties),
    additionalProperties: false,
    properties
  };
}

function stringSchema(description?: string): JsonSchema {
  return { type: "string", description };
}

function numberSchema(description?: string): JsonSchema {
  return { type: "number", description };
}

function arraySchema(items: JsonSchema): JsonSchema {
  return { type: "array", items };
}

function literalSchema(value: AgentToolName): JsonSchema {
  return { type: "string", enum: [value] };
}
