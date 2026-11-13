import { buildAgentToolApiContract, buildAgentToolDefinitions } from "./agent-contract.js";
import { buildBrowserControlApiContract } from "./browser-control-contract.js";
import { auditPolicy, operation } from "./definition-builders.js";
import { buildLocalManagementApiContract } from "./management-contract.js";
import { AUTOMATION_API_NAMESPACE, AUTOMATION_API_SCHEMA_VERSION, type AutomationApiCapabilities, type AutomationApiOperation, type AutomationAuditRecord } from "./model.js";
import { arraySchema, literalSchema, numberSchema, objectSchema, profileOperationSchema, profileProjectionSchema, proxyInputSchema, proxyProjectionSchema, stringSchema } from "./schema-builders.js";
import { buildSdkContractExamples } from "./sdk-examples.js";
import { PROXY_CHECK_KINDS, PROXY_CHECK_LIMITS } from "../proxy-core/index.js";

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
      id: "profile.delete", surface: "management", method: "DELETE",
      path: `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}`,
      scopes: ["management:write", "profile:write"], risk: "high",
      routeThrough: ["Profile Core", "Runtime Adapter", "Proxy Core", "Diagnostics Center"],
      requestSchema: objectSchema({}), responseSchema: objectSchema({ result: objectSchema({ id: stringSchema(), status: stringSchema() }) }),
      audit: auditPolicy("profile", "profile.delete", [])
    }),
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
      id: "fingerprint.delete", surface: "management", method: "DELETE",
      path: `${AUTOMATION_API_NAMESPACE}/fingerprints/{fingerprintId}`,
      scopes: ["management:write", "fingerprint:write"], risk: "high",
      routeThrough: ["Profile Core", "Fingerprint Core"],
      requestSchema: objectSchema({}), responseSchema: objectSchema({ result: objectSchema({ id: stringSchema(), status: stringSchema() }) }),
      audit: auditPolicy("fingerprint", "fingerprint.delete", [])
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
