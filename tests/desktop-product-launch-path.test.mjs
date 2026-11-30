import "../scripts/artifacts/environment.mjs";
import { readRendererSource } from "./helpers/module-sources.mjs";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const packageJson = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));
const desktopPackageJson = JSON.parse(readFileSync(join(process.cwd(), "apps", "desktop", "package.json"), "utf8"));
const localApiSource = readFileSync(join(process.cwd(), "scripts", "local-api", "start-local-api.ts"), "utf8");
const productRuntimePathSource = readFileSync(join(process.cwd(), "scripts", "local-api", "product-runtime-path.ts"), "utf8");
const electronVerifySource = readFileSync(join(process.cwd(), "scripts", "desktop", "verify-electron.mjs"), "utf8");
const electronSmokeSource = readFileSync(join(process.cwd(), "scripts", "desktop", "electron-smoke.mjs"), "utf8");
const desktopInteractionSmokeSource = readFileSync(join(process.cwd(), "scripts", "desktop", "ui-interaction-smoke.mjs"), "utf8");
const desktopRealActionsSmokeSource = ["ui-real-profile-actions-smoke.mjs", "native-desktop-controls.mjs", "cookie-snapshot-acceptance.mjs", "cookie-transfer-acceptance.mjs", "ui-real-desktop-shutdown-smoke.mjs"].map(file => readFileSync(join(process.cwd(), "scripts", "desktop", file), "utf8")).join("\n");
const electronMainSource = readFileSync(join(process.cwd(), "apps", "desktop", "src", "electron-main.js"), "utf8");
const electronPreloadSource = readFileSync(join(process.cwd(), "apps", "desktop", "src", "electron-preload.cjs"), "utf8");
const desktopAppSource = readRendererSource();
const desktopModelSource = readFileSync(join(process.cwd(), "src", "desktop-ui", "artifact", "model.js"), "utf8");
const gitignoreSource = readFileSync(join(process.cwd(), ".gitignore"), "utf8");
const testingAcceptanceSource = readFileSync(join(process.cwd(), "docs", "engineering", "04-testing-and-acceptance.md"), "utf8");

