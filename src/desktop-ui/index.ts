import { buildAutomationApiCapabilities, type AutomationApiCapabilities, type AutomationApiOperation, type LocalManagementResourceId } from "../automation-api/index.js";

export const desktopUiModule = "Desktop UI";

export type DesktopLocale = "en" | "zh-CN";

export type DesktopViewId =
  | "profiles"
  | "fingerprints"
  | "proxies"
  | "browserStorage"
  | "diagnostics"
  | "settings"
  | "logs"
  | "audit";

export type DesktopActionId =
  | "profile.export"
  | "profile.import"
  | "profile.create"
  | "profile.edit"
  | "profile.start"
  | "profile.stop"
  | "profile.diagnose"
  | "fingerprint.edit"
  | "proxy.create"
  | "proxy.edit"
  | "proxy.delete"
  | "proxy.check"
  | "proxy.batchCheck"
  | "browserStorage.importCookies"
  | "browserStorage.exportCookies"
  | "browserStorage.clear"
  | "settings.update"
  | "diagnostics.export"
  | "diagnostics.compare";

export type DesktopStatusPollId = "profiles.runtime" | "diagnostics.reports";

export interface DesktopTextRef {
  readonly key: string;
}

export interface DesktopApiProjection {
  readonly namespace: AutomationApiCapabilities["namespace"];
  readonly requestIdHeader: AutomationApiCapabilities["localManagementApi"]["requestIdHeader"];
  readonly tokenHeader: AutomationApiCapabilities["localManagementApi"]["tokenHeader"];
  readonly errorModel: AutomationApiCapabilities["localManagementApi"]["errorModel"];
  readonly source: "Automation API";
}

export interface DesktopNavigationItem {
  readonly id: DesktopViewId;
  readonly label: DesktopTextRef;
  readonly resource?: LocalManagementResourceId;
}

export interface DesktopActionProjection {
  readonly id: DesktopActionId;
  readonly label: DesktopTextRef;
  readonly icon: string;
  readonly operationId?: string;
  readonly endpointPath?: string;
  readonly resource?: LocalManagementResourceId;
  readonly status: AutomationApiOperation["status"] | "ui-only";
  readonly routeThrough: readonly string[];
  readonly requiresSelection: boolean;
}

export interface DesktopViewModel {
  readonly id: DesktopViewId;
  readonly title: DesktopTextRef;
  readonly resource?: LocalManagementResourceId;
  readonly dataSource: "api-projection";
  readonly actions: readonly DesktopActionId[];
  readonly emptyState: DesktopTextRef;
}

export interface DesktopStatusPoll {
  readonly id: DesktopStatusPollId;
  readonly intervalMs: number;
  readonly viewIds: readonly DesktopViewId[];
  readonly endpointPath: string;
  readonly routeThrough: readonly string[];
}

export interface DesktopUiModel {
  readonly module: typeof desktopUiModule;
  readonly source: "automation-api-projections";
  readonly defaultLocale: DesktopLocale;
  readonly supportedLocales: readonly DesktopLocale[];
  readonly api: DesktopApiProjection;
  readonly navigation: readonly DesktopNavigationItem[];
  readonly views: readonly DesktopViewModel[];
  readonly actions: readonly DesktopActionProjection[];
  readonly statusPolls: readonly DesktopStatusPoll[];
  readonly requiredTextKeys: readonly string[];
}

export interface DesktopShellRenderInput {
  readonly model?: DesktopUiModel;
  readonly locale?: DesktopLocale;
  readonly activeView?: DesktopViewId;
}

export interface DesktopShellDocument {
  readonly html: string;
  readonly locale: DesktopLocale;
  readonly activeView: DesktopViewId;
  readonly textKeys: readonly string[];
  readonly apiNamespace: string;
  readonly dataBindings: readonly DesktopDataBinding[];
}

export interface DesktopDataBinding {
  readonly viewId: DesktopViewId;
  readonly resource?: LocalManagementResourceId;
  readonly endpointPath?: string;
  readonly actionIds: readonly DesktopActionId[];
  readonly pollIds: readonly DesktopStatusPollId[];
}

export function buildDesktopUiModel(capabilities: AutomationApiCapabilities = buildAutomationApiCapabilities()): DesktopUiModel {
  const api: DesktopApiProjection = {
    namespace: capabilities.namespace,
    requestIdHeader: capabilities.localManagementApi.requestIdHeader,
    tokenHeader: capabilities.localManagementApi.tokenHeader,
    errorModel: capabilities.localManagementApi.errorModel,
    source: "Automation API"
  };
  const views = buildDesktopViews();
  const actions = buildDesktopActions(capabilities);

  return {
    module: desktopUiModule,
    source: "automation-api-projections",
    defaultLocale: "en",
    supportedLocales: ["en", "zh-CN"],
    api,
    navigation: views.map((viewModel) => ({ id: viewModel.id, label: viewModel.title, resource: viewModel.resource })),
    views,
    actions,
    statusPolls: buildStatusPolls(capabilities),
    requiredTextKeys: collectTextKeys(views, actions, buildStatusPolls(capabilities))
  };
}

