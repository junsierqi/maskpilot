import assert from "node:assert/strict";
import test from "node:test";
import { register } from "tsx/esm/api";
register();
const { assertChromiumCookieStoreReady } = await import("../src/runtime-adapter/chromium-cookie-store.ts");
const { ChromiumCommandError } = await import("../src/runtime-adapter/chromium-connection.ts");
const { RuntimeCookieStoreUnavailableError } = await import("../src/runtime-adapter/index.ts");
test("native Cookie readiness accepts only explicit healthy states and preserves typed unsupported/transport failures", async () => {
  for (const state of ["ready", "memory-only"]) assert.equal(await assertChromiumCookieStoreReady({ send: async method => { assert.equal(method, "Storage.getCookieStoreState"); return { state }; } }), state);
  for (const state of ["unknown", "uninitialized", "unavailable", "invented"]) await assert.rejects(assertChromiumCookieStoreReady({ send: async () => ({ state }) }), error => error instanceof RuntimeCookieStoreUnavailableError && error.reason === "unavailable");
  for (const result of [null, [], {}, { state: 1 }]) await assert.rejects(assertChromiumCookieStoreReady({ send: async () => result }), error => error.reason === "unsupported");
  for (const [failure, reason] of [[new ChromiumCommandError("rejected", -32601), "unsupported"], [new Error("transport"), "unavailable"]]) {
    await assert.rejects(assertChromiumCookieStoreReady({ send: async () => { throw failure; } }), error => error.reason === reason && error.cause === failure);
  }
});


test("mock adapter Cookie preflight failure retains its public reason in Profile operational evidence", async () => {
  const { createMaskPilotApplication } = await import("../src/automation-api/composition.ts");
  for (const reason of ["unsupported", "unavailable"]) {
  const failure = new RuntimeCookieStoreUnavailableError(reason, { cause: new Error("private native package path") });
  const app = createMaskPilotApplication({ runtimeAdapter: {
    kind: "chromium", launch: async () => { throw failure; }, status: async () => undefined,
    shutdown: async () => { throw new Error("No native process should have started."); }, attachCdp: async () => { throw new Error("No native session."); }
  } });
  await app.seedProfileResources({ profileId: "profile", profileName: "Profile", fingerprintId: "fp", browserStorageId: "bs", proxyId: "proxy", runtimeSettingsId: "settings" });
  const result = await app.profiles.launch("profile");
  assert.equal(result.status, "failed");
  const logs = JSON.stringify(await app.operationalEvidence.launchLogs("profile"));
  assert.ok(logs.includes(failure.code)); assert.ok(logs.includes(failure.message));
  assert.ok(!logs.includes("private native package path"));
  }
});


test("mock adapter without an active session reports a definitive unstarted Cookie operation", async () => {
  const { createMaskPilotApplication } = await import("../src/automation-api/composition.ts"); let mutations = 0;
  const app = createMaskPilotApplication({ runtimeAdapter: { kind: "chromium", launch: async () => { throw Error("No launch requested."); }, status: async () => undefined,
    shutdown: async () => { throw Error("No process."); }, attachCdp: async () => {}, cookies: async () => { mutations++; return { cookies: [] }; } } });
  await app.seedProfileResources({ profileId: "profile", profileName: "Profile", fingerprintId: "fp", browserStorageId: "bs", proxyId: "proxy", runtimeSettingsId: "settings" });
  for (const operation of [() => app.importCookiesForStorage("bs", [{ name: "sample", value: "prepared", url: "https://cookie-health.example.test/" }]),
    () => app.exportCookiesForStorage("bs"), () => app.clearCookiesForStorage("bs", ["cookies"])]) {
    await assert.rejects(operation(), error => error.details?.reason === "runtime-not-running" && error.details?.outcome === "not-started");
  }
  assert.equal(mutations, 0);
});
