import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";

const packageJson = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8"));
const localApiSource = readFileSync(join(process.cwd(), "scripts", "local-api", "start-local-api.ts"), "utf8");
const electronVerifySource = readFileSync(join(process.cwd(), "scripts", "desktop", "verify-electron.mjs"), "utf8");
const electronMainSource = readFileSync(join(process.cwd(), "apps", "desktop", "src", "electron-main.js"), "utf8");
const electronPreloadSource = readFileSync(join(process.cwd(), "apps", "desktop", "src", "electron-preload.cjs"), "utf8");
const desktopAppSource = readFileSync(join(process.cwd(), "src", "desktop-ui", "artifact", "app.js"), "utf8");
const desktopModelSource = readFileSync(join(process.cwd(), "src", "desktop-ui", "artifact", "model.js"), "utf8");
const gitignoreSource = readFileSync(join(process.cwd(), ".gitignore"), "utf8");

test("desktop product commands exist", () => {
  assert.equal(packageJson.scripts["local-api:start"], "npm run typecheck && node --import tsx scripts/local-api/start-local-api.ts");
  assert.equal(packageJson.scripts["desktop:install-electron"], "node node_modules/electron/install.js");
  assert.equal(packageJson.scripts["desktop:verify-electron"], "node scripts/desktop/verify-electron.mjs");
  assert.equal(packageJson.scripts["desktop:electron"], "npm run typecheck && npm run desktop:verify-electron && electron apps/desktop/src/electron-main.js");
  assert.equal(Boolean(packageJson.devDependencies.electron), true);
  assert.equal(Boolean(packageJson.devDependencies.tsx), true);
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
  assert.equal(electronMainSource.includes("src/desktop-ui/artifact/index.html"), true);
  assert.equal(electronPreloadSource.includes("contextBridge.exposeInMainWorld(\"maskPilotDesktop\""), true);
  assert.equal(electronPreloadSource.includes("getConnection()"), true);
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
