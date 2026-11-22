(function () {
  function createViews(context) {
    const { canSaveSettings = () => false, getSettingsEditorView, getCookieEditorView, cookieBufferPreview, getProfileActionView, isProfileActionPending, activeCookieStorage, activeSelectedIds, filterProfileRows, filterFingerprintRows, filterEvidenceRows, filterDiagnosticsRows, getActiveView, getLocalApiConnection, getViewState, isCheckableProxy, isDirectProxy, isEditorReadOnly, isEditorBusy, isEditorSaving, canSaveEditor, isStartableProfile, isStoppableProfile, model, resolveViewEndpoint, state, statusKey, t } = context;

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

    const templateSections = [
      { title: "ui.fingerprint.section.identity", fields: ["assetBrowserMajor", "userAgent", "clientHintsPlatform", "clientHintsPlatformVersion", "clientHintsArchitecture", "clientHintsBitness", "clientHintsMobile", "clientHintsBrands"] },
      { title: "ui.fingerprint.section.locale", fields: ["assetLanguage", "assetLanguages", "assetTimezone", "geolocationMode", "geolocationLatitude", "geolocationLongitude", "geolocationAccuracy"] },
      { title: "ui.fingerprint.section.hardware", fields: ["screenWidth", "screenHeight", "assetDeviceScale", "cpuCores", "memoryGb", "hardwarePlatform"] },
      { title: "ui.fingerprint.section.graphics", fields: ["assetWebglVendor", "assetWebglRenderer", "canvasNoiseSeed", "canvasNoise", "audioNoise", "webgpuMode", "webglLimits", "webglDisabledExtensions", "webgpuLimits", "webgpuDisabledFeatures", "fonts", "clientRectsNoise"] },
      { title: "ui.fingerprint.section.capabilities", fields: ["pluginsPolicy", "pdfViewerPolicy", "mediaDevicesMode", "deviceLabels", "speechOverride", "voiceNames", "highSignalApisPolicy", "doNotTrack", "webrtc", "portGuard", "portGuardAllowlist", "permissionsJson"] }
    ];
    const fingerprintChoices = {
      doNotTrack: ["native", "enabled", "disabled"],
      geolocationMode: ["native", "override"],
      mobileMode: ["native", "android"], mobileOrientation: ["portrait", "landscape"],
      clientHintsArchitecture: ["", "x86", "arm"], clientHintsBitness: ["", "32", "64"], clientHintsMobile: ["true", "false"],
      canvasNoise: ["off", "stable"], audioNoise: ["off", "stable"], webgpuMode: ["disabled", "report-only"],
      clientRectsNoise: ["native", "stable-noise", "diagnostic-only"], pluginsPolicy: ["real", "hidden"], pdfViewerPolicy: ["real", "hidden"],
      mediaDevicesMode: ["real", "empty", "metadata"], speechOverride: ["real", "empty", "custom"], highSignalApisPolicy: ["real", "hidden", "diagnostic-only"],
      webrtc: ["default", "block", "relay-only"], portGuard: ["off", "block-localhost"]
    };

    function icon(name) {
      return icons[name] ?? "";
    }

    function iconSvg(path) {
      return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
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
        <nav class="nav" aria-label="${escapeHtml(t("ui.nav.primary"))}">
          ${model.navigation.map((item) => {
              const active = item.id === state.activeView;
              const viewState = getViewState(item.id);
              const countReady = viewState.status === "ready";
              const countLabel = countReady ? String(viewState.rows.length) : t(viewState.status === "loading" ? "ui.state.loading" : ["error", "offline"].includes(viewState.status) ? "ui.nav.countUnavailable" : "ui.nav.countNotLoaded");
              return `
              <button class="nav-item ${active ? "active" : ""}" type="button" data-view-target="${item.id}" aria-current="${active ? "page" : "false"}">
                <span class="nav-label">${icon(item.icon)}${escapeHtml(t(item.labelKey))}</span>
                <span class="count" data-nav-state="${escapeHtml(viewState.status)}" aria-label="${escapeHtml(countLabel)}" title="${escapeHtml(countLabel)}">${countReady ? viewState.rows.length : "—"}</span>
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
      return `
      <footer class="status-strip" data-status="${state.desktopShutdown?.status === "failed" || state.actionState.status === "failed" ? "error" : "ready"}">
        <div>
          <span class="status-dot"></span>
          <span>${escapeHtml(actionStatusText())}</span>
        </div>
      </footer>
    `;
    }

    function actionStatusText() {
      if (state.desktopShutdown) return t(state.desktopShutdown.status === "pending" ? "ui.desktopShutdown.pending" : "ui.desktopShutdown.failed");
      if (state.actionState.messageText) return state.actionState.messageText;
      if (state.actionState.messageKey) return t(state.actionState.messageKey);
      return t("ui.state.ready");
    }

    function renderMainViews() {
      const view = getActiveView();
      const viewState = getViewState(view.id);
      return `
        <section id="${view.id}-view" class="view active" data-view="${view.id}">
          ${renderViewHeader(view, viewState)}
          ${renderViewBody(view, viewState)}
        </section>
      `;
    }

    function renderViewHeader(view, viewState) {
      const actionIds = view.id === "browserStorage"
        ? view.actions.filter((actionId) => !["browserStorage.importCookies", "browserStorage.exportCookies", "browserStorage.clear"].includes(actionId))
        : view.actions;
      const rows = getViewState(view.id).rows;
      const batchActions = view.id === "profiles" ? actionIds.filter(id => id.startsWith("profile.batch")) : [];
      const primaryActions = actionIds.filter(id => !batchActions.includes(id));
      return `
      <div class="view-header" data-ops-header data-has-batch="${batchActions.length > 0}">
        <div class="view-title-block">
          <h2>${escapeHtml(t(view.titleKey))}</h2>
            ${rows.length === 0 ? `<p>${escapeHtml(t(view.emptyKey))}</p>` : ""}
        </div>
        <div class="ops-meta" data-ops-meta>
          <span>${escapeHtml(t("ui.app.records"))}: <strong>${rows.length}</strong></span>
          ${["profiles", "proxies", "diagnostics"].includes(view.id) ? `<span>${escapeHtml(t("ui.app.selected"))}: <strong>${activeSelectedIds(view.id).length}</strong></span>` : ""}
        </div>
        <div class="actions">
          <button class="button secondary view-refresh" type="button" data-refresh-view ${view.id === "profiles" && isProfileActionPending() ? "disabled" : ""}>
            <span class="button-icon">${icon("refresh")}</span>
            <span>${escapeHtml(t("ui.workspace.refresh"))}</span>
          </button>
          ${primaryActions.map((actionId) => renderActionButton(actionId)).join("")}
          ${view.id === "fingerprints" ? `<button class="button primary" type="button" data-template-create>${icon("plus")}<span>${escapeHtml(t("ui.fingerprint.newTemplate"))}</span></button>` : ""}
        </div>
        ${batchActions.length ? `<div class="actions profile-batch-toolbar">${batchActions.map(id => renderActionButton(id)).join("")}</div>` : ""}
        ${renderStateBanner(viewState)}
        ${view.id === "profiles" ? renderProfileActionResults() : ""}
      </div>
    `;
    }

    function renderProfileActionResults() {
      const execution = getProfileActionView();
      if (!execution) return "";
      const action = model.actions.find(action => action.id === execution.actionId);
      return `
      <section data-profile-action-results aria-live="polite" aria-busy="${execution.pending}">
        <strong>${escapeHtml(t(action?.labelKey || "ui.profileActions.completed"))}</strong>
        ${execution.items.map(item => `
          <div class="action-feedback" data-profile-action-result="${escapeHtml(item.id)}" data-result="${escapeHtml(item.status)}">
            <span>${escapeHtml(item.name || item.id)}</span>
            <span>${escapeHtml(t(`ui.profileActions.${item.status}`))}</span>
          </div>
        `).join("")}
      </section>`;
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

    function renderFingerprintSearchStatus(visible, total) {
      return t("ui.fingerprint.searchResults").replace("{visible}", String(visible)).replace("{total}", String(total));
    }

    function fingerprintSearchText(row) {
      const saved = templateDisplayValues(row);
      return [row.id, row.name, ...Object.values(saved), `${saved.cpu} ${t("ui.fingerprint.summary.cores")}`, `${saved.memory} GB`].join(" ");
    }

    function renderFingerprintsView(view, rows) {
      const visible = new Set(filterFingerprintRows(rows).map(row => row.id));
      return `
      <div class="fingerprint-workspace" data-fingerprint-workspace>
        <section class="panel">
          <div class="table-toolbar">
            <p class="sub" id="fingerprint-search-status" data-fingerprint-search-status role="status">${escapeHtml(renderFingerprintSearchStatus(visible.size, rows.length))}</p>
            <input class="search" type="search" data-search="fingerprints" value="${escapeHtml(state.fingerprintSearch || "")}" aria-label="${escapeHtml(t("ui.workspace.search"))}" aria-describedby="fingerprint-search-status" placeholder="${escapeHtml(t("ui.workspace.search"))}">
          </div>
          <p class="template-list-notice cell-sub">${escapeHtml(t("ui.fingerprint.templateMutationHelp"))}</p>
          <div class="template-list" data-template-list>
            ${rows.map(row => renderTemplateCard(row, row.id === state.selectedTemplateId, visible.has(row.id))).join("")}
            <p class="empty" data-fingerprint-search-empty ${rows.length === 0 || visible.size > 0 ? "hidden" : ""}>${escapeHtml(t("ui.fingerprint.searchEmpty"))}</p>
            ${rows.length ? "" : `<p class="empty">${escapeHtml(t(view.emptyKey))}</p>`}
          </div>
        </section>
      </div>
    `;
    }

    function renderTemplateCard(row, selected, visible) {
      const saved = templateDisplayValues(row);
      return `
      <div class="template-card ${selected ? "active" : ""}" ${visible ? "" : "hidden"} data-row-id="${escapeHtml(row.id)}" aria-pressed="${String(selected)}">
        <button class="link-button template-main" type="button" data-template-select="${escapeHtml(row.id)}" title="${escapeHtml(t("ui.actions.fingerprint.edit"))}">
          <span class="cell-title">${escapeHtml(row.name)}</span>
          <span class="cell-sub">${escapeHtml(row.id)}</span>
        </button>
        <div class="template-card-actions">
          <button class="button secondary" type="button" data-template-duplicate="${escapeHtml(row.id)}">${icon("compare")}<span>${escapeHtml(t("ui.actions.fingerprint.duplicate"))}</span></button>
          <button class="button secondary" type="button" data-inline-action="fingerprint.edit" data-inline-row="${escapeHtml(row.id)}">${icon("edit")}<span>${escapeHtml(t("ui.actions.fingerprint.edit"))}</span></button>
          ${renderInlineAction("fingerprint.delete", row, "secondary")}
        </div>
        <div class="template-summary" data-template-summary>
          <div><span>${escapeHtml(t("ui.fingerprint.summary.platform"))}</span><strong>${escapeHtml(saved.platform)}</strong><small>${escapeHtml(saved.mode)}${saved.model ? ` · ${escapeHtml(saved.model)}` : ""}</small></div>
          <div><span>${escapeHtml(t("ui.fingerprint.summary.browserMajor"))}</span><strong>${escapeHtml(saved.browserMajor)}</strong></div>
          <div><span>${escapeHtml(t("ui.fingerprint.summary.locale"))}</span><strong>${escapeHtml(saved.locale)}</strong><small>${escapeHtml(saved.timezone)}</small></div>
          <div><span>${escapeHtml(t("ui.fingerprint.summary.screen"))}</span><strong>${escapeHtml(saved.screen)}</strong><small>${escapeHtml(saved.cpu)} ${escapeHtml(t("ui.fingerprint.summary.cores"))} · ${escapeHtml(saved.memory)} GB</small></div>
        </div>
        ${renderActionFeedback("fingerprints", row.id)}
      </div>
    `;
    }


    function templateDisplayValues(row) {
      // Format only saved API projection fields; missing data has no device defaults.
      const schema = row.schema;
      const missing = t("ui.fingerprint.projectionUnavailable");
      const text = value => typeof value === "string" ? value === "" ? t("ui.fingerprint.emptyValue") : value
        : typeof value === "number" && Number.isFinite(value) ? String(value) : missing;
      return {
        platform: text(schema?.browser?.clientHintsPlatform), browserMajor: text(schema?.browser?.majorVersion),
        locale: text(schema?.locale?.locale), timezone: text(schema?.locale?.timezone),
        screen: Number.isFinite(schema?.display?.width) && Number.isFinite(schema?.display?.height)
          ? `${schema.display.width}×${schema.display.height}` : missing,
        cpu: text(schema?.hardware?.concurrency), memory: text(schema?.hardware?.deviceMemory),
        mode: ["native", "android"].includes(schema?.mobile?.mode) ? t("ui.fingerprint.mobileOption." + schema.mobile.mode) : text(schema?.mobile?.mode),
        model: schema?.mobile?.mode === "android" ? text(schema.mobile.model) : ""
      };
    }

    function renderProfileSearchStatus(visible, total) {
      return t("ui.profile.searchResults").replace("{visible}", String(visible)).replace("{total}", String(total));
    }

    function renderProfilesView(rows) {
      const summary = profileSummary(rows);
      const visibleIds = new Set(filterProfileRows(rows).map(row => row.id));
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
            <p class="sub" id="profile-search-status" data-profile-search-status role="status">${escapeHtml(renderProfileSearchStatus(visibleIds.size, rows.length))}</p>
            <input class="search" type="search" data-search="profiles" value="${escapeHtml(state.profileSearch || "")}" aria-describedby="profile-search-status" aria-label="${escapeHtml(t("ui.workspace.search"))}" placeholder="${escapeHtml(t("ui.workspace.search"))}">
          </div>
          <div class="profile-list" data-profile-list>
            ${rows.map(row => renderProfileRow(row, visibleIds.has(row.id))).join("")}
            <p class="empty" data-profile-search-empty ${rows.length === 0 || visibleIds.size > 0 ? "hidden" : ""}>${escapeHtml(t("ui.profile.searchEmpty"))}</p>
            ${rows.length === 0 ? `<p class="empty">${escapeHtml(t("ui.empty.profiles"))}</p>` : ""}
          </div>
        </section>
      </div>
    `;
    }

    function renderProfileReadiness(summary) {
      const needsAttention = getViewState("profiles").status !== "ready" || summary.total === 0 || summary.attention > 0;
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

    function renderProfileRow(row, visible) {
      const selected = row.id === state.selectedId;
      const checked = state.selectedIds.includes(row.id);
      const runtimeAction = runtimeActionFor(row);
      return `
      <div class="profile-card" data-profile-card ${visible ? "" : "hidden"} data-row-id="${escapeHtml(row.id)}" data-selected="${String(selected)}" aria-pressed="${String(selected)}">
        <div class="profile-card-main">
          <div class="profile-identity">
            <label class="select-cell">
              <input type="checkbox" data-profile-select="${escapeHtml(row.id)}" ${checked ? "checked" : ""}>
            </label>
            <div>
              <button class="link-button profileName" type="button" data-row-id="${escapeHtml(row.id)}">${escapeHtml(row.name)}</button>
              <div class="cell-sub">${escapeHtml(row.id)}</div>
              ${["unowned", "unavailable", "unknown"].includes(row.runtimeAvailability) ? `<p class="cell-sub" data-runtime-availability="${escapeHtml(row.runtimeAvailability)}">${escapeHtml(t(row.runtimeAvailability === "unowned" ? "ui.profile.runtimeUnowned" : "ui.profile.runtimeUnverified"))}</p>` : ""}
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
            ${renderProfileAction("profile.export", row, "secondary")}
            ${renderProfileAction("profile.delete", row, "danger")}
          </div>
        </div>
        <div class="profile-resource-grid">
          ${renderProfileResource(row, "fingerprint", "fingerprints", row.fingerprintId, row.fingerprintName, "ui.profile.column.fingerprint", "ui.actions.resource.fingerprint")}
          ${renderProfileResource(row, "proxy", "proxies", row.proxyId, row.proxyName, "ui.profile.column.proxy", "ui.actions.resource.proxy")}
          ${renderProfileResource(row, "browserStorage", "browserStorage", row.browserStorageId, row.browserStorageName, "ui.profile.column.storage", "ui.actions.resource.storage")}
          ${renderProfileResource(row, "runtimeSettings", "settings", row.runtimeSettingsId, row.runtimeName, "ui.profile.column.runtime", "ui.actions.resource.runtime")}
          <div class="profile-resource-card" data-profile-diagnostics data-report-id="${escapeHtml(row.diagnosticsReportId || "")}" data-report-created-at="${escapeHtml(row.diagnosticsCreatedAt || "")}">
            <span>${escapeHtml(t("ui.profile.column.diagnostics"))}</span>
            <strong>${escapeHtml(t(row.diagnosticsKey || "ui.status.unverified"))}</strong>
            <small>${escapeHtml(t("ui.profile.row.diagnosticsHelp"))}${row.diagnosticsCreatedAt ? ` &middot; ${escapeHtml(row.diagnosticsCreatedAt)}` : ""}</small>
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
      return `
      <div class="proxy-workspace" data-proxy-workspace>
        <section class="panel">
          <div class="table-toolbar">
            <div>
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
            ${renderActionFeedback("proxies", row.id)}
          </div>
        </div>
        <div>
          <div class="cell-title">${escapeHtml(proxyEndpoint(row))}</div>
          <div class="cell-sub">${escapeHtml(proxyEndpointHelp(row))}</div>
        </div>
        <div>
          <div class="cell-sub">${escapeHtml(proxyLocation(row))}</div>
          <div class="cell-sub" data-proxy-exit-ip>${escapeHtml(t("ui.proxy.exitIp"))}: ${escapeHtml(proxyExitIp(row))}</div>
        </div>
        <span class="cell-sub">${escapeHtml(t("ui.proxy.profileUsage").replace("{count}", String(usage)))}</span>
        <span class="cell-sub">${escapeHtml(proxyLastCheck(row))}</span>
        <span class="actions">
          ${renderInlineAction("proxy.check", row, "secondary")}
          ${renderInlineAction("proxy.edit", row, "secondary")}
          ${renderInlineAction("proxy.delete", row, "secondary")}
        </span>
        ${row.detailText ? `<div class="proxy-check-detail cell-sub" data-proxy-check-detail>${escapeHtml(row.detailText)}</div>` : ""}
      </div>
    `;
    }

    function renderProxyStatusPill(row) {
      if (isDirectProxy(row)) return `<span class="pill neutral" data-status="direct">${escapeHtml(t("ui.proxy.status.direct"))}</span>`;
      if (!row.host || !row.port) return `<span class="pill warn" data-status="unverified">${escapeHtml(t("ui.status.unverified"))}</span>`;
      return renderStatusPill(row.statusKey);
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

    function filterCookieRows(rows) {
      const query = state.cookieSearch.trim().toLowerCase();
      return rows
        .map((cookie, index) => ({ cookie, index }))
        .filter(({ cookie }) => !query || [cookie.name, cookie.domain, cookie.path, cookie.flags].some((value) => String(value || "").toLowerCase().includes(query)));
    }

    function renderStorageView(view, rows) {
      const editor = getCookieEditorView();
      const loading = getViewState("browserStorage").status === "loading";
      const profiles = getViewState("profiles").rows;
      const selectedProfile = profiles.find(row => row.id === editor.profileId);
      const activeStorage = activeCookieStorage();
      const activeSnapshot = editor.snapshot;
      const storageUnavailable = escapeHtml(t(activeStorage ? "ui.actions.browserStorage.runtimeUnavailable" : "ui.cookie.bindingUnavailable"));
      return `
      <section class="panel">
        <div class="cookie-manager-header">
          <div>
            <h3>${escapeHtml(t("ui.workspace.cookieManager"))}</h3>
            <div class="cell-sub">${escapeHtml(t("ui.cookie.managerHelp"))}</div>
          </div>
          <div class="cookie-current-pill" data-cookie-current-pill>${renderCookieCurrentPill()}</div>
        </div>
        <div class="cookie-workflow" data-cookie-workflow aria-busy="${loading}">
          <fieldset class="cookie-workflow-fields" aria-label="${escapeHtml(t("ui.workspace.cookieManager"))}" ${loading ? "disabled" : ""}>
          <div class="cookie-steps" data-cookie-steps>${renderCookieSteps()}</div>
          <section class="cookie-group cookie-context" data-cookie-context>
            <div>
              <h4>${escapeHtml(t("ui.cookie.contextTitle"))}</h4>
              <p>${escapeHtml(t("ui.cookie.contextHelp"))}</p>
            </div>
            <label>${escapeHtml(t("ui.cookie.profile"))}<select id="cookie-profile-select" data-cookie-profile-select ${editor.pending ? "disabled" : ""}>
              ${profiles.map((profile) => `<option value="${escapeHtml(profile.id)}" ${profile.id === selectedProfile?.id ? "selected" : ""}>${escapeHtml(profile.name)}</option>`).join("")}
            </select></label>
            <div id="cookie-profile-summary" class="cookie-summary">${renderCookieSummary()}</div>
          </section>
          <section class="cookie-group cookie-snapshot" data-cookie-snapshot aria-busy="${editor.writePending}">
            <div>
              <h4>${escapeHtml(t("ui.cookie.snapshotTitle"))}</h4>
              <p>${escapeHtml(t("ui.cookie.snapshotHelp"))}</p>
            </div>
            <div class="snapshot-controls">
              <label>${escapeHtml(t("ui.cookie.snapshot"))}<select id="cookie-set-select" data-cookie-set-select>
                ${renderCookieSnapshotOptions()}
              </select></label>
              <label><span class="sr-only">${escapeHtml(t("ui.cookie.snapshotName"))}</span><input id="cookie-set-name" value="${escapeHtml(activeSnapshot.name)}" placeholder="${escapeHtml(t("ui.cookie.snapshotName"))}"></label>
              <button id="rename-cookie-set" class="button primary" type="button" data-cookie-action="rename" ${editor.actions.rename ? "" : "disabled"} title="${escapeHtml(t("ui.cookie.renameStoredOnly"))}">${escapeHtml(t("ui.cookie.saveName"))}</button>
              <button id="new-cookie-set" class="button secondary" type="button" data-cookie-action="new" ${editor.actions.new ? "" : "disabled"}>${escapeHtml(t("ui.cookie.newSnapshot"))}</button>
              <button class="button secondary" type="button" data-cookie-action="deleteSnapshot" ${editor.actions.deleteSnapshot ? "" : "disabled"}>${escapeHtml(t("ui.cookie.deleteSnapshot"))}</button>
            </div>
            <div data-cookie-action-feedback>${renderActionFeedback("browserStorage", activeSnapshot.id)}</div>
          </section>
          <section class="cookie-group cookie-editor" data-cookie-editor>
            <div class="cookie-editor-head">
              <div>
                <h4>${escapeHtml(t("ui.cookie.rows"))}</h4>
                <p>${escapeHtml(t("ui.cookie.rowsHelp"))}</p>
              </div>
              <div class="cookie-context-actions">
                <label><span class="sr-only">${escapeHtml(t("ui.cookie.searchRows"))}</span><input id="cookie-search" data-cookie-search value="${escapeHtml(state.cookieSearch)}" placeholder="${escapeHtml(t("ui.cookie.search"))}"></label>
                <label><span class="sr-only">${escapeHtml(t("ui.cookie.transferFormat"))}</span><select id="cookie-buffer-format" data-cookie-buffer-format ${editor.actions.convert ? "" : "disabled"}>
                  <option value="json" ${editor.format === "json" ? "selected" : ""}>${escapeHtml(t("ui.cookie.formatJson"))}</option>
                  <option value="netscape" ${editor.format === "netscape" ? "selected" : ""}>${escapeHtml(t("ui.cookie.formatNetscape"))}</option>
                  <option value="set-cookie" ${editor.format === "set-cookie" ? "selected" : ""}>${escapeHtml(t("ui.cookie.formatHeader"))}</option>
                </select></label>
                <button id="add-cookie-row" class="button secondary" type="button" data-cookie-action="add" ${editor.actions.add ? "" : "disabled"}>${escapeHtml(t("ui.cookie.add"))}</button>
                <button id="save-cookie-changes" class="button primary" type="button" data-cookie-action="save" ${editor.actions.save ? "" : "disabled"}>${escapeHtml(t("ui.cookie.saveChanges"))}</button>
              </div>
            </div>
            <div class="cookie-scroll">
              <div class="cookie-grid">
                <div class="table-head cookie-cols">
                  <span>${escapeHtml(t("ui.cookie.column.name"))}</span><span>${escapeHtml(t("ui.cookie.column.value"))}</span><span>${escapeHtml(t("ui.cookie.column.domain"))}</span><span>${escapeHtml(t("ui.cookie.column.path"))}</span><span>${escapeHtml(t("ui.cookie.column.expires"))}</span><span>${escapeHtml(t("ui.cookie.column.flags"))}</span><span>${escapeHtml(t("ui.cookie.column.actions"))}</span>
                </div>
                <div id="cookie-row-list" class="table">
                  ${renderCookieRowList()}
                </div>
              </div>
            </div>
            <div class="table-footer">
              <button id="revert-cookie-edits" class="button secondary" type="button" data-cookie-action="revert" ${editor.actions.revert ? "" : "disabled"}>${escapeHtml(t("ui.cookie.revert"))}</button>
            </div>
            <details class="cookie-json" ${editor.bufferDirty ? "open" : ""}>
              <summary class="cell-title">${escapeHtml(t("ui.cookie.rawBuffer"))}</summary>
              <label>${escapeHtml(t("ui.cookie.origin"))}<input id="cookie-origin" value="${escapeHtml(editor.origin)}" placeholder="https://example.test/account/login"></label>
              <p>${escapeHtml(t("ui.cookie.transferHelp"))}</p>
              <button class="button secondary" type="button" data-cookie-action="convert" ${editor.actions.convert ? "" : "disabled"}>${escapeHtml(t("ui.cookie.refreshTransfer"))}</button>
              <textarea id="cookie-buffer" rows="10" spellcheck="false" data-cookie-buffer ${editor.pending || (editor.format !== "json" && editor.previewStale && !editor.bufferDirty) ? "disabled" : ""} placeholder="${escapeHtml(t("ui.cookie.transferStale"))}">${escapeHtml(cookieBufferPreview(editor))}</textarea>
            </details>
          </section>
          <details class="cookie-runtime cookie-group" data-cookie-runtime>
            <summary>
              <span>
                <strong>${escapeHtml(t("ui.cookie.runtimeTitle"))}</strong>
                <small id="storage-runtime-note" data-storage-runtime-note>${storageUnavailable}</small>
              </span>
            </summary>
            <div class="cookie-runtime-actions" data-cookie-runtime-actions>${renderCookieRuntimeActions()}</div>
          </details>
          </fieldset>
        </div>
      </section>
    `;
    }

    function renderCookieRuntimeActions() {
      const editor = getCookieEditorView();
      const storage = activeCookieStorage();
      const pending = editor.pending || editor.writePending;
      return renderStorageRuntimeButton("browserStorage.importCookies", storage, "button secondary", pending)
        + renderStorageRuntimeButton("browserStorage.exportCookies", storage, "button secondary", pending)
        + renderStorageRuntimeButton("browserStorage.clear", storage, "button danger", pending);
    }

    function renderCookieCurrentPill() {
      const editor = getCookieEditorView();
      const profile = getViewState("profiles").rows.find(row => row.id === editor.profileId);
      return `<strong>${escapeHtml(profile?.name || t("ui.app.noSelection"))}</strong><span>${escapeHtml(editor.snapshot.name)} · ${editor.rows.length} ${escapeHtml(t("ui.cookie.rowsSuffix"))}</span>`;
    }

    function renderCookieSteps() {
      const editor = getCookieEditorView();
      const profile = getViewState("profiles").rows.find(row => row.id === editor.profileId);
      return renderCookieStep("1", "ui.cookie.step.profile", profile?.name || t("ui.app.noSelection"))
        + renderCookieStep("2", "ui.cookie.step.snapshot", editor.snapshot.name)
        + renderCookieStep("3", "ui.cookie.step.edit", t(editor.dirty ? "ui.cookie.unsaved" : "ui.cookie.saved"));
    }

    function renderCookieSummary() {
      const editor = getCookieEditorView();
      const profile = getViewState("profiles").rows.find(row => row.id === editor.profileId);
      const storage = activeCookieStorage();
      return `<div class="cookie-context-main"><div class="cell-title">${escapeHtml(profile?.name || t("ui.app.noSelection"))}</div>
        <div class="cell-sub">${escapeHtml(profile?.id || "")} · ${editor.rows.length} ${escapeHtml(t("ui.cookie.rowsSuffix"))} · ${escapeHtml(editor.snapshot.name)} · ${escapeHtml(t(editor.dirty ? "ui.cookie.unsaved" : "ui.cookie.saved"))}</div>
        ${storage?.initialization ? `<div class="cell-sub" data-cookie-initialization="${escapeHtml(storage.initialization.status)}">${escapeHtml(t(storage.initialization.status === "pending" ? "ui.cookie.initializationPending" : "ui.cookie.initializationApplied"))} · ${escapeHtml(storage.initialization.cookieCount)}</div>` : ""}</div>`;
    }

    function renderCookieSnapshotOptions() {
      const editor = getCookieEditorView();
      return editor.snapshots.map(snapshot => `<option value="${escapeHtml(snapshot.id)}" ${snapshot.id === editor.activeSnapshotId ? "selected" : ""}>${escapeHtml(snapshot.name)} · ${snapshot.cookieCount} ${escapeHtml(t("ui.cookie.countSuffix"))}</option>`).join("");
    }

    function renderCookieRowList() {
      const rows = filterCookieRows(getCookieEditorView().rows);
      return rows.length ? rows.map(({ cookie, index }) => renderCookieRow(cookie, index)).join("") : `<p class="empty" data-cookie-empty>${escapeHtml(t("ui.cookie.noMatchingRows"))}</p>`;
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
        <fieldset class="editor-fields" data-cookie-row-fields ${getCookieEditorView().bufferDirty || getCookieEditorView().pending ? "disabled" : ""}>
        <input name="name" aria-label="${escapeHtml(t("ui.cookie.column.name"))} ${index + 1}" value="${escapeHtml(cookie.name || "")}" placeholder="${escapeHtml(t("ui.cookie.column.name"))}">
        <input name="value" aria-label="${escapeHtml(t("ui.cookie.column.value"))} ${index + 1}" value="${escapeHtml(cookie.value || "")}" placeholder="${escapeHtml(t("ui.cookie.column.value"))}">
        <input name="domain" aria-label="${escapeHtml(t("ui.cookie.column.domain"))} ${index + 1}" value="${escapeHtml(cookie.domain || "")}" placeholder="${escapeHtml(t("ui.cookie.column.domain"))}">
        <input name="path" aria-label="${escapeHtml(t("ui.cookie.column.path"))} ${index + 1}" value="${escapeHtml(cookie.path || "/")}" placeholder="/">
        <input name="expires" aria-label="${escapeHtml(t("ui.cookie.column.expires"))} ${index + 1}" value="${escapeHtml(cookie.expires ?? "")}" placeholder="${escapeHtml(t("ui.cookie.session"))}">
        <select name="flags" aria-label="${escapeHtml(t("ui.cookie.column.flags"))} ${index + 1}">
          ${cookie.flags && !["HttpOnly", "Secure", "Secure; SameSite=None"].includes(cookie.flags) ? `<option value="${escapeHtml(cookie.flags)}" selected>${escapeHtml(cookie.flags)}</option>` : ""}
          <option value="" ${!cookie.flags ? "selected" : ""}>${escapeHtml(t("ui.cookie.defaultFlags"))}</option>
          <option value="HttpOnly" ${cookie.flags === "HttpOnly" ? "selected" : ""}>HttpOnly</option>
          <option value="Secure" ${cookie.flags === "Secure" ? "selected" : ""}>Secure</option>
          <option value="Secure; SameSite=None" ${cookie.flags === "Secure; SameSite=None" ? "selected" : ""}>Secure + SameSite=None</option>
        </select>
        <button class="icon-button danger" type="button" data-cookie-remove="${index}" aria-label="${escapeHtml(t("ui.cookie.removeRow").replace("{row}", String(index + 1)))}">${icon("trash")}</button>
        </fieldset>
      </div>
    `;
    }

    function renderStorageRuntimeButton(actionId, activeStorage, className, pending) {
      const action = model.actions.find((entry) => entry.id === actionId);
      if (!action) return "";
      const disabled = action.status !== "active" || !activeStorage?.id || pending;
      return `
      <button class="${className}" type="button" data-action="${action.id}" data-action-status="${escapeHtml(action.status)}" data-storage-id="${escapeHtml(activeStorage?.id || "")}" ${disabled ? "disabled" : ""} title="${escapeHtml(t("ui.actions.browserStorage.runtimeUnavailable"))}" aria-describedby="storage-runtime-note">
        <span class="button-icon">${icon(action.icon)}</span>
        <span>${escapeHtml(t(action.labelKey))}</span>
      </button>
    `;
    }

    function renderSettingsView(view, rows) {
      const selected = rows.find(row => row.id === state.selectedId) ?? rows[0];
      const editor = getSettingsEditorView?.(selected?.id);
      const draft = editor?.draft ?? {};
      const available = getViewState("settings").status === "ready";
      const input = (name, label, optional = false) => `<label class="${["productExecutablePath", "userDataRoot", "downloadRoot"].includes(name) ? "span-2" : ""}"><span>${escapeHtml(t(`ui.settings.${label}`))}</span><input name="${name}" value="${escapeHtml(draft[name] ?? "")}" ${optional ? "" : "required"}></label>`;
      return `
      <div class="settings-grid">
        <section class="panel settings-card">
          <h3>${escapeHtml(t("ui.settings.language"))}</h3>
          <label class="settings-locale"><span>${escapeHtml(t("ui.app.locale"))}</span>
            <select data-locale-select>${model.supportedLocales.map(locale => `<option value="${locale}" ${locale === state.locale ? "selected" : ""}>${locale}</option>`).join("")}</select>
          </label>
        </section>
        <section class="panel settings-card span-2">
          <h3>${escapeHtml(t("ui.settings.runtime"))}</h3>
          <label><span>${escapeHtml(t("ui.settings.record"))}</span><select data-settings-record ${rows.length ? "" : "disabled"}>
            ${rows.map(row => `<option value="${escapeHtml(row.id)}" ${row.id === selected?.id ? "selected" : ""}>${escapeHtml(row.id)}</option>`).join("")}
          </select></label>
          ${selected ? `<p class="sub" data-settings-validation="${escapeHtml(selected.validation?.status ?? "unavailable")}">${escapeHtml(t(`ui.settings.${selected.validation?.status ?? "unavailable"}`))}</p>` : `<p class="sub">${escapeHtml(t("ui.state.empty"))}</p>`}
          ${(selected?.validation?.issues ?? []).length ? `<ul data-settings-issues>${selected.validation.issues.map(issue => `<li>${escapeHtml(issue.field)}: ${escapeHtml(issue.message)}</li>`).join("")}</ul>` : ""}
          <form class="editor-grid" data-settings-form data-settings-id="${escapeHtml(selected?.id ?? "")}">
            <label><span>${escapeHtml(t("ui.settings.record"))}</span><input name="id" value="${escapeHtml(selected?.id ?? "")}" readonly></label>
            <fieldset class="editor-fields" data-settings-fields ${!available || !editor?.canEdit || editor?.pending ? "disabled" : ""}>
              ${editor?.repair ? `<label class="span-2"><span>${escapeHtml(t("ui.settings.repair"))}</span><textarea name="repairJson" rows="16">${escapeHtml(draft.repairJson ?? "")}</textarea></label>` : editor ? `
              <label><span>${escapeHtml(t("ui.settings.mode"))}</span><select name="mode">
                <option value="headful" ${draft.mode === "headful" ? "selected" : ""}>${escapeHtml(t("ui.settings.headful"))}</option>
                <option value="headless" ${draft.mode === "headless" ? "selected" : ""}>${escapeHtml(t("ui.settings.headless"))}</option>
              </select></label>
              ${input("browserUiLocale", "browserLocale", true)}
              <label><span>${escapeHtml(t("ui.settings.certificate"))}</span><select name="certificateErrorPolicy">
                <option value="default" ${draft.certificateErrorPolicy === "default" ? "selected" : ""}>${escapeHtml(t("ui.settings.default"))}</option>
                <option value="ignore" ${draft.certificateErrorPolicy === "ignore" ? "selected" : ""}>${escapeHtml(t("ui.settings.ignore"))}</option>
              </select></label>
              ${input("userDataRoot", "userDataRoot")}${input("downloadRoot", "downloadRoot")}${input("productExecutablePath", "executable", true)}
              <label class="span-2"><span>${escapeHtml(t("ui.settings.arguments"))}</span><textarea name="extraArgs" rows="4">${escapeHtml(draft.extraArgs ?? "")}</textarea><small class="sub">${escapeHtml(t("ui.settings.argumentsHelp"))}</small></label>` : ""}
            </fieldset>
          </form>
        </section>
        <section class="panel settings-actions">
          <div><h3>${escapeHtml(t("ui.views.settings"))}</h3><p class="sub">${escapeHtml(selected?.id ?? "")}</p>
            <p role="status" aria-live="polite" data-settings-feedback data-status="${escapeHtml(editor?.feedback ?? "")}">${editor?.feedback ? escapeHtml(t(`ui.settings.${editor.feedback}`)) : ""}</p>
          </div>
          <div class="table-footer">
            <button class="button" type="button" data-settings-revert ${editor?.dirty && !editor.pending ? "" : "disabled"}>${escapeHtml(t("ui.settings.revert"))}</button>
            <button class="button primary" type="button" data-settings-save ${canSaveSettings(selected?.id) ? "" : "disabled"}><span class="button-icon">${icon("save")}</span><span>${escapeHtml(t("ui.actions.settings.update"))}</span></button>
          </div>
        </section>
      </div>`;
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
      const visibleIds = new Set(filteredRows.map(row => row.id));
      return `
      <section class="panel evidence-workspace" data-evidence-workspace="diagnostics">
        ${renderEvidenceSummary(rows, filteredRows)}
        <div class="table-toolbar">
          <div><h3>${escapeHtml(t(view.titleKey))}</h3><p class="sub">${escapeHtml(t("ui.diagnostics.help"))}</p>${renderEvidenceSearch(view, rows, filteredRows.length)}</div>
          <div class="actions">
            <select data-diagnostics-filter aria-label="${escapeHtml(t("ui.diagnostics.filterLabel"))}">
              <option value="" ${state.diagnosticsFilter === "" ? "selected" : ""}>${escapeHtml(t("ui.diagnostics.filter.all"))}</option>
              ${["ready", "partial", "unverified", "failed"].map(status => `<option value="${status}" ${state.diagnosticsFilter === status ? "selected" : ""}>${escapeHtml(t(`ui.status.${status}`))}</option>`).join("")}
            </select>
            ${renderActionButton("diagnostics.export")}${renderActionButton("diagnostics.compare")}
          </div>
        </div>
        <div class="table evidence-list">
          ${rows.map(row => `<div class="row evidence-row has-selection" data-evidence-row ${visibleIds.has(row.id) ? "" : "hidden"} data-row-id="${escapeHtml(row.id)}" aria-pressed="${String(row.id === state.selectedId)}">
            <label class="select-cell"><input type="checkbox" data-report-select="${escapeHtml(row.id)}" aria-label="${escapeHtml(t("ui.evidence.selectNamed").replace("{name}", row.name || row.id))}" ${activeSelectedIds("diagnostics").includes(row.id) ? "checked" : ""}></label>
            <div class="evidence-row-main"><span class="cell-title">${escapeHtml(row.name)}</span><span class="cell-sub evidence-record-id">${escapeHtml(row.id)}</span><time class="cell-sub">${escapeHtml(row.updatedAt || "")}</time></div>
            ${renderStatusPill(row.statusKey)}${renderEvidenceOpenButton("diagnostics", row)}
          </div>`).join("")}
          ${rows.length ? "" : `<p class="empty">${escapeHtml(t(view.emptyKey))}</p>`}
          <p class="empty" data-evidence-search-empty ${rows.length === 0 || filteredRows.length > 0 ? "hidden" : ""}>${escapeHtml(t("ui.workspace.searchEmpty"))}</p>
        </div>
        ${state.diagnosticsExportedAt ? `<p class="status-line-inline" data-diagnostics-exported>${escapeHtml(t("ui.diagnostics.exported").replace("{time}", state.diagnosticsExportedAt))}</p>` : ""}
        ${renderActionFeedback("diagnostics", "workflow")}
      </section>`;
    }

    function renderEvidenceOpenButton(viewId, row) {
      const available = ["ready", "idle"].includes(getViewState(viewId).status);
      return `<button class="button secondary" type="button" data-evidence-open="${escapeHtml(row.id)}" data-evidence-view="${viewId}" aria-label="${escapeHtml(t("ui.evidence.openNamed").replace("{name}", row.name || row.id))}" ${available ? "" : "disabled"}>${escapeHtml(t("ui.evidence.open"))}</button>`;
    }

    function renderDiagnosticDetail(row) {
      return `<section class="panel">
        <div class="side-item"><div><div class="cell-title">${escapeHtml(row.name)}</div><div class="cell-sub">${escapeHtml(row.id)}</div></div>${renderStatusPill(row.statusKey)}</div>
        <p class="sub">${escapeHtml(row.updatedAt || "")}</p>
        ${renderActionFeedback("diagnostics", row.id)}
        <div class="evidence-stack" data-evidence-stack>
          ${renderEvidenceCard("ui.diagnostics.planned", "ui.diagnostics.plannedHelp", "planned")}
          ${renderEvidenceCard("ui.diagnostics.carrier", "ui.diagnostics.carrierHelp", "carrier")}
          ${renderEvidenceCard("ui.diagnostics.observed", row.detailText || t(row.detailKey), "observed")}
          ${renderEvidenceGroup("ui.diagnostics.planned", "planned", row.diagnosticEvidence ?? [])}
          ${renderEvidenceGroup("ui.diagnostics.carrier", "carrier", row.diagnosticEvidence ?? [])}
          ${renderObservedEvidence(row.diagnosticEvidence ?? [])}${renderOperationalEvidence(row.diagnosticEvidence ?? [])}
        </div>
      </section>`;
    }

    function renderEvidenceDialog() {
      const dialog = state.evidenceDialog;
      if (!dialog || dialog.viewId !== state.activeView || !["diagnostics", "logs", "audit"].includes(dialog.viewId)) return "";
      const projection = getViewState(dialog.viewId);
      const row = projection.rows.find(row => row.id === dialog.rowId);
      const comparing = dialog.mode === "compare" && dialog.viewId === "diagnostics";
      const titleKey = comparing ? "ui.diagnostics.compareTitle" : dialog.viewId === "diagnostics" ? "ui.diagnostics.evidenceDetail" : dialog.viewId === "logs" ? "ui.logs.detail" : "ui.audit.detail";
      const available = ["ready", "idle"].includes(projection.status);
      const content = !available ? `<p class="empty" role="status">${escapeHtml(t("ui.evidence.unavailable"))}</p>`
        : comparing ? renderDiagnosticsComparePanel()
        : !row ? `<p class="empty" role="status">${escapeHtml(t("ui.evidence.missing"))}</p>`
        : dialog.viewId === "diagnostics" ? renderDiagnosticDetail(row)
        : dialog.viewId === "logs" ? renderLaunchLogDetail(row) : renderAuditDetail(row);
      return `<dialog id="evidence-dialog" class="evidence-dialog" aria-labelledby="evidence-dialog-title" aria-modal="true" data-evidence-dialog-view="${dialog.viewId}" data-evidence-dialog-id="${escapeHtml(dialog.rowId || "")}">
        <div class="evidence-dialog-head"><h3 id="evidence-dialog-title">${escapeHtml(t(titleKey))}</h3><button class="button secondary" type="button" data-evidence-close autofocus>${escapeHtml(t("ui.editor.close"))}</button></div>
        <div class="evidence-dialog-body">${!available || !row && !comparing ? `<p class="sub">${escapeHtml(dialog.rowId || "")}</p>` : ""}${content}</div>
      </dialog>`;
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

    function renderEvidenceGroup(titleKey, kind, rows) {
      const count = rows.filter(row => row.kind === kind).length;
      if (!count) return "";
      return `<details class="evidence-group"><summary>${escapeHtml(t(titleKey))} · ${count}</summary><div class="evidence-stack">${renderObservedEvidence(rows, kind)}</div></details>`;
    }

    function renderObservedEvidence(rows, kind = "observed") {
      return rows.filter((row) => row.kind === kind).map((row) => `
      <div class="evidence-card" data-evidence-kind="${escapeHtml(kind)}" ${kind === "observed" ? `data-observed-requirement="${escapeHtml(row.requirementId || "")}"` : ""}>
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

    function renderOperationalEvidence(rows) {
      return rows.filter((row) => row.kind === "operational").map((row) => `
      <div class="evidence-card" data-operational-evidence>
        <span>${escapeHtml(row.label)}</span>
        ${renderStatusPill(statusKey(row.status))}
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

    function renderDiagnosticsComparePanel() {
      if (state.diagnosticsCompareRows.length < 2) return "";
      return `
      <div class="diagnostics-compare" data-diagnostics-compare>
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

    function renderEvidenceSearchStatus(visible, total) {
      return t("ui.workspace.searchResults").replace("{visible}", String(visible)).replace("{total}", String(total));
    }

    function renderEvidenceSearch(view, rows, visible) {
      return `<div>
        <input class="search" type="search" data-search="${escapeHtml(view.id)}" data-evidence-search="${escapeHtml(view.id)}" value="${escapeHtml(state.evidenceSearch?.[view.id] || "")}" aria-label="${escapeHtml(t("ui.workspace.search"))}" aria-describedby="evidence-search-status" placeholder="${escapeHtml(t("ui.workspace.search"))}">
        <p class="sub" id="evidence-search-status" data-evidence-search-status role="status">${escapeHtml(renderEvidenceSearchStatus(visible, rows.length))}</p>
      </div>`;
    }

    function renderLaunchLogsView(view, rows) {
      return renderEvidenceList(view, rows);
    }

    function renderAuditView(view, rows) {
      return renderEvidenceList(view, rows);
    }

    function renderEvidenceList(view, rows) {
      const visibleIds = new Set(filterEvidenceRows(view.id, rows).map(row => row.id));
      return `<section class="panel evidence-workspace" data-evidence-workspace="${view.id}">
        <div class="table-toolbar"><div><h3>${escapeHtml(t(view.titleKey))}</h3><p class="sub">${escapeHtml(t(view.id === "logs" ? "ui.logs.runtimeHelp" : "ui.audit.controlledHelp"))}</p></div>${renderEvidenceSearch(view, rows, visibleIds.size)}</div>
        <div class="table evidence-list">
          ${rows.map(row => `<div class="row evidence-row" data-evidence-row ${visibleIds.has(row.id) ? "" : "hidden"} data-row-id="${escapeHtml(row.id)}" aria-pressed="${String(row.id === state.selectedId)}">
            <div class="evidence-row-main"><span class="cell-title">${escapeHtml(view.id === "audit" ? row.action || row.name || t("ui.audit.action") : row.name || t("ui.logs.launchEvent"))}</span>
              <span class="cell-sub">${escapeHtml(view.id === "audit" ? [row.actor || t("ui.audit.actor"), row.scope || row.profileId || ""].filter(Boolean).join(" · ") : row.detailText || t(row.detailKey))}</span>
              <time class="cell-sub">${escapeHtml(row.updatedAt || "")}</time></div>
            ${renderStatusPill(row.statusKey)}${renderEvidenceOpenButton(view.id, row)}
          </div>`).join("")}
          ${rows.length ? "" : `<p class="empty">${escapeHtml(t(view.emptyKey))}</p>`}
          <p class="empty" data-evidence-search-empty ${rows.length === 0 || visibleIds.size > 0 ? "hidden" : ""}>${escapeHtml(t("ui.workspace.searchEmpty"))}</p>
        </div>
      </section>`;
    }

    function renderLaunchLogDetail(row) {
      if (!row) return `<section class="panel"><h3>${escapeHtml(t("ui.logs.detail"))}</h3><p class="empty">${escapeHtml(t("ui.app.noSelection"))}</p></section>`;
      return `
      <section class="panel">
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
          <div><dt>${escapeHtml(t("ui.table.updated"))}</dt><dd>${escapeHtml(row.updatedAt || "")}</dd></div>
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
          <div><dt>${escapeHtml(t("ui.table.updated"))}</dt><dd>${escapeHtml(row.updatedAt || "")}</dd></div>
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
          <h3>${escapeHtml(t(`ui.editor.${kind}.${!state.drawer.rowId && ["proxy", "fingerprint"].includes(kind) ? "createTitle" : "title"}`))}</h3>
          <p>${escapeHtml(t(readonly ? `ui.editor.${kind}.readonly` : "ui.editor.label"))}</p>
        </div>
        ${renderDrawerCloseButton()}
      </div>
      <form id="drawer-form" class="drawer-body form-grid" data-editor-form data-editor-kind="${escapeHtml(kind)}" aria-busy="${isEditorBusy()}">
        <fieldset class="editor-fields" ${isEditorBusy() ? "disabled" : ""}>
        ${renderEditorFields(kind)}
        </fieldset>
      </form>
      <div class="drawer-foot">
        <button class="button secondary" type="button" data-editor-close>${escapeHtml(t("ui.editor.cancel"))}</button>
        <button class="button primary" type="submit" form="drawer-form" data-editor-save ${!canSaveEditor() ? "disabled" : ""}>${escapeHtml(t(isEditorSaving() ? "ui.editor.saving" : "ui.editor.save"))}</button>
      </div>
    `;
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
          ${fields.configurationActions?.bindResources === false ? `<p role="status">${escapeHtml(t("ui.editor.stopBeforeBindings"))}</p>` : ""}
        </div>
        ${renderDrawerCloseButton()}
      </div>
      <div class="drawer-body">
        ${state.drawer.resourceStatus === "error" ? `<p role="alert">${escapeHtml(t("ui.editor.resourcesUnavailable"))} <button class="button secondary" type="button" data-editor-retry-options>${escapeHtml(t("ui.editor.retry"))}</button></p>` : ""}
        <div class="wizard">
          <div class="steps" id="wizard-steps">
            ${steps.map(([id, title, subtitle]) => `
              <button class="step ${state.wizardStep === id ? "active" : ""}" type="button" data-step="${id}" ${isEditorSaving() ? "disabled" : ""}>
                <strong>${escapeHtml(title)}</strong><span class="cell-sub">${escapeHtml(subtitle)}</span>
              </button>
            `).join("")}
          </div>
          <form id="drawer-form" data-editor-form data-editor-kind="profile" novalidate aria-busy="${isEditorBusy()}">
            <fieldset class="editor-fields" ${isEditorBusy() ? "disabled" : ""}>
            <input name="profileId" type="hidden" value="${escapeHtml(state.drawer.rowId || fields.id || "")}">
            ${renderWizardPane("account", renderAccountPane(fields))}
            ${renderWizardPane("proxy", renderProxyPane(fields))}
            ${renderWizardPane("fingerprint", renderFingerprintPane(fields))}
            ${renderWizardPane("cookies", renderCookiesPane())}
            ${renderWizardPane("review", renderReviewPane(fields))}
            </fieldset>
          </form>
        </div>
      </div>
      <div class="drawer-foot">
        <button id="wizard-prev" class="button secondary" type="button" data-wizard-move="-1" ${isEditorSaving() || state.wizardStep === "account" ? "disabled" : ""}>${escapeHtml(t("ui.profileWizard.previous"))}</button>
        <div class="actions">
          <button id="wizard-next" class="button secondary" type="button" data-wizard-move="1" ${isEditorSaving() || state.wizardStep === "review" ? "disabled" : ""}>${escapeHtml(t("ui.profileWizard.next"))}</button>
          <button id="reset-profile-form" class="button secondary" type="button" data-profile-randomize ${isEditorBusy() ? "disabled" : ""}>${escapeHtml(t("ui.profileWizard.randomize"))}</button>
          <button id="save-profile" class="button primary" type="submit" form="drawer-form" data-editor-save ${!canSaveEditor() ? "disabled" : ""}>${escapeHtml(t(isEditorSaving() ? "ui.editor.saving" : state.drawer.rowId ? "ui.profileWizard.saveProfile" : "ui.profileWizard.createProfile"))}</button>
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

    function renderAccountField(fields, name, labelKey, options = {}) {
      const error = state.validationErrors[name];
      const errorId = `profile-${name}-error`;
      const disabled = options.inactiveOnly && fields.configurationActions?.bindResources === false;
      const attributes = `name="${name}" aria-invalid="${error ? "true" : "false"}" aria-describedby="${error ? errorId : ""}" ${disabled ? "disabled" : ""} class="${error ? "attention" : ""}"`;
      const control = options.multiline
        ? `<textarea ${attributes} rows="4">${escapeHtml(fields[name] || "")}</textarea>`
        : `<input ${attributes} type="${options.type || "text"}" value="${escapeHtml(fields[name] || "")}" placeholder="${escapeHtml(options.placeholder || "")}">`;
      return `<label class="${options.wide ? "span-2" : ""} ${error ? "field-invalid" : ""}">${escapeHtml(t(labelKey))}${control}${error ? `<span id="${errorId}" class="field-error">${escapeHtml(t(error))}</span>` : ""}${disabled ? `<span>${escapeHtml(t("ui.editor.stopBeforeBindings"))}</span>` : ""}</label>`;
    }

    function renderAccountPane(fields) {
      const nameError = state.validationErrors.name;
      return `
      <h3>${escapeHtml(t("ui.profileWizard.account"))}</h3>
      <div class="form-grid">
        <label class="${nameError ? "field-invalid" : ""}">${escapeHtml(t("ui.profileWizard.profileName"))}<input class="${nameError ? "attention" : ""}" name="name" required aria-invalid="${nameError ? "true" : "false"}" aria-describedby="${nameError ? "profile-name-error" : ""}" value="${escapeHtml(fields.name || "")}" placeholder="${escapeHtml(t("ui.profileWizard.profileNamePlaceholder"))}">${nameError ? `<span id="profile-name-error" class="field-error">${escapeHtml(t(nameError))}</span>` : ""}</label>
        ${renderAccountField(fields, "groupLabel", "ui.profileWizard.group", { placeholder:t("ui.profileWizard.groupPlaceholder") })}
        ${renderAccountField(fields, "platformLabel", "ui.profileWizard.platform", { placeholder:t("ui.profileWizard.platformPlaceholder") })}
        ${renderAccountField(fields, "loginUsername", "ui.profileWizard.login", { placeholder:"seller@example.com" })}
        ${renderAccountField(fields, "startupUrl", "ui.profileWizard.startupUrl", { type:"url", placeholder:"https://example.com", wide:true, inactiveOnly:true })}
        ${renderAccountField(fields, "notes", "ui.profileWizard.notes", { multiline:true, wide:true })}
      </div>
    `;
    }

    function renderProxyPane(fields) {
      const loaded = getViewState("proxies").rows;
      const proxies = fields.proxyId && !loaded.some(proxy => proxy.id === fields.proxyId)
        ? [{ id: fields.proxyId, name: fields.proxyName || fields.proxyId, type: fields.proxyType || "unavailable" }, ...loaded] : loaded;
      return `
      <fieldset class="editor-fields" ${fields.configurationActions?.bindResources === false ? "disabled" : ""}>
      <h3>${escapeHtml(t("ui.profileWizard.proxy"))}</h3>
      <label>${escapeHtml(t("ui.profileWizard.proxy"))}<select name="proxyId">
        <option value="">${escapeHtml(t("ui.profileWizard.noProxy"))}</option>
        ${proxies.map((proxy) => `<option value="${escapeHtml(proxy.id)}" ${proxy.id === fields.proxyId ? "selected" : ""}>${escapeHtml(proxy.name)} · ${escapeHtml(proxy.type === "direct" ? t("ui.profileWizard.noProxy") : proxy.type === "unavailable" ? t("ui.editor.resourceUnavailable") : proxy.host || proxy.id)}</option>`).join("")}
      </select></label>
      <button id="profile-quick-proxy" class="button secondary" type="button" data-toggle-quick-proxy aria-controls="quick-proxy-box" aria-expanded="${Boolean(state.drawer.quickProxyExpanded)}">${escapeHtml(t(state.drawer.quickProxyExpanded ? "ui.profileWizard.hideQuickProxy" : "ui.profileWizard.quickAddProxy"))}</button>
      <p class="cell-sub">${escapeHtml(t("ui.profileWizard.quickProxyHelp"))}</p>
      <div class="quick-add ${state.drawer.quickProxyExpanded ? "open" : ""}" id="quick-proxy-box">
        <div class="form-grid">
          <label>${escapeHtml(t("ui.editor.field.name"))}<input name="quickProxyName" value="${escapeHtml(fields.quickProxyName || "")}" placeholder="${escapeHtml(t("ui.profileWizard.quickProxyNamePlaceholder"))}"></label>
          <label>${escapeHtml(t("ui.profileWizard.url"))}<input name="quickProxyUrl" aria-invalid="${state.validationErrors.quickProxyUrl ? "true" : "false"}" value="${escapeHtml(fields.quickProxyUrl || "")}" placeholder="socks5://10.20.11.30:10808">${state.validationErrors.quickProxyUrl ? `<span class="field-error">${escapeHtml(t(state.validationErrors.quickProxyUrl))}</span>` : ""}</label>
          <label>${escapeHtml(t("ui.profileWizard.country"))}<input name="quickProxyCountry" value="${escapeHtml(fields.quickProxyCountry || "")}" placeholder="US"></label>
          <label>${escapeHtml(t("ui.profileWizard.city"))}<input name="quickProxyCity" value="${escapeHtml(fields.quickProxyCity || "")}" placeholder="${escapeHtml(t("ui.profileWizard.cityPlaceholder"))}"></label>
        </div>
      </div>
      </fieldset>
    `;
    }

    function renderFingerprintPane(fields) {
      const loaded = getViewState("fingerprints").rows;
      const templates = fields.fingerprintId && !loaded.some(template => template.id === fields.fingerprintId)
        ? [{ id: fields.fingerprintId, name: fields.fingerprintId }, ...loaded] : loaded;
      const selected = loaded.find(template => template.id === fields.fingerprintId) ?? (!fields.fingerprintId ? loaded[0] : undefined);
      return `
        <h3>${escapeHtml(t("ui.profileWizard.fingerprint"))}</h3>
        <p class="cell-sub" data-fingerprint-guidance>${escapeHtml(t("ui.fingerprint.bindingHelp"))}</p>
        <label>${escapeHtml(t("ui.profileWizard.template"))}<select name="fingerprintId" ${fields.configurationActions?.bindResources === false ? "disabled" : ""}>
          ${templates.map(template => `<option value="${escapeHtml(template.id)}" ${template.id === fields.fingerprintId ? "selected" : ""}>${escapeHtml(template.name)}</option>`).join("")}
        </select></label>
        <details><summary>${escapeHtml(t("ui.fingerprint.savedConfiguration"))}</summary>
          <pre class="report-json" data-fingerprint-bound-schema>${escapeHtml(selected?.schema ? JSON.stringify(selected.schema, null, 2) : t("ui.fingerprint.projectionUnavailable"))}</pre>
        </details>
      `;
    }

    function renderCookiesPane() {
      return `
      <h3>${escapeHtml(t("ui.profileWizard.cookies"))}</h3>
      <div class="choice-grid" id="cookie-mode">
        <fieldset class="editor-fields" ${state.drawer.fields.configurationActions?.initializeCookies === false ? "disabled" : ""}>
        ${state.drawer.rowId ? `<button class="choice ${state.selectedCookieMode === "unchanged" ? "active" : ""}" type="button" data-cookie="unchanged"><strong>${escapeHtml(t("ui.profileWizard.keepInitialCookies"))}</strong><span class="cell-sub">${escapeHtml(t("ui.profileWizard.keepInitialCookiesHelp"))}</span></button>` : ""}
        <button class="choice ${state.selectedCookieMode === "clean" ? "active" : ""}" type="button" data-cookie="clean"><strong>${escapeHtml(t("ui.profileWizard.startClean"))}</strong><span class="cell-sub">${escapeHtml(t("ui.profileWizard.startCleanHelp"))}</span></button>
        <button class="choice ${state.selectedCookieMode === "json" ? "active" : ""}" type="button" data-cookie="json"><strong>${escapeHtml(t("ui.profileWizard.importJson"))}</strong><span class="cell-sub">${escapeHtml(t("ui.profileWizard.importJsonHelp"))}</span></button>
        </fieldset>
      </div>
      <textarea name="initialCookies" rows="8" ${state.selectedCookieMode !== "json" || state.drawer.fields.configurationActions?.initializeCookies === false ? "disabled" : ""} aria-invalid="${state.validationErrors.initialCookies ? "true" : "false"}" placeholder='[{"name":"session","value":"...","url":"https://example.com"}]'>${escapeHtml(state.drawer.fields.initialCookies || "")}</textarea>
      ${state.validationErrors.initialCookies ? `<span class="field-error">${escapeHtml(t(state.validationErrors.initialCookies))}</span>` : ""}
    `;
    }

    function renderReviewPane(fields) {
      const resourceName = (viewId, id) => {
        const row = getViewState(viewId)?.rows?.find(row => row.id === id);
        return row?.name && row.name !== id ? `${row.name} · ${id}` : id;
      };
      const newProxy = String(fields.quickProxyName || "").trim() || String(fields.quickProxyUrl || "").trim();
      const proxy = newProxy
        ? `${String(fields.quickProxyName || "").trim() ? `${String(fields.quickProxyName).trim()} · ` : ""}${t("ui.profileWizard.quickProxyPending")}`
        : fields.proxyId ? resourceName("proxies", fields.proxyId) : t("ui.profileWizard.noProxy");
      return `
      <h3>${escapeHtml(t("ui.profileWizard.review"))}</h3>
      <div id="profile-review" class="table">
        ${reviewRow(t("ui.profileWizard.account"), `${fields.name || t("ui.profileWizard.unnamed")} / ${fields.platformLabel || t("ui.profileWizard.noPlatform")} / ${fields.loginUsername || t("ui.profileWizard.noLogin")}`)}
        ${reviewRow(t("ui.profileWizard.proxy"), proxy)}
        ${reviewRow(t("ui.profileWizard.fingerprint"), fields.fingerprintId ? resourceName("fingerprints", fields.fingerprintId) : t("ui.profileWizard.templateSelected"))}
        ${fields.startupUrl ? reviewRow(t("ui.profileWizard.startupUrl"), fields.startupUrl) : ""}
        ${reviewRow(t("ui.profileWizard.cookies"), state.selectedCookieMode === "unchanged" ? t("ui.profileWizard.keepInitialCookies") : state.selectedCookieMode === "json" ? t("ui.profileWizard.importJsonDuringSave") : t("ui.profileWizard.startClean"))}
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
          renderAssetNameField(fields),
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

    function renderAssetNameField(fields) {
      const error = state.validationErrors.name;
      return `<label>
        <span>${escapeHtml(t("ui.editor.field.name"))}</span>
        <input name="name" value="${escapeHtml(fields.name || "")}" aria-required="true" aria-invalid="${error ? "true" : "false"}" ${error ? 'aria-describedby="editor-name-error"' : ""} ${isEditorSaving() ? "disabled" : ""} placeholder="${escapeHtml(t("ui.editor.field.name"))}">
        ${error ? `<span id="editor-name-error" class="field-error" role="alert">${escapeHtml(t(error))}</span>` : ""}
      </label>`;
    }

    function renderTemplateEditor(fields) {
      return `
      <div class="template-editor span-2">
        <input type="hidden" name="fingerprintId" value="${escapeHtml(fields.id || "")}">
        ${renderAssetNameField(fields)}
        ${renderTemplateField("mobileMode", fields)}
        <div class="form-grid span-2 android-fields" data-android-fields ${fields.mobileMode === "android" ? "" : "hidden"}>
          ${["mobileModel", "mobileOrientation", "mobileMaxTouchPoints"].map(fieldId => renderTemplateField(fieldId, fields)).join("")}
        </div>
        <p class="cell-sub">${escapeHtml(t("ui.fingerprint.pendingCapabilities"))}</p>
        ${Array.isArray(fields.schemaMetadataFields) && fields.schemaMetadataFields.length ? `<p class="cell-sub" data-fingerprint-metadata-notice>${escapeHtml(t("ui.fingerprint.opaqueMetadata"))} <code>${escapeHtml(JSON.stringify(fields.schemaMetadataFields))}</code></p>` : ""}
        ${templateSections.map((section, index) => `
          <details class="template-editor-card" ${index === 0 ? "open" : ""} data-fingerprint-section="${section.title.split(".").at(-1)}" data-template-section="${escapeHtml(t(section.title))}">
            <summary><span>${escapeHtml(t(section.title))}</span><small>${escapeHtml(t("ui.fingerprint.templateSurfaceFields"))} · ${escapeHtml(t(index === 0 ? "ui.fingerprint.commonFieldsHelp" : "ui.fingerprint.advancedFieldsSummary"))}</small></summary>
            <div class="form-grid">
              ${section.title === "ui.fingerprint.section.graphics" ? `<p class="cell-sub span-2" data-fingerprint-gpu-help>${escapeHtml(t("ui.fingerprint.gpuConstraintsHelp"))}</p>` : ""}
              ${section.fields.map((fieldId) => renderTemplateField(fieldId, fields)).join("")}
            </div>
          </details>
        `).join("")}
      </div>
    `;
    }

    function renderTemplateField(fieldId, fields) {
      const binding = window.MaskPilotFingerprintEditor.fields.find(field => field.name === fieldId);
      const label = t(`ui.fingerprint.field.${fieldId}`), value = String(fields[fieldId] ?? "");
      const invalid = Boolean(state.validationErrors[fieldId]);
      const androidField = ["mobileModel", "mobileOrientation", "mobileMaxTouchPoints"].includes(fieldId);
      const placeholder = t(androidField ? "ui.fingerprint.androidRequired" : state.drawer.originalFingerprintSchema ? "ui.fingerprint.notSet" : "ui.fingerprint.ownerDefault");
      const inactiveAndroid = androidField && fields.mobileMode !== "android";
      const attributes = `name="${escapeHtml(fieldId)}" aria-invalid="${invalid}" ${androidField ? 'aria-required="true"' : ""} ${isEditorSaving() || inactiveAndroid ? "disabled" : ""}`;
      const choices = fingerprintChoices[fieldId];
      let control;
      if (choices) {
        const values = choices.includes(value) ? choices : [value, ...choices];
        const options = value === "" && !values.includes("") ? ["", ...values] : values;
          const optionLabel = option => {
            if (fieldId === "mobileMode" && option === "" && !state.drawer.originalFingerprintSchema) return t("ui.fingerprint.nativeDefault");
            if (option === window.MaskPilotFingerprintEditor.unsetValue) return t("ui.fingerprint.notSet");
            if (["mobileMode", "mobileOrientation"].includes(fieldId) && choices.includes(option) && option) return t(`ui.fingerprint.mobileOption.${option}`);
            if (option === "" && ["clientHintsArchitecture", "clientHintsBitness"].includes(fieldId)) return t("ui.fingerprint.emptyValue");
            return option || placeholder;
          };
          control = `<select ${attributes}>${options.map(option => `<option value="${escapeHtml(option)}" ${option === value ? "selected" : ""} ${option && !choices.includes(option) ? "disabled" : ""}>${escapeHtml(optionLabel(option))}</option>`).join("")}</select>`;
      } else if (binding.type === "json") {
        control = `<textarea ${attributes} rows="3" placeholder="${escapeHtml(placeholder)}">${escapeHtml(value)}</textarea>`;
      } else {
        control = `<input ${attributes} type="${binding.type === "number" ? "number" : "text"}" ${binding.type === "number" ? 'step="any"' : ""} value="${escapeHtml(value)}" placeholder="${escapeHtml(placeholder)}">`;
      }
      const savedValue = binding.path.split(".").reduce((value, key) => value?.[key], state.drawer.originalFingerprintSchema);
      const emptyChoice = binding.emptyChoice && savedValue === undefined
        ? `<label><span>${escapeHtml(label)}: ${escapeHtml(t("ui.fingerprint.unsetBlank"))}</span><select name="${escapeHtml(fieldId)}Empty" ${isEditorSaving() ? "disabled" : ""}><option value="false" ${fields[`${fieldId}Empty`] !== "true" ? "selected" : ""}>${escapeHtml(t("ui.fingerprint.leaveUnset"))}</option><option value="true" ${fields[`${fieldId}Empty`] === "true" ? "selected" : ""}>${escapeHtml(t("ui.fingerprint.saveEmpty"))}</option></select></label>` : "";
      const aliasHelp = ["deviceLabels", "voiceNames"].includes(fieldId) ? `<small>${escapeHtml(t("ui.fingerprint.mediaAliasesHelp"))}</small>` : "";
      const mobileHelp = fieldId === "mobileMode" ? `<small>${escapeHtml(t("ui.fingerprint.mobileHelp"))}</small>` : "";
      const localeHelp = fieldId === "assetLanguage" ? `<small>${escapeHtml(t("ui.fingerprint.localeCoherenceHelp"))}</small>` : "";
      return `<label class="${binding.type === "json" ? "span-2" : ""}"><span>${escapeHtml(label)}</span>${control}${aliasHelp}${mobileHelp}${localeHelp}${invalid ? `<span class="field-error" id="editor-${escapeHtml(fieldId)}-error">${escapeHtml(t("ui.validation.fieldInvalid"))}</span>` : ""}</label>${emptyChoice}`;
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
        || isProfileActionBlocked(action, row)
        || (action.id === "profile.start" && !isStartableProfile(row))
        || (action.id === "profile.stop" && !isStoppableProfile(row))
        || (action.id === "profile.edit" && row.configurationActions?.edit === false)
        || (action.id === "profile.delete" && row.configurationActions?.delete !== true)
        || (["proxy.delete", "fingerprint.delete"].includes(action.id) && (getViewState(action.id === "proxy.delete" ? "proxies" : "fingerprints").status !== "ready" || context.isDestructivePending?.(action.id, row.id)))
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
        || isProfileActionBlocked(action, row)
        || (action.id === "profile.start" && !isStartableProfile(row))
        || (action.id === "profile.stop" && !isStoppableProfile(row))
        || (action.id === "profile.edit" && row.configurationActions?.edit === false)
        || (action.id === "profile.delete" && row.configurationActions?.delete !== true);
      return `
      <button class="button ${action.id === "profile.delete" ? "secondary destructive" : escapeHtml(tone)} profile-action" type="button" data-inline-action="${action.id}" data-inline-row="${escapeHtml(row.id)}" data-action-status="${escapeHtml(action.status)}" ${disabled ? "disabled" : ""}>
        <span class="button-icon">${icon(action.icon)}</span>
        <span>${escapeHtml(t(action.labelKey))}</span>
      </button>
    `;
    }

    function isProfileActionBlocked(action, row) {
      if (!action.id.startsWith("profile.")) return false;
      if (getViewState("profiles").status !== "ready") return true;
      if (action.id === "profile.export" && row?.configurationActions?.bindResources !== true) return true;
      return action.id === "profile.edit" ? isProfileActionPending(row.id) : isProfileActionPending();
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

    function renderStatusPill(statusKey) {
      const status = statusKey?.split(".").pop() || "unverified";
      const className = status === "running" || status === "ready" ? "pill ok" : status === "failed" ? "pill danger" : status === "partial" || status === "unverified" ? "pill warn" : "pill neutral";
      return `<span class="${className}" data-status="${escapeHtml(status)}">${escapeHtml(t(statusKey || "ui.status.unverified"))}</span>`;
    }

    function isActionDisabled(action) {
      if (action.status !== "active") return true;
      if (action.id === "settings.update") {
        const rows = getViewState("settings").rows;
        return !canSaveSettings((rows.find(row => row.id === state.selectedId) ?? rows[0])?.id);
      }
      if (/^profile\.(?:start|stop|diagnose|batchStart|batchStop|batchDiagnose)$/u.test(action.id)
          && (isProfileActionPending() || getViewState("profiles").status !== "ready")) return true;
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

    function profileSummary(rows) {
      return {
        total: rows.length,
        running: rows.filter((row) => row.statusKey === "ui.status.running").length,
        stopped: rows.filter((row) => row.statusKey === "ui.status.stopped").length,
        unverified: rows.filter((row) => row.diagnosticsKey === "ui.status.unverified" || row.statusKey === "ui.status.unverified").length,
        attention: rows.filter(row => row.diagnosticsKey !== "ui.status.ready" || ["ui.status.failed", "ui.status.crashed", "ui.status.starting", "ui.status.stopping", "ui.status.unverified"].includes(row.statusKey)).length
      };
    }

    function escapeHtml(value) {
      return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#039;");
    }

    return { renderEvidenceDialog, fingerprintSearchText, renderFingerprintSearchStatus, renderEvidenceSearchStatus, renderProfileSearchStatus, renderSidebar, renderTopbar, renderStatusStrip, renderMainViews, renderProfileDrawer, renderAssetDrawer,
      renderCookieActionFeedback: () => renderActionFeedback("browserStorage", getCookieEditorView().activeSnapshotId), renderCookieRuntimeActions,
      renderCookieCurrentPill, renderCookieSteps, renderCookieSummary, renderCookieSnapshotOptions, renderCookieRowList };
  }

  window.MaskPilotDesktopViews = { createViews };
})();
