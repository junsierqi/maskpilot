import "../scripts/artifacts/environment.mjs";
import { readModuleSource } from "./helpers/module-sources.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const source = readModuleSource("automation-api", { composition: true });

test("application composition root wires approved services", () => {
  const requiredTerms = [
    "createMaskPilotApplication",
    "MaskPilotApplication",
    "createProfileApplicationService",
    "createExecutionPlan",
    "createRuntimeExecutionBridge",
    "createDiagnosticsRunner",
    "createBrowserStorageService",
    "createProxyManagementService"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Composition root must include ${requiredTerm}`);
  }
});

test("application composition root does not create a new module or import desktop ui", () => {
  const forbiddenTerms = [
    "../desktop-ui/",
    "@maskpilot/desktop-ui",
    "Application Core",
    "Composition Core",
    "Service Layer"
  ];

  for (const forbiddenTerm of forbiddenTerms) {
    assert.equal(source.includes(forbiddenTerm), false, `Composition root must not introduce ${forbiddenTerm}`);
  }
});

test("application composition root preserves profile driven workflow", () => {
  const requiredTerms = [
    "seedProfileResources",
    "ProfileRuntimePort",
    "launch(intent)",
    "diagnosticsForProfile",
    "runtimeSettingsId",
    "browserStorageId",
    "proxyId",
    "fingerprintId"
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Composition root must preserve ${requiredTerm}`);
  }
});

test("application composition reconciles live runtime status", () => {
  const requiredTerms = [
    "const live = await runtime.status(active.id)",
    "live.status === \"stopped\"",
    "live.status === \"crashed\"",
    "live.status === \"failed\" || live.status === \"timeout\""
  ];

  for (const requiredTerm of requiredTerms) {
    assert.equal(source.includes(requiredTerm), true, `Composition status reconciliation must include ${requiredTerm}`);
  }
});

