import {
  buildAgentToolDefinitions,
  buildAutomationApiCapabilities,
  buildAutomationApiOperations,
  createAutomationAuditRecord,
  type AgentToolDefinition,
  type AutomationApiCapabilities,
  type AutomationApiOperation,
  type AutomationAuditRecord
} from "../src/automation-api/index.js";

const capabilities = buildAutomationApiCapabilities();
const operations = buildAutomationApiOperations();
const agentTools = buildAgentToolDefinitions();

capabilities satisfies AutomationApiCapabilities;
operations satisfies readonly AutomationApiOperation[];
agentTools satisfies readonly AgentToolDefinition[];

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
