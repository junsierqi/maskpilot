import {
  createInMemoryAutomationProfilePort,
  createLocalAutomationService,
  type AutomationBrowserStoragePort,
  type AutomationDiagnosticsPort,
  type AutomationOperationalEvidencePort,
  type AutomationProxyPort,
  type AutomationRuntimePort,
  type LocalAutomationService
} from "../src/automation-api/index.js";

const proxyPort: AutomationProxyPort = {
  async list() {
    return [];
  },
  async create(input) {
    return input;
  },
  async check(proxyId, input) {
    return { proxyId, input };
  },
  async bindProfile(profileId, proxyId) {
    return { profileId, proxyId };
  }
};

const browserStoragePort: AutomationBrowserStoragePort = {
  async read(browserStorageId) {
    return { browserStorageId };
  },
  async importCookies(browserStorageId, input) {
    return { browserStorageId, input };
  },
  async exportCookies(browserStorageId, input) {
    return { browserStorageId, input };
  },
  async clear(browserStorageId, input) {
    return { browserStorageId, input };
  }
};

const diagnosticsPort: AutomationDiagnosticsPort = {
  async read(profileId) {
    return [{ profileId }];
  },
  async run(profileId, input) {
    return { profileId, input };
  }
};

const runtimePort: AutomationRuntimePort = {
  async status(profileId) {
    return { profileId, status: "running" };
  },
  async control(profileId, input) {
    return { profileId, input };
  }
};

const operationalEvidencePort: AutomationOperationalEvidencePort = {
  async listLaunchLogs(profileId) {
    return [{ profileId }];
  },
  async listAuditEvents(profileId) {
    return [{ profileId }];
  }
};

createLocalAutomationService({
  profilePort: createInMemoryAutomationProfilePort(() => new Date("2026-01-01T00:00:00.000Z")),
  proxyPort,
  browserStoragePort,
  diagnosticsPort,
  runtimePort,
  operationalEvidencePort,
  tokenScopes: {
    token: ["discovery:read", "management:read", "management:write", "profile:read", "profile:write", "launch:run", "diagnostics:read", "diagnostics:run", "browser-control:run"]
  }
}) satisfies LocalAutomationService;