test("application composition persists profiles and bound resources across restarts", () => {
  const persistenceRoot = mkdtempSync(join(tmpdir(), "maskpilot-persistence-"));

  try {
    const script = `
      import assert from "node:assert/strict";
      import { createMaskPilotApplication } from "./src/automation-api/composition.ts";
      import { createCookieSnapshot } from "./src/browser-storage/index.ts";
      import { createRuntimeSession } from "./src/runtime-adapter/index.ts";

      const persistenceRoot = ${JSON.stringify(persistenceRoot)};
      const first = createMaskPilotApplication({
        persistenceRoot,
        now: () => new Date("2026-06-23T10:00:00.000Z")
      });

      await first.seedProfileResources({
        profileId: "profile-persisted",
        profileName: "Persisted Profile",
        fingerprintId: "fingerprint-persisted",
        browserStorageId: "browser-storage-persisted",
        proxyId: "proxy-persisted",
        runtimeSettingsId: "runtime-settings-persisted",
        now: new Date("2026-06-23T10:00:00.000Z")
      });
      await first.browserStorage.saveSnapshot(createCookieSnapshot({
        id: "snapshot-persisted",
        browserStorageId: "browser-storage-persisted",
        profileId: "profile-persisted",
        name: "Persisted Cookies",
        cookies: [{ name: "session", value: "persisted", domain: "example.test", path: "/", httpOnly: true }],
        now: new Date("2026-06-23T10:00:30.000Z")
      }));
      await first.runtimeSettings.update("runtime-settings-persisted", {
        runtimeSettings: {
          mode: "headless",
          browserUiLocale: "zh-CN",
          paths: {
            userDataRoot: "runtime/profiles",
            downloadRoot: "runtime/downloads",
            productExecutablePath: "runtime/chromium/maskpilot.exe"
          },
          launchArgs: {
            extraArgs: ["--lang=zh-CN"]
          }
        }
      });

      const second = createMaskPilotApplication({
        persistenceRoot,
        runtimeAdapter: {
          kind: "chromium",
          async launch(request) { return createRuntimeSession({ request, processId: 1234 }); },
          async shutdown() { throw new Error("Fixture shutdown is outside this persistence test."); },
          async status() { return undefined; },
          async attachCdp(session, requestedAt) { return { sessionId: session.id, cdpEndpoint: "", attachedAt: requestedAt, status: "failed" }; }
        },
        now: () => new Date("2026-06-23T10:01:00.000Z")
      });
      const profiles = await second.listProfiles();
      const persisted = profiles.find((profile) => profile.id === "profile-persisted");
      assert.equal(persisted?.name, "Persisted Profile");
      assert.equal(persisted?.references.fingerprintId, "fingerprint-persisted");
      assert.equal(persisted?.references.browserStorageId, "browser-storage-persisted");
      assert.equal(persisted?.references.proxyId, "proxy-persisted");
      assert.equal(persisted?.references.runtimeSettingsId, "runtime-settings-persisted");
      const reference = await second.browserStorage.readReference("browser-storage-persisted");
      assert.equal(reference?.profileId, "profile-persisted");
      const snapshots = await second.browserStorage.listSnapshots("profile-persisted", { includeSecrets: true });
      assert.equal(snapshots.length, 1);
      assert.equal(snapshots[0].name, "Persisted Cookies");
      assert.equal(snapshots[0].cookies[0].value, "persisted");
      const settings = await second.runtimeSettings.read("runtime-settings-persisted");
      assert.equal(settings?.mode, "headless");
      assert.equal(settings?.browserUiLocale, "zh-CN");
      assert.equal(settings?.paths.productExecutablePath, "runtime/chromium/maskpilot.exe");
      assert.deepEqual(settings?.launchArgs.extraArgs, ["--lang=zh-CN"]);

      const launched = await second.profiles.launch("profile-persisted", new Date("2026-06-23T10:02:00.000Z"));
      assert.equal(launched.status, "running");

      const third = createMaskPilotApplication({ persistenceRoot });
      const reloaded = await third.profiles.read("profile-persisted");
      assert.equal(reloaded?.status, "running");
    `;

    execFileSync("node", ["--import", "tsx", "--input-type=module", "-e", script], {
      cwd: process.cwd(),
      stdio: "pipe"
    });
  } finally {
    rmSync(persistenceRoot, { recursive: true, force: true });
  }
});

test("application composition runs diagnostics from profile bindings", () => {
  const persistenceRoot = mkdtempSync(join(tmpdir(), "maskpilot-diagnostics-"));

  try {
    const script = `
      import assert from "node:assert/strict";
      import { createMaskPilotApplication } from "./src/automation-api/composition.ts";

      const app = createMaskPilotApplication({
        persistenceRoot: ${JSON.stringify(persistenceRoot)},
        now: () => new Date("2026-06-23T11:00:00.000Z")
      });
      await app.seedProfileResources({
        profileId: "profile-diagnose",
        profileName: "Diagnose Profile",
        fingerprintId: "fingerprint-diagnose",
        browserStorageId: "browser-storage-diagnose",
        proxyId: "proxy-diagnose",
        runtimeSettingsId: "runtime-settings-diagnose",
        now: new Date("2026-06-23T10:59:00.000Z")
      });

      const report = await app.runDiagnosticsForProfile("profile-diagnose");
      assert.equal(report.profileId, "profile-diagnose");
      assert.equal(report.sections.planned > 0, true);
      assert.equal(report.planId.includes("profile-diagnose"), true);

      const reports = await app.diagnosticsForProfile("profile-diagnose");
      assert.equal(reports.length, 1);
      assert.equal(reports[0].reportId, report.reportId);
    `;

    execFileSync("node", ["--import", "tsx", "--input-type=module", "-e", script], {
      cwd: process.cwd(),
      stdio: "pipe"
    });
  } finally {
    rmSync(persistenceRoot, { recursive: true, force: true });
  }
});
