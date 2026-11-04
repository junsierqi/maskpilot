import {
  createInMemoryAutomationProfilePort,
  createLocalAutomationService,
  type AutomationBrowserStoragePort,
  type AutomationDiagnosticsPort,
  type AutomationFingerprintPort,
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
  async update(proxyId, input) {
    return { proxyId, input };
  },
  async delete(proxyId) {
    return { proxyId, status: "deleted" };
  },
  async check(proxyId, input) {
    return { proxyId, input };
  },
  async bindProfile(profileId, proxyId) {
    return { profileId, proxyId };
  }
};

const fingerprintPort: AutomationFingerprintPort = {
  async list() {
    return [{ id: "fingerprint-1", name: "Windows Chromium" }];
  },
  async update(fingerprintId, input) {
    return { fingerprintId, input };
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
    return { action: "pageState", status: "completed", data: { pageState: { url: "https://example.test/", title: "Fixture", readyState: "complete" } } };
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
  fingerprintPort,
  proxyPort,
  browserStoragePort,
  diagnosticsPort,
  runtimePort,
  operationalEvidencePort,
  tokenScopes: {
    token: ["discovery:read", "management:read", "management:write", "profile:read", "profile:write", "fingerprint:read", "fingerprint:write", "launch:run", "diagnostics:read", "diagnostics:run", "browser-control:run"]
  }
}) satisfies LocalAutomationService;

const service = createLocalAutomationService({
  profilePort: createInMemoryAutomationProfilePort(() => new Date("2026-01-01T00:00:00.000Z")),
  fingerprintPort,
  proxyPort,
  browserStoragePort,
  diagnosticsPort,
  runtimePort,
  operationalEvidencePort,
  tokenScopes: {
    token: ["discovery:read", "management:read", "management:write", "profile:read", "profile:write", "fingerprint:read", "fingerprint:write", "launch:run", "diagnostics:read", "diagnostics:run", "browser-control:run"]
  }
});

const headers = { "x-maskpilot-token": "token" };

const createProfile = await service.handle({
  method: "POST",
  path: "/v1/profiles",
  headers,
  body: {
    profile: {
      id: "profile-1",
      name: "Initial",
      fingerprintId: "fingerprint-1",
      browserStorageId: "browser-storage-1",
      proxyId: "proxy-1",
      runtimeSettingsId: "runtime-settings-1"
    }
  }
});

if (createProfile.status !== 201) {
  throw new Error("Expected profile.create to seed the profile for update route validation.");
}

const profileUpdate = await service.handle({
  method: "PATCH",
  path: "/v1/profiles/profile-1",
  headers,
  body: { profile: { name: "Updated Profile", proxyId: "proxy-1" } }
});

const fingerprintList = await service.handle({
  method: "GET",
  path: "/v1/fingerprints",
  headers
});

const fingerprintUpdate = await service.handle({
  method: "PATCH",
  path: "/v1/fingerprints/fingerprint-1",
  headers,
  body: { fingerprint: { name: "Updated Fingerprint" } }
});

const proxyUpdate = await service.handle({
  method: "PATCH",
  path: "/v1/proxies/proxy-1",
  headers,
  body: { proxy: { name: "Updated Proxy", type: "http", host: "127.0.0.1", port: 18080 } }
});

const proxyDelete = await service.handle({
  method: "DELETE",
  path: "/v1/proxies/proxy-1",
  headers
});

for (const [label, response] of [
  ["profile.update", profileUpdate],
  ["fingerprint.list", fingerprintList],
  ["fingerprint.update", fingerprintUpdate],
  ["proxy.update", proxyUpdate],
  ["proxy.delete", proxyDelete]
] as const) {
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`${label} route failed with status ${response.status}.`);
  }
}
