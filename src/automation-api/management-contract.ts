import { PROFILE_ANNOTATION_REDACTION_PATHS } from "../profile-core/index.js";
import { RUNTIME_SETTINGS_REDACTION_PATHS } from "../runtime-settings/index.js";
import { managementEndpoint, resourceBoundary } from "./definition-builders.js";
import { AUTOMATION_API_NAMESPACE, type LocalManagementApiContract, type LocalManagementResourceBoundary } from "./model.js";

export function buildLocalManagementApiContract(): LocalManagementApiContract {
  const resources = buildLocalManagementResources();

  const endpoints = [
    managementEndpoint("POST", "/profiles/{profileId}/export", "profiles", "profile.export", ["management:read", "profile:read", "management:write", "profile:write", "fingerprint:read"], ["Profile Core", "Fingerprint Core", "Browser Storage", "Browser Bridge", "Runtime Adapter", "Diagnostics Center"], "profile", "profile.export"),
    managementEndpoint("POST", "/profiles/import-preview", "profiles", "profile.importPreview", ["management:read", "profile:read"], ["Profile Core", "Fingerprint Core", "Browser Storage", "Runtime Adapter"], "profile", "profile.import_preview"),
    managementEndpoint("POST", "/profiles/import", "profiles", "profile.import", ["management:write", "profile:write", "fingerprint:write"], ["Profile Core", "Fingerprint Core", "Browser Storage", "Proxy Core", "Runtime Settings", "Browser Bridge", "Runtime Adapter", "Diagnostics Center"], "profile", "profile.import"),
    managementEndpoint("GET", "/profiles", "profiles", "profile.list", ["management:read", "profile:read"], ["Profile Core"], "profile", "profile.list"),
    managementEndpoint("POST", "/profiles", "profiles", "profile.create", ["management:write", "profile:write"], ["Profile Core"], "profile", "profile.create"),
    managementEndpoint("PATCH", "/profiles/{profileId}", "profiles", "profile.update", ["management:write", "profile:write"], ["Profile Core"], "profile", "profile.update"),
    managementEndpoint("DELETE", "/profiles/{profileId}", "profiles", "profile.delete", ["management:write", "profile:write"], ["Profile Core", "Runtime Adapter", "Proxy Core", "Diagnostics Center"], "profile", "profile.delete"),
    managementEndpoint("POST", "/profiles/{profileId}/launch", "profiles", "profile.launch", ["management:write", "launch:run"], ["Profile Core", "Browser Bridge", "Runtime Adapter", "Diagnostics Center"], "launch", "profile.launch"),
    managementEndpoint("POST", "/profiles/{profileId}/stop", "profiles", "profile.stop", ["management:write", "launch:run"], ["Profile Core", "Runtime Adapter", "Diagnostics Center"], "launch", "profile.stop"),
    managementEndpoint("GET", "/fingerprints", "fingerprints", "fingerprint.list", ["management:read", "fingerprint:read"], ["Fingerprint Core"], "fingerprint", "fingerprint.list"),
    managementEndpoint("POST", "/fingerprints", "fingerprints", "fingerprint.create", ["management:write", "fingerprint:write"], ["Fingerprint Core"], "fingerprint", "fingerprint.create"),
    managementEndpoint("DELETE", "/fingerprints/{fingerprintId}", "fingerprints", "fingerprint.delete", ["management:write", "fingerprint:write"], ["Profile Core", "Fingerprint Core"], "fingerprint", "fingerprint.delete"),
    managementEndpoint("PATCH", "/fingerprints/{fingerprintId}", "fingerprints", "fingerprint.update", ["management:write", "fingerprint:write"], ["Fingerprint Core"], "fingerprint", "fingerprint.update"),
    managementEndpoint("GET", "/fingerprint-templates", "fingerprintTemplates", "fingerprintTemplate.list", ["management:read", "fingerprint:read"], ["Fingerprint Core"], "fingerprint", "fingerprint_template.list"),
    managementEndpoint("GET", "/browser-storage", "browserStorage", "browserStorage.list", ["management:read"], ["Browser Storage"], "storage", "browser_storage.list"),
    managementEndpoint("GET", "/browser-storage/{browserStorageId}", "browserStorage", "browserStorage.read", ["management:read"], ["Browser Storage"], "storage", "browser_storage.read"),
    managementEndpoint("POST", "/browser-storage/{browserStorageId}/snapshots", "browserStorage", "browserStorage.saveSnapshot", ["management:write"], ["Browser Storage"], "storage", "browser_storage.save_snapshot"),
    managementEndpoint("POST", "/browser-storage/{browserStorageId}/cookie-transfer", "browserStorage", "browserStorage.convertTransfer", ["management:read"], ["Browser Storage"], "storage", "browser_storage.convert_transfer"),
    managementEndpoint("PATCH", "/browser-storage/{browserStorageId}/snapshots/{snapshotId}", "browserStorage", "browserStorage.renameSnapshot", ["management:write"], ["Browser Storage"], "storage", "browser_storage.rename_snapshot"),
    managementEndpoint("DELETE", "/browser-storage/{browserStorageId}/snapshots/{snapshotId}", "browserStorage", "browserStorage.deleteSnapshot", ["management:write"], ["Browser Storage"], "storage", "browser_storage.delete_snapshot"),
    managementEndpoint("POST", "/browser-storage/{browserStorageId}/import-cookies", "browserStorage", "browserStorage.importCookies", ["management:write"], ["Browser Storage", "Runtime Adapter"], "storage", "browser_storage.import_cookies"),
    managementEndpoint("POST", "/browser-storage/{browserStorageId}/export-cookies", "browserStorage", "browserStorage.exportCookies", ["management:read"], ["Browser Storage", "Runtime Adapter"], "storage", "browser_storage.export_cookies"),
    managementEndpoint("POST", "/browser-storage/{browserStorageId}/clear", "browserStorage", "browserStorage.clear", ["management:write"], ["Browser Storage", "Runtime Adapter"], "storage", "browser_storage.clear"),
    managementEndpoint("GET", "/proxies", "proxies", "proxy.list", ["management:read"], ["Proxy Core"], "proxy", "proxy.list"),
    managementEndpoint("POST", "/proxies", "proxies", "proxy.create", ["management:write"], ["Proxy Core"], "proxy", "proxy.create"),
    managementEndpoint("PATCH", "/proxies/{proxyId}", "proxies", "proxy.update", ["management:write"], ["Proxy Core"], "proxy", "proxy.update"),
    managementEndpoint("DELETE", "/proxies/{proxyId}", "proxies", "proxy.delete", ["management:write"], ["Proxy Core"], "proxy", "proxy.delete"),
    managementEndpoint("POST", "/proxies/{proxyId}/check", "proxies", "proxy.check", ["management:write"], ["Proxy Core", "Diagnostics Center"], "proxy", "proxy.check"),
    managementEndpoint("POST", "/profiles/{profileId}/proxy", "proxies", "profile.proxy.bind", ["management:write", "profile:write"], ["Profile Core", "Proxy Core"], "proxy", "profile.proxy.bind"),
    managementEndpoint("GET", "/runtime-settings", "runtimeSettings", "runtimeSettings.list", ["management:read"], ["Runtime Settings"], "settings", "runtime_settings.list"),
    managementEndpoint("PATCH", "/runtime-settings/{runtimeSettingsId}", "runtimeSettings", "runtimeSettings.update", ["management:write"], ["Runtime Settings"], "settings", "runtime_settings.update"),
    managementEndpoint("GET", "/diagnostics", "diagnostics", "diagnostics.list", ["management:read", "diagnostics:read"], ["Diagnostics Center"], "diagnostics", "diagnostics.list"),
    managementEndpoint("GET", "/launch-logs", "launchLogs", "launchLog.listAll", ["management:read"], ["Diagnostics Center", "Persistence Infrastructure"], "launch", "launch_log.list_all"),
    managementEndpoint("GET", "/audit-events", "auditEvents", "auditEvent.listAll", ["management:read"], ["Diagnostics Center", "Persistence Infrastructure"], "audit", "audit_event.list_all"),
    managementEndpoint("GET", "/profiles/{profileId}/diagnostics", "diagnostics", "diagnostics.read", ["management:read", "diagnostics:read"], ["Diagnostics Center"], "diagnostics", "diagnostics.read"),
    managementEndpoint("POST", "/profiles/{profileId}/diagnostics", "diagnostics", "diagnostics.run", ["management:write", "diagnostics:run"], ["Profile Core", "Browser Bridge", "Diagnostics Center"], "diagnostics", "diagnostics.run"),
    managementEndpoint("GET", "/profiles/{profileId}/runtime-status", "profiles", "profile.runtimeStatus", ["management:read"], ["Profile Core", "Runtime Adapter"], "launch", "profile.runtime_status"),
    managementEndpoint("GET", "/profiles/{profileId}/launch-logs", "launchLogs", "launchLog.list", ["management:read"], ["Diagnostics Center", "Persistence Infrastructure"], "launch", "launch_log.list"),
    managementEndpoint("GET", "/profiles/{profileId}/audit-events", "auditEvents", "auditEvent.list", ["management:read"], ["Diagnostics Center", "Persistence Infrastructure"], "audit", "audit_event.list")
    ];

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
      operations: endpoints.filter(endpoint => endpoint.method === "POST").map(endpoint => endpoint.operationId)
    },
    compatibility: {
      breakingChangesRequireNamespaceChange: true,
      additiveFieldsAllowed: true,
      rawCarrierActionsExposed: false
    },
    resources,
    endpoints
  };
}

