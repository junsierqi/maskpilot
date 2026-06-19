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
  browserMajorVersion: 126,
  mode: "headless",
  paths: {
    executablePath: "C:/MaskPilot/chromium/chrome.exe",
    userDataRoot: "C:/MaskPilot/profiles",
    downloadRoot: "C:/MaskPilot/downloads"
  },
  launchArgs: {
    extraArgs: ["--lang=en-US", "--no-sandbox"]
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
