import { buildAutomationApiCapabilities } from "./capabilities.js";
import { AUTOMATION_API_NAMESPACE, type AutomationApiScope, type AutomationProfilePort, AutomationRouteUnavailableError, type LocalAutomationRequest, type LocalAutomationResponse, type LocalAutomationServiceOptions } from "./model.js";
import { ok, profileOperationResponse, requirePort } from "./responses.js";
import { parseProfileBrowserAction } from "../profile-core/index.js";

export type LocalRoute = {
  readonly operationId: string;
  readonly requiredScopes: readonly AutomationApiScope[];
  readonly handle: (
    options: LocalAutomationServiceOptions,
    request: LocalAutomationRequest,
    responseHeaders: Readonly<Record<string, string>>
  ) => Promise<LocalAutomationResponse>;
};

export function routeLocalAutomationRequest(request: LocalAutomationRequest): LocalRoute | undefined {
  const profileExport = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/export`);
  if (request.method === "POST" && profileExport) return {
    operationId: "profile.export", requiredScopes: ["management:read", "profile:read", "management:write", "profile:write", "fingerprint:read"],
    handle: async (options, input, headers) => ok(200, headers, { result: await requirePort(options.profilePort.exportProfile, "Profile Core")(profileExport.profileId, input.body) })
  };
  if (request.method === "POST" && request.path === `${AUTOMATION_API_NAMESPACE}/profiles/import-preview`) return {
    operationId: "profile.importPreview", requiredScopes: ["management:read", "profile:read"],
    handle: async (options, input, headers) => ok(200, headers, { result: await requirePort(options.profilePort.previewProfileImport, "Profile Core")(input.body) })
  };
  if (request.method === "POST" && request.path === `${AUTOMATION_API_NAMESPACE}/profiles/import`) return {
    operationId: "profile.import", requiredScopes: ["management:write", "profile:write", "fingerprint:write"],
    handle: async (options, input, headers) => ok(201, headers, { result: await requirePort(options.profilePort.importProfile, "Profile Core")(input.body) })
  };
  if (request.method === "GET" && request.path === `${AUTOMATION_API_NAMESPACE}/fingerprint-templates`) {
    return {
      operationId: "fingerprintTemplate.list",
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
        items: await requirePort(requirePort(options.operationalEvidencePort, "Diagnostics Center").listAllLaunchLogs, "Diagnostics Center")()
      })
    };
  }

  if (request.method === "GET" && request.path === `${AUTOMATION_API_NAMESPACE}/audit-events`) {
    return {
      operationId: "auditEvent.listAll",
      requiredScopes: ["management:read"],
      handle: async (options, _request, responseHeaders) => ok(200, responseHeaders, {
        items: await requirePort(requirePort(options.operationalEvidencePort, "Diagnostics Center").listAllAuditEvents, "Diagnostics Center")()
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
  if (request.method === "DELETE" && profileUpdate) {
    return {
      operationId: "profile.delete",
      requiredScopes: ["management:write", "profile:write"],
      handle: async (options, _request, responseHeaders) => {
        await requirePort(options.profilePort?.deleteProfile, "Profile Core")(profileUpdate.profileId);
        return ok(200, responseHeaders, { result: { id: profileUpdate.profileId, status: "deleted" } });
      }
    };
  }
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
        fingerprint: await requirePort(requirePort(options.fingerprintPort, "Fingerprint Core").create, "Fingerprint Core")(requestInput.body === undefined ? {} : requestInput.body)
      })
    };
  }

  const fingerprintUpdate = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/fingerprints/{fingerprintId}`);
  if (request.method === "DELETE" && fingerprintUpdate) {
    return {
      operationId: "fingerprint.delete",
      requiredScopes: ["management:write", "fingerprint:write"],
      handle: async (options, _request, responseHeaders) => ok(200, responseHeaders, {
        result: await requirePort(requirePort(options.fingerprintPort, "Fingerprint Core").delete, "Fingerprint Core")(fingerprintUpdate.fingerprintId)
      })
    };
  }
  if (request.method === "PATCH" && fingerprintUpdate) {
    return {
      operationId: "fingerprint.update",
      requiredScopes: ["management:write", "fingerprint:write"],
      handle: async (options, requestInput, responseHeaders) => ok(200, responseHeaders, {
        fingerprint: await requirePort(options.fingerprintPort, "Fingerprint Core").update(fingerprintUpdate.fingerprintId, requestInput.body === undefined ? {} : requestInput.body)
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
      requiredScopes: ["management:write", "profile:write"],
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

  const cookieTransfer = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/browser-storage/{browserStorageId}/cookie-transfer`);
  if (request.method === "POST" && cookieTransfer) {
    return {
      operationId: "browserStorage.convertTransfer",
      requiredScopes: ["management:read"],
      handle: async (options, requestInput, responseHeaders) => ok(200, responseHeaders, {
        transfer: await requirePort(requirePort(options.browserStoragePort, "Browser Storage").convertTransfer, "Browser Storage")(cookieTransfer.browserStorageId, requestInput.body ?? {})
      })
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

  const browserStorageSnapshotItem = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/browser-storage/{browserStorageId}/snapshots/{snapshotId}`);
  if (request.method === "PATCH" && browserStorageSnapshotItem) {
    return {
      operationId: "browserStorage.renameSnapshot",
      requiredScopes: ["management:write"],
      handle: async (options, requestInput, responseHeaders) => ok(200, responseHeaders, {
        snapshot: await requirePort(requirePort(options.browserStoragePort, "Browser Storage").renameSnapshot, "Browser Storage")(browserStorageSnapshotItem.browserStorageId, browserStorageSnapshotItem.snapshotId, requestInput.body ?? {})
      })
    };
  }
  if (request.method === "DELETE" && browserStorageSnapshotItem) {
    return {
      operationId: "browserStorage.deleteSnapshot",
      requiredScopes: ["management:write"],
      handle: async (options, _requestInput, responseHeaders) => ok(200, responseHeaders, {
        result: await requirePort(requirePort(options.browserStoragePort, "Browser Storage").deleteSnapshot, "Browser Storage")(browserStorageSnapshotItem.browserStorageId, browserStorageSnapshotItem.snapshotId)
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
        runtimeSettings: await requirePort(options.runtimeSettingsPort, "Runtime Settings").update(runtimeSettingsUpdate.runtimeSettingsId, requestInput.body === undefined ? {} : requestInput.body)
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
      handle: async (options, _request, responseHeaders) => ok(200, responseHeaders, { launchLogs: await requirePort(options.operationalEvidencePort, "Diagnostics Center").listLaunchLogs(launchLogs.profileId) })
    };
  }

  const auditEvents = matchPath(request.path, `${AUTOMATION_API_NAMESPACE}/profiles/{profileId}/audit-events`);
  if (request.method === "GET" && auditEvents) {
    return {
      operationId: "auditEvent.list",
      requiredScopes: ["management:read"],
      handle: async (options, _request, responseHeaders) => ok(200, responseHeaders, { auditEvents: await requirePort(options.operationalEvidencePort, "Diagnostics Center").listAuditEvents(auditEvents.profileId) })
    };
  }

  return undefined;
}

export function assertProfileCreateBody(body: unknown): Parameters<AutomationProfilePort["createProfile"]>[0] {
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
    runtimeSettingsId: stringField(record, "runtimeSettingsId"),
    ...(record.annotations !== undefined ? { annotations: record.annotations } : {}),
    ...(record.startupUrl !== undefined ? { startupUrl: record.startupUrl } : {}),
    ...(record.initialCookies !== undefined ? { initialCookies: record.initialCookies } : {}),
    ...(record.quickProxy !== undefined ? { quickProxy: record.quickProxy } : {})
  };
}

export function assertProfileUpdateBody(body: unknown): NonNullable<Parameters<NonNullable<AutomationProfilePort["updateProfile"]>>[1]> {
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
    annotations?: unknown;
    startupUrl?: unknown;
    initialCookies?: unknown;
    quickProxy?: unknown;
    proxyMode?: "direct";
  } = {};

  for (const field of ["name", "fingerprintId", "browserStorageId", "proxyId", "runtimeSettingsId"] as const) {
    if (record[field] !== undefined) {
      update[field] = stringField(record, field);
    }
  }

  if (record.annotations !== undefined) update.annotations = record.annotations;
  if (record.startupUrl !== undefined) update.startupUrl = record.startupUrl;
  if (record.initialCookies !== undefined) update.initialCookies = record.initialCookies;
  if (record.quickProxy !== undefined) update.quickProxy = record.quickProxy;
  if (record.proxyMode !== undefined) {
    if (record.proxyMode !== "direct") throw new Error("Profile proxyMode must be direct.");
    update.proxyMode = "direct";
  }

  return update;
}

export function bodyRecord(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object") {
    throw new Error("Request body must be an object.");
  }

  return body as Record<string, unknown>;
}

export function stringField(record: Record<string, unknown>, field: string): string {
  const value = record[field];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Profile create request requires ${field}.`);
  }

  return value;
}

export function matchPath(path: string, pattern: string): Readonly<Record<string, string>> | undefined {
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
