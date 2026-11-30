import "../scripts/artifacts/environment.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { tsImport } from "tsx/esm/api";
const { createLocalAutomationService, buildLocalManagementApiContract } = await tsImport("../src/automation-api/index.ts", import.meta.url);

test("whole Profile transfer routes enforce owner and fingerprint scopes before invoking ports", async () => {
  let calls = 0;
  const service = createLocalAutomationService({ tokenScopes: { reader: ["management:read", "profile:read"], writer: ["management:write", "profile:write"], blind: ["management:write", "profile:write", "fingerprint:read"], missingProfileRead: ["management:read", "management:write", "profile:write", "fingerprint:read"], missingManagementRead: ["profile:read", "management:write", "profile:write", "fingerprint:read"], full: ["management:read", "profile:read", "management:write", "profile:write", "fingerprint:read", "fingerprint:write"] },
    profilePort: { listProfiles: async () => [], createProfile: async () => { throw new Error("unused"); }, exportProfile: async id => { calls++; return { id }; }, previewProfileImport: async () => { calls++; return { preview: true }; }, importProfile: async () => { calls++; return { imported: true }; } } });
  const request = (path, token) => ({ method: "POST", path, headers: token ? { "x-maskpilot-token": token } : {}, body: { password: "fixture secret only", data: "untrusted" } });
  for (const path of ["/v1/profiles/source/export", "/v1/profiles/import", "/v1/profiles/import-preview"]) assert.equal(service.preflight(request(path)).status, 401);
  assert.equal((await service.handle(request("/v1/profiles/source/export", "writer"))).status, 403);
  for (const token of ["blind", "missingProfileRead", "missingManagementRead"]) {
    assert.equal(service.preflight(request("/v1/profiles/source/export", token)).status, 403);
    assert.equal((await service.handle(request("/v1/profiles/source/export", token))).status, 403);
  }
  assert.equal((await service.handle(request("/v1/profiles/import", "writer"))).status, 403);
  assert.equal(calls, 0);
  assert.equal(service.preflight(request("/v1/profiles/import-preview", "reader")), undefined);
  assert.equal(calls, 0, "preflight never invokes the operation");
  assert.equal((await service.handle(request("/v1/profiles/import-preview", "reader"))).status, 200);
  assert.equal((await service.handle(request("/v1/profiles/source/export", "full"))).status, 200);
  assert.equal((await service.handle(request("/v1/profiles/import", "full"))).status, 201);
  assert.equal(calls, 3);
  for (const id of ["profile.export", "profile.import", "profile.importPreview"]) {
    const endpoint = buildLocalManagementApiContract().endpoints.find(x => x.operationId === id);
    assert.ok(endpoint); assert.ok(endpoint.audit.redactFields.includes("password")); assert.ok(endpoint.audit.redactFields.includes("data"));
    if (id === "profile.export") for (const scope of ["management:read", "profile:read"]) assert.ok(endpoint.scopes.includes(scope));
  }
});
