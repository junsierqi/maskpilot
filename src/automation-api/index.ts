export {
  automationApiModule,
  AUTOMATION_API_SCHEMA_VERSION,
  AUTOMATION_API_NAMESPACE,
  type AutomationApiSurface,
  type AutomationApiOperationStatus,
  type AutomationApiRisk,
  type AutomationApiMethod,
  type AutomationApiScope,
  type AutomationModuleRoute,
  type LocalManagementResourceId,
  type BrowserControlActionName,
  type JsonObjectSchema,
  type JsonSchema,
  type AutomationApiOperation,
  type AutomationAuditPolicy,
  type AutomationApiCapabilities,
  type AgentToolName,
  type AgentToolDefinition,
  type AutomationError,
  type AutomationErrorResponse,
  type LocalManagementResourceBoundary,
  type LocalManagementApiContract,
  type BrowserControlActionDefinition,
  type BrowserControlApiContract,
  type AgentToolApiContract,
  type SdkExampleKind,
  type SdkContractExample,
  type LocalAutomationRequest,
  type LocalAutomationResponse,
  type AutomationProfilePort,
  type AutomationFingerprintPort,
  type AutomationProxyPort,
  type AutomationBrowserStoragePort,
  type AutomationRuntimeSettingsPort,
  type AutomationDiagnosticsPort,
  type AutomationRuntimePort,
  type AutomationOperationalEvidencePort,
  type LocalAutomationServiceOptions,
  type LocalAutomationService,
  type AutomationAuditRecord,
  AutomationRouteUnavailableError,
  AutomationProfileProjectionUnavailableError,
  AutomationInputValidationError,
} from "./model.js";
export {
  buildAutomationApiCapabilities,
  buildAutomationApiOperations,
  createAutomationAuditRecord,
} from "./capabilities.js";
export {
  buildAgentToolDefinitions,
  buildAgentToolApiContract,
} from "./agent-contract.js";
export {
  buildLocalManagementApiContract,
} from "./management-contract.js";
export {
  buildBrowserControlApiContract,
} from "./browser-control-contract.js";
export {
  buildSdkContractExamples,
} from "./sdk-examples.js";
export {
  createLocalAutomationService,
  createInMemoryAutomationProfilePort,
} from "./local-service.js";
export {
  createAutomationErrorResponse,
} from "./responses.js";
export { createRequestLifecycle } from "./request-lifecycle.js";
