import { sdkExample } from "./definition-builders.js";
import { AUTOMATION_API_NAMESPACE, type SdkContractExample } from "./model.js";
import { createAutomationErrorResponse } from "./responses.js";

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
