import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const packageJson = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));
const desktopPackageJson = JSON.parse(readFileSync(join(process.cwd(), "apps", "desktop", "package.json"), "utf8"));
const localApiSource = readFileSync(join(process.cwd(), "scripts", "local-api", "start-local-api.ts"), "utf8");
const electronVerifySource = readFileSync(join(process.cwd(), "scripts", "desktop", "verify-electron.mjs"), "utf8");
const electronSmokeSource = readFileSync(join(process.cwd(), "scripts", "desktop", "electron-smoke.mjs"), "utf8");
const desktopInteractionSmokeSource = readFileSync(join(process.cwd(), "scripts", "desktop", "ui-interaction-smoke.mjs"), "utf8");
const desktopRealActionsSmokeSource = readFileSync(join(process.cwd(), "scripts", "desktop", "ui-real-profile-actions-smoke.mjs"), "utf8");
const electronMainSource = readFileSync(join(process.cwd(), "apps", "desktop", "src", "electron-main.js"), "utf8");
const electronPreloadSource = readFileSync(join(process.cwd(), "apps", "desktop", "src", "electron-preload.cjs"), "utf8");
const desktopAppSource = readFileSync(join(process.cwd(), "src", "desktop-ui", "artifact", "app.js"), "utf8");
const desktopModelSource = readFileSync(join(process.cwd(), "src", "desktop-ui", "artifact", "model.js"), "utf8");
const gitignoreSource = readFileSync(join(process.cwd(), ".gitignore"), "utf8");
const testingAcceptanceSource = readFileSync(join(process.cwd(), "docs", "engineering", "04-testing-and-acceptance.md"), "utf8");

test("desktop product commands exist", () => {
  assert.equal(packageJson.scripts["local-api:start"], "npm run typecheck && node --import tsx scripts/local-api/start-local-api.ts");
  assert.equal(packageJson.scripts["desktop:install-electron"], "node node_modules/electron/install.js");
  assert.equal(packageJson.scripts["desktop:verify-electron"], "node scripts/desktop/verify-electron.mjs");
  assert.equal(packageJson.scripts["desktop:smoke"], "node scripts/desktop/electron-smoke.mjs");
  assert.equal(packageJson.scripts["desktop:interaction-smoke"], "node scripts/desktop/ui-interaction-smoke.mjs");
  assert.equal(packageJson.scripts["desktop:real-actions-smoke"], "node scripts/desktop/ui-real-profile-actions-smoke.mjs");
  assert.equal(packageJson.scripts["desktop:electron"], "npm run typecheck && npm run desktop:verify-electron && electron apps/desktop");
  assert.equal(Boolean(packageJson.devDependencies.electron), true);
  assert.equal(Boolean(packageJson.devDependencies.tsx), true);
  assert.equal(desktopPackageJson.main, "src/electron-main.js");
  assert.equal(desktopPackageJson.type, "module");
});

test("desktop interaction smoke clicks renderer controls", () => {
  assert.equal(desktopInteractionSmokeSource.includes("window.webContents.executeJavaScript"), true);
  assert.equal(desktopInteractionSmokeSource.includes('[data-inline-row="profile-1"][data-inline-action="profile.stop"]'), true);
  assert.equal(desktopInteractionSmokeSource.includes('[data-inline-row="profile-2"][data-inline-action="profile.start"]'), true);
  assert.equal(desktopInteractionSmokeSource.includes('[data-inline-row="profile-2"][data-inline-action="profile.diagnose"]'), true);
  assert.equal(desktopInteractionSmokeSource.includes('[data-profile-select="profile-2"]'), true);
  assert.equal(desktopInteractionSmokeSource.includes('[data-action="profile.batchStart"]'), true);
  assert.equal(desktopInteractionSmokeSource.includes("profileCreateDisabled"), true);
  assert.equal(desktopInteractionSmokeSource.includes("profileEditDisabled"), true);
  assert.equal(desktopInteractionSmokeSource.includes("profileToolbarSingleActionsAbsent"), true);
  assert.equal(desktopInteractionSmokeSource.includes("profileToolbarSingleActionsStillAbsent"), true);
  assert.equal(desktopInteractionSmokeSource.includes("allButtonAudit"), true);
  assert.equal(desktopInteractionSmokeSource.includes("MASKPILOT_DESKTOP_UI_INTERACTION_SMOKE_OK"), true);
  assert.match(testingAcceptanceSource, /click-level interaction validation/);
});

