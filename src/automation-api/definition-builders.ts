import { type AgentToolDefinition, type AgentToolName, AUTOMATION_API_NAMESPACE, AUTOMATION_API_SCHEMA_VERSION, type AutomationApiMethod, type AutomationApiOperation, type AutomationApiRisk, type AutomationApiScope, type AutomationAuditPolicy, type AutomationModuleRoute, type BrowserControlActionDefinition, type BrowserControlActionName, type JsonObjectSchema, type LocalManagementApiContract, type LocalManagementResourceBoundary, type LocalManagementResourceId, type SdkContractExample } from "./model.js";

export function operation(input: Omit<AutomationApiOperation, "status">): AutomationApiOperation {
  return {
    ...input,
    status: "available"
  };
}

export function agentTool(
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

export function auditPolicy(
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

export function browserControlAction(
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

export function sdkExample(input: Omit<SdkContractExample, "namespace" | "schemaVersion" | "sourceOfTruth">): SdkContractExample {
  return {
    ...input,
    namespace: AUTOMATION_API_NAMESPACE,
    schemaVersion: AUTOMATION_API_SCHEMA_VERSION,
    sourceOfTruth: "Automation API contract"
  };
}

export function resourceBoundary(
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

export function managementEndpoint(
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
      redactFields: ["profile.export", "profile.import", "profile.importPreview"].includes(operationId) ? ["password", "data", "result.data"] : operationId === "profile.create" || operationId === "profile.update" ? ["profile.initialCookies", "profile.quickProxy.url", "initialCookies", "quickProxy.url"] : []
    }
  };
}