export function renderDesktopShell(input: DesktopShellRenderInput = {}): DesktopShellDocument {
  const model = input.model ?? buildDesktopUiModel();
  const locale = input.locale ?? model.defaultLocale;
  const activeView = input.activeView ?? "profiles";
  const dataBindings = model.views.map((viewModel) => ({
    viewId: viewModel.id,
    resource: viewModel.resource,
    endpointPath: viewModel.resource ? resourceEndpoint(model, viewModel.resource) : undefined,
    actionIds: viewModel.actions,
    pollIds: model.statusPolls.filter((poll) => poll.viewIds.includes(viewModel.id)).map((poll) => poll.id)
  }));

  return {
    html: [
      `<main data-module="${model.module}" data-source="${model.source}" data-locale="${locale}">`,
      `<nav data-region="navigation">${model.navigation.map(renderNavigationItem).join("")}</nav>`,
      `<section data-region="toolbar">${model.actions.map(renderActionButton).join("")}</section>`,
      `<section data-region="views">${model.views.map((viewModel) => renderView(viewModel, activeView)).join("")}</section>`,
      `<section data-region="status-polls">${model.statusPolls.map(renderStatusPoll).join("")}</section>`,
      "</main>"
    ].join(""),
    locale,
    activeView,
    textKeys: model.requiredTextKeys,
    apiNamespace: model.api.namespace,
    dataBindings
  };
}

function buildDesktopViews(): readonly DesktopViewModel[] {
  return [
    view("profiles", "ui.views.profiles", "profiles", ["profile.create", "profile.import"]),
    view("fingerprints", "ui.views.fingerprints", "fingerprints", ["fingerprint.edit"], "ui.empty.fingerprints"),
    view("proxies", "ui.views.proxies", "proxies", ["proxy.create", "proxy.batchCheck"]),
    view("browserStorage", "ui.views.browserStorage", "browserStorage", ["browserStorage.importCookies", "browserStorage.exportCookies", "browserStorage.clear"]),
    view("diagnostics", "ui.views.diagnostics", "diagnostics", ["diagnostics.export", "diagnostics.compare"]),
    view("settings", "ui.views.settings", "runtimeSettings", ["settings.update"]),
    view("logs", "ui.views.logs", "launchLogs", []),
    view("audit", "ui.views.audit", "auditEvents", [])
  ];
}

function buildDesktopActions(capabilities: AutomationApiCapabilities): readonly DesktopActionProjection[] {
  return [
    action(capabilities, "profile.export", "ui.actions.profile.export", "download", "profile.export", "profiles", true, "available"),
    action(capabilities, "profile.import", "ui.actions.profile.import", "upload", "profile.import", "profiles", false, "available"),
    action(capabilities, "profile.create", "ui.actions.profile.create", "plus", "profile.create", "profiles", false),
    action(capabilities, "profile.edit", "ui.actions.profile.edit", "edit", "profile.update", "profiles", true),
    action(capabilities, "profile.start", "ui.actions.profile.start", "play", "profile.launch", "profiles", true),
    action(capabilities, "profile.stop", "ui.actions.profile.stop", "square", "profile.stop", "profiles", true),
    action(capabilities, "profile.diagnose", "ui.actions.profile.diagnose", "activity", "diagnostics.run", "diagnostics", true),
    action(capabilities, "fingerprint.edit", "ui.actions.fingerprint.edit", "edit", "fingerprint.update", "fingerprints", true),
    action(capabilities, "proxy.create", "ui.actions.proxy.create", "plus", "proxy.create", "proxies", false),
    action(capabilities, "proxy.edit", "ui.actions.proxy.edit", "edit", "proxy.update", "proxies", true),
    action(capabilities, "proxy.delete", "ui.actions.proxy.delete", "trash", "proxy.delete", "proxies", true),
    action(capabilities, "proxy.check", "ui.actions.proxy.check", "shield-check", "proxy.check", "proxies", true),
    action(capabilities, "proxy.batchCheck", "ui.actions.proxy.batchCheck", "shield-check", "proxy.check", "proxies", true),
    action(capabilities, "browserStorage.importCookies", "ui.actions.browserStorage.importCookies", "upload", undefined, "browserStorage", true),
    action(capabilities, "browserStorage.exportCookies", "ui.actions.browserStorage.exportCookies", "download", undefined, "browserStorage", true),
    action(capabilities, "browserStorage.clear", "ui.actions.browserStorage.clear", "trash", undefined, "browserStorage", true),
    action(capabilities, "settings.update", "ui.actions.settings.update", "save", undefined, "runtimeSettings", false),
    action(capabilities, "diagnostics.export", "ui.actions.diagnostics.export", "download", undefined, "diagnostics", false, "ui-only"),
    action(capabilities, "diagnostics.compare", "ui.actions.diagnostics.compare", "git-compare", undefined, "diagnostics", true, "ui-only")
  ];
}

