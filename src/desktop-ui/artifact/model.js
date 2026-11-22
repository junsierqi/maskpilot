window.MaskPilotDesktopModel = {
  module: "Desktop UI",
  source: "automation-api-projections",
  defaultLocale: "en",
  supportedLocales: ["en", "zh-CN"],
  api: {
    namespace: "/v1",
    requestIdHeader: "X-MaskPilot-Request-Id",
    tokenHeader: "X-MaskPilot-Token",
    source: "Automation API",
    timeoutMs: 5000
  },
  projectionEndpoints: {
    profiles: "/v1/profiles",
    fingerprintTemplates: "/v1/fingerprint-templates",
    fingerprints: "/v1/fingerprints",
    proxies: "/v1/proxies",
    browserStorage: "/v1/browser-storage",
    diagnostics: "/v1/diagnostics",
    runtimeSettings: "/v1/runtime-settings",
    launchLogs: "/v1/launch-logs",
    auditEvents: "/v1/audit-events"
  },
  navigation: [
    { id: "profiles", labelKey: "ui.views.profiles", resource: "profiles", icon: "profiles" },
    { id: "fingerprints", labelKey: "ui.views.fingerprints", resource: "fingerprints", icon: "fingerprints" },
    { id: "proxies", labelKey: "ui.views.proxies", resource: "proxies", icon: "proxies" },
    { id: "browserStorage", labelKey: "ui.views.browserStorage", resource: "browserStorage", icon: "storage" },
    { id: "diagnostics", labelKey: "ui.views.diagnostics", resource: "diagnostics", icon: "diagnostics" },
    { id: "logs", labelKey: "ui.views.logs", resource: "launchLogs", icon: "logs" },
    { id: "audit", labelKey: "ui.views.audit", resource: "auditEvents", icon: "audit" },
    { id: "settings", labelKey: "ui.views.settings", resource: "runtimeSettings", icon: "settings" }
  ],
  views: [
    { id: "profiles", titleKey: "ui.views.profiles", resource: "profiles", actions: ["profile.create", "profile.import", "profile.batchStart", "profile.batchStop", "profile.batchDiagnose"], emptyKey: "ui.empty.profiles" },
    { id: "fingerprints", titleKey: "ui.views.fingerprints", resource: "fingerprints", actions: [], emptyKey: "ui.empty.fingerprints" },
    { id: "proxies", titleKey: "ui.views.proxies", resource: "proxies", actions: ["proxy.create", "proxy.batchCheck"], emptyKey: "ui.empty.proxies" },
    { id: "browserStorage", titleKey: "ui.views.browserStorage", resource: "browserStorage", actions: ["browserStorage.importCookies", "browserStorage.exportCookies", "browserStorage.clear"], emptyKey: "ui.empty.browserStorage" },
    { id: "diagnostics", titleKey: "ui.views.diagnostics", resource: "diagnostics", actions: [], emptyKey: "ui.empty.diagnostics" },
    { id: "logs", titleKey: "ui.views.logs", resource: "launchLogs", actions: [], emptyKey: "ui.empty.logs" },
    { id: "audit", titleKey: "ui.views.audit", resource: "auditEvents", actions: [], emptyKey: "ui.empty.audit" },
    { id: "settings", titleKey: "ui.views.settings", resource: "runtimeSettings", actions: [], emptyKey: "ui.empty.settings" }
  ],
  actions: [
    { id: "profile.import", labelKey: "ui.actions.profile.import", icon: "upload", endpoint: "/v1/profiles/import", method: "POST", status: "active", requiresSelection: false },
    { id: "profile.export", labelKey: "ui.actions.profile.export", icon: "download", endpoint: "/v1/profiles/{profileId}/export", method: "POST", status: "active", requiresSelection: true },
    { id: "profile.create", labelKey: "ui.actions.profile.create", icon: "plus", endpoint: "/v1/profiles", method: "POST", status: "active", requiresSelection: false, editor: "profile" },
    { id: "profile.edit", labelKey: "ui.actions.profile.edit", icon: "edit", endpoint: "/v1/profiles/{profileId}", method: "PATCH", status: "active", requiresSelection: true, editor: "profile" },
    { id: "profile.delete", labelKey: "ui.actions.profile.delete", icon: "trash", endpoint: "/v1/profiles/{profileId}", method: "DELETE", status: "active", requiresSelection: true },
    { id: "profile.start", labelKey: "ui.actions.profile.start", icon: "play", endpoint: "/v1/profiles/{profileId}/launch", method: "POST", status: "active", requiresSelection: true },
    { id: "profile.stop", labelKey: "ui.actions.profile.stop", icon: "stop", endpoint: "/v1/profiles/{profileId}/stop", method: "POST", status: "active", requiresSelection: true },
    { id: "profile.diagnose", labelKey: "ui.actions.profile.diagnose", icon: "activity", endpoint: "/v1/profiles/{profileId}/diagnostics", method: "POST", status: "active", requiresSelection: true },
    { id: "profile.batchStart", labelKey: "ui.actions.profile.batchStart", icon: "play", endpoint: "/v1/profiles/{profileId}/launch", method: "POST", status: "active", requiresSelection: true, batch: true },
    { id: "profile.batchStop", labelKey: "ui.actions.profile.batchStop", icon: "stop", endpoint: "/v1/profiles/{profileId}/stop", method: "POST", status: "active", requiresSelection: true, batch: true },
    { id: "profile.batchDiagnose", labelKey: "ui.actions.profile.batchDiagnose", icon: "activity", endpoint: "/v1/profiles/{profileId}/diagnostics", method: "POST", status: "active", requiresSelection: true, batch: true },
    { id: "fingerprint.delete", labelKey: "ui.actions.fingerprint.delete", icon: "trash", endpoint: "/v1/fingerprints/{fingerprintId}", method: "DELETE", status: "active", requiresSelection: true },
    { id: "fingerprint.edit", labelKey: "ui.actions.fingerprint.edit", icon: "edit", endpoint: "/v1/fingerprints/{fingerprintId}", method: "PATCH", status: "active", requiresSelection: true, editor: "fingerprint" },
    { id: "proxy.create", labelKey: "ui.actions.proxy.create", icon: "plus", endpoint: "/v1/proxies", method: "POST", status: "active", requiresSelection: false, editor: "proxy" },
    { id: "proxy.edit", labelKey: "ui.actions.proxy.edit", icon: "edit", endpoint: "/v1/proxies/{proxyId}", method: "PATCH", status: "active", requiresSelection: true, editor: "proxy" },
    { id: "proxy.delete", labelKey: "ui.actions.proxy.delete", icon: "trash", endpoint: "/v1/proxies/{proxyId}", method: "DELETE", status: "active", requiresSelection: true },
    { id: "proxy.check", labelKey: "ui.actions.proxy.check", icon: "shield", endpoint: "/v1/proxies/{proxyId}/check", method: "POST", status: "active", requiresSelection: true },
    { id: "proxy.batchCheck", labelKey: "ui.actions.proxy.batchCheck", icon: "shield", endpoint: "/v1/proxies/{proxyId}/check", method: "POST", status: "active", requiresSelection: true, batch: true },
    { id: "browserStorage.importCookies", labelKey: "ui.actions.browserStorage.importCookies", icon: "upload", endpoint: "/v1/browser-storage/{browserStorageId}/import-cookies", method: "POST", status: "active", requiresSelection: true },
    { id: "browserStorage.exportCookies", labelKey: "ui.actions.browserStorage.exportCookies", icon: "download", endpoint: "/v1/browser-storage/{browserStorageId}/export-cookies", method: "POST", status: "active", requiresSelection: true },
    { id: "browserStorage.clear", labelKey: "ui.actions.browserStorage.clear", icon: "trash", endpoint: "/v1/browser-storage/{browserStorageId}/clear", method: "POST", status: "active", requiresSelection: true },
    { id: "settings.update", labelKey: "ui.actions.settings.update", icon: "save", endpoint: "/v1/runtime-settings/{runtimeSettingsId}", method: "PATCH", status: "active", requiresSelection: true },
    { id: "diagnostics.export", labelKey: "ui.actions.diagnostics.export", icon: "download", endpoint: "", method: "GET", status: "active", behavior: "ui-only", requiresSelection: false },
    { id: "diagnostics.compare", labelKey: "ui.actions.diagnostics.compare", icon: "compare", endpoint: "", method: "GET", status: "active", behavior: "ui-only", requiresSelection: true }
  ],
  statusPolls: [
    { id: "profiles.runtime", labelKey: "ui.statusPolls.profiles.runtime", endpoint: "/v1/profiles/{profileId}/runtime-status", intervalMs: 1000, viewIds: ["profiles", "diagnostics"] },
    { id: "diagnostics.reports", labelKey: "ui.statusPolls.diagnostics.reports", endpoint: "/v1/profiles/{profileId}/diagnostics", intervalMs: 5000, viewIds: ["diagnostics"] }
  ],
  profileWorkspace: {
    columns: [
      { id: "name", labelKey: "ui.profile.column.name" },
      { id: "status", labelKey: "ui.profile.column.status" },
      { id: "fingerprint", labelKey: "ui.profile.column.fingerprint" },
      { id: "proxy", labelKey: "ui.profile.column.proxy" },
      { id: "storage", labelKey: "ui.profile.column.storage" },
      { id: "runtime", labelKey: "ui.profile.column.runtime" },
      { id: "diagnostics", labelKey: "ui.profile.column.diagnostics" },
      { id: "updated", labelKey: "ui.profile.column.updated" },
      { id: "actions", labelKey: "ui.profile.column.actions" }
    ],
    summary: [
      { id: "total", labelKey: "ui.profile.summary.total" },
      { id: "running", labelKey: "ui.profile.summary.running" },
      { id: "stopped", labelKey: "ui.profile.summary.stopped" },
      { id: "unverified", labelKey: "ui.profile.summary.unverified" }
    ]
  },
  sampleRows: {
    profiles: [
      {
        id: "profile-1",
        name: "Research Desktop",
        statusKey: "ui.status.running",
        fingerprintId: "fingerprint-1",
        fingerprintName: "Windows Chrome 126",
        proxyId: "proxy-1",
        proxyName: "US West HTTP",
        browserStorageId: "browser-storage-1",
        browserStorageName: "Profile Cookies",
        runtimeSettingsId: "runtime-settings-1",
        runtimeName: "Packaged Chromium",
        diagnosticsKey: "ui.status.partial",
        detailKey: "ui.sample.profileDetail",
        updatedAt: "2026-06-18 22:40"
      },
      {
        id: "profile-2",
        name: "Clean Checkout",
        statusKey: "ui.status.stopped",
        fingerprintId: "fingerprint-1",
        fingerprintName: "Windows Chrome 126",
        proxyId: "",
        proxyName: "No proxy",
        browserStorageId: "browser-storage-1",
        browserStorageName: "Empty storage",
        runtimeSettingsId: "runtime-settings-1",
        runtimeName: "Packaged Chromium",
        diagnosticsKey: "ui.status.unverified",
        detailKey: "ui.sample.profileDetail",
        updatedAt: "2026-06-18 21:10"
      }
    ],
    fingerprints: [
      { id: "fingerprint-1", name: "Windows Chrome 126", statusKey: "ui.status.ready", detailKey: "ui.sample.fingerprintDetail", updatedAt: "2026-06-18 20:32" }
    ],
    proxies: [
      { id: "proxy-1", name: "US West HTTP", statusKey: "ui.status.ready", type: "http", host: "127.0.0.1", port: 18080, country: "US", region: "CO", city: "Denver", detailKey: "ui.sample.proxyDetail", updatedAt: "2026-06-18 20:45" },
      { id: "proxy-2", name: "Direct browser network", statusKey: "ui.status.unverified", type: "direct", host: "", port: "", country: "", region: "", city: "", detailKey: "ui.sample.proxyDetail", updatedAt: "" }
    ],
    browserStorage: [
      { id: "storage-1", name: "Profile Cookies", statusKey: "ui.status.ready", detailKey: "ui.sample.storageDetail", updatedAt: "2026-06-18 19:50" }
    ],
    diagnostics: [
      { id: "diagnostics-1", name: "Runtime Evidence", statusKey: "ui.status.unverified", detailKey: "ui.sample.diagnosticsDetail", updatedAt: "2026-06-18 22:42" }
    ],
    settings: [
      { id: "settings-1", name: "Chromium Headful", statusKey: "ui.status.ready", detailKey: "ui.sample.settingsDetail", updatedAt: "2026-06-18 18:20" }
    ],
    logs: [
      { id: "launch-1", profileId: "profile-1", name: "Launch Research Desktop", operation: "launch", statusKey: "ui.status.running", detailKey: "ui.sample.logDetail", updatedAt: "2026-06-18 22:41" }
    ],
    audit: [
      { id: "audit-1", profileId: "profile-1", actor: "Desktop UI / Local API", action: "profile.launch", scope: "profile:profile-1", name: "Profile launch action", statusKey: "ui.status.partial", detailKey: "ui.sample.auditDetail", updatedAt: "2026-06-18 22:43" }
    ]
  }
};
