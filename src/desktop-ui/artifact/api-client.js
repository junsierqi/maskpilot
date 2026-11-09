(function () {
  function createClient(model, { requestTimeoutMs = 60000 } = {}) {
    if (!Number.isInteger(requestTimeoutMs) || requestTimeoutMs < 1 || requestTimeoutMs > 2147483647) throw new TypeError("Request timeout must be a positive supported millisecond value.");
    const uncertainRequests = new WeakSet();
    function unconfirmedReplyError(error) {
      const failure = error && (typeof error === "object" || typeof error === "function") ? error : new Error("The operation acknowledgement is unavailable.");
      uncertainRequests.add(failure);
      return failure;
    }
    async function requestJson(endpoint, options) {
      const connection = getLocalApiConnection();
      const controller = new AbortController();
      const callerSignal = options?.signal;
      const initiallyCancelled = Boolean(callerSignal?.aborted);
      const cancel = () => controller.abort(callerSignal.reason);
      if (callerSignal?.aborted) cancel();
      else callerSignal?.addEventListener("abort", cancel, { once: true });
      const timer = setTimeout(() => {
        const error = new Error("Local API response could not be confirmed before its deadline. Refresh before retrying.");
        error.name = "TimeoutError";
        controller.abort(error);
      }, requestTimeoutMs);
      let responseStatus;
      try {
        const response = await fetch(resolveApiEndpoint(endpoint, connection), {
          ...options,
          signal: controller.signal,
          headers: {
            Accept: "application/json",
            ...(options?.body ? { "Content-Type": "application/json" } : {}),
            [model.api.requestIdHeader]: `ui-${Date.now()}`,
            ...(options?.headers || {}),
            ...(connection?.token ? { [model.api.tokenHeader]: connection.token } : {})
          }
        });
        responseStatus = response.status;

        if (!response.ok) {
          const failure = await response.json().catch(() => {
            if (controller.signal.aborted) throw controller.signal.reason;
            return undefined;
          });
          const error = new Error(failure?.error?.message || `Automation API request failed: ${response.status}`);
          error.name = "AutomationApiRequestError";
          error.status = response.status;
          error.code = failure?.error?.code;
          error.details = failure?.error?.details;
          error.profile = failure?.profile;
          throw error;
        }
        return response.status === 204 ? {} : await response.json();
      } catch (error) {
        // Preserve the original error/cancellation identity without retaining it strongly.
        const callerCancelled = Boolean(callerSignal?.aborted);
        const failure = callerCancelled ? callerSignal.reason : error;
        if (!initiallyCancelled && failure && (typeof failure === "object" || typeof failure === "function")
            && (callerCancelled || failure.details?.outcome !== "not-started")
            && !(Number.isInteger(responseStatus) && responseStatus >= 400 && responseStatus < 500)) uncertainRequests.add(failure);
        throw failure;
      } finally {
        clearTimeout(timer);
        callerSignal?.removeEventListener("abort", cancel);
      }
    }

    function getLocalApiConnection() {
      return window.maskPilotDesktop?.getConnection?.();
    }

    function resolveApiEndpoint(endpoint, connection) {
      if (!connection?.url || /^https?:\/\//u.test(endpoint)) return endpoint;
      return `${connection.url}${endpoint.startsWith("/") ? "" : "/"}${endpoint}`;
    }

    function normalizeProjectionRows(payload) {
      const items = Array.isArray(payload)
        ? payload
        : payload?.profiles ?? payload?.fingerprints ?? payload?.proxies ?? payload?.reports ?? payload?.report ?? payload?.items ?? payload?.rows ?? payload?.records ?? payload?.data ?? [];

      const normalizedItems = Array.isArray(items) ? items : [items].filter(Boolean);

      return normalizedItems.map((item, index) => ({
        id: String(item.reportId ?? item.id ?? item.profileId ?? item.fingerprintId ?? item.proxyId ?? `row-${index + 1}`),
        name: String(item.name ?? item.title ?? item.id ?? item.profileId ?? `Record ${index + 1}`),
        groupLabel: String(item.annotations?.groupLabel ?? ""),
        platformLabel: String(item.annotations?.platformLabel ?? ""),
        loginUsername: String(item.annotations?.loginUsername ?? ""),
        notes: String(item.annotations?.notes ?? ""),
        startupUrl: String(item.startupUrl ?? ""),
        statusKey: statusKey(item.lastCheck?.status ?? item.status ?? item.state ?? item.acceptance?.status),
        availableActions: Array.isArray(item.availableActions) ? item.availableActions : [],
        runtimeAvailability: item.runtimeAvailability,
        configurationActions: item.configurationActions,
        proxyType: item.proxyType,
        fingerprintId: String(item.fingerprintId ?? item.references?.fingerprintId ?? ""),
        fingerprintName: String(item.fingerprintName ?? item.fingerprint?.name ?? item.fingerprintId ?? item.references?.fingerprintId ?? ""),
        proxyId: String(item.proxyId ?? item.references?.proxyId ?? ""),
        proxyName: String(item.proxyName ?? item.proxy?.name ?? item.proxyId ?? item.references?.proxyId ?? ""),
        browserStorageId: String(item.browserStorageId ?? item.references?.browserStorageId ?? ""),
        browserStorageName: String(item.browserStorageName ?? item.browserStorage?.name ?? item.browserStorageId ?? item.references?.browserStorageId ?? ""),
        runtimeSettingsId: String(item.runtimeSettingsId ?? item.references?.runtimeSettingsId ?? ""),
        runtimeName: String(item.runtimeName ?? item.runtimeSettings?.name ?? item.runtimeSettingsId ?? item.references?.runtimeSettingsId ?? ""),
        diagnosticsReportId: String(item.diagnostics?.reportId ?? ""),
        diagnosticsCreatedAt: String(item.diagnostics?.createdAt ?? ""),
        diagnosticsKey: statusKey(item.diagnosticsStatus ?? item.diagnostics?.status ?? item.acceptance?.status),
        profileId: String(item.profileId ?? item.profile?.id ?? ""),
        operation: String(item.operation ?? item.kind ?? item.type ?? ""),
        actor: String(item.actor ?? item.source ?? item.requestedBy ?? ""),
        action: String(item.action ?? item.operation ?? item.name ?? ""),
        scope: String(item.scope ?? item.resource ?? item.profileId ?? ""),
        type: item.type,
        host: item.host,
        port: item.port,
        country: String(item.country ?? item.geo?.country ?? ""),
        region: String(item.region ?? item.geo?.region ?? ""),
        city: String(item.city ?? item.geo?.city ?? ""),
        lastCheckStatus: String(item.lastCheck?.status ?? ""),
        lastCheckMessage: String(item.lastCheck?.message ?? ""),
        lastCheckLatencyMs: item.lastCheck?.latencyMs,
        lastCheckExitIp: String(item.lastCheck?.exitIp ?? ""),
        mode: item.mode,
        browserUiLocale: item.browserUiLocale,
        certificateErrorPolicy: item.certificateErrorPolicy,
        paths: item.paths,
        launchArgs: item.launchArgs,
        extensionPolicy: item.extensionPolicy,
        schema: item.schema,
        schemaMetadataFields: item.schemaMetadataFields,
        templateId: item.templateId,
        allowedCarriers: item.allowedCarriers,
        validation: item.validation,
        repairDraft: item.repairDraft,
        snapshots: item.snapshots,
        snapshotCount: item.snapshotCount,
        detailKey: "ui.panel.detail",
        diagnosticEvidence: Array.isArray(item.rows) ? item.rows : [],
        detailText: item.lastCheck?.message ?? item.message ?? item.detail ?? item.description ?? "",
        updatedAt: String(item.lastCheck?.checkedAt ?? item.updatedAt ?? item.createdAt ?? item.timestamp ?? "")
      }));
    }

    function statusKey(status) {
      const normalized = String(status ?? "unverified").toLowerCase();
      if (normalized === "passed") return "ui.status.ready";
      if (["created", "starting", "running", "stopping", "stopped", "crashed", "archived", "ready", "pending", "partial", "unverified", "failed"].includes(normalized)) return `ui.status.${normalized}`;
      return "ui.status.unverified";
    }

    /** A known Core receipt can advance runtime facts without inventing unavailable detail data. */
    function projectProfileCommand(previous, profile, expectedStatus, unavailableFields = []) {
      if (!previous || profile?.id !== previous.id || !["running", "stopped"].includes(expectedStatus)
          || typeof profile.name !== "string" || typeof profile.updatedAt !== "string" || !Number.isFinite(Date.parse(profile.updatedAt))
          || !profile.references || ["fingerprintId", "proxyId", "browserStorageId", "runtimeSettingsId"].some(key => typeof profile.references[key] !== "string")
          || !Array.isArray(profile.availableActions) || !profile.configurationActions || statusKey(profile.status) === "ui.status.unverified") return undefined;
      const outcome = profile.status === expectedStatus ? "succeeded" : profile.status === "failed" ? "failed" : "uncertain";
      const normalized = normalizeProjectionRows({ items: [profile] })[0];
      if (Date.parse(previous.updatedAt) > Date.parse(normalized.updatedAt)) return { row: previous, outcome };
      const row = { ...previous, name: normalized.name, groupLabel: normalized.groupLabel, platformLabel: normalized.platformLabel,
        loginUsername: normalized.loginUsername, notes: normalized.notes, statusKey: normalized.statusKey, updatedAt: normalized.updatedAt,
        runtimeAvailability: normalized.runtimeAvailability, configurationActions: { ...profile.configurationActions }, availableActions: [] };
      for (const [id, name] of [["fingerprintId", "fingerprintName"], ["proxyId", "proxyName"], ["browserStorageId", "browserStorageName"], ["runtimeSettingsId", "runtimeName"]]) {
        row[id] = normalized[id];
        if (previous[id] !== normalized[id]) { row[name] = normalized[name]; if (id === "proxyId") row.proxyType = normalized.proxyType; }
      }
      if (!unavailableFields.includes("runtimeSettings") && Object.hasOwn(profile, "startupUrl")) row.startupUrl = normalized.startupUrl;
      if (!unavailableFields.includes("proxy") && Object.hasOwn(profile, "proxyName")) { row.proxyName = normalized.proxyName; row.proxyType = normalized.proxyType; }
      if (!unavailableFields.includes("diagnostics") && profile.diagnostics) {
        row.diagnosticsKey = normalized.diagnosticsKey; row.diagnosticsReportId = normalized.diagnosticsReportId; row.diagnosticsCreatedAt = normalized.diagnosticsCreatedAt;
      }
      return { row, outcome };
    }

    function resolveEndpoint(endpoint, row) {
      if (!row) return endpoint;
      return endpoint
        .replaceAll("{profileId}", encodeURIComponent(row.id))
        .replaceAll("{fingerprintId}", encodeURIComponent(row.id))
        .replaceAll("{proxyId}", encodeURIComponent(row.id))
        .replaceAll("{browserStorageId}", encodeURIComponent(row.id))
        .replaceAll("{runtimeSettingsId}", encodeURIComponent(row.id));
    }

    return { requestJson, isRequestUncertain: error => uncertainRequests.has(error), unconfirmedReplyError, getLocalApiConnection, normalizeProjectionRows, statusKey, resolveEndpoint, projectProfileCommand };
  }

  window.MaskPilotDesktopClient = { createClient };
})();