test("desktop product commands exist", () => {
  assert.equal(packageJson.scripts["local-api:start"], "npm run typecheck && node --import ./scripts/artifacts/temporary-environment.mjs --import tsx scripts/local-api/start-local-api.ts");
  assert.equal(packageJson.scripts["desktop:install-electron"], "node node_modules/electron/install.js");
  assert.equal(packageJson.scripts["desktop:verify-electron"], "node scripts/desktop/verify-electron.mjs");
  assert.equal(packageJson.scripts["desktop:smoke"], "node scripts/desktop/electron-smoke.mjs");
  assert.equal(packageJson.scripts["desktop:interaction-smoke"], "node scripts/desktop/ui-interaction-smoke.mjs");
  assert.equal(packageJson.scripts["desktop:real-actions-smoke"], "node scripts/desktop/ui-real-profile-actions-smoke.mjs");
  assert.equal(packageJson.scripts["desktop:electron"], "npm run typecheck && npm run desktop:verify-electron && node --import ./scripts/artifacts/temporary-environment.mjs node_modules/electron/cli.js apps/desktop");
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

test("formal Desktop input goes through shared live target and focus checks", () => {
  const disabledPointerEntries = ["ui-real-profile-actions-smoke.mjs", "ui-real-profile-batch-smoke.mjs", "cookie-snapshot-acceptance.mjs", "cookie-transfer-acceptance.mjs", "manager-recovery-acceptance.mjs", "diagnostic-summary-acceptance.mjs", "runtime-settings-acceptance.mjs"];
  for (const file of [...disabledPointerEntries, "ui-real-desktop-shutdown-smoke.mjs", "operation-evidence-acceptance.mjs", "resource-navigation-acceptance.mjs", "write-receipt-acceptance.mjs", "fingerprint-editor-acceptance.mjs"]) {
    const entry = readFileSync(join(process.cwd(), "scripts", "desktop", file), "utf8");
    assert.doesNotMatch(entry, /Input\.dispatch(?:Mouse|Key)Event/u, `${file} must not reuse unchecked input coordinates or bypass shared focus checks`);
    assert.doesNotMatch(entry, /\.click\s*\(|\.value\s*=(?!=)|dispatchEvent\s*\(/u, `${file} must use native checked interaction rather than DOM event/value substitution`);
    if (disabledPointerEntries.includes(file)) assert.match(entry, /clickDisabledControl/u);
    else { assert.match(entry, /clickControl/u); assert.match(entry, /closeWindowsWithUserAction/u); }
  }
  const controls = readFileSync(join(process.cwd(), "scripts", "desktop", "native-desktop-controls.mjs"), "utf8");
  for (const term of ["getBoundingClientRect", "elementFromPoint", "control.contains(hit)", "control.matches(\":disabled\")", "document.visibilityState", "disabledWrapper"]) assert.ok(controls.includes(term), term);
});

test("desktop electron startup has an explicit binary preflight", () => {
  assert.equal(electronVerifySource.includes("Electron desktop shell binary is missing."), true);
  assert.equal(electronVerifySource.includes("npm run desktop:install-electron"), true);
  assert.equal(electronVerifySource.includes("packaged MaskPilot Chromium"), true);
  assert.equal(electronVerifySource.includes("node_modules\", \"electron\""), true);
});

test("electron shell starts Local API sidecar and exposes only connection metadata", () => {
  assert.equal(existsSync(join(process.cwd(), "apps", "desktop", "src", "electron-main.js")), true);
  assert.match(electronMainSource, /join\(sidecarRoot, "scripts", "local-api", app\.isPackaged \? "start-local-api\.js" : "start-local-api\.ts"\)/u);
  assert.equal(electronMainSource.includes("--import\", \"tsx\""), true);
  assert.equal(electronMainSource.includes('import { waitForLocalApiConnection } from "./sidecar-startup.js"'), true);
  assert.equal(readFileSync(join(process.cwd(), "apps/desktop/src/sidecar-startup.js"), "utf8").includes("MASKPILOT_LOCAL_API"), true);
  assert.equal(electronMainSource.includes("MASKPILOT_DESKTOP_READY"), true);
  assert.equal(electronMainSource.includes("MASKPILOT_DESKTOP_READY_FILE"), true);
  assert.equal(electronMainSource.includes("MASKPILOT_DESKTOP_PHASE_FILE"), true);
  assert.equal(electronMainSource.includes("window-loaded"), true);
  assert.match(electronMainSource, /join\(projectRoot, "src", "desktop-ui", "artifact", "index\.html"\)/u);
  assert.match(electronMainSource, /cwd: sidecarRoot/u);
  assert.match(electronMainSource, /app\.isPackaged \? process\.execPath : process\.env\.MASKPILOT_NODE_PATH/u);
  assert.match(electronMainSource, /env\.ELECTRON_RUN_AS_NODE = "1"/u);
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
    "resolveProductExecutablePath"
  ];

  for (const term of requiredTerms) {
    assert.equal(localApiSource.includes(term), true, `Local API script must include ${term}`);
  }

  assert.equal(productRuntimePathSource.includes("browser/chromium/dist"), true);
  assert.equal(productRuntimePathSource.includes("MASKPILOT_CHROMIUM_PATH"), true);
  assert.equal(productRuntimePathSource.includes("C:/chromium.org"), false);
  assert.equal(localApiSource.includes("C:/chromium.org"), false, "Local API must not hardcode local Chromium source paths");
});

test("Local API profile list reconciles runtime status before projection", () => {
  const projectionSource = readFileSync(join(process.cwd(), "src", "automation-api", "composition", "profile-projections.ts"), "utf8");
  assert.equal(localApiSource.includes("createProfileProjectionReader(app)"), true);
  assert.equal(localApiSource.includes("listProfiles: profileProjections.list"), true);
  assert.equal(projectionSource.includes("app.profiles.reconcileStatus(profile.id)"), true);
  assert.ok(projectionSource.indexOf("const profiles = await app.listProfiles()") > projectionSource.indexOf("app.profiles.reconcileStatus(profile.id)"), "Re-read owner records after runtime reconciliation before projecting them");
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
