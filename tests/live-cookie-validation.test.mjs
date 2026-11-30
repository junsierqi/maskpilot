import "../scripts/artifacts/environment.mjs";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("live Cookie validation preserves ownership, archives and complete-batch failure boundaries", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { parseLiveCookies, createBrowserStorageService, createBrowserStorageReference, createCookieSnapshot, createInMemoryBrowserStorageRepository } from "./src/browser-storage/index.ts";
    import { createLocalAutomationService, createInMemoryAutomationProfilePort } from "./src/automation-api/index.ts";
    const valid = { name: "session", value: "private-cookie-value", domain: "example.test", path: "/" };
    for (const input of [null, {}, Array(501).fill(valid), [null], [{ ...valid, name: "bad name" }], [{ ...valid, value: "bad;value" }], [{ ...valid, value: "x".repeat(4097) }], [{ ...valid, secure: "yes" }], [{ ...valid, sameSite: "unknown" }], [{ ...valid, sameSite: "None" }], [{ ...valid, domain: "https://example.test" }], [{ ...valid, domain: "a..test" }], [{ ...valid, domain: undefined, url: "file:///test" }], [{ ...valid, url: "http://other.test" }], [{ ...valid, path: "bad" }], [{ ...valid, expires: "invalid" }], [{ ...valid, expires: Infinity }], [{ ...valid, name: "__Secure-session" }], [{ ...valid, name: "__Host-session", secure: true }], [{ ...valid, partitionKey: "test" }]]) {
      assert.throws(() => parseLiveCookies(input), error => !error.message.includes("private-cookie-value"));
    }
    assert.equal(parseLiveCookies([{ ...valid, expires: "2030-01-01T00:00:00Z" }])[0].expires, 1893456000);
    assert.equal(parseLiveCookies([{ ...valid, expires: -1 }])[0].expires, undefined);
    assert.equal(parseLiveCookies([{ name: "__Host-session", value: "value", url: "https://example.test/", secure: true, path: "/", sameSite: "None" }])[0].secure, true);
    const repository = createInMemoryBrowserStorageRepository();
    const reference = createBrowserStorageReference({ id: "storage", profileId: "owner" });
    await repository.saveReference(reference);
    const snapshot = createCookieSnapshot({ id: "archive", name: "Archive", browserStorageId: "storage", profileId: "owner", cookies: [valid] });
    await repository.saveCookieSnapshot(snapshot);
    let calls = 0, shouldFail = false;
    const service = createBrowserStorageService({ repository, runtime: {
      async importCookies() { calls++; }, async exportCookies() { return [valid]; },
      async clear(plan) { calls++; if (shouldFail) throw new Error("runtime unavailable"); return { planId: plan.id, profileId: plan.profileId, operation: plan.operation, areas: plan.areas, status: "completed" }; }
    } });
    await assert.rejects(service.importCookies({ reference, cookies: [valid, { ...valid, name: "bad name" }] }));
    assert.equal(calls, 0);
    await assert.rejects(service.importCookies({ reference: { ...reference, profileId: "foreign" }, cookies: [valid] }));
    assert.equal(calls, 0);
    await assert.rejects(service.clear({ reference, areas: ["cookies", "cache"] }));
    assert.equal(calls, 0);
    assert.equal((await service.clear({ reference, areas: ["cookies"] })).status, "completed");
    shouldFail = true;
    await assert.rejects(service.clear({ reference, areas: ["cookies"] }), /runtime unavailable/);
    assert.deepEqual(await repository.readReference("storage"), reference);
    assert.deepEqual(await repository.listCookieSnapshots("owner"), [snapshot]);
    assert.equal((await service.listSnapshots("owner"))[0].cookies[0].value, "[REDACTED]");
    let portCalls = 0;
    const api = createLocalAutomationService({ profilePort: createInMemoryAutomationProfilePort(), tokenScopes: { limited: ["discovery:read"], writer: ["management:write"], reader: ["management:read"] }, browserStoragePort: {
      async importCookies() { portCalls++; return {}; }, async exportCookies() { portCalls++; return {}; }, async clear() { portCalls++; return {}; }
    } });
    for (const [action, wrong, allowed] of [["import-cookies", "reader", "writer"], ["clear", "reader", "writer"], ["export-cookies", "writer", "reader"]]) {
      const path = "/v1/browser-storage/storage/" + action;
      for (const token of ["limited", wrong]) assert.equal((await api.handle({ method: "POST", path, body: {}, headers: { "x-maskpilot-token": token } })).status, 403);
      const before = portCalls;
      assert.equal((await api.handle({ method: "POST", path, body: {}, headers: { "x-maskpilot-token": allowed } })).status < 300, true);
      assert.equal(portCalls, before + 1);
    }
  `], { stdio: "pipe" });
});
