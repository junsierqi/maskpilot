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

  const state = {
    locale: model.defaultLocale,
    activeView: "profiles",
    selectedId: "",
    selectedIds: [],
    pollTimer: undefined,
    pollViewId: "",
    viewStates: Object.fromEntries(model.views.map((view) => [
      view.id,
      { status: "idle", rows: model.sampleRows[view.id] ?? [], errorKey: "" }
    ])),
    actionState: { status: "idle", messageKey: "" },
    drawer: { status: "closed", kind: "", rowId: "", sourceProfileId: "", fields: {} }
  };

  function t(key) {
    return locales[state.locale]?.[key] ?? locales[model.defaultLocale]?.[key] ?? key;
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
    state.selectedIds = activeView.id === "profiles"
      ? state.selectedIds.filter((id) => rows.some((row) => row.id === id))
      : state.selectedId ? [state.selectedId] : [];

    document.documentElement.lang = state.locale;
    document.title = t("ui.app.title");

    root.innerHTML = `
      <div class="app">
        ${renderSidebar()}
        <main class="workspace">
          ${renderTopbar()}
          ${renderMainViews()}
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
    const message = state.actionState.messageKey ? t(state.actionState.messageKey) : t("ui.state.actionReady");

    return `
      <header class="topbar">
        <div class="connection">
          <label>
            <span>${escapeHtml(t("ui.app.api"))}</span>
            <input id="api-url" value="${escapeHtml(connection?.url || model.api.namespace)}" readonly>
          </label>
          <label>
            <span>${escapeHtml(t("ui.app.request"))}</span>
            <input id="api-token" value="${escapeHtml(connection?.token ? "connected" : "local")}" readonly>
          </label>
          <button class="button secondary" type="button" data-action="ui.refresh">
            <span class="button-icon">${icon("refresh")}</span>
            <span>${escapeHtml(t("ui.workspace.refresh"))}</span>
          </button>
        </div>
        <div class="top-actions">
          <label>
            <span>${escapeHtml(t("ui.app.locale"))}</span>
            <select data-locale-select>
              ${model.supportedLocales.map((locale) => `<option value="${locale}" ${locale === state.locale ? "selected" : ""}>${locale}</option>`).join("")}
            </select>
          </label>
        </div>
        <div class="status-line" data-kind="${state.actionState.status === "failed" ? "error" : "success"}">${escapeHtml(message)}</div>
      </header>
    `;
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
    return `
      <div class="view-header">
        <div>
          <h2>${escapeHtml(t(view.titleKey))}</h2>
          <p>${escapeHtml(t(view.emptyKey))}</p>
        </div>
        <div class="actions">
          ${view.actions.map((actionId) => renderActionButton(actionId)).join("")}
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
    if (view.id === "browserStorage") return renderStorageView(view, viewState.rows);
    if (view.id === "settings") return renderSettingsView(view, viewState.rows);
    if (view.id === "diagnostics") return renderDiagnosticsView(view, viewState.rows);
    return renderResourceView(view, viewState.rows);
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
      <div class="profile-workspace">
        <section class="panel">
          <div class="table-toolbar">
            <div>
              <h3>${escapeHtml(t("ui.workspace.accountEnvironments"))}</h3>
              <p class="sub">${escapeHtml(t("ui.workspace.accountHelp"))}</p>
            </div>
            <input class="search" type="search" data-search="profiles" aria-label="${escapeHtml(t("ui.workspace.search"))}" placeholder="${escapeHtml(t("ui.workspace.search"))}">
          </div>
          <div class="table">
            <div class="table-head profile-cols">
              <span>${escapeHtml(t("ui.profile.column.name"))}</span>
              <span>${escapeHtml(t("ui.profile.column.proxy"))}</span>
              <span>${escapeHtml(t("ui.profile.column.fingerprint"))}</span>
              <span>${escapeHtml(t("ui.profile.column.status"))}</span>
              <span>${escapeHtml(t("ui.profile.column.actions"))}</span>
            </div>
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

  function renderProfileRow(row) {
    const selected = row.id === state.selectedId;
    const checked = state.selectedIds.includes(row.id);
    return `
      <div class="row profile-cols" data-row-id="${escapeHtml(row.id)}" data-selected="${String(selected)}" aria-pressed="${String(selected)}">
        <div>
          <div class="select-title">
            <label class="select-cell">
              <input type="checkbox" data-profile-select="${escapeHtml(row.id)}" ${checked ? "checked" : ""}>
            </label>
            <button class="link-button profileName" type="button" data-row-id="${escapeHtml(row.id)}">${escapeHtml(row.name)}</button>
          </div>
          <div class="cell-sub">${escapeHtml(row.id)}</div>
          <div class="resource-chips">
            ${renderCompactResource(row, "browserStorage", "browserStorage", row.browserStorageId, row.browserStorageName, "ui.actions.resource.storage")}
            ${renderCompactResource(row, "runtimeSettings", "settings", row.runtimeSettingsId, row.runtimeName, "ui.actions.resource.runtime")}
          </div>
        </div>
        ${renderBoundResource(row, "proxy", "proxies", row.proxyId, row.proxyName, "ui.actions.resource.proxy")}
        ${renderBoundResource(row, "fingerprint", "fingerprints", row.fingerprintId, row.fingerprintName, "ui.actions.resource.fingerprint")}
        <div>
          ${renderStatusPill(row.statusKey)}
          <div class="cell-sub">${escapeHtml(t(row.diagnosticsKey || "ui.status.unverified"))} · ${escapeHtml(row.updatedAt)}</div>
        </div>
        <div class="actions">
          ${renderInlineAction(runtimeActionFor(row), row, "runtime")}
          ${renderInlineAction("profile.diagnose", row, "secondary")}
          ${renderInlineAction("profile.edit", row, "secondary")}
        </div>
      </div>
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
        </section>
        <aside class="side-stack">
          ${renderSelectionPanel(view.id, rows.find((row) => row.id === state.selectedId))}
          ${renderPollPanel()}
        </aside>
      </div>
    `;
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

  function renderStorageView(view, rows) {
    return `
      <div class="workspace-grid">
        <section class="panel">
          <div class="panel-header">
            <h3>${escapeHtml(t("ui.workspace.cookieManager"))}</h3>
            <div class="actions">${view.actions.map((actionId) => renderActionButton(actionId)).join("")}</div>
          </div>
          <div class="cookie-summary">
            <div><strong>${rows.length}</strong><span>${escapeHtml(t("ui.views.browserStorage"))}</span></div>
            <div><strong>${rows.filter((row) => row.statusKey === "ui.status.ready").length}</strong><span>${escapeHtml(t("ui.status.ready"))}</span></div>
          </div>
          <div class="cookie-scroll">
            <div class="cookie-grid">
              <div class="table-head cookie-cols">
                <span>${escapeHtml(t("ui.table.name"))}</span><span>${escapeHtml(t("ui.panel.detail"))}</span><span>${escapeHtml(t("ui.table.status"))}</span><span>${escapeHtml(t("ui.table.updated"))}</span><span>${escapeHtml(t("ui.profile.column.actions"))}</span><span></span><span></span>
              </div>
              ${rows.map((row) => `
                <div class="cookie-row cookie-cols" data-row-id="${escapeHtml(row.id)}" aria-pressed="${String(row.id === state.selectedId)}">
                  <button class="link-button cell-title" type="button" data-row-id="${escapeHtml(row.id)}">${escapeHtml(row.name)}</button>
                  <span class="cell-sub">${escapeHtml(row.detailText || t(row.detailKey))}</span>
                  ${renderStatusPill(row.statusKey)}
                  <span>${escapeHtml(row.updatedAt)}</span>
                  <span class="actions"><button class="icon-button" type="button" data-inline-action="browserStorage.view" data-inline-row="${escapeHtml(row.id)}" aria-label="${escapeHtml(t("ui.actions.resource.storage"))}">${icon("storage")}</button></span>
                  <span></span><span></span>
                </div>
              `).join("")}
            </div>
          </div>
        </section>
        <aside class="side-stack">
          ${renderSelectionPanel("browserStorage", rows.find((row) => row.id === state.selectedId))}
          ${renderPollPanel()}
        </aside>
      </div>
    `;
  }

  function renderSettingsView(view, rows) {
    return `
      <div class="settings-grid">
        ${rows.map((row) => `
          <section class="panel" data-row-id="${escapeHtml(row.id)}" aria-pressed="${String(row.id === state.selectedId)}">
            <h3>${escapeHtml(row.name)}</h3>
            ${renderStatusPill(row.statusKey)}
            <p class="sub">${escapeHtml(row.detailText || t(row.detailKey))}</p>
            <div class="table-footer">${renderInlineAction("settings.update", row, "secondary")}</div>
          </section>
        `).join("")}
      </div>
    `;
  }

  function renderDiagnosticsView(view, rows) {
    return `
      <div class="logs-grid">
        <section class="panel">
          <h3>${escapeHtml(t(view.titleKey))}</h3>
          <div class="table">
            ${rows.map((row) => `
              <div class="row log" data-row-id="${escapeHtml(row.id)}" aria-pressed="${String(row.id === state.selectedId)}">
                <span class="cell-title">${escapeHtml(row.name)}</span>
                ${renderStatusPill(row.statusKey)}
                <span class="cell-sub">${escapeHtml(row.detailText || t(row.detailKey))}</span>
              </div>
            `).join("")}
          </div>
        </section>
        ${renderSelectionPanel("diagnostics", rows.find((row) => row.id === state.selectedId))}
      </div>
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
    const readonly = isEditorReadOnly(kind);
    return `
      <div class="drawer-head">
        <div>
          <h3>${escapeHtml(t(`ui.editor.${kind}.title`))}</h3>
          <p>${escapeHtml(t(readonly ? `ui.editor.${kind}.readonly` : "ui.editor.label"))}</p>
        </div>
        <button class="icon-button" type="button" data-editor-close aria-label="${escapeHtml(t("ui.editor.close"))}">x</button>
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

    if (kind === "fingerprint") return input("name", "ui.editor.field.name", fields.name);

    if (kind === "proxy") {
      return [
        input("name", "ui.editor.field.name", fields.name),
        input("type", "ui.editor.field.proxyType", fields.type || "http"),
        input("host", "ui.editor.field.proxyHost", fields.host || "127.0.0.1"),
        input("port", "ui.editor.field.proxyPort", fields.port || "18080", "number")
      ].join("");
    }

    return `
      <dl class="meta-list span-2">
        <div><dt>${escapeHtml(t("ui.editor.field.id"))}</dt><dd>${escapeHtml(fields.id || state.drawer.rowId)}</dd></div>
        <div><dt>${escapeHtml(t("ui.editor.field.name"))}</dt><dd>${escapeHtml(fields.name || "")}</dd></div>
      </dl>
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
    const disabled = action.status !== "active" || (action.id === "profile.start" && !isStartableProfile(row)) || (action.id === "profile.stop" && !isRunningProfile(row));
    const danger = action.id.includes("stop") ? " danger" : "";
    return `
      <button class="icon-button${danger}" type="button" data-inline-action="${action.id}" data-inline-row="${escapeHtml(row.id)}" data-action-status="${escapeHtml(action.status)}" data-action-tone="${escapeHtml(tone)}" ${disabled ? "disabled" : ""} aria-label="${escapeHtml(t(action.labelKey))}" title="${escapeHtml(t(action.labelKey))}">
        ${icon(action.icon)}
      </button>
    `;
  }

  function renderStatusPill(statusKey) {
    const status = statusKey?.split(".").pop() || "unverified";
    const className = status === "running" || status === "ready" ? "pill ok" : status === "partial" || status === "unverified" ? "pill warn" : "pill neutral";
    return `<span class="${className}" data-status="${escapeHtml(status)}">${escapeHtml(t(statusKey || "ui.status.unverified"))}</span>`;
  }

  function bindEvents() {
    document.querySelectorAll("[data-view-target]").forEach((button) => {
      button.addEventListener("click", () => {
        state.activeView = button.getAttribute("data-view-target");
        state.selectedId = "";
        state.selectedIds = [];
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
        state.selectedIds = checkbox.checked
          ? Array.from(new Set([...state.selectedIds, profileId]))
          : state.selectedIds.filter((id) => id !== profileId);
        render();
      });
    });

    document.querySelector("[data-locale-select]")?.addEventListener("change", (event) => {
      state.locale = event.target.value;
      render();
    });

    document.querySelectorAll("[data-action]").forEach((button) => {
      button.addEventListener("click", () => {
        const actionId = button.getAttribute("data-action");
        if (actionId === "ui.refresh") {
          loadActiveView({ force: true });
          return;
        }
        runAction(actionId);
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
        render();
        await loadActiveView({ force: true, silent: true });
        const loadedRow = getViewState(viewId).rows.find((row) => row.id === resourceId);
        openDrawer(kind, loadedRow || resourceRowFromProfile(kind, profileRow), profileId);
      });
    });

    document.querySelectorAll("[data-editor-close]").forEach((button) => {
      button.addEventListener("click", () => closeDrawer());
    });

    document.querySelector("[data-editor-form]")?.addEventListener("submit", (event) => {
      event.preventDefault();
      saveEditor(new FormData(event.currentTarget));
    });
  }

  function isActionDisabled(action) {
    if (action.status !== "active") return true;
    const activeView = getActiveView();
    const rows = getViewState(activeView.id).rows;
    const selectedRow = rows.find((row) => row.id === state.selectedId);

    if (action.batch) {
      const selectedRows = state.selectedIds.map((id) => rows.find((row) => row.id === id)).filter(Boolean);
      if (selectedRows.length === 0) return true;
      if (action.id === "profile.batchStart") return !selectedRows.some(isStartableProfile);
      if (action.id === "profile.batchStop") return !selectedRows.some(isRunningProfile);
      return false;
    }

    if (action.requiresSelection && !selectedRow) return true;
    if (action.id === "profile.start") return !selectedRow || !isStartableProfile(selectedRow);
    if (action.id === "profile.stop") return !selectedRow || !isRunningProfile(selectedRow);
    return false;
  }

  function runtimeActionFor(row) {
    return row.statusKey === "ui.status.running" ? "profile.stop" : "profile.start";
  }

  function isRunningProfile(row) {
    return row?.statusKey === "ui.status.running";
  }

  function isStartableProfile(row) {
    return row?.statusKey === "ui.status.ready" || row?.statusKey === "ui.status.stopped";
  }

  async function loadActiveView(options = {}) {
    const activeView = getActiveView();
    if (!activeView || (!options.force && getViewState(activeView.id).status === "ready")) return;

    if (!options.silent) {
      state.viewStates[activeView.id] = { ...getViewState(activeView.id), status: "loading", errorKey: "" };
      render();
    }

    try {
      const rows = await readProjectionRows(activeView);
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

    render();
  }

  async function readProjectionRows(view) {
    const endpoint = resolveViewEndpoint(view.id);
    const payload = await requestJson(endpoint, { method: "GET" });
    return normalizeProjectionRows(payload);
  }

  async function runAction(actionId) {
    const action = model.actions.find((entry) => entry.id === actionId);
    const activeView = getActiveView();
    const rows = getViewState(activeView.id).rows;
    const selectedRow = rows.find((row) => row.id === state.selectedId);

    if (!action || action.status !== "active") return;

    if (action.editor) {
      openDrawer(action.editor, selectedRow);
      return;
    }

    try {
      const selectedRows = action.batch
        ? state.selectedIds.map((id) => rows.find((row) => row.id === id)).filter(Boolean)
        : [selectedRow].filter(Boolean);

      for (const row of selectedRows) {
        await requestJson(resolveEndpoint(action.endpoint, row), { method: action.method || "POST" });
      }
      state.actionState = { status: "ready", messageKey: "ui.state.actionReady" };
      state.viewStates[activeView.id] = { ...getViewState(activeView.id), status: "idle" };
      await loadActiveView({ force: true, silent: true });
    } catch {
      state.actionState = { status: "failed", messageKey: "ui.state.actionFailed" };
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

    if (!response.ok) throw new Error(`Automation API request failed: ${response.status}`);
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
      : payload?.profiles ?? payload?.fingerprints ?? payload?.proxies ?? payload?.items ?? payload?.rows ?? payload?.records ?? payload?.data ?? [];

    if (!Array.isArray(items)) return [];

    return items.map((item, index) => ({
      id: String(item.id ?? item.profileId ?? item.fingerprintId ?? item.proxyId ?? item.reportId ?? `row-${index + 1}`),
      name: String(item.name ?? item.title ?? item.id ?? item.profileId ?? `Record ${index + 1}`),
      statusKey: statusKey(item.status ?? item.state ?? item.acceptance?.status),
      fingerprintId: String(item.fingerprintId ?? item.references?.fingerprintId ?? ""),
      fingerprintName: String(item.fingerprintName ?? item.fingerprint?.name ?? item.fingerprintId ?? item.references?.fingerprintId ?? ""),
      proxyId: String(item.proxyId ?? item.references?.proxyId ?? ""),
      proxyName: String(item.proxyName ?? item.proxy?.name ?? item.proxyId ?? item.references?.proxyId ?? ""),
      browserStorageId: String(item.browserStorageId ?? item.references?.browserStorageId ?? ""),
      browserStorageName: String(item.browserStorageName ?? item.browserStorage?.name ?? item.browserStorageId ?? item.references?.browserStorageId ?? ""),
      runtimeSettingsId: String(item.runtimeSettingsId ?? item.references?.runtimeSettingsId ?? ""),
      runtimeName: String(item.runtimeName ?? item.runtimeSettings?.name ?? item.runtimeSettingsId ?? item.references?.runtimeSettingsId ?? ""),
      diagnosticsKey: statusKey(item.diagnosticsStatus ?? item.diagnostics?.status ?? item.acceptance?.status),
      type: item.type,
      host: item.host,
      port: item.port,
      detailKey: "ui.panel.detail",
      detailText: item.message ?? item.detail ?? item.description ?? "",
      updatedAt: String(item.updatedAt ?? item.createdAt ?? item.timestamp ?? "")
    }));
  }

  function statusKey(status) {
    const normalized = String(status ?? "unverified").toLowerCase();
    if (["running", "stopped", "ready", "partial", "unverified"].includes(normalized)) return `ui.status.${normalized}`;
    return "ui.status.unverified";
  }

  function resolveEndpoint(endpoint, row) {
    if (!row) return endpoint;
    return endpoint
      .replaceAll("{profileId}", encodeURIComponent(row.id))
      .replaceAll("{fingerprintId}", encodeURIComponent(row.id))
      .replaceAll("{proxyId}", encodeURIComponent(row.id))
      .replaceAll("{browserStorageId}", encodeURIComponent(row.id));
  }

  function resolveViewEndpoint(viewId) {
    const view = model.views.find((entry) => entry.id === viewId) ?? getActiveView();
    return model.projectionEndpoints?.[view.resource] || `${model.api.namespace}/${view.resource}`;
  }

  function openDrawer(kind, row, sourceProfileId = "") {
    if (!row) return;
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

  function closeDrawer(options = {}) {
    state.drawer = { status: "closed", kind: "", rowId: "", sourceProfileId: "", fields: {} };
    if (options.renderNow !== false) render();
  }

  async function saveEditor(formData) {
    const kind = state.drawer.kind;
    if (isEditorReadOnly(kind)) return;

    try {
      await requestJson(editorEndpoint(kind, state.drawer.rowId), {
        method: "PATCH",
        body: JSON.stringify(editorBody(kind, formData))
      });
      state.actionState = { status: "ready", messageKey: "ui.state.actionReady" };
      closeDrawer({ renderNow: false });
      state.viewStates[state.activeView] = { ...getViewState(state.activeView), status: "idle" };
      await loadActiveView({ force: true, silent: true });
      if (state.activeView !== "profiles") await refreshView("profiles");
    } catch {
      state.actionState = { status: "failed", messageKey: "ui.state.actionFailed" };
    }

    render();
  }

  function editorEndpoint(kind, id) {
    if (kind === "profile") return `/v1/profiles/${encodeURIComponent(id)}`;
    if (kind === "fingerprint") return `/v1/fingerprints/${encodeURIComponent(id)}`;
    if (kind === "proxy") return `/v1/proxies/${encodeURIComponent(id)}`;
    return "";
  }

  function editorBody(kind, formData) {
    if (kind === "profile") {
      return {
        profile: {
          name: formData.get("name"),
          fingerprintId: formData.get("fingerprintId"),
          proxyId: formData.get("proxyId"),
          browserStorageId: formData.get("browserStorageId"),
          runtimeSettingsId: formData.get("runtimeSettingsId")
        }
      };
    }

    if (kind === "fingerprint") return { fingerprint: { name: formData.get("name") } };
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
