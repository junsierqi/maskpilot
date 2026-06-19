import {
  buildAutomationApiCapabilities,
  type AutomationApiCapabilities
} from "../src/automation-api/index.js";
import {
  buildDesktopUiModel,
  renderDesktopShell,
  type DesktopShellDocument,
  type DesktopUiModel
} from "../src/desktop-ui/index.js";

const capabilities = buildAutomationApiCapabilities();
const desktopUi = buildDesktopUiModel(capabilities);
const shell = renderDesktopShell({
  model: desktopUi,
  locale: "en",
  activeView: "diagnostics"
});

capabilities satisfies AutomationApiCapabilities;
desktopUi satisfies DesktopUiModel;
shell satisfies DesktopShellDocument;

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

const auditView = desktopUi.views.find((entry) => entry.id === "audit");
const diagnosticsBinding = shell.dataBindings.find((entry) => entry.viewId === "diagnostics");

if (!auditView || !diagnosticsBinding) {
  throw new Error("Desktop UI shell is missing audit or diagnostics projection binding.");
}
