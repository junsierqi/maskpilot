import {
  bindRuntimeSettingsToProfile,
  createRuntimeSettings,
  filterRuntimeArgs,
  toRuntimeSettingsBridgeInput,
  type RuntimeArgDecisionRecord,
  type RuntimeSettings,
  type RuntimeSettingsBridgeInput,
  type RuntimeSettingsReference
} from "../src/runtime-settings/index.js";

const now = new Date("2026-01-01T00:00:00.000Z");

const settings = createRuntimeSettings({
  id: "runtime-settings-1",
  profileId: "profile-1",
  browserMajorVersion: 122,
  mode: "headless",
  paths: {
    chromiumSourceRoot: "local/chromium/src",
    chromiumBuildOutputRoot: "local/chromium/src/out/MaskPilot",
    productExecutablePath: "local/chromium/dist/chrome",
    executablePath: "local/chromium/dist/chrome",
    userDataRoot: "C:/MaskPilot/profiles",
    downloadRoot: "C:/MaskPilot/downloads"
  },
  launchArgs: {
    extraArgs: ["--lang=en-US", "--unapproved-argument"]
  },
  extensionPolicy: {
    mode: "allowlist",
    allowedExtensionIds: ["extension-id"]
  },
  browserUiLocale: "en-US",
  certificateErrorPolicy: "default",
  allowedCarriers: ["patch", "hook", "inject", "cdp", "args", "proxy", "config-only", "diagnostic-only"],
  now
});

settings satisfies RuntimeSettings;

const reference = bindRuntimeSettingsToProfile({
  profileId: "profile-1",
  runtimeSettingsId: settings.id
});

reference satisfies RuntimeSettingsReference;

const decisions = filterRuntimeArgs(settings);
decisions satisfies readonly RuntimeArgDecisionRecord[];

const bridgeInput = toRuntimeSettingsBridgeInput(settings);
bridgeInput satisfies RuntimeSettingsBridgeInput;
