import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";

test("management discovery matches dispatcher scopes, operation IDs and supported idempotency", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {buildLocalManagementApiContract} from './src/automation-api/management-contract.ts';
    import {routeLocalAutomationRequest} from './src/automation-api/routes.ts';
    const contract=buildLocalManagementApiContract();
    for(const endpoint of contract.endpoints) {
      const route=routeLocalAutomationRequest({method:endpoint.method,path:endpoint.path.replace(/\\{[^}]+\\}/g,'sample')});
      assert.ok(route,endpoint.path); assert.equal(route.operationId,endpoint.operationId,endpoint.path);
      assert.deepEqual(route.requiredScopes,endpoint.scopes,endpoint.path);
    }
    for(const resource of contract.resources) {
      assert.ok(contract.endpoints.some(endpoint=>endpoint.method==='GET'&&endpoint.path===resource.path),resource.id);
    }
    assert.deepEqual(contract.idempotency.operations,contract.endpoints.filter(endpoint=>endpoint.method==='POST').map(endpoint=>endpoint.operationId));
    for(const id of ['launchLogs','auditEvents']) {
      const resource=contract.resources.find(resource=>resource.id===id);
      assert.equal(resource.owner,'Diagnostics Center'); assert.equal(resource.persistenceDataset,'auditEvents');
    }
  `], { stdio: "pipe" });
});

test("actual authenticated capabilities describe reachable collections and safe evidence ownership", async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-discovery-"));
  let api;
  try {
    api = await startLocalApi(root);
    const response = await api.request("/v1/capabilities");
    assert.equal(response.status, 200);
    const contract = response.body.capabilities.localManagementApi;
    for (const path of ["/browser-storage", "/diagnostics", "/launch-logs", "/audit-events"]) {
      assert.ok(contract.endpoints.some(endpoint => endpoint.method === "GET" && endpoint.path === `/v1${path}`), path);
      const denied = await api.request(`/v1${path}`, { token: null });
      assert.equal(denied.status, 401, path);
      const allowed = await api.request(`/v1${path}`);
      assert.equal(allowed.status, 200, path);
      assert.ok(Array.isArray(allowed.body.items), path);
    }
    assert.equal(contract.resources.find(resource => resource.id === "launchLogs").owner, "Diagnostics Center");
    assert.equal(contract.idempotency.operations.includes("fingerprint.update"), false);
    assert.equal(contract.idempotency.operations.includes("fingerprint.create"), true);
  } finally {
    await api?.stop();
    await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
