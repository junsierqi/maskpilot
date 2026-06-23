import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const source = readFileSync(join(process.cwd(), "src", "automation-api", "index.ts"), "utf8");
const localApiSource = readFileSync(join(process.cwd(), "scripts", "local-api", "start-local-api.ts"), "utf8");

test("local automation service enforces request id token scopes errors and idempotency", () => {
  const requiredTerms = [
    "createLocalAutomationService",
    "x-maskpilot-request-id",
    "x-maskpilot-token",
    "idempotency-key",
    "x-maskpilot-idempotency-replay",
    "MP_AUTOMATION_FORBIDDEN",
    "MP_AUTOMATION_CONFLICT",
    "routeLocalAutomationRequest"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Local Automation service must define ${requiredTerm}`);
  }
});

test("local automation service routes through profile core and avoids execution shortcuts", () => {
  assert.equal(source.includes("../profile-core/index.js"), true, "Local service must route profile creation through Profile Core");
  assert.equal(source.includes("../browser-carriers/"), false, "Local service must not import Browser Carriers");
  assert.equal(source.includes("../runtime-adapter/"), false, "Local service must not import Runtime Adapter directly");
  assert.equal(source.includes("rawCdpCommand"), false, "Local service must not expose raw CDP");
});

test("local api startup uses durable app data and does not overwrite existing default profile", () => {
  assert.equal(localApiSource.includes("persistenceRoot = join(appData, \"persistence\")"), true);
  assert.equal(localApiSource.includes("persistenceRoot,"), true);
  assert.equal(localApiSource.includes("if (!await app.profiles.read(\"profile-1\"))"), true);
});

test("local api exposes persisted browser storage and runtime settings write paths", () => {
  const requiredTerms = [
    "browserStoragePort",
    "saveSnapshot",
    "deleteSnapshot",
    "runtimeSettingsPort",
    "app.runtimeSettings.update",
    "listBrowserStorageProjection",
    "toRuntimeSettingsProjection"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(localApiSource.includes(requiredTerm), true, `Local API startup must wire ${requiredTerm}`);
  }

  assert.equal(localApiSource.includes("Profile Cookies\", status: \"ready\""), false, "Browser Storage projection must not be a static ready row");
  assert.equal(localApiSource.includes("Packaged MaskPilot Chromium\", status: productExecutablePath"), false, "Runtime Settings projection must not be a static ready row");
  assert.equal(localApiSource.includes("routeProjection((request.method ?? \"GET\").toUpperCase(), url.pathname)"), true, "Projection handling must include the HTTP method");
  assert.match(localApiSource, /if \(method !== "GET"\)[\s\S]+return undefined;/, "Projection handling must not intercept write methods");
});

test("local automation service routes browser storage snapshots and runtime settings updates", () => {
  const requiredTerms = [
    "browserStorage.saveSnapshot",
    "/browser-storage/{browserStorageId}/snapshots",
    "browserStorage.deleteSnapshot",
    "/browser-storage/{browserStorageId}/snapshots/{snapshotId}",
    "runtimeSettings.update",
    "/runtime-settings/{runtimeSettingsId}"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Local Automation service must define ${requiredTerm}`);
  }
});