function buildStatusPolls(capabilities: AutomationApiCapabilities): readonly DesktopStatusPoll[] {
  const profileList = managementEndpoint(capabilities, "profile.list");
  const diagnosticsRead = managementEndpoint(capabilities, "diagnostics.read");

  return [
    {
      id: "profiles.runtime",
      intervalMs: 1000,
      viewIds: ["profiles", "diagnostics"],
      endpointPath: profileList?.path ?? `${capabilities.namespace}/profiles`,
      routeThrough: profileList?.routeThrough ?? ["Profile Core"]
    },
    {
      id: "diagnostics.reports",
      intervalMs: 5000,
      viewIds: ["diagnostics"],
      endpointPath: diagnosticsRead?.path ?? `${capabilities.namespace}/profiles/{profileId}/diagnostics`,
      routeThrough: diagnosticsRead?.routeThrough ?? ["Diagnostics Center"]
    }
  ];
}

function view(
  id: DesktopViewId,
  titleKey: string,
  resource: LocalManagementResourceId,
  actions: readonly DesktopActionId[],
  emptyStateKey = `ui.empty.${id}`
): DesktopViewModel {
  return {
    id,
    title: text(titleKey),
    resource,
    dataSource: "api-projection",
    actions,
    emptyState: text(emptyStateKey)
  };
}

function action(
  capabilities: AutomationApiCapabilities,
  id: DesktopActionId,
  labelKey: string,
  icon: string,
  operationId: string | undefined,
  resource: LocalManagementResourceId,
  requiresSelection: boolean,
  status?: DesktopActionProjection["status"]
): DesktopActionProjection {
  const operation = operationId ? capabilities.operations.find((entry) => entry.id === operationId) : undefined;
  const endpoint = operationId ? managementEndpoint(capabilities, operationId) : undefined;

  return {
    id,
    label: text(labelKey),
    icon,
    operationId,
    endpointPath: endpoint?.path ?? operation?.path,
    resource,
    status: status ?? operation?.status ?? "planned",
    routeThrough: endpoint?.routeThrough ?? operation?.routeThrough ?? ["Automation API"],
    requiresSelection
  };
}

function managementEndpoint(capabilities: AutomationApiCapabilities, operationId: string): AutomationApiCapabilities["localManagementApi"]["endpoints"][number] | undefined {
  return capabilities.localManagementApi.endpoints.find((endpoint) => endpoint.operationId === operationId);
}

function text(key: string): DesktopTextRef {
  return { key };
}

function collectTextKeys(
  views: readonly DesktopViewModel[],
  actions: readonly DesktopActionProjection[],
  statusPolls: readonly DesktopStatusPoll[]
): readonly string[] {
  return Array.from(new Set([
    ...views.flatMap((viewModel) => [viewModel.title.key, viewModel.emptyState.key]),
    ...actions.map((entry) => entry.label.key),
    ...statusPolls.map((entry) => `ui.statusPolls.${entry.id}`)
  ])).sort();
}

function renderNavigationItem(item: DesktopNavigationItem): string {
  return `<button type="button" data-view-target="${item.id}" data-i18n="${item.label.key}" data-resource="${item.resource ?? ""}"></button>`;
}

function renderActionButton(actionProjection: DesktopActionProjection): string {
  return [
    `<button type="button" data-action="${actionProjection.id}" data-icon="${actionProjection.icon}"`,
    ` data-i18n="${actionProjection.label.key}" data-operation="${actionProjection.operationId ?? ""}"`,
    ` data-endpoint="${actionProjection.endpointPath ?? ""}" data-requires-selection="${String(actionProjection.requiresSelection)}"></button>`
  ].join("");
}

function renderView(viewModel: DesktopViewModel, activeView: DesktopViewId): string {
  const active = viewModel.id === activeView;

  return [
    `<section data-view="${viewModel.id}" data-resource="${viewModel.resource ?? ""}" data-active="${String(active)}"`,
    ` data-data-source="${viewModel.dataSource}" data-i18n-title="${viewModel.title.key}" data-i18n-empty="${viewModel.emptyState.key}">`,
    `<div data-slot="summary"></div>`,
    `<div data-slot="table"></div>`,
    `<div data-slot="detail"></div>`,
    "</section>"
  ].join("");
}

function renderStatusPoll(poll: DesktopStatusPoll): string {
  return `<div data-status-poll="${poll.id}" data-interval-ms="${poll.intervalMs}" data-endpoint="${poll.endpointPath}" data-i18n="ui.statusPolls.${poll.id}"></div>`;
}

function resourceEndpoint(model: DesktopUiModel, resource: LocalManagementResourceId): string | undefined {
  return model.actions.find((actionProjection) => actionProjection.resource === resource && actionProjection.endpointPath)?.endpointPath;
}
