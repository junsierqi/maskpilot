import {
  buildAutomationApiCapabilities,
  type AutomationApiCapabilities
} from "../src/automation-api/index.js";
import {
  buildDesktopUiModel,
  type DesktopUiModel
} from "../src/desktop-ui/index.js";

const capabilities = buildAutomationApiCapabilities();
const desktopUi = buildDesktopUiModel(capabilities);

capabilities satisfies AutomationApiCapabilities;
desktopUi satisfies DesktopUiModel;

const requiredActions = [
  "profile.create",
  "profile.edit",
  "profile.start",
  "profile.stop",
  "profile.diagnose",
  "proxy.create",
  "browserStorage.importCookies",
  "browserStorage.exportCookies",
  "browserStorage.clear",
  "settings.update",
  "diagnostics.export",
  "diagnostics.compare"
] as const;

for (const actionId of requiredActions) {
  const action = desktopUi.actions.find((entry) => entry.id === actionId);

  if (!action) {
    throw new Error(`Desktop UI action is missing: ${actionId}`);
  }
}