export function buildLocalManagementResources(): readonly LocalManagementResourceBoundary[] {
  return [
    resourceBoundary("profiles", "Profile Core", "/profiles", "id", "profile:read", "profile:write", "profiles", ["references.proxyId", "notes", ...PROFILE_ANNOTATION_REDACTION_PATHS, ...RUNTIME_SETTINGS_REDACTION_PATHS, "initialCookies", "quickProxy.url"], "profile"),
    resourceBoundary("fingerprints", "Fingerprint Core", "/fingerprints", "id", "fingerprint:read", "fingerprint:write", "fingerprints", [], "fingerprint"),
    resourceBoundary("fingerprintTemplates", "Fingerprint Core", "/fingerprint-templates", "id", "fingerprint:read", undefined, "fingerprints", [], "fingerprint"),
    resourceBoundary("browserStorage", "Browser Storage", "/browser-storage", "id", "management:read", "management:write", "browserStorage", ["cookies.value", "sessionData.value"], "storage"),
    resourceBoundary("proxies", "Proxy Core", "/proxies", "id", "management:read", "management:write", "proxies", ["credentials.password"], "proxy"),
    resourceBoundary("runtimeSettings", "Runtime Settings", "/runtime-settings", "id", "management:read", "management:write", "runtimeSettings", ["paths.chromiumSourceRoot", "paths.chromiumBuildOutputRoot", "paths.productExecutablePath", "paths.executablePath", "paths.userDataRoot", ...RUNTIME_SETTINGS_REDACTION_PATHS], "settings"),
    resourceBoundary("diagnostics", "Diagnostics Center", "/diagnostics", "id", "diagnostics:read", "diagnostics:run", "diagnosticReports", ["network", "cookies"], "diagnostics"),
    resourceBoundary("launchLogs", "Diagnostics Center", "/launch-logs", "id", "management:read", undefined, "auditEvents", ["runtime.userDataDir"], "launch"),
    resourceBoundary("auditEvents", "Diagnostics Center", "/audit-events", "id", "management:read", undefined, "auditEvents", ["payload"], "audit")
  ];
}
