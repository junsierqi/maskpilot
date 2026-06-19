import {
  buildAgentToolDefinitions,
  buildAgentToolApiContract,
  buildAutomationApiCapabilities,
  buildBrowserControlApiContract,
  buildLocalManagementApiContract,
  buildSdkContractExamples,
  buildAutomationApiOperations,
  createInMemoryAutomationProfilePort,
  createLocalAutomationService,
  createAutomationErrorResponse,
  createAutomationAuditRecord,
  type AgentToolDefinition,
  type AgentToolApiContract,
  type AutomationApiCapabilities,
  type AutomationApiOperation,
  type AutomationAuditRecord,
  type AutomationErrorResponse,
  type BrowserControlApiContract,
  type LocalManagementApiContract,
  type SdkContractExample
} from "../src/automation-api/index.js";

const capabilities = buildAutomationApiCapabilities();
const operations = buildAutomationApiOperations();
const agentTools = buildAgentToolDefinitions();
const agentToolApi = buildAgentToolApiContract();
const browserControlApi = buildBrowserControlApiContract();
const localManagementApi = buildLocalManagementApiContract();
const sdkExamples = buildSdkContractExamples();
const service = createLocalAutomationService({
  profilePort: createInMemoryAutomationProfilePort(() => new Date("2026-01-01T00:00:00.000Z")),
  tokenScopes: {
    token: ["discovery:read", "management:read", "management:write", "profile:read", "profile:write"]
  },
  requestIdFactory: () => "request-1"
});

capabilities satisfies AutomationApiCapabilities;
operations satisfies readonly AutomationApiOperation[];
agentTools satisfies readonly AgentToolDefinition[];
agentToolApi satisfies AgentToolApiContract;
browserControlApi satisfies BrowserControlApiContract;
localManagementApi satisfies LocalManagementApiContract;
sdkExamples satisfies readonly SdkContractExample[];
capabilities.agentToolApi satisfies AgentToolApiContract;
capabilities.browserControlApi satisfies BrowserControlApiContract;
capabilities.localManagementApi satisfies LocalManagementApiContract;
capabilities.sdkExamples satisfies readonly SdkContractExample[];

await service.handle({
  method: "GET",
  path: "/v1/capabilities",
  headers: { "x-maskpilot-token": "token" }
});

const launchOperation = operations.find((operation) => operation.id === "profile.launch");

if (!launchOperation) {
  throw new Error("profile.launch operation must exist.");
}

const auditRecord = createAutomationAuditRecord({
  id: "audit-1",
  operation: launchOperation,
  actor: "agent",
  profileId: "profile-1",
  createdAt: new Date("2026-01-01T00:00:00.000Z")
});

auditRecord satisfies AutomationAuditRecord;

const errorResponse = createAutomationErrorResponse({
  code: "MP_AUTOMATION_FORBIDDEN",
  message: "Forbidden.",
  status: 403,
  requestId: "request-1"
});

errorResponse satisfies AutomationErrorResponse;