test("desktop real profile actions smoke uses the product path", () => {
  const requiredTerms = [
    "--remote-debugging-port",
    "apps/desktop",
    "window.maskPilotDesktop",
    "data-inline-action=\"profile.start\"",
    "profile.start",
    "profile.stop",
    "runtime-status",
    "const profileId = \"profile-1\"",
    "--maskpilot-profile-id=",
    "direct default configuration",
    "httpStatus === 200",
    "probeProfileBrowserNetwork",
    "blockedByProxy",
    "ERR_PROXY",
    "realProxyBrowserProbe",
    "updateProfileProxy",
    "PostMessage",
    "0x0010",
    "formal Desktop UI",
    "closedUi",
    "resourceNavigation",
    "MASKPILOT_DESKTOP_REAL_ACTIONS_SMOKE_OK"
  ];

  for (const term of requiredTerms) {
    assert.equal(desktopRealActionsSmokeSource.includes(term), true, `real actions smoke must include ${term}`);
  }

  assert.equal(desktopRealActionsSmokeSource.includes("Stop-Process"), false, "real actions smoke must not validate user close by forced process termination");
  assert.equal(desktopRealActionsSmokeSource.includes("Mock"), false);
  assert.doesNotMatch(desktopRealActionsSmokeSource, /\.click\s*\(/u, "formal interaction acceptance must not dispatch DOM clicks behind overlays");
  assert.doesNotMatch(desktopRealActionsSmokeSource, /\.value\s*=(?!=)/u, "formal field acceptance must not assign DOM values");
  assert.match(desktopRealActionsSmokeSource, /Input\.dispatchMouseEvent/u);
  assert.match(desktopRealActionsSmokeSource, /Input\.dispatchKeyEvent/u);
  assert.match(desktopRealActionsSmokeSource, /elementFromPoint/u, "formal pointer actions must reject covered targets");
  assert.match(testingAcceptanceSource, /forced process termination is not equivalent to a user closing the browser window/i);
});

test("desktop electron startup has an explicit binary preflight", () => {
  assert.equal(electronVerifySource.includes("Electron desktop shell binary is missing."), true);
  assert.equal(electronVerifySource.includes("npm run desktop:install-electron"), true);
  assert.equal(electronVerifySource.includes("packaged MaskPilot Chromium"), true);
  assert.equal(electronVerifySource.includes("node_modules\", \"electron\""), true);
});

test("electron shell starts Local API sidecar and exposes only connection metadata", () => {
  assert.equal(existsSync(join(process.cwd(), "apps", "desktop", "src", "electron-main.js")), true);
  assert.equal(electronMainSource.includes("scripts/local-api/start-local-api.ts"), true);
  assert.equal(electronMainSource.includes("--import\", \"tsx\""), true);
  assert.equal(electronMainSource.includes("MASKPILOT_LOCAL_API"), true);
  assert.equal(electronMainSource.includes("MASKPILOT_DESKTOP_READY"), true);
  assert.equal(electronMainSource.includes("MASKPILOT_DESKTOP_READY_FILE"), true);
  assert.equal(electronMainSource.includes("MASKPILOT_DESKTOP_PHASE_FILE"), true);
  assert.equal(electronMainSource.includes("window-loaded"), true);
  assert.equal(electronMainSource.includes("src/desktop-ui/artifact/index.html"), true);
  assert.equal(electronPreloadSource.includes("contextBridge.exposeInMainWorld(\"maskPilotDesktop\""), true);
  assert.equal(electronPreloadSource.includes("getConnection()"), true);
});

test("desktop smoke waits for a real ready marker instead of process liveness", () => {
  assert.equal(electronSmokeSource.includes("scripts/desktop/verify-electron.mjs"), true);
  assert.equal(electronSmokeSource.includes("cmd.exe"), true);
  assert.equal(electronSmokeSource.includes("npm run desktop:electron"), true);
  assert.equal(electronSmokeSource.includes("MASKPILOT_DESKTOP_READY"), true);
  assert.equal(electronSmokeSource.includes("desktop-ready.json"), true);
  assert.equal(electronSmokeSource.includes("desktop-phase.json"), true);
  assert.equal(electronSmokeSource.includes("MASKPILOT_DESKTOP_READY_FILE"), true);
  assert.equal(electronSmokeSource.includes("MASKPILOT_DESKTOP_PHASE_FILE"), true);
  assert.equal(electronSmokeSource.includes("desktop:electron exited before ready marker"), true);
  assert.equal(electronSmokeSource.includes("stderr.trim()"), true);
  assert.equal(electronSmokeSource.includes("taskkill"), true);
  assert.equal(electronSmokeSource.includes("MASKPILOT_DESKTOP_SMOKE_OK"), true);
  assert.match(testingAcceptanceSource, /must not pass on process liveness alone/);
});

test("Local API uses the product module chain and packaged Chromium runtime adapter", () => {
  const requiredTerms = [
    "createLocalAutomationService",
    "createMaskPilotApplication",
    "createChromiumProcessRuntimeAdapter",
    "launchProfile: (profileId) => app.profiles.launch(profileId)",
    "browser/chromium/dist",
    "MASKPILOT_CHROMIUM_PATH"
  ];

  for (const term of requiredTerms) {
    assert.equal(localApiSource.includes(term), true, `Local API script must include ${term}`);
  }

  assert.equal(localApiSource.includes("C:/chromium.org"), false, "Local API must not hardcode local Chromium source paths");
});

test("Local API profile list reconciles runtime status before projection", () => {
  assert.equal(localApiSource.includes("listProfilesWithRuntimeReconciliation"), true);
  assert.equal(localApiSource.includes("app.profiles.reconcileStatus(profile.id)"), true);
  assert.equal(localApiSource.includes("listProfiles: () => listProfilesWithRuntimeReconciliation()"), true);
});

test("Desktop UI consumes Local API connection metadata without product-module imports", () => {
  assert.equal(desktopModelSource.includes("X-MaskPilot-Token"), true);
  assert.equal(desktopAppSource.includes("window.maskPilotDesktop?.getConnection"), true);
  assert.equal(desktopAppSource.includes("resolveApiEndpoint"), true);

  for (const forbiddenImport of ["../profile-core/", "../browser-bridge/", "../browser-carriers/", "../runtime-adapter/"]) {
    assert.equal(desktopAppSource.includes(forbiddenImport), false, `Desktop UI must not import ${forbiddenImport}`);
  }
});

test("desktop runtime output remains local-only", () => {
  assert.match(gitignoreSource, /^runtime\/$/mu);
});
