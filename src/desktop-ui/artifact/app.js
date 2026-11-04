(function () {
  const model = window.MaskPilotDesktopModel;
  const locales = window.MaskPilotDesktopLocales;

  const icons = {
    profiles: iconSvg("M4 6h16M4 12h16M4 18h16M8 6v12"),
    fingerprints: iconSvg("M12 3v18M7 8c0-3 2-5 5-5s5 2 5 5v2c0 4-2 7-5 10-3-3-5-6-5-10V8Z"),
    proxies: iconSvg("M4 12h15M12 5l7 7-7 7"),
    storage: iconSvg("M4 7c0-2 4-4 8-4s8 2 8 4-4 4-8 4-8-2-8-4Zm0 0v10c0 2 4 4 8 4s8-2 8-4V7"),
    diagnostics: iconSvg("M4 19h16M7 16l3-7 4 4 3-8"),
    settings: iconSvg("M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-5v3m0 12v3M3 12h3m12 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"),
    logs: iconSvg("M6 4h12v16H6zM9 8h6M9 12h6M9 16h4"),
    audit: iconSvg("M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3Zm-3 9 2 2 4-5"),
    close: iconSvg("M6 6l12 12M18 6 6 18"),
    plus: iconSvg("M12 5v14M5 12h14"),
    edit: iconSvg("M4 20h4L19 9l-4-4L4 16v4ZM14 6l4 4"),
    play: iconSvg("M8 5v14l11-7-11-7Z"),
    stop: iconSvg("M7 7h10v10H7z"),
    activity: iconSvg("M4 12h4l2-6 4 12 2-6h4"),
    shield: iconSvg("M12 3l7 3v5c0 5-3 8-7 10-4-2-7-5-7-10V6l7-3Z"),
    upload: iconSvg("M12 16V4M7 9l5-5 5 5M5 20h14"),
    download: iconSvg("M12 4v12M7 11l5 5 5-5M5 20h14"),
    trash: iconSvg("M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13"),
    save: iconSvg("M5 5h12l2 2v12H5zM8 5v6h8M8 19v-5h8v5"),
    compare: iconSvg("M7 7h12M7 7l4-4M7 7l4 4M17 17H5M17 17l-4-4M17 17l-4 4"),
    refresh: iconSvg("M20 6v6h-6M4 18v-6h6M18 11a6 6 0 0 0-10-4L4 11m2 2a6 6 0 0 0 10 4l4-4")
  };

  const fingerprintSections = [
    { id: "identity", index: "01", title: "Identity", hint: "UA, CH", tone: "identity", fields: ["userAgent", "clientHintsPlatform", "clientHintsPlatformVersion", "clientHintsArchitecture", "clientHintsBitness", "clientHintsMobile", "clientHintsBrands"] },
    { id: "locale", index: "02", title: "Locale", hint: "Language, geo", tone: "locale", fields: ["timezone", "language", "browserUiLocale", "geolocationPermission", "geolocationAccuracy", "geolocationLatitude", "geolocationLongitude", "geolocationOrigins"] },
    { id: "network", index: "03", title: "Network & WebRTC", hint: "WebRTC, relay", tone: "network", fields: ["webrtc", "webrtcRelayMode", "webrtcRelayUrls", "webrtcRelayUsername", "webrtcRelayCredential", "webrtcRelayTransport", "certificateErrorPolicy", "portGuard", "portGuardAllowlist", "profileStartupArgs"] },
    { id: "display", index: "04", title: "Display & Hardware", hint: "Screen, fonts", tone: "display", fields: ["screen", "cpuCores", "memoryGb", "fonts", "fontCandidatesCustom", "clientRectsNoise"] },
    { id: "graphics", index: "05", title: "Graphics & Audio", hint: "Canvas, WebGL", tone: "graphics", fields: ["canvasNoise", "audioNoise", "webglExpectedExtensions", "webgpuMode", "webgpuExpectedFeatures", "webglExpectedParameters", "webglExpectedShaderPrecision", "webgpuExpectedLimits"] },
    { id: "privacy", index: "06", title: "Media & Privacy", hint: "Devices, APIs", tone: "privacy", fields: ["doNotTrack", "speechOverride", "permissionCamera", "permissionMicrophone", "permissionNotifications", "permissionClipboardRead", "permissionClipboardWrite", "mediaDevicesMode", "highSignalApisPolicy", "pluginsPolicy", "permissionOrigins", "speechVoices", "mediaDevicesDevices"] }
  ];

  const templateSections = [
    { title: "Overview", fields: ["assetName", "assetOs", "assetOsVersion", "assetBrowserMajor"] },
    { title: "Browser & Locale", fields: ["userAgent", "clientHintsPlatform", "clientHintsPlatformVersion", "clientHintsArchitecture", "clientHintsBitness", "clientHintsMobile", "clientHintsBrands", "assetLanguage", "assetLanguages", "assetTimezone"] },
    { title: "Screen & Hardware", fields: ["screen", "assetDeviceScale", "cpuCores", "memoryGb"] },
    { title: "Graphics", fields: ["assetWebglVendor", "assetWebglRenderer", "webglExpectedExtensions", "webglExpectedParameters", "webglExpectedShaderPrecision", "canvasNoise", "clientRectsNoise", "webgpuMode", "webgpuExpectedFeatures", "webgpuExpectedLimits"] },
    { title: "Media & Privacy", fields: ["audioNoise", "fonts", "speechOverride", "speechVoices", "webrtc", "doNotTrack", "portGuard", "assetGeolocation"] }
  ];

  const fieldLabels = {
    assetName: "Name",
    assetOs: "OS",
    assetOsVersion: "OS Version",
    assetBrowserMajor: "Browser Major",
    assetLanguage: "Language",
    assetLanguages: "Languages",
    assetTimezone: "Timezone",
    assetDeviceScale: "Device Scale",
    assetWebglVendor: "WebGL Vendor",
    assetWebglRenderer: "WebGL Renderer",
    assetGeolocation: "Geolocation",
    userAgent: "User-Agent",
    clientHintsPlatform: "CH Platform",
    clientHintsPlatformVersion: "CH Platform Version",
    clientHintsArchitecture: "CH Architecture",
    clientHintsBitness: "CH Bitness",
    clientHintsMobile: "CH Mobile",
    clientHintsBrands: "CH Brands JSON",
    timezone: "Timezone",
    language: "Language",
    browserUiLocale: "Browser UI Locale",
    geolocationPermission: "Geolocation",
    geolocationAccuracy: "Accuracy",
    geolocationLatitude: "Latitude",
    geolocationLongitude: "Longitude",
    geolocationOrigins: "Permission Origins",
    webrtc: "WebRTC",
    webrtcRelayMode: "Relay Mode",
    webrtcRelayUrls: "TURN / STUN URLs",
    webrtcRelayUsername: "Relay Username",
    webrtcRelayCredential: "Relay Credential",
    webrtcRelayTransport: "Relay Transport",
    certificateErrorPolicy: "Certificate Errors",
    profileStartupArgs: "Profile Startup Args",
    portGuard: "Port Guard",
    portGuardAllowlist: "Port Guard Allowlist",
    screen: "Screen",
    cpuCores: "CPU Cores",
    memoryGb: "Memory GB",
    fonts: "Fonts",
    fontCandidatesCustom: "Custom Fonts",
    clientRectsNoise: "ClientRects Noise",
    canvasNoise: "Canvas Noise",
    audioNoise: "Audio Noise",
    webglExpectedExtensions: "WebGL Extensions",
    webglExpectedParameters: "WebGL Parameters JSON",
    webglExpectedShaderPrecision: "WebGL Shader Precision JSON",
    webgpuMode: "WebGPU Mode",
    webgpuExpectedFeatures: "WebGPU Features",
    webgpuExpectedLimits: "WebGPU Limits JSON",
    doNotTrack: "DNT",
    speechOverride: "Speech Override",
    speechVoices: "Speech Voices JSON",
    permissionCamera: "Camera",
    permissionMicrophone: "Microphone",
    permissionNotifications: "Notifications",
    permissionClipboardRead: "Clipboard Read",
    permissionClipboardWrite: "Clipboard Write",
    permissionOrigins: "Shared Permission Origins",
    mediaDevicesMode: "Media Devices",
    mediaDevicesDevices: "Media Devices JSON",
    highSignalApisPolicy: "High-Signal APIs",
    pluginsPolicy: "Plugins / PDF"
  };

  const state = {
    locale: readSavedLocale(),
    activeView: "profiles",
    selectedId: "",
    selectedIds: [],
    selectedIdsView: "profiles",
    pollTimer: undefined,
    pollViewId: "",
    viewStates: Object.fromEntries(model.views.map((view) => [
      view.id,
      { status: "idle", rows: model.sampleRows[view.id] ?? [], errorKey: "" }
    ])),
    actionState: { status: "idle", messageKey: "" },
    drawer: { status: "closed", kind: "", rowId: "", sourceProfileId: "", fields: {} },
    wizardStep: "account",
    selectedTemplateId: "fingerprint-1",
    selectedCookieMode: "clean",
    activeCookieProfileId: "",
    activeCookieSnapshotId: "",
    cookieSnapshotsByProfile: {},
    cookieDirty: false,
    cookieBufferDirty: false,
    cookieBufferText: "",
    cookieRuntimePending: false,
    cookieSearch: "",
    diagnosticsFilter: "",
    diagnosticsCompareRows: [],
    diagnosticsExportedAt: "",
    actionFeedback: { scope: "", targetId: "", status: "", messageText: "", messageKey: "" },
    dirtyEditor: false,
    lastFocusedInvalid: "",
    validationErrors: {},
    cookieRows: [
      { name: "session", value: "masked", domain: "example.test", path: "/", expires: "session", flags: "HttpOnly" }
    ]
  };

  function t(key) {
    return locales[state.locale]?.[key] ?? locales[model.defaultLocale]?.[key] ?? key;
  }

  function readSavedLocale() {
    try {
      const locale = window.localStorage?.getItem("maskpilot.ui.locale");
      return model.supportedLocales.includes(locale) ? locale : model.defaultLocale;
    } catch {
      return model.defaultLocale;
    }
  }

  function saveLocalePreference(locale) {
    try {
      window.localStorage?.setItem("maskpilot.ui.locale", locale);
    } catch {
      return;
    }
  }

  function icon(name) {
    return icons[name] ?? "";
  }

  function iconSvg(path) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
  }

  function render() {
    const root = document.getElementById("app");
    const activeView = getActiveView();
    const viewState = getViewState(activeView.id);
    const rows = viewState.rows;
    const selectedRow = rows.find((row) => row.id === state.selectedId) ?? rows[0];

    state.selectedId = selectedRow?.id ?? "";
    state.selectedIds = activeSelectedIds(activeView.id).filter((id) => rows.some((row) => row.id === id));
    state.selectedIdsView = activeView.id;

    document.documentElement.lang = state.locale;
    document.title = t("ui.app.title");

    root.innerHTML = `
      <div class="app">
        ${renderSidebar()}
        <main class="workspace">
          ${renderTopbar()}
          ${renderMainViews()}
          ${renderStatusStrip()}
        </main>
        ${renderProfileDrawer()}
        ${renderAssetDrawer()}
      </div>
    `;

    bindEvents();
    syncStatusPolling(activeView);
  }

  function renderSidebar() {
    return `
      <aside class="sidebar">
        <div class="brand">
          <div class="brand-mark">MP</div>
          <div>
            <h1>${escapeHtml(t("ui.app.title"))}</h1>
            <p>${escapeHtml(t("ui.app.subtitle"))}</p>
          </div>
        </div>
        <nav class="nav" aria-label="Primary">
          ${model.navigation.map((item) => {
            const active = item.id === state.activeView;
            const rows = getViewState(item.id).rows;
            return `
              <button class="nav-item ${active ? "active" : ""}" type="button" data-view-target="${item.id}" aria-current="${active ? "page" : "false"}">
                <span class="nav-label">${icon(item.icon)}${escapeHtml(t(item.labelKey))}</span>
                <span class="count">${rows.length}</span>
              </button>
            `;
          }).join("")}
        </nav>
      </aside>
    `;
  }

  function renderTopbar() {
    const connection = getLocalApiConnection();
    const activeView = getActiveView();

    return `
      <header class="topbar">
        <div class="topbar-context">
          <span>${escapeHtml(t("ui.workspace.currentView"))}</span>
          <strong>${escapeHtml(t(activeView.titleKey))}</strong>
        </div>
        <div class="connection">
          <span class="connection-pill" data-kind="${connection?.token ? "connected" : "local"}">${escapeHtml(connection?.token ? t("ui.app.apiConnected") : t("ui.app.apiLocal"))}</span>
          <code>${escapeHtml(connection?.url || model.api.namespace)}</code>
        </div>
      </header>
    `;
  }

  function renderStatusStrip() {
    const connection = getLocalApiConnection();
    return `
      <footer class="status-strip" data-status="${state.actionState.status === "failed" ? "error" : "ready"}">
        <div>
          <span class="status-dot"></span>
          <span>${escapeHtml(actionStatusText())}</span>
        </div>
        <div class="status-strip-meta">
          <span>${escapeHtml(t("ui.app.api"))}: ${escapeHtml(connection?.token ? t("ui.app.apiConnected") : t("ui.app.apiLocal"))}</span>
          <span>${escapeHtml(t("ui.app.request"))}: ${escapeHtml(model.api.requestIdHeader)}</span>
        </div>
      </footer>
    `;
  }

  function actionStatusText() {
    if (state.actionState.messageText) return state.actionState.messageText;
    if (state.actionState.messageKey) return t(state.actionState.messageKey);
    return t("ui.state.ready");
  }

  function renderMainViews() {
    return model.views.map((view) => {
      const active = view.id === state.activeView;
      const viewState = getViewState(view.id);
      return `
        <section id="${view.id}-view" class="view ${active ? "active" : ""}" data-view="${view.id}">
          ${renderViewHeader(view, viewState)}
          ${renderViewBody(view, viewState)}
        </section>
      `;
    }).join("");
  }

  function renderViewHeader(view, viewState) {
    const actionIds = view.id === "browserStorage"
      ? view.actions.filter((actionId) => !["browserStorage.importCookies", "browserStorage.exportCookies", "browserStorage.clear"].includes(actionId))
      : view.actions;
    const rows = getViewState(view.id).rows;
    return `
      <div class="view-header" data-ops-header>
        <div class="view-title-block">
          <h2>${escapeHtml(t(view.titleKey))}</h2>
          <p>${escapeHtml(t(view.emptyKey))}</p>
        </div>
        <div class="ops-meta" data-ops-meta>
          <span>${escapeHtml(t("ui.app.records"))}: <strong>${rows.length}</strong></span>
          <span>${escapeHtml(t("ui.app.selected"))}: <strong>${activeSelectedIds(view.id).length}</strong></span>
          <span>${escapeHtml(t("ui.app.api"))}: <strong>${escapeHtml(getLocalApiConnection()?.token ? t("ui.app.apiConnected") : t("ui.app.apiLocal"))}</strong></span>
        </div>
        <div class="actions">
          <button class="button secondary view-refresh" type="button" data-refresh-view>
            <span class="button-icon">${icon("refresh")}</span>
            <span>${escapeHtml(t("ui.workspace.refresh"))}</span>
          </button>
          ${actionIds.map((actionId) => renderActionButton(actionId)).join("")}
        </div>
        ${renderStateBanner(viewState)}
      </div>
    `;
  }

  function renderStateBanner(viewState) {
    if (viewState.status === "loading") return `<div class="status-line-inline">${escapeHtml(t("ui.state.loading"))}</div>`;
    if (viewState.status === "error") return `<div class="status-line-inline error">${escapeHtml(t(viewState.errorKey || "ui.state.error"))}</div>`;
    if (viewState.status === "offline") return `<div class="status-line-inline">${escapeHtml(t("ui.state.offline"))}</div>`;
    return "";
  }

  function renderViewBody(view, viewState) {
    if (view.id === "profiles") return renderProfilesView(viewState.rows);
    if (view.id === "fingerprints") return renderFingerprintsView(view, viewState.rows);
    if (view.id === "proxies") return renderProxiesView(view, viewState.rows);
    if (view.id === "browserStorage") return renderStorageView(view, viewState.rows);
    if (view.id === "settings") return renderSettingsView(view, viewState.rows);
    if (view.id === "diagnostics") return renderDiagnosticsView(view, viewState.rows);
    if (view.id === "logs") return renderLaunchLogsView(view, viewState.rows);
    if (view.id === "audit") return renderAuditView(view, viewState.rows);
    return renderResourceView(view, viewState.rows);
  }

  function renderFingerprintsView(view, rows) {
    const selected = rows.find((row) => row.id === state.selectedId) ?? rows[0] ?? model.sampleRows.fingerprints[0];
    state.selectedTemplateId = selected?.id || state.selectedTemplateId;
    return `
      <div class="split equal">
        <section class="panel">
          <div class="table-toolbar">
            <div>
              <h3>${escapeHtml(t("ui.fingerprint.templates"))}</h3>
              <div class="cell-sub">${escapeHtml(t("ui.fingerprint.templatesHelp"))}</div>
            </div>
            <button class="button primary" type="button" data-template-create>${icon("plus")}<span>${escapeHtml(t("ui.fingerprint.newTemplate"))}</span></button>
          </div>
          <div class="template-list" data-template-list>
            ${rows.length ? rows.map((row) => renderTemplateCard(row, row.id === state.selectedTemplateId)).join("") : `<p class="empty">${escapeHtml(t(view.emptyKey))}</p>`}
          </div>
        </section>
        <section class="panel">
          <div class="table-toolbar">
            <div>
              <h3>${escapeHtml(selected?.name || t("ui.fingerprint.templateDetail"))}</h3>
              <div class="cell-sub">${escapeHtml(t("ui.fingerprint.templateMutationHelp"))}</div>
            </div>
            <div class="actions">
              <button class="button secondary" type="button" data-template-duplicate="${escapeHtml(selected?.id || "")}">${icon("compare")}<span>${escapeHtml(t("ui.actions.fingerprint.duplicate"))}</span></button>
              <button class="button primary" type="button" data-inline-action="fingerprint.edit" data-inline-row="${escapeHtml(selected?.id || "")}">${icon("edit")}<span>${escapeHtml(t("ui.actions.fingerprint.edit"))}</span></button>
            </div>
          </div>
          ${selected ? renderTemplateDetail(selected) : `<p class="empty">${escapeHtml(t(view.emptyKey))}</p>`}
        </section>
      </div>
    `;
  }

  function renderTemplateCard(row, selected) {
    return `
      <div class="template-card ${selected ? "active" : ""}" data-row-id="${escapeHtml(row.id)}" data-template-select="${escapeHtml(row.id)}" aria-pressed="${String(selected)}">
        <button class="link-button template-main" type="button" data-template-select="${escapeHtml(row.id)}">
          <span class="cell-title">${escapeHtml(row.name)}</span>
          <span class="cell-sub">${escapeHtml(row.os || row.detailText || "Windows")} · ${escapeHtml(row.language || "en-US")} · ${escapeHtml(row.timezone || "America/Denver")}</span>
          <span class="cell-sub">${escapeHtml(row.fingerprintName || row.id)}</span>
        </button>
        <div class="template-card-actions">
          <button class="icon-button" type="button" data-template-duplicate="${escapeHtml(row.id)}" aria-label="${escapeHtml(t("ui.actions.fingerprint.duplicate"))}" title="${escapeHtml(t("ui.actions.fingerprint.duplicate"))}">${icon("compare")}</button>
          <button class="icon-button" type="button" data-inline-action="fingerprint.edit" data-inline-row="${escapeHtml(row.id)}" aria-label="${escapeHtml(t("ui.actions.fingerprint.edit"))}" title="${escapeHtml(t("ui.actions.fingerprint.edit"))}">${icon("edit")}</button>
        </div>
      </div>
    `;
  }

  function renderTemplateDetail(row) {
    return `
      <div id="template-detail">
        <div class="metrics">
          <div class="metric"><span>OS</span><strong>${escapeHtml(row.os || "Windows")}</strong></div>
          <div class="metric"><span>Browser</span><strong>${escapeHtml(row.browser || row.name)}</strong></div>
          <div class="metric"><span>Locale</span><strong>${escapeHtml(row.language || "en-US")}</strong></div>
          <div class="metric"><span>Screen</span><strong>${escapeHtml(row.screen || "1920x1080")}</strong></div>
        </div>
        <div class="form-grid">
          <div><div class="cell-title">Hardware</div><div class="cell-sub">${escapeHtml(row.cpu || "8")} cores · ${escapeHtml(row.memory || "16")} GB</div></div>
          <div><div class="cell-title">WebRTC</div><div class="cell-sub">${escapeHtml(row.webrtc || "Disable non-proxied UDP")}</div></div>
          <div><div class="cell-title">Canvas</div><div class="cell-sub">${escapeHtml(row.canvas || "stable")}</div></div>
          <div><div class="cell-title">Audio</div><div class="cell-sub">${escapeHtml(row.audio || "native")}</div></div>
          <div><div class="cell-title">Fonts</div><div class="cell-sub">${escapeHtml(row.fonts || "Arial, Calibri, Segoe UI")}</div></div>
          <div class="span-2"><div class="cell-title">WebGL</div><div class="cell-sub">${escapeHtml(row.webgl || "Google Inc. / ANGLE")}</div></div>
        </div>
      </div>
    `;
  }

  function renderProfilesView(rows) {
    const summary = profileSummary(rows);
    return `
      <div class="summary" data-profile-workspace>
        ${model.profileWorkspace.summary.map((item) => `
          <div class="metric">
            <span>${escapeHtml(t(item.labelKey))}</span>
            <strong>${summary[item.id] ?? 0}</strong>
          </div>
        `).join("")}
      </div>
      ${renderProfileReadiness(summary)}
      <div class="profile-workspace">
        <section class="panel">
          <div class="table-toolbar">
            <div>
              <h3>${escapeHtml(t("ui.workspace.accountEnvironments"))}</h3>
              <p class="sub">${escapeHtml(t("ui.workspace.accountHelp"))}</p>
            </div>
            <input class="search" type="search" data-search="profiles" aria-label="${escapeHtml(t("ui.workspace.search"))}" placeholder="${escapeHtml(t("ui.workspace.search"))}">
          </div>
          <div class="profile-list" data-profile-list>
            ${rows.length > 0 ? rows.map(renderProfileRow).join("") : `<p class="empty">${escapeHtml(t("ui.empty.profiles"))}</p>`}
          </div>
        </section>
        <aside class="side-stack">
          ${renderSelectionPanel("profiles", rows.find((row) => row.id === state.selectedId))}
          ${renderPollPanel()}
        </aside>
      </div>
    `;
  }

  function renderProfileReadiness(summary) {
    const needsAttention = summary.unverified > 0;
    const runningLabel = t("ui.profile.summary.running");
    const stoppedLabel = t("ui.profile.summary.stopped");
    const unverifiedLabel = t("ui.profile.summary.unverified");
    return `
      <div class="profile-readiness" data-profile-readiness data-attention="${String(needsAttention)}">
        <div>
          <span class="status-dot"></span>
          <strong>${escapeHtml(t(needsAttention ? "ui.profile.opsAttention" : "ui.profile.opsReady"))}</strong>
        </div>
        <div class="profile-readiness-stats">
          <span>${escapeHtml(runningLabel)}: ${summary.running}</span>
          <span>${escapeHtml(stoppedLabel)}: ${summary.stopped}</span>
          <span>${escapeHtml(unverifiedLabel)}: ${summary.unverified}</span>
        </div>
      </div>
    `;
  }

  function renderProfileRow(row) {
    const selected = row.id === state.selectedId;
    const checked = state.selectedIds.includes(row.id);
    const runtimeAction = runtimeActionFor(row);
    return `
      <div class="profile-card" data-profile-card data-row-id="${escapeHtml(row.id)}" data-selected="${String(selected)}" aria-pressed="${String(selected)}">
        <div class="profile-card-main">
          <div class="profile-identity">
            <label class="select-cell">
              <input type="checkbox" data-profile-select="${escapeHtml(row.id)}" ${checked ? "checked" : ""}>
            </label>
            <div>
              <button class="link-button profileName" type="button" data-row-id="${escapeHtml(row.id)}">${escapeHtml(row.name)}</button>
              <div class="cell-sub">${escapeHtml(row.id)}</div>
            </div>
          </div>
          <div class="profile-state">
            <div class="profile-state-item">
              <span>${escapeHtml(t("ui.profile.column.status"))}</span>
              ${renderStatusPill(row.statusKey)}
            </div>
            <div class="profile-state-item">
              <span>${escapeHtml(t("ui.profile.column.diagnostics"))}</span>
              <strong>${escapeHtml(t(row.diagnosticsKey || "ui.status.unverified"))}</strong>
            </div>
            <div class="profile-state-item">
              <span>${escapeHtml(t("ui.profile.column.updated"))}</span>
              <strong>${escapeHtml(row.updatedAt || t("ui.app.noSelection"))}</strong>
            </div>
          </div>
          <div class="profile-actions">
            ${renderProfileAction(runtimeAction, row, runtimeAction === "profile.stop" ? "danger" : "primary")}
            ${renderProfileAction("profile.diagnose", row, "secondary")}
            ${renderProfileAction("profile.edit", row, "secondary")}
          </div>
        </div>
        <div class="profile-resource-grid">
          ${renderProfileResource(row, "fingerprint", "fingerprints", row.fingerprintId, row.fingerprintName, "ui.profile.column.fingerprint", "ui.actions.resource.fingerprint")}
          ${renderProfileResource(row, "proxy", "proxies", row.proxyId, row.proxyName, "ui.profile.column.proxy", "ui.actions.resource.proxy")}
          ${renderProfileResource(row, "browserStorage", "browserStorage", row.browserStorageId, row.browserStorageName, "ui.profile.column.storage", "ui.actions.resource.storage")}
          ${renderProfileResource(row, "runtimeSettings", "settings", row.runtimeSettingsId, row.runtimeName, "ui.profile.column.runtime", "ui.actions.resource.runtime")}
          <div class="profile-resource-card" data-profile-diagnostics>
            <span>${escapeHtml(t("ui.profile.column.diagnostics"))}</span>
            <strong>${escapeHtml(t(row.diagnosticsKey || "ui.status.unverified"))}</strong>
            <small>${escapeHtml(t("ui.profile.row.diagnosticsHelp"))}</small>
          </div>
        </div>
        ${renderActionFeedback("profile", row.id)}
      </div>
    `;
  }

  function renderProfileResource(row, kind, viewId, resourceId, label, labelKey, titleKey) {
    return `
      <button class="profile-resource-card" type="button" data-resource-action="${kind}" data-resource-view="${viewId}" data-resource-id="${escapeHtml(resourceId || "")}" data-profile-id="${escapeHtml(row.id)}" title="${escapeHtml(t(titleKey))}">
        <span>${escapeHtml(t(labelKey))}</span>
        <strong>${escapeHtml(label || resourceId || t("ui.app.noSelection"))}</strong>
        <small>${escapeHtml(resourceId || t("ui.profile.row.unbound"))}</small>
      </button>
    `;
  }

  function renderBoundResource(row, kind, viewId, resourceId, label, titleKey) {
    return `
      <button class="resource-link" type="button" data-resource-action="${kind}" data-resource-view="${viewId}" data-resource-id="${escapeHtml(resourceId || "")}" data-profile-id="${escapeHtml(row.id)}" title="${escapeHtml(t(titleKey))}">
        <span class="cell-title">${escapeHtml(label || resourceId || t("ui.app.noSelection"))}</span>
        <span class="cell-sub">${escapeHtml(resourceId || "")}</span>
      </button>
    `;
  }

  function renderCompactResource(row, kind, viewId, resourceId, label, titleKey) {
    return `
      <button class="resource-chip" type="button" data-resource-action="${kind}" data-resource-view="${viewId}" data-resource-id="${escapeHtml(resourceId || "")}" data-profile-id="${escapeHtml(row.id)}" title="${escapeHtml(t(titleKey))}">
        ${escapeHtml(label || resourceId || t("ui.app.noSelection"))}
      </button>
    `;
  }

  function renderResourceView(view, rows) {
    return `
      <div class="workspace-grid">
        <section class="panel">
          <div class="table-toolbar">
            <div>
              <h3>${escapeHtml(t(view.titleKey))}</h3>
              <p class="sub">${escapeHtml(t(view.emptyKey))}</p>
            </div>
          </div>
          <div class="table-scroll">
            <div class="table">
              <div class="table-head ${view.id === "proxies" ? "proxy-cols" : "asset-cols"}">
                <span>${escapeHtml(t("ui.table.name"))}</span>
                <span>${escapeHtml(t("ui.table.status"))}</span>
                <span>${escapeHtml(t("ui.table.updated"))}</span>
                <span>${escapeHtml(t("ui.panel.source"))}</span>
                <span>${escapeHtml(t("ui.profile.column.actions"))}</span>
              </div>
              ${rows.length > 0 ? rows.map((row) => renderResourceRow(view, row)).join("") : `<p class="empty">${escapeHtml(t(view.emptyKey))}</p>`}
            </div>
          </div>
        </section>
        <aside class="side-stack">
          ${renderSelectionPanel(view.id, rows.find((row) => row.id === state.selectedId))}
          ${renderPollPanel()}
        </aside>
      </div>
    `;
  }

  function renderProxiesView(view, rows) {
    const selected = rows.find((row) => row.id === state.selectedId) ?? rows[0];
    return `
      <div class="workspace-grid">
        <section class="panel">
          <div class="table-toolbar">
            <div>
              <h3>${escapeHtml(t(view.titleKey))}</h3>
              <p class="sub">${escapeHtml(t("ui.proxy.workspaceHelp"))}</p>
            </div>
          </div>
          <div class="table-scroll">
            <div class="table">
              <div class="table-head proxy-cols">
                <span>${escapeHtml(t("ui.proxy.column.proxy"))}</span>
                <span>${escapeHtml(t("ui.proxy.column.endpoint"))}</span>
                <span>${escapeHtml(t("ui.proxy.column.location"))}</span>
                <span>${escapeHtml(t("ui.proxy.column.usage"))}</span>
                <span>${escapeHtml(t("ui.proxy.column.lastCheck"))}</span>
                <span>${escapeHtml(t("ui.profile.column.actions"))}</span>
              </div>
              ${rows.length > 0 ? rows.map((row) => renderProxyRow(row)).join("") : `<p class="empty">${escapeHtml(t(view.emptyKey))}</p>`}
            </div>
          </div>
        </section>
        <aside class="side-stack">
          ${renderProxyDetail(selected)}
          ${renderPollPanel()}
        </aside>
      </div>
    `;
  }

  function renderProxyRow(row) {
    const selected = row.id === state.selectedId;
    const checked = state.selectedIds.includes(row.id);
    const usage = proxyUsage(row.id);
    return `
      <div class="row proxy-cols proxy-row" data-row-id="${escapeHtml(row.id)}" aria-pressed="${String(selected)}">
        <div class="select-title">
          <label class="select-cell" aria-label="${escapeHtml(t("ui.proxy.select"))}">
            <input type="checkbox" data-proxy-select="${escapeHtml(row.id)}" ${checked ? "checked" : ""}>
          </label>
          <div class="proxy-identity">
            <button class="link-button cell-title" type="button" data-row-id="${escapeHtml(row.id)}">${escapeHtml(row.name)}</button>
            <div class="cell-sub">${escapeHtml(proxyTypeLabel(row))} · ${escapeHtml(row.id)}</div>
            ${renderProxyStatusPill(row)}
          </div>
        </div>
        <div>
          <div class="cell-title">${escapeHtml(proxyEndpoint(row))}</div>
          <div class="cell-sub">${escapeHtml(proxyEndpointHelp(row))}</div>
        </div>
        <span class="cell-sub">${escapeHtml(proxyLocation(row))}</span>
        <span class="cell-sub">${escapeHtml(t("ui.proxy.profileUsage").replace("{count}", String(usage)))}</span>
        <span class="cell-sub">${escapeHtml(proxyLastCheck(row))}</span>
        <span class="actions">
          ${renderInlineAction("proxy.check", row, "secondary")}
          ${renderInlineAction("proxy.edit", row, "secondary")}
          ${renderInlineAction("proxy.delete", row, "secondary")}
        </span>
      </div>
    `;
  }

  function renderProxyDetail(row) {
    if (!row) return `<section class="panel"><h3>${escapeHtml(t("ui.app.selection"))}</h3><p class="empty">${escapeHtml(t("ui.app.noSelection"))}</p></section>`;
    return `
      <section class="panel">
        <h3>${escapeHtml(t("ui.proxy.detail"))}</h3>
        <div class="side-item">
          <div>
            <div class="cell-title">${escapeHtml(row.name)}</div>
            <div class="cell-sub">${escapeHtml(row.id)}</div>
          </div>
          ${renderProxyStatusPill(row)}
        </div>
        <dl class="meta-list">
          <div><dt>${escapeHtml(t("ui.editor.field.proxyType"))}</dt><dd>${escapeHtml(proxyTypeLabel(row))}</dd></div>
          <div><dt>${escapeHtml(t("ui.proxy.column.endpoint"))}</dt><dd>${escapeHtml(proxyEndpoint(row))}</dd></div>
          <div><dt>${escapeHtml(t("ui.proxy.column.location"))}</dt><dd>${escapeHtml(proxyLocation(row))}</dd></div>
          <div><dt>${escapeHtml(t("ui.proxy.column.usage"))}</dt><dd>${escapeHtml(t("ui.proxy.profileUsage").replace("{count}", String(proxyUsage(row.id))))}</dd></div>
          <div><dt>${escapeHtml(t("ui.proxy.column.lastCheck"))}</dt><dd>${escapeHtml(proxyLastCheck(row))}</dd></div>
          <div><dt>${escapeHtml(t("ui.proxy.exitIp"))}</dt><dd>${escapeHtml(proxyExitIp(row))}</dd></div>
          <div><dt>${escapeHtml(t("ui.panel.detail"))}</dt><dd>${escapeHtml(row.detailText || t(row.detailKey))}</dd></div>
        </dl>
      </section>
    `;
  }

  function renderProxyStatusPill(row) {
    if (isDirectProxy(row)) return `<span class="pill neutral" data-status="direct">${escapeHtml(t("ui.proxy.status.direct"))}</span>`;
    if (!row.host || !row.port) return `<span class="pill warn" data-status="unverified">${escapeHtml(t("ui.status.unverified"))}</span>`;
    return renderStatusPill(row.statusKey);
  }

  function isDirectProxy(row) {
    return String(row.type || "").toLowerCase() === "direct" || (!row.host && !row.port);
  }

  function isCheckableProxy(row) {
    return Boolean(row && !isDirectProxy(row) && row.host && row.port);
  }

  function proxyTypeLabel(row) {
    if (isDirectProxy(row)) return t("ui.proxy.type.direct");
    return String(row.type || "http").toUpperCase();
  }

  function proxyEndpoint(row) {
    if (isDirectProxy(row)) return t("ui.proxy.directEndpoint");
    return `${row.host || t("ui.status.unverified")}${row.port ? `:${row.port}` : ""}`;
  }

  function proxyEndpointHelp(row) {
    if (isDirectProxy(row)) return t("ui.proxy.directHelp");
    return t("ui.proxy.endpointHelp");
  }

  function proxyLocation(row) {
    return [row.country, row.region, row.city].filter(Boolean).join(" / ") || t("ui.status.unverified");
  }

  function proxyLastCheck(row) {
    if (isDirectProxy(row)) return t("ui.proxy.neverChecked");
    return row.updatedAt || t("ui.proxy.neverChecked");
  }

  function proxyExitIp(row) {
    if (isDirectProxy(row)) return t("ui.proxy.exitIpUnavailable");
    return row.lastCheckExitIp || t("ui.proxy.exitIpUnknown");
  }

  function proxyUsage(proxyId) {
    return getViewState("profiles").rows.filter((profile) => profile.proxyId === proxyId).length;
  }

  function renderResourceRow(view, row) {
    const selected = row.id === state.selectedId;
    const editable = view.id === "fingerprints" || view.id === "proxies";
    const actionId = view.id === "fingerprints" ? "fingerprint.edit" : "proxy.edit";
    return `
      <div class="row ${view.id === "proxies" ? "proxy-cols" : "asset-cols"}" data-row-id="${escapeHtml(row.id)}" aria-pressed="${String(selected)}">
        <button class="link-button cell-title" type="button" data-row-id="${escapeHtml(row.id)}">${escapeHtml(row.name)}</button>
        ${renderStatusPill(row.statusKey)}
        <span>${escapeHtml(row.updatedAt)}</span>
        <span class="cell-sub">${escapeHtml(model.source)}</span>
        <span class="actions">${editable ? renderInlineAction(actionId, row, "secondary") : ""}</span>
      </div>
    `;
  }

  function ensureCookieStore(profile, activeStorage) {
    const profileId = profile?.id || "profile-local";
    if (!state.cookieSnapshotsByProfile[profileId]) {
      const apiSnapshots = Array.isArray(activeStorage?.snapshots) ? activeStorage.snapshots.map(snapshotFromApi).filter(Boolean) : [];
      const snapshotId = apiSnapshots[0]?.id || `${profileId}-snapshot-1`;
      state.cookieSnapshotsByProfile[profileId] = {
        activeSnapshotId: snapshotId,
        snapshots: apiSnapshots.length ? apiSnapshots : [{
          id: snapshotId,
          name: activeStorage?.name || profile?.browserStorageName || "Profile Cookies",
          cookies: activeStorage ? [] : defaultCookieRows()
        }]
      };
    }
    const store = state.cookieSnapshotsByProfile[profileId];
    if (!store.snapshots.some((snapshot) => snapshot.id === store.activeSnapshotId)) {
      store.activeSnapshotId = store.snapshots[0]?.id || "";
    }
    if (!store.activeSnapshotId) {
      const snapshotId = `${profileId}-snapshot-${Date.now()}`;
      store.snapshots.push({ id: snapshotId, name: t("ui.cookie.newSnapshot"), cookies: [] });
      store.activeSnapshotId = snapshotId;
    }
    state.activeCookieSnapshotId = store.activeSnapshotId;
    return store;
  }

  function activeCookieStore() {
    const profiles = getViewState("profiles").rows;
    const selectedProfile = profiles.find((row) => row.id === state.activeCookieProfileId) ?? profiles[0];
    return ensureCookieStore(selectedProfile, activeCookieStorage());
  }

  function activeCookieSnapshot(store = activeCookieStore()) {
    return store.snapshots.find((snapshot) => snapshot.id === store.activeSnapshotId) ?? store.snapshots[0];
  }

  function cloneCookieRows(rows) {
    return rows.map((cookie) => ({ ...cookie }));
  }

  function defaultCookieRows() {
    return [{ name: "session", value: "masked", domain: "example.test", path: "/", expires: "session", flags: "HttpOnly" }];
  }

  function snapshotFromApi(snapshot) {
    if (!snapshot || typeof snapshot !== "object") return undefined;
    return {
      id: String(snapshot.id || ""),
      name: String(snapshot.name || t("ui.cookie.snapshot")),
      cookies: Array.isArray(snapshot.cookies) ? snapshot.cookies.map(cookieFromApi) : []
    };
  }

  function cookieFromApi(cookie) {
    const flags = [
      cookie?.httpOnly ? "HttpOnly" : "",
      cookie?.secure ? "Secure" : "",
      cookie?.sameSite ? `SameSite=${cookie.sameSite}` : ""
    ].filter(Boolean).join("; ");
    return {
      name: String(cookie?.name || ""),
      value: String(cookie?.value || ""),
      domain: String(cookie?.domain || cookie?.url || ""),
      path: String(cookie?.path || "/"),
      expires: cookie?.expires === undefined ? "session" : String(cookie.expires),
      flags
    };
  }

  function persistActiveCookieRows() {
    const store = activeCookieStore();
    const snapshot = activeCookieSnapshot(store);
    snapshot.cookies = cloneCookieRows(state.cookieRows);
    state.cookieDirty = false;
    state.cookieBufferDirty = false;
    return snapshot;
  }

  async function saveActiveCookieSnapshot() {
    const store = activeCookieStore();
    const snapshot = activeCookieSnapshot(store);
    const activeStorage = activeCookieStorage();
    if (!activeStorage?.id || !snapshot?.id) throw new Error("Active Browser Storage snapshot is missing.");
    await requestJson(`/v1/browser-storage/${encodeURIComponent(activeStorage.id)}/snapshots`, {
      method: "POST",
      body: JSON.stringify({
        snapshot: {
          id: snapshot.id,
          name: snapshot.name,
          cookies: snapshot.cookies.map(cookieToApi)
        }
      })
    });
  }

  async function deleteActiveCookieSnapshot(snapshot) {
    const activeStorage = activeCookieStorage();
    if (!activeStorage?.id || !snapshot?.id) throw new Error("Active Browser Storage snapshot is missing.");
    await requestJson(`/v1/browser-storage/${encodeURIComponent(activeStorage.id)}/snapshots/${encodeURIComponent(snapshot.id)}`, {
      method: "DELETE"
    });
  }

  function activeCookieStorage() {
    const profiles = getViewState("profiles").rows;
    const selectedProfile = profiles.find((row) => row.id === state.activeCookieProfileId) ?? profiles[0];
    const storageRows = getViewState("browserStorage").rows;
    return storageRows.find((row) => row.id === selectedProfile?.browserStorageId && (!row.profileId || row.profileId === selectedProfile?.id));
  }

  function cookieToApi(cookie) {
    const flags = String(cookie.flags || "").toLowerCase();
    const domainOrUrl = String(cookie.url || cookie.domain || "");
    return {
      name: cookie.name,
      value: cookie.value,
      domain: domainOrUrl.startsWith("http") ? undefined : domainOrUrl,
      url: domainOrUrl.startsWith("http") ? domainOrUrl : undefined,
      path: cookie.path || "/",
      expires: cookie.expires !== "" && cookie.expires !== "session" ? cookie.expires : undefined,
      httpOnly: cookie.httpOnly ?? flags.includes("httponly"),
      secure: cookie.secure ?? flags.includes("secure"),
      sameSite: cookie.sameSite ?? (flags.includes("samesite=none") ? "None" : flags.includes("samesite=strict") ? "Strict" : flags.includes("samesite=lax") ? "Lax" : undefined)
    };
  }

  function filterCookieRows(rows) {
    const query = state.cookieSearch.trim().toLowerCase();
    return rows
      .map((cookie, index) => ({ cookie, index }))
      .filter(({ cookie }) => !query || [cookie.name, cookie.domain, cookie.path, cookie.flags].some((value) => String(value || "").toLowerCase().includes(query)));
  }

  function renderStorageView(view, rows) {
    const profiles = getViewState("profiles").rows;
    const selectedProfile = profiles.find((row) => row.id === state.activeCookieProfileId) ?? profiles.find((row) => row.id === state.selectedId) ?? profiles[0];
    state.activeCookieProfileId = selectedProfile?.id || state.activeCookieProfileId;
    const activeStorage = activeCookieStorage();
    const cookieStore = ensureCookieStore(selectedProfile, activeStorage);
    const activeSnapshot = activeCookieSnapshot(cookieStore);
    if (!state.cookieDirty) {
      state.cookieRows = cloneCookieRows(activeSnapshot.cookies);
    }
    const visibleCookieRows = filterCookieRows(state.cookieRows);
    const storageUnavailable = escapeHtml(t(activeStorage ? "ui.actions.browserStorage.runtimeUnavailable" : "ui.cookie.bindingUnavailable"));
    return `
      <section class="panel">
        <div class="cookie-manager-header">
          <div>
            <h3>${escapeHtml(t("ui.workspace.cookieManager"))}</h3>
            <div class="cell-sub">${escapeHtml(t("ui.cookie.managerHelp"))}</div>
          </div>
          <div class="cookie-current-pill">
            <strong>${escapeHtml(selectedProfile?.name || t("ui.app.noSelection"))}</strong>
            <span>${escapeHtml(activeSnapshot.name)} · ${state.cookieRows.length} ${escapeHtml(t("ui.cookie.rowsSuffix"))}</span>
          </div>
        </div>
        <div class="cookie-workflow" data-cookie-workflow>
          <div class="cookie-steps" data-cookie-steps>
            ${renderCookieStep("1", "ui.cookie.step.profile", selectedProfile?.name || t("ui.app.noSelection"))}
            ${renderCookieStep("2", "ui.cookie.step.snapshot", activeSnapshot.name)}
            ${renderCookieStep("3", "ui.cookie.step.edit", t(state.cookieDirty ? "ui.cookie.unsaved" : "ui.cookie.saved"))}
          </div>
          <section class="cookie-group cookie-context" data-cookie-context>
            <div>
              <h4>${escapeHtml(t("ui.cookie.contextTitle"))}</h4>
              <p>${escapeHtml(t("ui.cookie.contextHelp"))}</p>
            </div>
            <label>${escapeHtml(t("ui.cookie.profile"))}<select id="cookie-profile-select" data-cookie-profile-select ${state.cookieRuntimePending ? "disabled" : ""}>
              ${profiles.map((profile) => `<option value="${escapeHtml(profile.id)}" ${profile.id === selectedProfile?.id ? "selected" : ""}>${escapeHtml(profile.name)}</option>`).join("")}
            </select></label>
            <div id="cookie-profile-summary" class="cookie-summary">
              <div class="cookie-context-main">
                <div class="cell-title">${escapeHtml(selectedProfile?.name || t("ui.app.noSelection"))}</div>
                <div class="cell-sub">${escapeHtml(selectedProfile?.id || "")} · ${state.cookieRows.length} ${escapeHtml(t("ui.cookie.rowsSuffix"))} · ${escapeHtml(activeSnapshot.name)} · ${escapeHtml(t(state.cookieDirty ? "ui.cookie.unsaved" : "ui.cookie.saved"))}</div>
              </div>
            </div>
          </section>
          <section class="cookie-group cookie-snapshot" data-cookie-snapshot>
            <div>
              <h4>${escapeHtml(t("ui.cookie.snapshotTitle"))}</h4>
              <p>${escapeHtml(t("ui.cookie.snapshotHelp"))}</p>
            </div>
            <div class="snapshot-controls">
              <label>${escapeHtml(t("ui.cookie.snapshot"))}<select id="cookie-set-select" data-cookie-set-select>
                ${cookieStore.snapshots.map((snapshot) => `<option value="${escapeHtml(snapshot.id)}" ${snapshot.id === activeSnapshot.id ? "selected" : ""}>${escapeHtml(snapshot.name)} · ${snapshot.cookies.length} ${escapeHtml(t("ui.cookie.countSuffix"))}</option>`).join("")}
              </select></label>
              <label><span class="sr-only">${escapeHtml(t("ui.cookie.snapshotName"))}</span><input id="cookie-set-name" value="${escapeHtml(activeSnapshot.name)}" placeholder="${escapeHtml(t("ui.cookie.snapshotName"))}"></label>
              <button id="rename-cookie-set" class="button primary" type="button" data-cookie-action="rename">${escapeHtml(t("ui.cookie.saveName"))}</button>
              <button id="new-cookie-set" class="button secondary" type="button" data-cookie-action="new">${escapeHtml(t("ui.cookie.newSnapshot"))}</button>
              <button class="button secondary" type="button" data-cookie-action="deleteSnapshot">${escapeHtml(t("ui.cookie.deleteSnapshot"))}</button>
            </div>
            ${renderActionFeedback("browserStorage", activeSnapshot.id)}
          </section>
          <section class="cookie-group cookie-editor" data-cookie-editor>
            <div class="cookie-editor-head">
              <div>
                <h4>${escapeHtml(t("ui.cookie.rows"))}</h4>
                <p>${escapeHtml(t("ui.cookie.rowsHelp"))}</p>
              </div>
              <div class="cookie-context-actions">
                <label><span class="sr-only">${escapeHtml(t("ui.cookie.searchRows"))}</span><input id="cookie-search" data-cookie-search value="${escapeHtml(state.cookieSearch)}" placeholder="${escapeHtml(t("ui.cookie.search"))}"></label>
                <label><span class="sr-only">${escapeHtml(t("ui.cookie.transferFormat"))}</span><select id="cookie-buffer-format" data-cookie-buffer-format>
                  <option value="json">Chrome JSON</option>
                  <option value="netscape">Netscape jar</option>
                  <option value="set-cookie">Set-Cookie</option>
                </select></label>
                <button id="add-cookie-row" class="button secondary" type="button" data-cookie-action="add">${escapeHtml(t("ui.cookie.add"))}</button>
                <button id="save-cookie-changes" class="button primary" type="button" data-cookie-action="save">${escapeHtml(t("ui.cookie.saveChanges"))}</button>
              </div>
            </div>
            <div class="cookie-scroll">
              <div class="cookie-grid">
                <div class="table-head cookie-cols">
                  <span>${escapeHtml(t("ui.cookie.column.name"))}</span><span>${escapeHtml(t("ui.cookie.column.value"))}</span><span>${escapeHtml(t("ui.cookie.column.domain"))}</span><span>${escapeHtml(t("ui.cookie.column.path"))}</span><span>${escapeHtml(t("ui.cookie.column.expires"))}</span><span>${escapeHtml(t("ui.cookie.column.flags"))}</span><span>${escapeHtml(t("ui.cookie.column.actions"))}</span>
                </div>
                <div id="cookie-row-list" class="table">
                  ${visibleCookieRows.length ? visibleCookieRows.map(({ cookie, index }) => renderCookieRow(cookie, index)).join("") : `<p class="empty" data-cookie-empty>${escapeHtml(t("ui.cookie.noMatchingRows"))}</p>`}
                </div>
              </div>
            </div>
            <div class="table-footer">
              <button id="revert-cookie-edits" class="button secondary" type="button" data-cookie-action="revert">${escapeHtml(t("ui.cookie.revert"))}</button>
            </div>
            <details class="cookie-json" ${state.cookieBufferDirty ? "open" : ""}>
              <summary class="cell-title">${escapeHtml(t("ui.cookie.rawBuffer"))}</summary>
              <textarea id="cookie-buffer" rows="10" spellcheck="false" data-cookie-buffer>${escapeHtml(state.cookieBufferDirty ? state.cookieBufferText : JSON.stringify(state.cookieRows, null, 2))}</textarea>
            </details>
          </section>
          <details class="cookie-runtime cookie-group" data-cookie-runtime>
            <summary>
              <span>
                <strong>${escapeHtml(t("ui.cookie.runtimeTitle"))}</strong>
                <small id="storage-runtime-note" data-storage-runtime-note>${storageUnavailable}</small>
              </span>
            </summary>
            <div class="cookie-runtime-actions">
              ${renderStorageRuntimeButton("browserStorage.importCookies", activeStorage, "button secondary")}
              ${renderStorageRuntimeButton("browserStorage.exportCookies", activeStorage, "button secondary")}
              ${renderStorageRuntimeButton("browserStorage.clear", activeStorage, "button danger")}
            </div>
          </details>
        </div>
      </section>
    `;
  }

  function renderCookieStep(index, labelKey, value) {
    return `
      <div class="cookie-step">
        <span>${escapeHtml(index)}</span>
        <div>
          <strong>${escapeHtml(t(labelKey))}</strong>
          <small>${escapeHtml(value)}</small>
        </div>
      </div>
    `;
  }

  function renderCookieRow(cookie, index) {
    return `
      <div class="cookie-row cookie-cols" data-cookie-row="${index}">
        <input name="name" value="${escapeHtml(cookie.name || "")}" placeholder="name">
        <input name="value" value="${escapeHtml(cookie.value || "")}" placeholder="value">
        <input name="domain" value="${escapeHtml(cookie.domain || "")}" placeholder="domain or URL">
        <input name="path" value="${escapeHtml(cookie.path || "/")}" placeholder="/">
        <input name="expires" value="${escapeHtml(cookie.expires ?? "")}" placeholder="session">
        <select name="flags">
          ${cookie.flags && !["HttpOnly", "Secure", "Secure; SameSite=None"].includes(cookie.flags) ? `<option value="${escapeHtml(cookie.flags)}" selected>${escapeHtml(cookie.flags)}</option>` : ""}
          <option value="" ${!cookie.flags ? "selected" : ""}>Default</option>
          <option value="HttpOnly" ${cookie.flags === "HttpOnly" ? "selected" : ""}>HttpOnly</option>
          <option value="Secure" ${cookie.flags === "Secure" ? "selected" : ""}>Secure</option>
          <option value="Secure; SameSite=None" ${cookie.flags === "Secure; SameSite=None" ? "selected" : ""}>Secure + None</option>
        </select>
        <button class="icon-button danger" type="button" data-cookie-remove="${index}" aria-label="Remove cookie">${icon("trash")}</button>
      </div>
    `;
  }

  function renderStorageRuntimeButton(actionId, activeStorage, className) {
    const action = model.actions.find((entry) => entry.id === actionId);
    if (!action) return "";
    const disabled = action.status !== "active" || !activeStorage?.id || state.cookieRuntimePending;
    return `
      <button class="${className}" type="button" data-action="${action.id}" data-action-status="${escapeHtml(action.status)}" data-storage-id="${escapeHtml(activeStorage?.id || "")}" ${disabled ? "disabled" : ""} title="${escapeHtml(t("ui.actions.browserStorage.runtimeUnavailable"))}" aria-describedby="storage-runtime-note">
        <span class="button-icon">${icon(action.icon)}</span>
        <span>${escapeHtml(t(action.labelKey))}</span>
      </button>
    `;
  }

  function renderSettingsView(view, rows) {
    const selected = rows.find((row) => row.id === state.selectedId) ?? rows[0];
    const paths = selected?.paths || {};
    const launchArgs = selected?.launchArgs || {};
    return `
      <div class="settings-grid">
        <section class="panel settings-card">
          <h3>${escapeHtml(t("ui.settings.language"))}</h3>
          <label class="settings-locale">
            <span>${escapeHtml(t("ui.app.locale"))}</span>
            <select data-locale-select>
              ${model.supportedLocales.map((locale) => `<option value="${locale}" ${locale === state.locale ? "selected" : ""}>${locale}</option>`).join("")}
            </select>
          </label>
        </section>
        <section class="panel settings-card span-2">
          <h3>Runtime</h3>
          <form class="editor-grid" data-settings-form>
            <label><span>Runtime Settings ID</span><input name="id" value="${escapeHtml(selected?.id || "")}" readonly></label>
            <label><span>Mode</span><select name="mode">
              <option value="headful" ${selected?.mode !== "headless" ? "selected" : ""}>Headful</option>
              <option value="headless" ${selected?.mode === "headless" ? "selected" : ""}>Headless</option>
            </select></label>
            <label><span>Browser UI locale</span><input name="browserUiLocale" value="${escapeHtml(selected?.browserUiLocale || state.locale)}" placeholder="en-US"></label>
            <label><span>Certificate policy</span><select name="certificateErrorPolicy">
              <option value="default" ${selected?.certificateErrorPolicy !== "ignore" ? "selected" : ""}>Default</option>
              <option value="ignore" ${selected?.certificateErrorPolicy === "ignore" ? "selected" : ""}>Ignore</option>
            </select></label>
            <label><span>User data root</span><input name="userDataRoot" value="${escapeHtml(paths.userDataRoot || "")}" required></label>
            <label><span>Download root</span><input name="downloadRoot" value="${escapeHtml(paths.downloadRoot || "")}" required></label>
            <label class="span-2"><span>Product executable</span><input name="productExecutablePath" value="${escapeHtml(paths.productExecutablePath || "")}"></label>
            <label class="span-2"><span>Extra launch args</span><textarea name="extraArgs" rows="3">${escapeHtml((launchArgs.extraArgs || []).join("\\n"))}</textarea></label>
          </form>
        </section>
        ${renderSettingsCard("Profile Defaults", [
          ["User data root", paths.userDataRoot || "Profile-owned Browser Storage"],
          ["Download root", paths.downloadRoot || "Runtime Settings"],
          ["Startup", "Profile bound"]
        ])}
        ${renderSettingsCard("Network", [
          ["Proxy binding", "Profile Core reference"],
          ["WebRTC", "Fingerprint / Proxy policy"],
          ["Certificate policy", selected?.certificateErrorPolicy || "default"]
        ])}
        ${renderSettingsCard("Safety", [
          ["Launch args", "Allowlist required"],
          ["Secrets", "Redacted in diagnostics"],
          ["Save", "Automation API write path"]
        ])}
        <section class="panel settings-actions">
          <div>
            <h3>${escapeHtml(t("ui.views.settings"))}</h3>
            <p class="sub">${escapeHtml(selected?.id || t("ui.editor.runtimeSettings.readonly"))}</p>
            ${renderActionFeedback("settings", selected?.id || "")}
          </div>
          <div class="table-footer">
            <button class="button primary" type="button" data-settings-save ${selected?.id ? "" : "disabled"}>
              <span class="button-icon">${icon("save")}</span>
              <span>${escapeHtml(t("ui.actions.settings.update"))}</span>
            </button>
          </div>
        </section>
      </div>
    `;
  }

  function renderSettingsCard(title, rows) {
    return `
      <section class="panel settings-card">
        <h3>${escapeHtml(title)}</h3>
        <div class="side-list">
          ${rows.map(([label, value]) => `
            <div class="side-item">
              <div>
                <div class="cell-title">${escapeHtml(label)}</div>
                <div class="cell-sub">${escapeHtml(value)}</div>
              </div>
            </div>
          `).join("")}
        </div>
      </section>
    `;
  }

  function renderDiagnosticsView(view, rows) {
    const filteredRows = filterDiagnosticsRows(rows);
    const selected = filteredRows.find((row) => row.id === state.selectedId) ?? filteredRows[0] ?? rows[0];
    return `
      <div class="logs-grid">
        <section class="panel">
          ${renderEvidenceSummary(rows, filteredRows)}
          <div class="table-toolbar">
            <div>
              <h3>${escapeHtml(t(view.titleKey))}</h3>
              <p class="sub">${escapeHtml(t("ui.diagnostics.help"))}</p>
            </div>
            <div class="actions">
              <select data-diagnostics-filter aria-label="Diagnostic status filter">
                <option value="" ${state.diagnosticsFilter === "" ? "selected" : ""}>${escapeHtml(t("ui.diagnostics.filter.all"))}</option>
                <option value="ready" ${state.diagnosticsFilter === "ready" ? "selected" : ""}>${escapeHtml(t("ui.status.ready"))}</option>
                <option value="partial" ${state.diagnosticsFilter === "partial" ? "selected" : ""}>${escapeHtml(t("ui.status.partial"))}</option>
                <option value="unverified" ${state.diagnosticsFilter === "unverified" ? "selected" : ""}>${escapeHtml(t("ui.status.unverified"))}</option>
                <option value="failed" ${state.diagnosticsFilter === "failed" ? "selected" : ""}>${escapeHtml(t("ui.status.failed"))}</option>
              </select>
              ${renderActionButton("diagnostics.export")}
              ${renderActionButton("diagnostics.compare")}
            </div>
          </div>
          <div class="table">
            ${filteredRows.length > 0 ? filteredRows.map((row) => `
              <div class="row log" data-row-id="${escapeHtml(row.id)}" aria-pressed="${String(row.id === state.selectedId)}">
                <label class="select-cell"><input type="checkbox" data-report-select="${escapeHtml(row.id)}" ${activeSelectedIds("diagnostics").includes(row.id) ? "checked" : ""}></label>
                <span class="cell-title">${escapeHtml(row.name)}</span>
                ${renderStatusPill(row.statusKey)}
                <span class="cell-sub">${escapeHtml(row.detailText || t(row.detailKey))}</span>
              </div>
            `).join("") : `<p class="empty">${escapeHtml(t(view.emptyKey))}</p>`}
          </div>
          ${state.diagnosticsExportedAt ? `<p class="status-line-inline" data-diagnostics-exported>${escapeHtml(t("ui.diagnostics.exported").replace("{time}", state.diagnosticsExportedAt))}</p>` : ""}
          ${renderActionFeedback("diagnostics", "workflow")}
        </section>
        <section class="panel">
          <h3>${escapeHtml(t("ui.diagnostics.evidenceDetail"))}</h3>
          ${selected ? `
            <div class="side-item"><div><div class="cell-title">${escapeHtml(selected.name)}</div><div class="cell-sub">${escapeHtml(selected.id)}</div></div>${renderStatusPill(selected.statusKey)}</div>
            ${renderActionFeedback("diagnostics", selected.id)}
            <div class="evidence-stack" data-evidence-stack>
              ${renderEvidenceCard("ui.diagnostics.planned", "ui.diagnostics.plannedHelp", "planned")}
              ${renderEvidenceCard("ui.diagnostics.carrier", "ui.diagnostics.carrierHelp", "carrier")}
              ${renderEvidenceCard("ui.diagnostics.observed", selected.detailText || t(selected.detailKey), "observed")}
              ${renderObservedEvidence(selected.diagnosticEvidence ?? [])}
            </div>
          ` : `<p class="empty">${escapeHtml(t("ui.app.noSelection"))}</p>`}
          ${renderDiagnosticsComparePanel()}
        </section>
      </div>
    `;
  }

  function renderEvidenceSummary(rows, filteredRows) {
    const ready = rows.filter((row) => row.statusKey === "ui.status.ready").length;
    const partial = rows.filter((row) => row.statusKey === "ui.status.partial").length;
    const unverified = rows.filter((row) => row.statusKey === "ui.status.unverified").length;
    return `
      <div class="evidence-summary" data-evidence-summary>
        <div><span>${escapeHtml(t("ui.status.ready"))}</span><strong>${ready}</strong></div>
        <div><span>${escapeHtml(t("ui.status.partial"))}</span><strong>${partial}</strong></div>
        <div><span>${escapeHtml(t("ui.status.unverified"))}</span><strong>${unverified}</strong></div>
        <div><span>${escapeHtml(t("ui.diagnostics.filtered"))}</span><strong>${filteredRows.length}</strong></div>
      </div>
    `;
  }

  function renderObservedEvidence(rows) {
    return rows.filter((row) => row.kind === "observed").map((row) => `
      <div class="evidence-card" data-observed-requirement="${escapeHtml(row.requirementId || "")}">
        <span>${escapeHtml(row.label)}</span>
        ${renderStatusPill(statusKey(row.status))}
        <dl>
          <dt>${escapeHtml(t("ui.diagnostics.expected"))}</dt><dd>${escapeHtml(JSON.stringify(row.expected) ?? "—")}</dd>
          <dt>${escapeHtml(t("ui.diagnostics.actual"))}</dt><dd>${escapeHtml(JSON.stringify(row.actual) ?? "—")}</dd>
        </dl>
        <p>${escapeHtml(row.message || "")}</p>
        <small>${escapeHtml(row.source || "")}</small>
      </div>
    `).join("");
  }

  function renderEvidenceCard(titleKey, body, tone) {
    const bodyText = String(body || "");
    return `
      <div class="evidence-card" data-evidence-tone="${escapeHtml(tone)}">
        <span>${escapeHtml(t(titleKey))}</span>
        <strong>${escapeHtml(bodyText.startsWith("ui.") ? t(bodyText) : bodyText)}</strong>
      </div>
    `;
  }

  function filterDiagnosticsRows(rows) {
    const filter = state.diagnosticsFilter;
    if (!filter) return rows;
    return rows.filter((row) => (row.statusKey?.split(".").pop() || "unverified") === filter);
  }

  function renderDiagnosticsComparePanel() {
    if (state.diagnosticsCompareRows.length < 2) return "";
    return `
      <div class="diagnostics-compare" data-diagnostics-compare>
        <h4>${escapeHtml(t("ui.diagnostics.compareTitle"))}</h4>
        <div class="diagnostics-compare-grid">
          ${state.diagnosticsCompareRows.map((row) => `
            <div class="diagnostics-compare-card">
              <div class="cell-title">${escapeHtml(row.name)}</div>
              <div class="cell-sub">${escapeHtml(row.id)}</div>
              ${renderStatusPill(row.statusKey)}
              <dl class="meta-list">
                <div><dt>${escapeHtml(t("ui.panel.detail"))}</dt><dd>${escapeHtml(row.detailText || t(row.detailKey))}</dd></div>
                <div><dt>${escapeHtml(t("ui.table.updated"))}</dt><dd>${escapeHtml(row.updatedAt || "")}</dd></div>
              </dl>
            </div>
          `).join("")}
        </div>
      </div>
    `;
  }

  function renderLaunchLogsView(view, rows) {
    return `
      <div class="logs-grid">
        <section class="panel">
          <div class="table-toolbar">
            <div>
              <h3>${escapeHtml(t(view.titleKey))}</h3>
              <p class="sub">${escapeHtml(t("ui.logs.runtimeHelp"))}</p>
            </div>
            <input class="search" type="search" data-search="${escapeHtml(view.id)}" placeholder="${escapeHtml(t("ui.workspace.search"))}">
          </div>
          <div class="table">
            ${rows.length > 0 ? rows.map((row) => `
              <div class="row log" data-row-id="${escapeHtml(row.id)}" aria-pressed="${String(row.id === state.selectedId)}">
                <span class="cell-title">${escapeHtml(row.name || t("ui.logs.launchEvent"))}</span>
                ${renderStatusPill(row.statusKey)}
                <span class="cell-sub">${escapeHtml(row.detailText || t(row.detailKey))}</span>
                <span class="cell-sub">${escapeHtml(row.updatedAt || "")}</span>
              </div>
            `).join("") : `<p class="empty">${escapeHtml(t(view.emptyKey))}</p>`}
          </div>
        </section>
        ${renderLaunchLogDetail(rows.find((row) => row.id === state.selectedId))}
      </div>
    `;
  }

  function renderAuditView(view, rows) {
    return `
      <div class="logs-grid">
        <section class="panel">
          <div class="table-toolbar">
            <div>
              <h3>${escapeHtml(t(view.titleKey))}</h3>
              <p class="sub">${escapeHtml(t("ui.audit.controlledHelp"))}</p>
            </div>
            <input class="search" type="search" data-search="${escapeHtml(view.id)}" placeholder="${escapeHtml(t("ui.workspace.search"))}">
          </div>
          <div class="table audit-table">
            ${rows.length > 0 ? rows.map((row) => `
              <div class="row log audit-row" data-row-id="${escapeHtml(row.id)}" aria-pressed="${String(row.id === state.selectedId)}">
                <span class="cell-title">${escapeHtml(row.actor || row.name || t("ui.audit.actor"))}</span>
                <span class="cell-sub">${escapeHtml(row.action || row.detailText || t(row.detailKey))}</span>
                ${renderStatusPill(row.statusKey)}
                <span class="cell-sub">${escapeHtml(row.updatedAt || "")}</span>
              </div>
            `).join("") : `<p class="empty">${escapeHtml(t(view.emptyKey))}</p>`}
          </div>
        </section>
        ${renderAuditDetail(rows.find((row) => row.id === state.selectedId))}
      </div>
    `;
  }

  function renderLaunchLogDetail(row) {
    if (!row) return `<section class="panel"><h3>${escapeHtml(t("ui.logs.detail"))}</h3><p class="empty">${escapeHtml(t("ui.app.noSelection"))}</p></section>`;
    return `
      <section class="panel">
        <h3>${escapeHtml(t("ui.logs.detail"))}</h3>
        <div class="side-item">
          <div>
            <div class="cell-title">${escapeHtml(row.name)}</div>
            <div class="cell-sub">${escapeHtml(row.id)}</div>
          </div>
          ${renderStatusPill(row.statusKey)}
        </div>
        <dl class="meta-list">
          <div><dt>${escapeHtml(t("ui.logs.profile"))}</dt><dd>${escapeHtml(row.profileId || row.id)}</dd></div>
          <div><dt>${escapeHtml(t("ui.logs.operation"))}</dt><dd>${escapeHtml(row.operation || row.name)}</dd></div>
          <div><dt>${escapeHtml(t("ui.panel.source"))}</dt><dd>${escapeHtml(t("ui.logs.source"))}</dd></div>
          <div><dt>${escapeHtml(t("ui.panel.endpoint"))}</dt><dd>${escapeHtml(resolveViewEndpoint("logs"))}</dd></div>
          <div><dt>${escapeHtml(t("ui.panel.detail"))}</dt><dd>${escapeHtml(row.detailText || t(row.detailKey))}</dd></div>
        </dl>
      </section>
    `;
  }

  function renderAuditDetail(row) {
    if (!row) return `<section class="panel"><h3>${escapeHtml(t("ui.audit.detail"))}</h3><p class="empty">${escapeHtml(t("ui.app.noSelection"))}</p></section>`;
    return `
      <section class="panel">
        <h3>${escapeHtml(t("ui.audit.detail"))}</h3>
        <div class="side-item">
          <div>
            <div class="cell-title">${escapeHtml(row.actor || row.name)}</div>
            <div class="cell-sub">${escapeHtml(row.id)}</div>
          </div>
          ${renderStatusPill(row.statusKey)}
        </div>
        <dl class="meta-list">
          <div><dt>${escapeHtml(t("ui.audit.actor"))}</dt><dd>${escapeHtml(row.actor || t("ui.audit.localApiActor"))}</dd></div>
          <div><dt>${escapeHtml(t("ui.audit.action"))}</dt><dd>${escapeHtml(row.action || row.name)}</dd></div>
          <div><dt>${escapeHtml(t("ui.audit.scope"))}</dt><dd>${escapeHtml(row.scope || t("ui.audit.profileScope"))}</dd></div>
          <div><dt>${escapeHtml(t("ui.panel.endpoint"))}</dt><dd>${escapeHtml(resolveViewEndpoint("audit"))}</dd></div>
          <div><dt>${escapeHtml(t("ui.panel.detail"))}</dt><dd>${escapeHtml(row.detailText || t(row.detailKey))}</dd></div>
        </dl>
      </section>
    `;
  }

  function renderSelectionPanel(viewId, row) {
    if (!row) return `<section class="panel"><h3>${escapeHtml(t("ui.app.selection"))}</h3><p class="empty">${escapeHtml(t("ui.app.noSelection"))}</p></section>`;
    return `
      <section class="panel">
        <h3>${escapeHtml(t("ui.app.selection"))}</h3>
        <div class="side-item">
          <div>
            <div class="cell-title">${escapeHtml(row.name)}</div>
            <div class="cell-sub">${escapeHtml(row.id)}</div>
          </div>
          ${renderStatusPill(row.statusKey)}
        </div>
        <dl class="meta-list">
          <div><dt>${escapeHtml(t("ui.panel.source"))}</dt><dd>${escapeHtml(model.source)}</dd></div>
          <div><dt>${escapeHtml(t("ui.panel.endpoint"))}</dt><dd>${escapeHtml(resolveViewEndpoint(viewId))}</dd></div>
          <div><dt>${escapeHtml(t("ui.panel.detail"))}</dt><dd>${escapeHtml(row.detailText || t(row.detailKey))}</dd></div>
        </dl>
      </section>
    `;
  }

  function renderPollPanel() {
    const activeView = getActiveView();
    const polls = model.statusPolls.filter((poll) => poll.viewIds.includes(activeView.id));
    if (polls.length === 0) return "";
    return `
      <section class="panel">
        <h3>${escapeHtml(t("ui.panel.poll"))}</h3>
        <div class="side-list">
          ${polls.map((poll) => `
            <div class="side-item" data-status-poll="${poll.id}">
              <div>
                <div class="cell-title">${escapeHtml(t(poll.labelKey))}</div>
                <div class="cell-sub">${escapeHtml(poll.endpoint)}</div>
              </div>
              <span class="pill neutral">${poll.intervalMs}ms</span>
            </div>
          `).join("")}
        </div>
      </section>
    `;
  }

  function renderProfileDrawer() {
    const open = state.drawer.status === "open" && state.drawer.kind === "profile";
    return `
      <aside id="profile-drawer" class="drawer ${open ? "open" : ""}" ${open ? 'data-editor-kind="profile"' : ""}>
        ${open ? renderDrawerContent("profile") : ""}
      </aside>
    `;
  }

  function renderAssetDrawer() {
    const open = state.drawer.status === "open" && state.drawer.kind !== "profile";
    return `
      <aside id="asset-drawer" class="drawer ${open ? "open" : ""}" ${open ? `data-editor-kind="${escapeHtml(state.drawer.kind)}"` : ""}>
        ${open ? renderDrawerContent(state.drawer.kind) : ""}
      </aside>
    `;
  }

  function renderDrawerContent(kind) {
    if (kind === "profile") return renderProfileWizard();
    const readonly = isEditorReadOnly(kind);
    return `
      <div class="drawer-head">
        <div>
          <h3>${escapeHtml(t(`ui.editor.${kind}.title`))}</h3>
          <p>${escapeHtml(t(readonly ? `ui.editor.${kind}.readonly` : "ui.editor.label"))}</p>
        </div>
        ${renderDrawerCloseButton()}
      </div>
      <form class="drawer-body form-grid" data-editor-form data-editor-kind="${escapeHtml(kind)}">
        ${renderEditorFields(kind)}
      </form>
      <div class="drawer-foot">
        <button class="button secondary" type="button" data-editor-close>${escapeHtml(t("ui.editor.cancel"))}</button>
        <button class="button primary" type="submit" form="drawer-form" data-editor-save ${readonly ? "disabled" : ""}>${escapeHtml(t("ui.editor.save"))}</button>
      </div>
    `.replace('data-editor-form data-editor-kind', 'id="drawer-form" data-editor-form data-editor-kind');
  }

  function renderProfileWizard() {
    const fields = state.drawer.fields || {};
    const steps = [
      ["account", t("ui.profileWizard.step.account"), t("ui.profileWizard.step.accountHelp")],
      ["proxy", t("ui.profileWizard.step.proxy"), t("ui.profileWizard.step.proxyHelp")],
      ["fingerprint", t("ui.profileWizard.step.fingerprint"), t("ui.profileWizard.step.fingerprintHelp")],
      ["cookies", t("ui.profileWizard.step.cookies"), t("ui.profileWizard.step.cookiesHelp")],
      ["review", t("ui.profileWizard.step.review"), t("ui.profileWizard.step.reviewHelp")]
    ];
    return `
      <div class="drawer-head">
        <div>
          <h3>${escapeHtml(t(state.drawer.rowId ? "ui.profileWizard.editTitle" : "ui.profileWizard.newTitle"))}</h3>
          <p>${escapeHtml(t("ui.profileWizard.help"))}</p>
        </div>
        ${renderDrawerCloseButton()}
      </div>
      <div class="drawer-body">
        <div class="wizard">
          <div class="steps" id="wizard-steps">
            ${steps.map(([id, title, subtitle]) => `
              <button class="step ${state.wizardStep === id ? "active" : ""}" type="button" data-step="${id}">
                <strong>${escapeHtml(title)}</strong><span class="cell-sub">${escapeHtml(subtitle)}</span>
              </button>
            `).join("")}
          </div>
          <form id="drawer-form" data-editor-form data-editor-kind="profile" novalidate>
            <input name="profileId" type="hidden" value="${escapeHtml(state.drawer.rowId || "")}">
            ${renderWizardPane("account", renderAccountPane(fields))}
            ${renderWizardPane("proxy", renderProxyPane(fields))}
            ${renderWizardPane("fingerprint", renderFingerprintPane(fields))}
            ${renderWizardPane("cookies", renderCookiesPane())}
            ${renderWizardPane("review", renderReviewPane(fields))}
          </form>
        </div>
      </div>
      <div class="drawer-foot">
        <button id="wizard-prev" class="button secondary" type="button" data-wizard-move="-1">${escapeHtml(t("ui.profileWizard.previous"))}</button>
        <div class="actions">
          <button id="wizard-next" class="button secondary" type="button" data-wizard-move="1">${escapeHtml(t("ui.profileWizard.next"))}</button>
          <button id="reset-profile-form" class="button secondary" type="button" data-profile-randomize>${escapeHtml(t("ui.profileWizard.randomize"))}</button>
          <button id="save-profile" class="button primary" type="submit" form="drawer-form" data-editor-save>${escapeHtml(t(state.drawer.rowId ? "ui.profileWizard.saveProfile" : "ui.profileWizard.createProfile"))}</button>
        </div>
      </div>
    `;
  }

  function renderWizardPane(id, body) {
    return `<section class="wizard-pane ${state.wizardStep === id ? "active" : ""}" data-pane="${id}">${body}</section>`;
  }

  function renderDrawerCloseButton() {
    return `
      <button class="button secondary drawer-close" type="button" data-editor-close aria-label="${escapeHtml(t("ui.editor.close"))}" title="${escapeHtml(t("ui.editor.close"))}">
        ${escapeHtml(t("ui.editor.close"))}
      </button>
    `;
  }

  function renderAccountPane(fields) {
    const nameError = state.validationErrors.name;
    return `
      <h3>${escapeHtml(t("ui.profileWizard.account"))}</h3>
      <div class="form-grid">
        <label class="${nameError ? "field-invalid" : ""}">${escapeHtml(t("ui.profileWizard.profileName"))}<input class="${nameError ? "attention" : ""}" name="name" required aria-invalid="${nameError ? "true" : "false"}" aria-describedby="${nameError ? "profile-name-error" : ""}" value="${escapeHtml(fields.name || "")}" placeholder="${escapeHtml(t("ui.profileWizard.profileNamePlaceholder"))}">${nameError ? `<span id="profile-name-error" class="field-error">${escapeHtml(t(nameError))}</span>` : ""}</label>
        <label>${escapeHtml(t("ui.profileWizard.group"))}<input name="groupId" value="${escapeHtml(fields.groupId || "")}" placeholder="${escapeHtml(t("ui.profileWizard.groupPlaceholder"))}"></label>
        <label>${escapeHtml(t("ui.profileWizard.platform"))}<input name="platform" value="${escapeHtml(fields.platform || "")}" placeholder="${escapeHtml(t("ui.profileWizard.platformPlaceholder"))}"></label>
        <label>${escapeHtml(t("ui.profileWizard.login"))}<input name="loginUsername" value="${escapeHtml(fields.loginUsername || "")}" placeholder="seller@example.com"></label>
        <label class="span-2">${escapeHtml(t("ui.profileWizard.startupUrl"))}<input name="startupUrl" value="${escapeHtml(fields.startupUrl || "")}" placeholder="https://example.com"></label>
        <label class="span-2">${escapeHtml(t("ui.profileWizard.notes"))}<textarea name="notes" rows="4">${escapeHtml(fields.notes || "")}</textarea></label>
      </div>
    `;
  }

  function renderProxyPane(fields) {
    const proxies = getViewState("proxies").rows;
    return `
      <h3>${escapeHtml(t("ui.profileWizard.proxy"))}</h3>
      <label>${escapeHtml(t("ui.profileWizard.proxy"))}<select name="proxyId">
        <option value="">${escapeHtml(t("ui.profileWizard.noProxy"))}</option>
        ${proxies.map((proxy) => `<option value="${escapeHtml(proxy.id)}" ${proxy.id === fields.proxyId ? "selected" : ""}>${escapeHtml(proxy.name)} · ${escapeHtml(proxy.host || proxy.id)}</option>`).join("")}
      </select></label>
      <button id="profile-quick-proxy" class="button secondary" type="button" data-toggle-quick-proxy>${escapeHtml(t("ui.profileWizard.quickAddProxy"))}</button>
      <div class="quick-add open" id="quick-proxy-box">
        <div class="form-grid">
          <label>${escapeHtml(t("ui.editor.field.name"))}<input name="quickProxyName" placeholder="${escapeHtml(t("ui.profileWizard.quickProxyNamePlaceholder"))}"></label>
          <label>${escapeHtml(t("ui.profileWizard.url"))}<input name="quickProxyUrl" placeholder="socks5://10.20.11.30:10808"></label>
          <label>${escapeHtml(t("ui.profileWizard.country"))}<input name="quickProxyCountry" placeholder="US"></label>
          <label>${escapeHtml(t("ui.profileWizard.city"))}<input name="quickProxyCity" placeholder="${escapeHtml(t("ui.profileWizard.cityPlaceholder"))}"></label>
        </div>
      </div>
    `;
  }

  function renderFingerprintPane(fields) {
    const templates = getViewState("fingerprints").rows;
    return `
      <div class="fingerprint-top">
        <div>
          <h3>${escapeHtml(t("ui.profileWizard.fingerprint"))}</h3>
          <p class="cell-sub">${escapeHtml(t("ui.profileWizard.fingerprintHelp"))}</p>
        </div>
        <label>${escapeHtml(t("ui.profileWizard.template"))}<select name="fingerprintId">
          ${templates.map((template) => `<option value="${escapeHtml(template.id)}" ${template.id === fields.fingerprintId ? "selected" : ""}>${escapeHtml(template.name)}</option>`).join("")}
        </select></label>
      </div>
      <div class="fingerprint-guidance" data-fingerprint-guidance>
        <div><span>${escapeHtml(t("ui.fingerprint.commonFields"))}</span><strong>${escapeHtml(t("ui.fingerprint.commonFieldsHelp"))}</strong></div>
        <div><span>${escapeHtml(t("ui.fingerprint.advancedFields"))}</span><strong>${escapeHtml(t("ui.fingerprint.advancedFieldsHelp"))}</strong></div>
        <div><span>${escapeHtml(t("ui.fingerprint.diagnostics"))}</span><strong>${escapeHtml(t("ui.fingerprint.observedEvidenceRequired"))}</strong></div>
      </div>
      <div class="fingerprint-layout">
        <nav class="fingerprint-rail" aria-label="Fingerprint sections">
          ${fingerprintSections.map((section, index) => `
            <button class="${index === 0 ? "active" : ""}" type="button" data-fingerprint-target="fingerprint-${section.id}">
              <span>${section.index}</span><strong>${escapeHtml(section.title)}</strong><small>${escapeHtml(section.hint)}</small>
            </button>
          `).join("")}
        </nav>
        <div class="fingerprint-sections">
          ${fingerprintSections.map(renderFingerprintCard).join("")}
        </div>
      </div>
    `;
  }

  function renderFingerprintCard(section) {
    const commonFields = section.fields.filter((fieldId) => !isAdvancedFingerprintField(fieldId));
    const advancedFields = section.fields.filter(isAdvancedFingerprintField);
    return `
      <section class="fingerprint-card ${section.tone}" id="fingerprint-${section.id}" data-surface-id="${section.id}">
        <header>
          <span class="card-index">${section.index}</span>
          <div>
            <h4>${escapeHtml(section.title)}</h4>
            <p>${escapeHtml(t("ui.fingerprint.cardHelp").replace("{hint}", section.hint))}</p>
          </div>
        </header>
        <div class="surface-summary">
          <div><span>${escapeHtml(t("ui.fingerprint.surface"))}</span><strong>${escapeHtml(section.id)}</strong></div>
          <div><span>${escapeHtml(t("ui.fingerprint.carrier"))}</span><strong>${escapeHtml(t("ui.fingerprint.bridgePlanned"))}</strong></div>
          <div><span>${escapeHtml(t("ui.fingerprint.diagnostics"))}</span><strong>${escapeHtml(t("ui.fingerprint.observedEvidenceRequired"))}</strong></div>
          <div class="span-2"><span>${escapeHtml(t("ui.fingerprint.currentIntent"))}</span><strong>${escapeHtml(t("ui.fingerprint.currentIntentHelp"))}</strong></div>
        </div>
        <div class="form-grid fingerprint-common-fields" data-fingerprint-common>
          ${commonFields.map((fieldId) => renderFingerprintField(fieldId)).join("")}
        </div>
        ${advancedFields.length ? `
          <details class="advanced-surface" data-fingerprint-advanced>
            <summary><span>${escapeHtml(t("ui.fingerprint.advancedFields"))}</span><small>${escapeHtml(t("ui.fingerprint.advancedFieldsSummary"))}</small></summary>
            <div class="form-grid">
              ${advancedFields.map((fieldId) => renderFingerprintField(fieldId)).join("")}
            </div>
          </details>
        ` : ""}
      </section>
    `;
  }

  function renderFingerprintField(fieldId) {
    const label = fieldLabels[fieldId] || fieldId;
    const textarea = isAdvancedFingerprintField(fieldId);
    return `
      <label class="${textarea ? "span-2 advanced-field" : ""}">
        <span>${escapeHtml(label)}</span>
        ${textarea
          ? `<textarea name="${escapeHtml(fieldId)}" rows="3" placeholder="${escapeHtml(label)}"></textarea>`
          : `<input name="${escapeHtml(fieldId)}" placeholder="${escapeHtml(label)}">`}
      </label>
    `;
  }

  function isAdvancedFingerprintField(fieldId) {
    const label = fieldLabels[fieldId] || fieldId;
    return /JSON|Origins|Args|Features|Limits|Devices|Voices|Extensions|Allowlist|Candidates/u.test(label);
  }

  function renderCookiesPane() {
    return `
      <h3>${escapeHtml(t("ui.profileWizard.cookies"))}</h3>
      <div class="choice-grid" id="cookie-mode">
        <button class="choice ${state.selectedCookieMode === "clean" ? "active" : ""}" type="button" data-cookie="clean"><strong>${escapeHtml(t("ui.profileWizard.startClean"))}</strong><span class="cell-sub">${escapeHtml(t("ui.profileWizard.startCleanHelp"))}</span></button>
        <button class="choice ${state.selectedCookieMode === "json" ? "active" : ""}" type="button" data-cookie="json"><strong>${escapeHtml(t("ui.profileWizard.importJson"))}</strong><span class="cell-sub">${escapeHtml(t("ui.profileWizard.importJsonHelp"))}</span></button>
      </div>
      <textarea name="initialCookies" rows="8" placeholder='[{"name":"session","value":"...","url":"https://example.com"}]'></textarea>
    `;
  }

  function renderReviewPane(fields) {
    return `
      <h3>${escapeHtml(t("ui.profileWizard.review"))}</h3>
      <div id="profile-review" class="table">
        ${reviewRow(t("ui.profileWizard.account"), `${fields.name || t("ui.profileWizard.unnamed")} / ${fields.platform || t("ui.profileWizard.noPlatform")} / ${fields.loginUsername || t("ui.profileWizard.noLogin")}`)}
        ${reviewRow(t("ui.profileWizard.proxy"), fields.proxyId || t("ui.profileWizard.noProxy"))}
        ${reviewRow(t("ui.profileWizard.fingerprint"), fields.fingerprintName || fields.fingerprintId || t("ui.profileWizard.templateSelected"))}
        ${reviewRow(t("ui.profileWizard.cookies"), state.selectedCookieMode === "json" ? t("ui.profileWizard.importJsonDuringSave") : t("ui.profileWizard.startClean"))}
      </div>
    `;
  }

  function reviewRow(title, value) {
    return `<div class="row"><div><div class="cell-title">${escapeHtml(title)}</div><div class="cell-sub">${escapeHtml(value)}</div></div></div>`;
  }

  function renderEditorFields(kind) {
    const fields = state.drawer.fields || {};
    const input = (name, labelKey, value, type = "text") => `
      <label>
        <span>${escapeHtml(t(labelKey))}</span>
        <input name="${escapeHtml(name)}" type="${escapeHtml(type)}" value="${escapeHtml(value ?? "")}" ${isEditorReadOnly(kind) ? "readonly" : ""}>
      </label>
    `;

    if (kind === "profile") {
      return [
        input("name", "ui.editor.field.name", fields.name),
        input("fingerprintId", "ui.editor.field.fingerprintId", fields.fingerprintId),
        input("proxyId", "ui.editor.field.proxyId", fields.proxyId),
        input("browserStorageId", "ui.editor.field.browserStorageId", fields.browserStorageId),
        input("runtimeSettingsId", "ui.editor.field.runtimeSettingsId", fields.runtimeSettingsId)
      ].join("");
    }

    if (kind === "fingerprint") return renderTemplateEditor(fields);

    if (kind === "proxy") {
      return [
        input("name", "ui.editor.field.name", fields.name),
        input("type", "ui.editor.field.proxyType", fields.type || "http"),
        input("host", "ui.editor.field.proxyHost", fields.host ?? "127.0.0.1"),
        input("port", "ui.editor.field.proxyPort", fields.port ?? "18080", "number")
      ].join("");
    }

    return `
      <dl class="meta-list span-2">
        <div><dt>${escapeHtml(t("ui.editor.field.id"))}</dt><dd>${escapeHtml(fields.id || state.drawer.rowId)}</dd></div>
        <div><dt>${escapeHtml(t("ui.editor.field.name"))}</dt><dd>${escapeHtml(fields.name || "")}</dd></div>
      </dl>
    `;
  }

  function renderTemplateEditor(fields) {
    return `
      <div class="template-editor span-2">
        <input type="hidden" name="fingerprintId" value="${escapeHtml(fields.id || "")}">
        <label>
          <span>${escapeHtml(t("ui.editor.field.name"))}</span>
          <input name="name" value="${escapeHtml(fields.name || "")}" placeholder="${escapeHtml(t("ui.editor.field.name"))}">
        </label>
        ${templateSections.map((section, index) => `
          <details class="template-editor-card" ${index === 0 ? "open" : ""} data-template-section="${escapeHtml(section.title)}">
            <summary><span>${escapeHtml(section.title)}</span><small>${escapeHtml(t("ui.fingerprint.templateSurfaceFields"))} · ${escapeHtml(t(index === 0 ? "ui.fingerprint.commonFieldsHelp" : "ui.fingerprint.advancedFieldsSummary"))}</small></summary>
            <div class="form-grid">
              ${section.fields.map((fieldId) => renderTemplateField(fieldId, fields)).join("")}
            </div>
          </details>
        `).join("")}
      </div>
    `;
  }

  function renderTemplateField(fieldId, fields) {
    const label = fieldLabels[fieldId] || fieldId;
    const value = fields[fieldId] || (fieldId === "assetName" ? fields.name : "");
    const textarea = /JSON|Features|Limits|Extensions|Voices/u.test(label);
    return `
      <label class="${textarea ? "span-2" : ""}">
        <span>${escapeHtml(label)}</span>
        ${textarea
          ? `<textarea name="${escapeHtml(fieldId)}" rows="3">${escapeHtml(value)}</textarea>`
          : `<input name="${escapeHtml(fieldId)}" value="${escapeHtml(value)}" placeholder="${escapeHtml(label)}">`}
      </label>
    `;
  }

  function renderActionButton(actionId) {
    const action = model.actions.find((entry) => entry.id === actionId);
    if (!action) return "";
    const disabled = isActionDisabled(action);
    const className = action.id.includes("stop") || action.id.includes("clear") ? "button danger" : "button secondary";
    return `
      <button class="${className}" type="button" data-action="${action.id}" data-action-status="${escapeHtml(action.status)}" data-endpoint="${escapeHtml(action.endpoint)}" ${disabled ? "disabled" : ""}>
        <span class="button-icon">${icon(action.icon)}</span>
        <span>${escapeHtml(t(action.labelKey))}</span>
      </button>
    `;
  }

  function renderInlineAction(actionId, row, tone) {
    const action = model.actions.find((entry) => entry.id === actionId);
    if (!action) return "";
    const disabled = action.status !== "active"
      || (action.id === "profile.start" && !isStartableProfile(row))
      || (action.id === "profile.stop" && !isStoppableProfile(row))
      || (action.id === "proxy.check" && !isCheckableProxy(row));
    const danger = action.id.includes("stop") || action.id.includes("delete") ? " danger" : "";
    return `
      <button class="icon-button${danger}" type="button" data-inline-action="${action.id}" data-inline-row="${escapeHtml(row.id)}" data-action-status="${escapeHtml(action.status)}" data-action-tone="${escapeHtml(tone)}" ${disabled ? "disabled" : ""} aria-label="${escapeHtml(t(action.labelKey))}" title="${escapeHtml(t(action.labelKey))}">
        ${icon(action.icon)}
      </button>
    `;
  }

  function renderProfileAction(actionId, row, tone) {
    const action = model.actions.find((entry) => entry.id === actionId);
    if (!action) return "";
    const disabled = action.status !== "active"
      || (action.id === "profile.start" && !isStartableProfile(row))
      || (action.id === "profile.stop" && !isStoppableProfile(row));
    return `
      <button class="button ${escapeHtml(tone)} profile-action" type="button" data-inline-action="${action.id}" data-inline-row="${escapeHtml(row.id)}" data-action-status="${escapeHtml(action.status)}" ${disabled ? "disabled" : ""}>
        <span class="button-icon">${icon(action.icon)}</span>
        <span>${escapeHtml(t(action.labelKey))}</span>
      </button>
    `;
  }

  function renderActionFeedback(scope, targetId) {
    if (state.actionFeedback.scope !== scope || state.actionFeedback.targetId !== targetId) return "";
    const message = state.actionFeedback.messageText || t(state.actionFeedback.messageKey || "ui.state.ready");
    return `
      <div class="action-feedback" data-action-feedback="${escapeHtml(scope)}" data-status="${escapeHtml(state.actionFeedback.status || "ready")}">
        <span class="status-dot"></span>
        <span>${escapeHtml(message)}</span>
      </div>
    `;
  }

  function setActionFeedback(scope, targetId, status, messageTextOrKey, options = {}) {
    state.actionFeedback = {
      scope,
      targetId: String(targetId || ""),
      status,
      messageText: options.text === true ? messageTextOrKey : "",
      messageKey: options.text === true ? "" : messageTextOrKey
    };
  }

  function renderStatusPill(statusKey) {
    const status = statusKey?.split(".").pop() || "unverified";
    const className = status === "running" || status === "ready" ? "pill ok" : status === "failed" ? "pill danger" : status === "partial" || status === "unverified" ? "pill warn" : "pill neutral";
    return `<span class="${className}" data-status="${escapeHtml(status)}">${escapeHtml(t(statusKey || "ui.status.unverified"))}</span>`;
  }

  function bindEvents() {
    document.querySelectorAll("[data-view-target]").forEach((button) => {
      button.addEventListener("click", () => {
        state.activeView = button.getAttribute("data-view-target");
        state.selectedId = "";
        state.selectedIds = [];
        state.selectedIdsView = state.activeView;
        closeDrawer({ renderNow: false });
        render();
        loadActiveView();
      });
    });

    document.querySelectorAll("[data-row-id]").forEach((element) => {
      element.addEventListener("click", (event) => {
        if (event.target.closest("[data-inline-action], [data-profile-select], [data-resource-action]")) return;
        state.selectedId = element.getAttribute("data-row-id");
        render();
      });
    });

    document.querySelectorAll("[data-profile-select]").forEach((checkbox) => {
      checkbox.addEventListener("click", (event) => event.stopPropagation());
      checkbox.addEventListener("change", (event) => {
        event.stopPropagation();
        const profileId = checkbox.getAttribute("data-profile-select");
        state.selectedId = profileId;
        state.selectedIdsView = "profiles";
        state.selectedIds = checkbox.checked
          ? Array.from(new Set([...state.selectedIds, profileId]))
          : state.selectedIds.filter((id) => id !== profileId);
        render();
      });
    });

    document.querySelectorAll("[data-proxy-select]").forEach((checkbox) => {
      checkbox.addEventListener("click", (event) => event.stopPropagation());
      checkbox.addEventListener("change", (event) => {
        event.stopPropagation();
        const proxyId = checkbox.getAttribute("data-proxy-select");
        state.selectedId = proxyId;
        state.selectedIdsView = "proxies";
        state.selectedIds = checkbox.checked
          ? Array.from(new Set([...state.selectedIds, proxyId]))
          : state.selectedIds.filter((id) => id !== proxyId);
        render();
      });
    });

    document.querySelectorAll("[data-report-select]").forEach((checkbox) => {
      checkbox.addEventListener("click", (event) => event.stopPropagation());
      checkbox.addEventListener("change", (event) => {
        event.stopPropagation();
        const reportId = checkbox.getAttribute("data-report-select");
        state.selectedId = reportId;
        state.selectedIdsView = "diagnostics";
        state.selectedIds = checkbox.checked
          ? Array.from(new Set([...state.selectedIds, reportId]))
          : state.selectedIds.filter((id) => id !== reportId);
        render();
      });
    });

    document.querySelector("[data-diagnostics-filter]")?.addEventListener("change", (event) => {
      state.diagnosticsFilter = event.target.value || "";
      state.selectedIds = [];
      state.selectedIdsView = "diagnostics";
      state.diagnosticsCompareRows = [];
      render();
    });

    document.querySelector("[data-locale-select]")?.addEventListener("change", (event) => {
      state.locale = event.target.value;
      saveLocalePreference(state.locale);
      render();
    });

    document.querySelector("[data-settings-save]")?.addEventListener("click", () => {
      saveRuntimeSettings();
    });

    document.querySelector("[data-refresh-view]")?.addEventListener("click", () => {
      loadActiveView({ force: true });
    });

    document.querySelectorAll("[data-action]").forEach((button) => {
      button.addEventListener("click", () => {
        const actionId = button.getAttribute("data-action");
        runAction(actionId, {
          storageId: button.getAttribute("data-storage-id") || "",
          cookieFormat: document.querySelector("[data-cookie-buffer-format]")?.value || "json"
        });
      });
    });

    document.querySelectorAll("[data-inline-action]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        state.selectedId = button.getAttribute("data-inline-row");
        runAction(button.getAttribute("data-inline-action"));
      });
    });

    document.querySelectorAll("[data-resource-action]").forEach((button) => {
      button.addEventListener("click", async (event) => {
        event.stopPropagation();
        const kind = button.getAttribute("data-resource-action");
        const viewId = button.getAttribute("data-resource-view");
        const resourceId = button.getAttribute("data-resource-id");
        const profileId = button.getAttribute("data-profile-id");
        const profileRow = getViewState("profiles").rows.find((row) => row.id === profileId);

        state.activeView = viewId;
        state.selectedId = resourceId;
        state.selectedIds = [];
        state.selectedIdsView = viewId;
        render();
        await loadActiveView({ force: true, silent: true });
        const loadedRow = getViewState(viewId).rows.find((row) => row.id === resourceId);
        openDrawer(kind, loadedRow || resourceRowFromProfile(kind, profileRow), profileId);
      });
    });

    document.querySelectorAll("[data-step]").forEach((button) => {
      button.addEventListener("click", () => {
        state.wizardStep = button.getAttribute("data-step");
        render();
      });
    });

    document.querySelectorAll("[data-wizard-move]").forEach((button) => {
      button.addEventListener("click", () => {
        const steps = ["account", "proxy", "fingerprint", "cookies", "review"];
        const index = steps.indexOf(state.wizardStep);
        const direction = Number(button.getAttribute("data-wizard-move"));
        if (direction > 0 && !validateCurrentWizardStep()) return;
        const next = Math.max(0, Math.min(steps.length - 1, index + direction));
        state.wizardStep = steps[next];
        render();
      });
    });

    document.querySelectorAll("[data-cookie]").forEach((button) => {
      button.addEventListener("click", () => {
        state.selectedCookieMode = button.getAttribute("data-cookie");
        render();
      });
    });

    document.querySelectorAll("[data-cookie-action]").forEach((button) => {
      button.addEventListener("click", () => {
        runCookieAction(button.getAttribute("data-cookie-action"));
      });
    });

    document.querySelector("[data-cookie-profile-select]")?.addEventListener("change", (event) => {
      syncCookieRowsFromDom();
      if (state.cookieDirty) persistActiveCookieRows();
      state.activeCookieProfileId = event.target.value;
      state.activeCookieSnapshotId = "";
      state.cookieDirty = false;
      state.cookieBufferDirty = false;
      state.cookieSearch = "";
      render();
    });

    document.querySelector("[data-cookie-set-select]")?.addEventListener("change", (event) => {
      syncCookieRowsFromDom();
      if (state.cookieDirty) persistActiveCookieRows();
      const store = activeCookieStore();
      store.activeSnapshotId = event.target.value;
      state.activeCookieSnapshotId = store.activeSnapshotId;
      state.cookieRows = cloneCookieRows(activeCookieSnapshot(store).cookies);
      state.cookieDirty = false;
      state.cookieBufferDirty = false;
      render();
    });

    document.querySelector("[data-cookie-search]")?.addEventListener("input", (event) => {
      state.cookieSearch = event.target.value || "";
      render();
    });

    document.querySelector("[data-cookie-buffer]")?.addEventListener("input", (event) => {
      state.cookieBufferText = event.target.value;
      state.cookieBufferDirty = true;
      state.cookieDirty = true;
    });

    document.querySelectorAll("[data-cookie-row] input, [data-cookie-row] select").forEach((field) => {
      field.addEventListener("input", syncCookieRowsFromDom);
      field.addEventListener("change", syncCookieRowsFromDom);
    });

    document.querySelectorAll("[data-cookie-remove]").forEach((button) => {
      button.addEventListener("click", () => {
        syncCookieRowsFromDom();
        state.cookieRows.splice(Number(button.getAttribute("data-cookie-remove")), 1);
        state.cookieDirty = true;
        state.cookieBufferDirty = false;
        render();
      });
    });

    document.querySelectorAll("[data-template-select]").forEach((button) => {
      button.addEventListener("click", () => {
        state.selectedTemplateId = button.getAttribute("data-template-select");
        state.selectedId = state.selectedTemplateId;
        render();
      });
    });

    document.querySelector("[data-template-create]")?.addEventListener("click", () => {
      openDrawer("fingerprint", { id: "", name: "" });
    });

    document.querySelectorAll("[data-template-duplicate]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        const row = getViewState("fingerprints").rows.find((entry) => entry.id === button.getAttribute("data-template-duplicate"));
        openDrawer("fingerprint", { ...(row || {}), id: "", name: `${row?.name || "Template"} Copy` });
      });
    });

    document.querySelectorAll("[data-fingerprint-target]").forEach((button) => {
      button.addEventListener("click", () => {
        document.querySelectorAll("[data-fingerprint-target]").forEach((entry) => entry.classList.toggle("active", entry === button));
        document.getElementById(button.getAttribute("data-fingerprint-target"))?.scrollIntoView({ block: "start" });
      });
    });

    document.querySelectorAll("[data-editor-close]").forEach((button) => {
      button.addEventListener("click", () => closeDrawer());
    });

    document.querySelector("[data-editor-form]")?.addEventListener("submit", (event) => {
      event.preventDefault();
      saveEditor(new FormData(event.currentTarget));
    });

    document.querySelector("[data-editor-form]")?.addEventListener("input", () => {
      state.dirtyEditor = true;
      syncDrawerFieldsFromDom();
    });

    document.querySelector("[data-editor-form]")?.addEventListener("input", (event) => {
      const name = event.target?.getAttribute?.("name");
      if (!name || !state.validationErrors[name]) return;
      state.validationErrors = { ...state.validationErrors, [name]: "" };
      event.target.classList.remove("attention");
      event.target.setAttribute("aria-invalid", "false");
      document.getElementById(`profile-${name}-error`)?.remove();
    });

    document.querySelector("[data-profile-randomize]")?.addEventListener("click", () => {
      const form = document.querySelector('[data-editor-kind="profile"]');
      const stamp = String(Date.now()).slice(-5);
      const name = form?.querySelector('[name="name"]');
      const platform = form?.querySelector('[name="platform"]');
      const login = form?.querySelector('[name="loginUsername"]');
      if (name) name.value = `Profile ${stamp}`;
      if (platform) platform.value = "Amazon";
      if (login) login.value = `account-${stamp}@example.test`;
      syncDrawerFieldsFromDom();
      state.validationErrors = {};
      state.dirtyEditor = true;
    });
  }

  function validateCurrentWizardStep() {
    syncDrawerFieldsFromDom();
    const pane = document.querySelector(`[data-pane="${state.wizardStep}"]`);
    const invalid = findInvalidField(pane);
    document.querySelectorAll(".step").forEach((step) => step.classList.remove("invalid"));
    if (!invalid) return true;
    showInvalidField(invalid, state.wizardStep);
    return false;
  }

  function syncCookieRowsFromDom() {
    const rows = Array.from(document.querySelectorAll("[data-cookie-row]"));
    if (rows.length === 0) return;
    const nextRows = cloneCookieRows(state.cookieRows);
    rows.forEach((row) => {
      const index = Number(row.getAttribute("data-cookie-row"));
      nextRows[index] = {
        name: row.querySelector('[name="name"]')?.value || "",
        value: row.querySelector('[name="value"]')?.value || "",
        domain: row.querySelector('[name="domain"]')?.value || "",
        path: row.querySelector('[name="path"]')?.value || "/",
        expires: row.querySelector('[name="expires"]')?.value || "",
        flags: row.querySelector('[name="flags"]')?.value || ""
      };
    });
    const changed = JSON.stringify(nextRows) !== JSON.stringify(state.cookieRows);
    state.cookieRows = nextRows;
    if (changed) {
      state.cookieDirty = true;
      state.cookieBufferDirty = false;
    }
  }

  async function runCookieAction(action) {
    syncCookieRowsFromDom();
    const store = activeCookieStore();
    const snapshot = activeCookieSnapshot(store);

    try {
      if (action === "add") {
        state.cookieRows.unshift({ name: "", value: "", domain: "", path: "/", expires: "", flags: "" });
        state.cookieDirty = true;
        state.cookieBufferDirty = false;
      }
      if (action === "revert") {
        state.cookieRows = cloneCookieRows(snapshot.cookies);
        state.cookieDirty = false;
        state.cookieBufferDirty = false;
      }
      if (action === "save") {
        const buffer = document.getElementById("cookie-buffer")?.value;
        if (state.cookieBufferDirty && buffer) {
          const parsed = JSON.parse(buffer);
          if (Array.isArray(parsed)) state.cookieRows = parsed;
        }
        persistActiveCookieRows();
        await saveActiveCookieSnapshot();
      }
      if (action === "deleteSnapshot") {
        await deleteActiveCookieSnapshot(snapshot);
        store.snapshots = store.snapshots.filter((entry) => entry.id !== snapshot.id);
        if (store.snapshots.length === 0) {
          const snapshotId = `${state.activeCookieProfileId || "profile"}-snapshot-${Date.now()}`;
          store.snapshots.push({ id: snapshotId, name: t("ui.cookie.newSnapshot"), cookies: [] });
        }
        store.activeSnapshotId = store.snapshots[0].id;
        state.activeCookieSnapshotId = store.activeSnapshotId;
        state.cookieRows = cloneCookieRows(activeCookieSnapshot(store).cookies);
        state.cookieDirty = false;
        state.cookieBufferDirty = false;
      }
      if (action === "new") {
        const snapshotId = `${state.activeCookieProfileId || "profile"}-snapshot-${Date.now()}`;
        store.snapshots.push({ id: snapshotId, name: t("ui.cookie.newSnapshot"), cookies: [] });
        store.activeSnapshotId = snapshotId;
        state.activeCookieSnapshotId = snapshotId;
        state.cookieRows = [];
        state.cookieDirty = false;
        state.cookieBufferDirty = false;
        await saveActiveCookieSnapshot();
      }
      if (action === "rename") {
        const name = document.getElementById("cookie-set-name")?.value?.trim();
        if (name) snapshot.name = name;
        await saveActiveCookieSnapshot();
      }
      if (action === "save" || action === "rename" || action === "new" || action === "deleteSnapshot") {
        state.actionState = { status: "ready", messageText: t("ui.cookie.saved") };
        setActionFeedback("browserStorage", activeCookieSnapshot(store).id, "ready", state.actionState.messageText, { text: true });
        state.viewStates.browserStorage = { ...getViewState("browserStorage"), status: "idle" };
      }
    } catch {
      state.actionState = { status: "failed", messageKey: "ui.state.actionFailed" };
      setActionFeedback("browserStorage", snapshot?.id || "", "failed", "ui.state.actionFailed");
    }
    render();
  }

  function isActionDisabled(action) {
    if (action.status !== "active") return true;
    const activeView = getActiveView();
    const rows = getViewState(activeView.id).rows;
    const selectedRow = rows.find((row) => row.id === state.selectedId);

    if (action.behavior === "ui-only") {
      if (action.id === "diagnostics.compare") return activeSelectedIds("diagnostics").length < 2;
      return false;
    }

    if (action.batch) {
      const selectedRows = activeSelectedIds(activeView.id).map((id) => rows.find((row) => row.id === id)).filter(Boolean);
      if (selectedRows.length === 0) return true;
      if (action.id === "profile.batchStart") return !selectedRows.some(isStartableProfile);
      if (action.id === "profile.batchStop") return !selectedRows.some(isStoppableProfile);
      if (action.id === "proxy.batchCheck") return !selectedRows.some(isCheckableProxy);
      return false;
    }

    if (action.requiresSelection && !selectedRow) return true;
    if (action.id === "profile.start") return !selectedRow || !isStartableProfile(selectedRow);
    if (action.id === "profile.stop") return !selectedRow || !isStoppableProfile(selectedRow);
    if (action.id === "proxy.check") return !isCheckableProxy(selectedRow);
    return false;
  }

  function runtimeActionFor(row) {
    return isStoppableProfile(row) ? "profile.stop" : "profile.start";
  }

  function isStoppableProfile(row) {
    return row?.availableActions?.includes("stop") === true;
  }

  function isStartableProfile(row) {
    return row?.availableActions?.includes("launch") === true;
  }

  async function loadActiveView(options = {}) {
    const activeView = getActiveView();
    if (!activeView || (!options.force && getViewState(activeView.id).status === "ready")) return;

    if (!options.silent) {
      state.viewStates[activeView.id] = { ...getViewState(activeView.id), status: "loading", errorKey: "" };
      render();
    }

    try {
      const rows = await enrichProjectionRows(activeView, await readProjectionRows(activeView));
      state.viewStates[activeView.id] = {
        status: rows.length > 0 ? "ready" : "offline",
        rows: rows.length > 0 ? rows : model.sampleRows[activeView.id] ?? [],
        errorKey: rows.length > 0 ? "" : "ui.state.empty"
      };
    } catch (error) {
      const isApiError = String(error?.message || "").includes("Automation API request failed");
      state.viewStates[activeView.id] = {
        status: isApiError ? "error" : "offline",
        rows: model.sampleRows[activeView.id] ?? [],
        errorKey: isApiError ? "ui.state.error" : "ui.state.offline"
      };
    }

    const shouldRender = !(options.silent && (state.drawer.status === "open" || isUserEditingControl()));
    const scrollSnapshot = shouldRender && options.silent ? captureActiveViewScroll(activeView.id) : undefined;
    if (shouldRender) {
      render();
      restoreActiveViewScroll(scrollSnapshot);
    }
  }

  function captureActiveViewScroll(viewId) {
    const view = document.querySelector(`.view.active[data-view="${cssEscapeValue(viewId)}"]`);
    if (!view) return undefined;
    return {
      viewId,
      scrollTop: view.scrollTop,
      scrollLeft: view.scrollLeft
    };
  }

  function restoreActiveViewScroll(snapshot) {
    if (!snapshot) return;
    const view = document.querySelector(`.view.active[data-view="${cssEscapeValue(snapshot.viewId)}"]`);
    if (!view) return;
    view.scrollTop = Math.min(snapshot.scrollTop, Math.max(0, view.scrollHeight - view.clientHeight));
    view.scrollLeft = Math.min(snapshot.scrollLeft, Math.max(0, view.scrollWidth - view.clientWidth));
  }

  function cssEscapeValue(value) {
    return window.CSS?.escape ? window.CSS.escape(String(value)) : String(value).replaceAll('"', '\\"');
  }

  function isUserEditingControl() {
    const active = document.activeElement;
    if (!active || active === document.body) return false;
    return Boolean(active.closest("input, select, textarea, [contenteditable='true']"));
  }

  async function readProjectionRows(view) {
    const endpoint = resolveViewEndpoint(view.id);
    const payload = await requestJson(endpoint, { method: "GET" });
    return normalizeProjectionRows(payload);
  }

  async function enrichProjectionRows(view, rows) {
    if (view.id !== "browserStorage") return rows;
    return Promise.all(rows.map(async (row) => {
      try {
        const detail = await requestJson(`/v1/browser-storage/${encodeURIComponent(row.id)}`, { method: "GET" });
        const snapshots = Array.isArray(detail?.browserStorage?.snapshots) ? detail.browserStorage.snapshots : [];
        return { ...row, snapshots };
      } catch {
        return row;
      }
    }));
  }

  async function runAction(actionId, options = {}) {
    if (actionId.startsWith("browserStorage.") && options.storageId) {
      await runStorageRuntimeAction(actionId, options.storageId);
      return;
    }
    const action = model.actions.find((entry) => entry.id === actionId);
    const activeView = getActiveView();
    const rows = getViewState(activeView.id).rows;
    const selectedRow = options.storageId
      ? { id: options.storageId, name: options.storageId }
      : rows.find((row) => row.id === state.selectedId);

    if (!action || action.status !== "active") return;

    if (action.behavior === "ui-only") {
      runUiOnlyAction(action.id);
      return;
    }

    if (action.editor) {
      openDrawer(action.editor, action.requiresSelection ? selectedRow : createDraftRow(action.editor));
      return;
    }

    try {
      const selectedRows = action.batch
        ? activeSelectedIds(activeView.id).map((id) => rows.find((row) => row.id === id)).filter(Boolean)
        : [selectedRow].filter(Boolean);
      const targetRows = action.id === "proxy.batchCheck" ? selectedRows.filter(isCheckableProxy)
        : action.id === "profile.batchStart" ? selectedRows.filter(isStartableProfile)
        : action.id === "profile.batchStop" ? selectedRows.filter(isStoppableProfile)
        : selectedRows;
      const responses = [];

      for (const row of targetRows) {
        responses.push(await requestJson(resolveEndpoint(action.endpoint, row), {
          method: action.method || "POST",
          ...(storageActionBody(action.id, options) ? { body: JSON.stringify(storageActionBody(action.id, options)) } : {})
        }));
      }
      state.actionState = { status: "ready", messageText: t("ui.state.actionSent").replace("{action}", t(action.labelKey)) };
      if (targetRows[0]) {
        setActionFeedback(activeView.id === "profiles" ? "profile" : activeView.id, targetRows[0].id, "ready", state.actionState.messageText, { text: true });
      }
      if (action.id === "profile.diagnose" || action.id === "profile.batchDiagnose") {
        showDiagnosticsRunResults(responses);
        render();
        return;
      }
      state.viewStates[activeView.id] = { ...getViewState(activeView.id), status: "idle" };
      await loadActiveView({ force: true, silent: true });
    } catch {
      state.actionState = { status: "failed", messageKey: "ui.state.actionFailed" };
      if (selectedRow) setActionFeedback(activeView.id === "profiles" ? "profile" : activeView.id, selectedRow.id, "failed", "ui.state.actionFailed");
    }

    render();
  }

  function showDiagnosticsRunResults(responses) {
    const reportRows = responses
      .flatMap((response) => normalizeProjectionRows(response?.report ? { items: [response.report] } : response))
      .filter((row) => row.id);
    const currentRows = getViewState("diagnostics").rows.length > 0
      ? getViewState("diagnostics").rows
      : model.sampleRows.diagnostics ?? [];
    const mergedRows = [
      ...reportRows,
      ...currentRows.filter((row) => !reportRows.some((report) => report.id === row.id))
    ];
    state.activeView = "diagnostics";
    state.selectedId = reportRows[0]?.id ?? "";
    state.selectedIds = [];
    state.selectedIdsView = "diagnostics";
    state.viewStates.diagnostics = {
      ...getViewState("diagnostics"),
      status: "idle",
      rows: mergedRows
    };
    if (reportRows[0]) {
      setActionFeedback("diagnostics", reportRows[0].id, "ready", t("ui.diagnostics.generated").replace("{name}", reportRows[0].name), { text: true });
    }
  }

  function runUiOnlyAction(actionId) {
    if (actionId === "diagnostics.export") {
      exportDiagnosticsRows();
      state.actionState = { status: "ready", messageText: t("ui.diagnostics.exported").replace("{time}", state.diagnosticsExportedAt) };
      setActionFeedback("diagnostics", "workflow", "ready", state.actionState.messageText, { text: true });
      render();
      return;
    }

    if (actionId === "diagnostics.compare") {
      const rows = getViewState("diagnostics").rows;
      const selectedRows = activeSelectedIds("diagnostics")
        .map((id) => rows.find((row) => row.id === id))
        .filter(Boolean);
      state.diagnosticsCompareRows = selectedRows;
      state.actionState = { status: "ready", messageText: t("ui.diagnostics.compared").replace("{count}", String(selectedRows.length)) };
      setActionFeedback("diagnostics", "workflow", "ready", state.actionState.messageText, { text: true });
      render();
    }
  }

  function exportDiagnosticsRows() {
    const rows = filterDiagnosticsRows(getViewState("diagnostics").rows);
    const payload = {
      exportedAt: new Date().toISOString(),
      filter: state.diagnosticsFilter || "all",
      reports: rows
    };
    state.diagnosticsExportedAt = new Date().toLocaleTimeString();
    state.lastDiagnosticsExport = payload;

    if (typeof Blob !== "function" || typeof URL === "undefined" || typeof document === "undefined") return;
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = `maskpilot-diagnostics-${Date.now()}.json`;
    link.dataset.diagnosticsExportDownload = "true";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(href), 0);
  }

  async function runStorageRuntimeAction(actionId, storageId) {
    const action = model.actions.find((entry) => entry.id === actionId);
    if (!action || action.status !== "active" || storageId !== activeCookieStorage()?.id || state.cookieRuntimePending) return;
    syncCookieRowsFromDom();
    const store = activeCookieStore();
    const snapshot = activeCookieSnapshot(store);
    const profileId = state.activeCookieProfileId;
    state.cookieRuntimePending = true;
    setActionFeedback("browserStorage", snapshot.id, "pending", "ui.state.loading");
    state.actionState = { status: "loading", messageKey: "ui.state.loading" };
    render();
    try {
      let body = storageActionBody(actionId, {});
      if (actionId === "browserStorage.importCookies") {
        const buffer = document.getElementById("cookie-buffer")?.value;
        const rows = state.cookieBufferDirty ? JSON.parse(buffer || "") : state.cookieRows;
        if (!Array.isArray(rows)) throw new Error("Cookie input must be an array.");
        body = { cookies: rows.map(cookieToApi) };
      }
      const response = await requestJson(resolveEndpoint(action.endpoint, { id: storageId }), { method: "POST", body: JSON.stringify(body) });
      if (profileId !== state.activeCookieProfileId) return;
      if (actionId === "browserStorage.exportCookies") {
        const exported = snapshotFromApi(response.result);
        if (!exported) throw new Error("Cookie export did not return a snapshot.");
        store.snapshots.push(exported);
        store.activeSnapshotId = exported.id;
        state.activeCookieSnapshotId = exported.id;
        state.cookieRows = cloneCookieRows(exported.cookies);
        state.cookieDirty = false;
        state.cookieBufferDirty = false;
      }
      setActionFeedback("browserStorage", activeCookieSnapshot(store).id, "ready", "ui.cookie.liveCompleted");
      state.actionState = { status: "ready", messageKey: "ui.cookie.liveCompleted" };
    } catch (error) {
      const reason = error instanceof SyntaxError ? t("ui.cookie.invalidJson") : error instanceof Error ? error.message : "";
      setActionFeedback("browserStorage", snapshot.id, "failed", `${t("ui.cookie.liveFailed")} ${reason}`, { text: true });
      state.actionState = { status: "failed", messageText: `${t("ui.cookie.liveFailed")} ${reason}` };
    } finally {
      state.cookieRuntimePending = false;
      render();
    }
  }

  function storageActionBody(actionId, options) {
    if (!actionId.startsWith("browserStorage.")) return undefined;
    syncCookieRowsFromDom();
    if (actionId === "browserStorage.importCookies") {
      return {
        cookies: state.cookieRows,
        format: options.cookieFormat || "json",
        source: "desktop-ui"
      };
    }
    if (actionId === "browserStorage.exportCookies") {
      return {
        format: options.cookieFormat || "json",
        source: "desktop-ui"
      };
    }
    if (actionId === "browserStorage.clear") {
      return {
        areas: ["cookies"],
        source: "desktop-ui"
      };
    }
    return {};
  }

  async function saveRuntimeSettings() {
    const form = document.querySelector("[data-settings-form]");
    const selected = getViewState("settings").rows.find((row) => row.id === state.selectedId) ?? getViewState("settings").rows[0];
    if (!form || !selected?.id) return;

    try {
      const formData = new FormData(form);
      await requestJson(`/v1/runtime-settings/${encodeURIComponent(selected.id)}`, {
        method: "PATCH",
        body: JSON.stringify({
          runtimeSettings: {
            mode: String(formData.get("mode") || "headful"),
            browserUiLocale: String(formData.get("browserUiLocale") || "").trim(),
            certificateErrorPolicy: String(formData.get("certificateErrorPolicy") || "default"),
            paths: {
              userDataRoot: String(formData.get("userDataRoot") || ""),
              downloadRoot: String(formData.get("downloadRoot") || ""),
              productExecutablePath: String(formData.get("productExecutablePath") || "").trim()
            },
            launchArgs: {
              extraArgs: String(formData.get("extraArgs") || "")
                .split(/\r?\n|,/u)
                .map((entry) => entry.trim())
                .filter(Boolean)
            }
          }
        })
      });
      state.actionState = { status: "ready", messageText: t("ui.state.actionSent").replace("{action}", t("ui.actions.settings.update")) };
      setActionFeedback("settings", selected.id, "ready", state.actionState.messageText, { text: true });
      state.viewStates.settings = { ...getViewState("settings"), status: "idle" };
      await loadActiveView({ force: true, silent: true });
    } catch {
      state.actionState = { status: "failed", messageKey: "ui.state.actionFailed" };
      setActionFeedback("settings", selected?.id || "", "failed", "ui.state.actionFailed");
    }

    render();
  }

  async function requestJson(endpoint, options) {
    const connection = getLocalApiConnection();
    const response = await fetch(resolveApiEndpoint(endpoint, connection), {
      ...options,
      headers: {
        Accept: "application/json",
        ...(options?.body ? { "Content-Type": "application/json" } : {}),
        [model.api.requestIdHeader]: `ui-${Date.now()}`,
        ...(connection?.token ? { [model.api.tokenHeader]: connection.token } : {})
      }
    });

    if (!response.ok) {
      const failure = await response.json().catch(() => undefined);
      throw new Error(failure?.error?.message || `Automation API request failed: ${response.status}`);
    }
    return response.status === 204 ? {} : response.json();
  }

  function getLocalApiConnection() {
    return window.maskPilotDesktop?.getConnection?.();
  }

  function resolveApiEndpoint(endpoint, connection) {
    if (!connection?.url || /^https?:\/\//u.test(endpoint)) return endpoint;
    return `${connection.url}${endpoint.startsWith("/") ? "" : "/"}${endpoint}`;
  }

  function normalizeProjectionRows(payload) {
    const items = Array.isArray(payload)
      ? payload
      : payload?.profiles ?? payload?.fingerprints ?? payload?.proxies ?? payload?.reports ?? payload?.report ?? payload?.items ?? payload?.rows ?? payload?.records ?? payload?.data ?? [];

    const normalizedItems = Array.isArray(items) ? items : [items].filter(Boolean);

    return normalizedItems.map((item, index) => ({
      id: String(item.reportId ?? item.id ?? item.profileId ?? item.fingerprintId ?? item.proxyId ?? `row-${index + 1}`),
      name: String(item.name ?? item.title ?? item.id ?? item.profileId ?? `Record ${index + 1}`),
      statusKey: statusKey(item.lastCheck?.status ?? item.status ?? item.state ?? item.acceptance?.status),
      availableActions: Array.isArray(item.availableActions) ? item.availableActions : [],
      fingerprintId: String(item.fingerprintId ?? item.references?.fingerprintId ?? ""),
      fingerprintName: String(item.fingerprintName ?? item.fingerprint?.name ?? item.fingerprintId ?? item.references?.fingerprintId ?? ""),
      proxyId: String(item.proxyId ?? item.references?.proxyId ?? ""),
      proxyName: String(item.proxyName ?? item.proxy?.name ?? item.proxyId ?? item.references?.proxyId ?? ""),
      browserStorageId: String(item.browserStorageId ?? item.references?.browserStorageId ?? ""),
      browserStorageName: String(item.browserStorageName ?? item.browserStorage?.name ?? item.browserStorageId ?? item.references?.browserStorageId ?? ""),
      runtimeSettingsId: String(item.runtimeSettingsId ?? item.references?.runtimeSettingsId ?? ""),
      runtimeName: String(item.runtimeName ?? item.runtimeSettings?.name ?? item.runtimeSettingsId ?? item.references?.runtimeSettingsId ?? ""),
      diagnosticsKey: statusKey(item.diagnosticsStatus ?? item.diagnostics?.status ?? item.acceptance?.status),
      profileId: String(item.profileId ?? item.profile?.id ?? ""),
      operation: String(item.operation ?? item.kind ?? item.type ?? ""),
      actor: String(item.actor ?? item.source ?? item.requestedBy ?? ""),
      action: String(item.action ?? item.operation ?? item.name ?? ""),
      scope: String(item.scope ?? item.resource ?? item.profileId ?? ""),
      type: item.type,
      host: item.host,
      port: item.port,
      country: String(item.country ?? item.geo?.country ?? ""),
      region: String(item.region ?? item.geo?.region ?? ""),
      city: String(item.city ?? item.geo?.city ?? ""),
      lastCheckStatus: String(item.lastCheck?.status ?? ""),
      lastCheckMessage: String(item.lastCheck?.message ?? ""),
      lastCheckLatencyMs: item.lastCheck?.latencyMs,
      lastCheckExitIp: String(item.lastCheck?.exitIp ?? ""),
      mode: item.mode,
      browserUiLocale: item.browserUiLocale,
      certificateErrorPolicy: item.certificateErrorPolicy,
      paths: item.paths,
      launchArgs: item.launchArgs,
      extensionPolicy: item.extensionPolicy,
      allowedCarriers: item.allowedCarriers,
      snapshots: item.snapshots,
      snapshotCount: item.snapshotCount,
      detailKey: "ui.panel.detail",
      diagnosticEvidence: Array.isArray(item.rows) ? item.rows : [],
      detailText: item.lastCheck?.message ?? item.message ?? item.detail ?? item.description ?? "",
      updatedAt: String(item.lastCheck?.checkedAt ?? item.updatedAt ?? item.createdAt ?? item.timestamp ?? "")
    }));
  }

  function statusKey(status) {
    const normalized = String(status ?? "unverified").toLowerCase();
    if (normalized === "passed") return "ui.status.ready";
    if (["running", "stopped", "ready", "partial", "unverified", "failed"].includes(normalized)) return `ui.status.${normalized}`;
    return "ui.status.unverified";
  }

  function resolveEndpoint(endpoint, row) {
    if (!row) return endpoint;
    return endpoint
      .replaceAll("{profileId}", encodeURIComponent(row.id))
      .replaceAll("{fingerprintId}", encodeURIComponent(row.id))
      .replaceAll("{proxyId}", encodeURIComponent(row.id))
      .replaceAll("{browserStorageId}", encodeURIComponent(row.id))
      .replaceAll("{runtimeSettingsId}", encodeURIComponent(row.id));
  }

  function resolveViewEndpoint(viewId) {
    const view = model.views.find((entry) => entry.id === viewId) ?? getActiveView();
    return model.projectionEndpoints?.[view.resource] || `${model.api.namespace}/${view.resource}`;
  }

  function openDrawer(kind, row, sourceProfileId = "") {
    if (!row) row = createDraftRow(kind);
    state.wizardStep = "account";
    state.drawer = {
      status: "open",
      kind,
      rowId: row.id,
      sourceProfileId,
      fields: {
        id: row.id,
        name: row.name,
        fingerprintId: row.fingerprintId,
        proxyId: row.proxyId,
        browserStorageId: row.browserStorageId,
        runtimeSettingsId: row.runtimeSettingsId,
        type: row.type,
        host: row.host,
        port: row.port
      }
    };
    render();
  }

  function createDraftRow(kind) {
    if (kind === "profile") {
      return {
        id: "",
        name: "",
        fingerprintId: getViewState("fingerprints").rows[0]?.id || "fingerprint-1",
        fingerprintName: getViewState("fingerprints").rows[0]?.name || "Windows Chrome 126",
        proxyId: "",
        browserStorageId: "",
        runtimeSettingsId: ""
      };
    }
    if (kind === "proxy") {
      return { id: "", name: "", type: "http", host: "127.0.0.1", port: 18080 };
    }
    if (kind === "fingerprint") {
      return { id: "", name: "" };
    }
    return { id: "", name: "" };
  }

  function closeDrawer(options = {}) {
    if (state.dirtyEditor && options.force !== true) {
      const canClose = typeof window.confirm === "function" ? window.confirm(t("ui.editor.discard")) : true;
      if (!canClose) return;
    }
    state.drawer = { status: "closed", kind: "", rowId: "", sourceProfileId: "", fields: {} };
    state.dirtyEditor = false;
    state.validationErrors = {};
    if (options.renderNow !== false) render();
  }

  async function saveEditor(formData) {
    const kind = state.drawer.kind;
    if (isEditorReadOnly(kind)) return;
    if (kind === "profile" && !validateAllWizardSteps()) return;

    try {
      if (kind === "profile") {
        await maybeCreateQuickProxy(formData);
      }
      await requestJson(editorEndpoint(kind, state.drawer.rowId), {
        method: state.drawer.rowId ? "PATCH" : "POST",
        body: JSON.stringify(editorBody(kind, formData))
      });
      if (kind === "profile") {
        await maybeImportInitialCookies(formData);
      }
      state.actionState = { status: "ready", messageText: t("ui.state.actionSent").replace("{action}", t("ui.editor.save")) };
      closeDrawer({ renderNow: false, force: true });
      state.viewStates[state.activeView] = { ...getViewState(state.activeView), status: "idle" };
      await loadActiveView({ force: true, silent: true });
      if (state.activeView !== "profiles") await refreshView("profiles");
    } catch {
      state.actionState = { status: "failed", messageKey: "ui.state.actionFailed" };
    }

    render();
  }

  function validateAllWizardSteps() {
    syncDrawerFieldsFromDom();
    const form = document.querySelector('[data-editor-kind="profile"]');
    const invalid = findInvalidField(form);
    document.querySelectorAll(".step").forEach((step) => step.classList.remove("invalid"));
    if (!invalid) return true;
    const pane = invalid.closest("[data-pane]");
    showInvalidField(invalid, pane?.getAttribute("data-pane") || "account");
    return false;
  }

  function syncDrawerFieldsFromDom() {
    const form = document.querySelector("[data-editor-form]");
    if (!form || state.drawer.status !== "open") return;
    const fields = { ...(state.drawer.fields || {}) };
    for (const [key, value] of new FormData(form).entries()) {
      fields[key] = String(value);
    }
    state.drawer = { ...state.drawer, fields };
  }

  function findInvalidField(root) {
    if (!root) return null;
    return Array.from(root.querySelectorAll("input, select, textarea")).find((field) => {
      if (field.disabled || field.readOnly || field.type === "hidden") return false;
      if (field.hasAttribute("required") && !String(field.value || "").trim()) return true;
      return typeof field.checkValidity === "function" && !field.checkValidity();
    }) || null;
  }

  function showInvalidField(field, stepId) {
    const name = field.getAttribute("name") || "";
    state.wizardStep = stepId;
    state.lastFocusedInvalid = name;
    state.validationErrors = {
      ...state.validationErrors,
      [name]: field.hasAttribute("required") && !String(field.value || "").trim()
        ? "ui.validation.profileNameRequired"
        : "ui.validation.fieldInvalid"
    };
    render();
    window.setTimeout(() => {
      const target = document.querySelector(`[name="${state.lastFocusedInvalid}"]`);
      target?.classList.add("attention");
      target?.scrollIntoView({ block: "center" });
      target?.focus();
      document.querySelector(`[data-step="${state.wizardStep}"]`)?.classList.add("invalid");
    }, 0);
  }

  async function maybeCreateQuickProxy(formData) {
    const quickProxyName = String(formData.get("quickProxyName") || "").trim();
    const quickProxyUrl = String(formData.get("quickProxyUrl") || "").trim();
    if (!quickProxyName || !quickProxyUrl) return;
    const proxy = parseProxyUrl(quickProxyUrl);
    const response = await requestJson("/v1/proxies", {
      method: "POST",
      body: JSON.stringify({
        proxy: {
          name: quickProxyName,
          type: proxy.type,
          host: proxy.host,
          port: proxy.port
        }
      })
    });
    const proxyId = response?.proxy?.id || response?.id;
    if (proxyId) formData.set("proxyId", proxyId);
  }

  async function maybeImportInitialCookies(formData) {
    if (state.selectedCookieMode !== "json") return;
    const initialCookies = String(formData.get("initialCookies") || "").trim();
    if (!initialCookies) return;
    const cookies = JSON.parse(initialCookies);
    const storageId = String(formData.get("browserStorageId") || "browser-storage-1");
    await requestJson(`/v1/browser-storage/${encodeURIComponent(storageId)}/import-cookies`, {
      method: "POST",
      body: JSON.stringify({ cookies, format: "json", source: "desktop-ui-profile-wizard" })
    });
  }

  function parseProxyUrl(value) {
    try {
      const url = new URL(value);
      const protocol = url.protocol.replace(":", "");
      return {
        type: protocol === "https" || protocol === "socks5" ? protocol : "http",
        host: url.hostname || "127.0.0.1",
        port: Number(url.port || (protocol === "https" ? 443 : 80))
      };
    } catch {
      return { type: "http", host: value, port: 18080 };
    }
  }

  function fingerprintSchemaFromForm(formData) {
    const screen = String(formData.get("screen") || "1920x1080").toLowerCase().split("x");
    const width = Number(screen[0] || 1920);
    const height = Number(screen[1] || 1080);
    return {
      browser: {
        userAgent: stringValue(formData, "userAgent") || "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        clientHintsPlatform: stringValue(formData, "clientHintsPlatform") || "Windows",
        clientHintsPlatformVersion: stringValue(formData, "clientHintsPlatformVersion"),
        clientHintsArchitecture: stringValue(formData, "clientHintsArchitecture"),
        clientHintsBitness: stringValue(formData, "clientHintsBitness"),
        clientHintsMobile: stringValue(formData, "clientHintsMobile") === "true",
        clientHintsBrands: parseJsonArray(formData.get("clientHintsBrands"))
      },
      locale: {
        locale: stringValue(formData, "assetLanguage") || stringValue(formData, "language") || "en-US",
        languages: splitList(formData.get("assetLanguages") || formData.get("language") || "en-US,en"),
        timezone: stringValue(formData, "assetTimezone") || stringValue(formData, "timezone") || "America/Denver"
      },
      display: {
        width: Number.isFinite(width) ? width : 1920,
        height: Number.isFinite(height) ? height : 1080,
        deviceScaleFactor: Number(formData.get("assetDeviceScale") || 1)
      },
      hardware: {
        concurrency: Number(formData.get("cpuCores") || 8),
        deviceMemory: Number(formData.get("memoryGb") || 8),
        platform: stringValue(formData, "clientHintsPlatform") || "Win32"
      },
      graphics: {
        webglVendor: stringValue(formData, "assetWebglVendor") || "Google Inc. (Intel)",
        webglRenderer: stringValue(formData, "assetWebglRenderer") || "ANGLE (Intel, Intel(R) UHD Graphics, Direct3D11)",
        canvasNoise: policyValue(formData, "canvasNoise", ["off", "stable"], "stable"),
        audioNoise: policyValue(formData, "audioNoise", ["off", "stable"], "off"),
        webgpu: policyValue(formData, "webgpuMode", ["disabled", "report-only"], "disabled")
      },
      fontText: {
        expectedFamilies: splitList(formData.get("fonts") || "Arial, Calibri, Segoe UI"),
        clientRects: policyValue(formData, "clientRectsNoise", ["native", "stable-noise", "diagnostic-only"], "native")
      },
      media: {
        plugins: policyValue(formData, "pluginsPolicy", ["real", "hidden"], "real"),
        pdfViewer: policyValue(formData, "pluginsPolicy", ["real", "hidden"], "real"),
        mediaDevices: policyValue(formData, "mediaDevicesMode", ["real", "empty", "metadata"], "real"),
        speechVoices: policyValue(formData, "speechOverride", ["real", "empty", "custom"], "real"),
        highSignalApis: policyValue(formData, "highSignalApisPolicy", ["real", "hidden", "diagnostic-only"], "diagnostic-only")
      },
      network: {
        webRtc: policyValue(formData, "webrtc", ["default", "block", "relay-only"], "default"),
        portGuard: policyValue(formData, "portGuard", ["off", "block-localhost"], "off"),
        portAllowlist: splitList(formData.get("portGuardAllowlist")).map(Number).filter(Number.isFinite)
      },
      capabilities: {
        permissions: ["Camera", "Microphone", "Notifications", "ClipboardRead", "ClipboardWrite"].map((name) => ({
          name: name.toLowerCase(),
          state: policyValue(formData, `permission${name}`, ["default", "granted", "denied", "prompt"], "default")
        }))
      }
    };
  }

  function stringValue(formData, key) {
    return String(formData.get(key) || "").trim();
  }

  function splitList(value) {
    return String(value || "").split(",").map((item) => item.trim()).filter(Boolean);
  }

  function parseJsonArray(value) {
    try {
      const parsed = JSON.parse(String(value || "[]"));
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function policyValue(formData, key, allowed, fallback) {
    const value = String(formData.get(key) || "");
    return allowed.includes(value) ? value : fallback;
  }

  function editorEndpoint(kind, id) {
    if (kind === "profile") return id ? `/v1/profiles/${encodeURIComponent(id)}` : "/v1/profiles";
    if (kind === "fingerprint") return id ? `/v1/fingerprints/${encodeURIComponent(id)}` : "/v1/fingerprints";
    if (kind === "proxy") return id ? `/v1/proxies/${encodeURIComponent(id)}` : "/v1/proxies";
    return "";
  }

  function editorBody(kind, formData) {
    if (kind === "profile") {
      const profileId = String(formData.get("profileId") || "").trim() || `profile-${Date.now()}`;
      const existingProfile = getViewState("profiles").rows.find((row) => row.id === state.drawer.rowId);
      return {
        profile: {
          id: profileId,
          name: formData.get("name"),
          fingerprintId: formData.get("fingerprintId"),
          proxyId: formData.get("proxyId") || existingProfile?.proxyId || `${profileId}-proxy`,
          browserStorageId: formData.get("browserStorageId") || existingProfile?.browserStorageId || `${profileId}-browser-storage`,
          runtimeSettingsId: formData.get("runtimeSettingsId") || existingProfile?.runtimeSettingsId || `${profileId}-runtime-settings`
        }
      };
    }

    if (kind === "fingerprint") {
      return {
        fingerprint: {
          id: String(formData.get("fingerprintId") || "").trim() || state.drawer.rowId || `fingerprint-${Date.now()}`,
          name: formData.get("assetName") || formData.get("name"),
          schema: fingerprintSchemaFromForm(formData)
        }
      };
    }
    if (kind === "proxy") {
      return {
        proxy: {
          name: formData.get("name"),
          type: formData.get("type"),
          host: formData.get("host"),
          port: Number(formData.get("port"))
        }
      };
    }

    return {};
  }

  function resourceRowFromProfile(kind, profileRow) {
    if (!profileRow) return undefined;
    if (kind === "fingerprint") return { id: profileRow.fingerprintId, name: profileRow.fingerprintName };
    if (kind === "proxy") return { id: profileRow.proxyId, name: profileRow.proxyName, type: "http", host: "127.0.0.1", port: 18080 };
    if (kind === "browserStorage") return { id: profileRow.browserStorageId, name: profileRow.browserStorageName };
    if (kind === "runtimeSettings") return { id: profileRow.runtimeSettingsId, name: profileRow.runtimeName };
    return profileRow;
  }

  async function refreshView(viewId) {
    const view = model.views.find((entry) => entry.id === viewId);
    if (!view) return;

    try {
      const rows = await readProjectionRows(view);
      state.viewStates[viewId] = {
        status: rows.length > 0 ? "ready" : "offline",
        rows: rows.length > 0 ? rows : model.sampleRows[viewId] ?? [],
        errorKey: rows.length > 0 ? "" : "ui.state.empty"
      };
    } catch {
      state.viewStates[viewId] = { status: "offline", rows: model.sampleRows[viewId] ?? [], errorKey: "ui.state.offline" };
    }
  }

  function syncStatusPolling(activeView) {
    const poll = model.statusPolls.find((entry) => entry.viewIds.includes(activeView.id));
    if (!poll) {
      stopStatusPolling();
      return;
    }
    if (state.pollTimer && state.pollViewId === activeView.id) return;
    stopStatusPolling();
    state.pollViewId = activeView.id;
    state.pollTimer = window.setInterval(() => loadActiveView({ force: true, silent: true }), poll.intervalMs);
  }

  function stopStatusPolling() {
    if (state.pollTimer) window.clearInterval(state.pollTimer);
    state.pollTimer = undefined;
    state.pollViewId = "";
  }

  function getActiveView() {
    return model.views.find((view) => view.id === state.activeView) ?? model.views[0];
  }

  function getViewState(viewId) {
    return state.viewStates[viewId] ?? { status: "idle", rows: [], errorKey: "" };
  }

  function activeSelectedIds(viewId) {
    return state.selectedIdsView === viewId ? state.selectedIds : [];
  }

  function profileSummary(rows) {
    return {
      total: rows.length,
      running: rows.filter((row) => row.statusKey === "ui.status.running").length,
      stopped: rows.filter((row) => row.statusKey === "ui.status.stopped").length,
      unverified: rows.filter((row) => row.diagnosticsKey === "ui.status.unverified" || row.statusKey === "ui.status.unverified").length
    };
  }

  function isEditorReadOnly(kind) {
    return kind === "browserStorage" || kind === "runtimeSettings";
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  render();
  loadActiveView();
})();
