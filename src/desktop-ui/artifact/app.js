(function () {
  const model = window.MaskPilotDesktopModel;
  const locales = window.MaskPilotDesktopLocales;
  const icons = {
    profiles: iconSvg("M4 5h16M4 12h16M4 19h16M7 5v14"),
    fingerprints: iconSvg("M12 3v18M7 7c0-2 2-4 5-4s5 2 5 4v2c0 4-2 7-5 10-3-3-5-6-5-10V7Z"),
    proxies: iconSvg("M5 12h14M12 5l7 7-7 7"),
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
    compare: iconSvg("M7 7h12M7 7l4-4M7 7l4 4M17 17H5M17 17l-4-4M17 17l-4 4")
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
    editorState: { status: "closed", kind: "", rowId: "", sourceViewId: "", sourceProfileId: "", fields: {}, messageKey: "" }
  };

  function t(key) {
    return locales[state.locale]?.[key] ?? locales[model.defaultLocale]?.[key] ?? key;
  }

  function icon(name) {
    return icons[name] ?? "?";
  }

  function iconSvg(path) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${path}"/></svg>`;
  }

  function render() {
    const root = document.getElementById("app");
    const activeView = model.views.find((view) => view.id === state.activeView) ?? model.views[0];
    const viewState = state.viewStates[activeView.id] ?? { status: "idle", rows: [] };
    const rows = viewState.rows;
    const selectedRow = rows.find((row) => row.id === state.selectedId) ?? rows[0];
    state.selectedId = selectedRow?.id ?? "";
    if (activeView.id !== "profiles") {
      state.selectedIds = state.selectedId ? [state.selectedId] : [];
    } else {
      state.selectedIds = state.selectedIds.filter((id) => rows.some((row) => row.id === id));
    }
    document.documentElement.lang = state.locale;
    document.title = t("ui.app.title");

    root.innerHTML = `
      <section class="shell">
        <aside class="sidebar">
          <div class="brand">
            <div class="brandMark">M</div>
            <div>
              <h1>${escapeHtml(t("ui.app.title"))}</h1>
              <p>${escapeHtml(t("ui.app.subtitle"))}</p>
            </div>
          </div>
          <nav class="navigation" aria-label="Primary">
            ${model.navigation.map(renderNavigationItem).join("")}
          </nav>
        </aside>
        <section class="workspace">
          <header class="topbar">
            <div>
              <p class="eyebrow">${escapeHtml(t("ui.app.api"))} ${escapeHtml(model.api.namespace)}</p>
              <h2>${escapeHtml(t(activeView.titleKey))}</h2>
            </div>
            <label class="localeControl">
              <span>${escapeHtml(t("ui.app.locale"))}</span>
              <select data-locale-select>
                ${model.supportedLocales.map((locale) => `<option value="${locale}" ${locale === state.locale ? "selected" : ""}>${locale}</option>`).join("")}
              </select>
            </label>
          </header>
          <section class="toolbar" aria-label="Actions">
            ${activeView.actions.map(renderActionButton).join("")}
          </section>
          ${renderViewState(viewState)}
          ${activeView.id === "profiles" ? renderProfileWorkspace(activeView, rows, selectedRow) : renderGenericWorkspace(activeView, rows, selectedRow)}
          <section class="statusStrip">
            ${model.statusPolls.filter((poll) => poll.viewIds.includes(activeView.id)).map(renderStatusPoll).join("")}
          </section>
        </section>
      </section>
    `;

    bindEvents();
    syncStatusPolling(activeView);
  }

  function renderNavigationItem(item) {
    const active = item.id === state.activeView;
    return `
      <button class="navItem" type="button" data-view-target="${item.id}" aria-current="${active ? "page" : "false"}" title="${escapeHtml(t(item.labelKey))}">
        <span class="navIcon" aria-hidden="true">${icon(item.icon)}</span>
        <span>${escapeHtml(t(item.labelKey))}</span>
      </button>
    `;
  }

  function renderActionButton(actionId) {
    const action = model.actions.find((entry) => entry.id === actionId);
    if (!action) return "";
    const disabled = isActionDisabled(action);
    return `
      <button class="toolButton" type="button" data-action="${action.id}" data-action-status="${escapeHtml(action.status)}" data-endpoint="${escapeHtml(action.endpoint)}" ${disabled ? "disabled" : ""} title="${escapeHtml(t(action.labelKey))}">
        <span class="toolIcon" aria-hidden="true">${icon(action.icon)}</span>
        <span>${escapeHtml(t(action.labelKey))}</span>
      </button>
    `;
  }

  function isActionDisabled(action) {
    if (action.status !== "active") return true;
    const activeView = model.views.find((view) => view.id === state.activeView) ?? model.views[0];
    const rows = state.viewStates[activeView.id]?.rows ?? [];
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

  function isRunningProfile(row) {
    return row.statusKey === "ui.status.running";
  }

  function isStartableProfile(row) {
    return row.statusKey === "ui.status.ready" || row.statusKey === "ui.status.stopped";
  }

  function renderGenericWorkspace(activeView, rows, selectedRow) {
    return `
      <section class="contentGrid">
        <section class="listPanel" data-view="${activeView.id}">
          <div class="tableHeader">
            <span>${escapeHtml(t("ui.table.name"))}</span>
            <span>${escapeHtml(t("ui.table.status"))}</span>
            <span>${escapeHtml(t("ui.table.updated"))}</span>
          </div>
          <div class="tableRows">
            ${rows.length > 0 ? rows.map(renderDataRow).join("") : `<p class="empty">${escapeHtml(t(activeView.emptyKey))}</p>`}
          </div>
        </section>
        <aside class="detailPanel">
          ${renderContextPanel(activeView, selectedRow)}
        </aside>
      </section>
    `;
  }

  function renderProfileWorkspace(activeView, rows, selectedRow) {
    const summary = profileSummary(rows);
    return `
      <section class="profileWorkspace profileWorkspaceCompact" data-profile-workspace>
        <div class="profileSummary" aria-label="${escapeHtml(t("ui.profile.workspace"))}">
          ${model.profileWorkspace.summary.map((item) => `
            <div class="summaryItem">
              <span>${escapeHtml(t(item.labelKey))}</span>
              <strong>${summary[item.id] ?? 0}</strong>
            </div>
          `).join("")}
        </div>
        <section class="profileGrid" data-view="${activeView.id}">
          <div class="profileHeader">
            <span></span>
            ${model.profileWorkspace.columns.map((column) => `<span>${escapeHtml(t(column.labelKey))}</span>`).join("")}
          </div>
          <div class="profileRows">
            ${rows.length > 0 ? rows.map(renderProfileRow).join("") : `<p class="empty">${escapeHtml(t(activeView.emptyKey))}</p>`}
          </div>
        </section>
        <aside class="detailPanel profileDetail">
          ${renderContextPanel(activeView, selectedRow)}
        </aside>
      </section>
    `;
  }

  function profileSummary(rows) {
    return {
      total: rows.length,
      running: rows.filter((row) => row.statusKey === "ui.status.running").length,
      stopped: rows.filter((row) => row.statusKey === "ui.status.stopped").length,
      unverified: rows.filter((row) => row.diagnosticsKey === "ui.status.unverified" || row.statusKey === "ui.status.unverified").length
    };
  }

  function renderViewState(viewState) {
    if (viewState.status === "loading") {
      return `<div class="stateBanner" data-ui-state="loading">${escapeHtml(t("ui.state.loading"))}</div>`;
    }

    if (viewState.status === "error") {
      return `<div class="stateBanner" data-ui-state="error">${escapeHtml(t(viewState.errorKey || "ui.state.error"))}</div>`;
    }

    if (viewState.status === "offline") {
      return `<div class="stateBanner" data-ui-state="offline">${escapeHtml(t("ui.state.offline"))}</div>`;
    }

    if (state.actionState.status === "ready" || state.actionState.status === "failed") {
      return `<div class="stateBanner" data-ui-state="${state.actionState.status}">${escapeHtml(t(state.actionState.messageKey))}</div>`;
    }

    return "";
  }

  function renderDataRow(row) {
    const selected = row.id === state.selectedId;
    return `
      <button class="dataRow" type="button" data-row-id="${row.id}" aria-pressed="${String(selected)}">
        <span>${escapeHtml(row.name)}</span>
        <span class="statusPill" data-status="${row.statusKey.split(".").pop()}">${escapeHtml(t(row.statusKey))}</span>
        <span>${escapeHtml(row.updatedAt)}</span>
      </button>
    `;
  }

  function renderProfileRow(row) {
    const selected = row.id === state.selectedId;
    const checked = state.selectedIds.includes(row.id);
    return `
      <div class="profileRow profileItem" data-row-id="${row.id}" data-selected="${String(selected)}">
        <label class="profileCheck" title="${escapeHtml(row.name)}">
          <input type="checkbox" data-profile-select="${row.id}" ${checked ? "checked" : ""}>
        </label>
        <button class="profileCell profileName" type="button" data-row-id="${row.id}">
          <strong>${escapeHtml(row.name)}</strong>
          <small>${escapeHtml(row.id)}</small>
        </button>
        <span class="statusPill" data-status="${row.statusKey.split(".").pop()}">${escapeHtml(t(row.statusKey))}</span>
        ${renderResourceEntry(row, "fingerprint", "fingerprints", row.fingerprintId, row.fingerprintName, "ui.actions.resource.fingerprint")}
        ${renderResourceEntry(row, "proxy", "proxies", row.proxyId, row.proxyName, "ui.actions.resource.proxy")}
        ${renderResourceEntry(row, "browserStorage", "browserStorage", row.browserStorageId, row.browserStorageName, "ui.actions.resource.storage")}
        ${renderResourceEntry(row, "runtimeSettings", "settings", row.runtimeSettingsId, row.runtimeName, "ui.actions.resource.runtime")}
        <span class="statusPill" data-status="${(row.diagnosticsKey || "ui.status.unverified").split(".").pop()}">${escapeHtml(t(row.diagnosticsKey || "ui.status.unverified"))}</span>
        <span>${escapeHtml(row.updatedAt)}</span>
        <span class="rowActions">
          ${renderInlineAction(runtimeActionFor(row), row, "runtime")}
          ${renderInlineAction("profile.edit", row, "secondary")}
          ${renderInlineAction("profile.diagnose", row, "secondary")}
        </span>
      </div>
    `;
  }

  function runtimeActionFor(row) {
    return row.statusKey === "ui.status.running" ? "profile.stop" : "profile.start";
  }

  function renderResourceEntry(row, kind, viewId, resourceId, label, titleKey) {
    const text = label || resourceId || "";
    return `
      <button class="resourceEntry" type="button" data-resource-action="${kind}" data-resource-view="${viewId}" data-resource-id="${escapeHtml(resourceId || "")}" data-profile-id="${escapeHtml(row.id)}" title="${escapeHtml(t(titleKey))}">
        <span>${escapeHtml(text)}</span>
        <small aria-hidden="true">${icon("edit")}</small>
      </button>
    `;
  }

  function renderInlineAction(actionId, row, tone) {
    const action = model.actions.find((entry) => entry.id === actionId);
    if (!action) return "";
    const disabled = action.status !== "active";
    return `
      <button class="iconButton" type="button" data-inline-action="${action.id}" data-inline-row="${row.id}" data-action-status="${escapeHtml(action.status)}" data-action-tone="${escapeHtml(tone)}" ${disabled ? "disabled" : ""} aria-label="${escapeHtml(t(action.labelKey))}" title="${escapeHtml(t(action.labelKey))}">
        <span aria-hidden="true">${icon(action.icon)}</span>
      </button>
    `;
  }

  function renderDetail(view, row) {
    if (!row) {
      return `<p class="empty">${escapeHtml(t(view.emptyKey))}</p>`;
    }

    const actions = view.actions
      .map((id) => model.actions.find((entry) => entry.id === id))
      .filter(Boolean);
    const firstEndpoint = actions.find((action) => action.endpoint);

    return `
      <div class="detailHeader">
        <p class="eyebrow">${escapeHtml(t("ui.app.selection"))}</p>
        <h3>${escapeHtml(row.name)}</h3>
        <span class="statusPill" data-status="${row.statusKey.split(".").pop()}">${escapeHtml(t(row.statusKey))}</span>
      </div>
      <dl class="metaList">
        <div><dt>${escapeHtml(t("ui.panel.source"))}</dt><dd>${escapeHtml(model.source)}</dd></div>
        <div><dt>${escapeHtml(t("ui.panel.endpoint"))}</dt><dd>${escapeHtml(firstEndpoint?.endpoint || view.resource)}</dd></div>
        <div><dt>${escapeHtml(t("ui.panel.method"))}</dt><dd>${escapeHtml(firstEndpoint?.method || "GET")}</dd></div>
        <div><dt>${escapeHtml(t("ui.panel.detail"))}</dt><dd>${escapeHtml(row.detailText || t(row.detailKey))}</dd></div>
      </dl>
    `;
  }

  function renderContextPanel(view, row) {
    if (state.editorState.status !== "closed" && state.editorState.sourceViewId === state.activeView) {
      return renderEditorPanel();
    }

    return renderDetail(view, row);
  }

  function renderEditorPanel() {
    if (state.editorState.status === "closed") return "";
    const kind = state.editorState.kind;
    const titleKey = `ui.editor.${kind}.title`;
    return `
      <section class="editorPanel" data-editor-kind="${escapeHtml(kind)}" aria-label="${escapeHtml(t(titleKey))}">
        <div class="editorHeader">
          <div>
            <p class="eyebrow">${escapeHtml(t("ui.editor.label"))}</p>
            <h3>${escapeHtml(t(titleKey))}</h3>
          </div>
          <button class="iconButton" type="button" data-editor-close aria-label="${escapeHtml(t("ui.editor.close"))}" title="${escapeHtml(t("ui.editor.close"))}">
            <span aria-hidden="true">x</span>
          </button>
        </div>
        <form class="editorForm" data-editor-form>
          ${renderEditorFields(kind)}
          ${renderEditorNotice(kind)}
          <div class="editorActions">
            <button class="toolButton primary" type="submit" data-editor-save ${isEditorReadOnly(kind) ? "disabled" : ""}>
              <span class="toolIcon" aria-hidden="true">${icon("save")}</span>
              <span>${escapeHtml(t("ui.editor.save"))}</span>
            </button>
            <button class="toolButton" type="button" data-editor-close>${escapeHtml(t(isEditorReadOnly(kind) ? "ui.editor.close" : "ui.editor.cancel"))}</button>
          </div>
        </form>
      </section>
    `;
  }

  function renderEditorFields(kind) {
    const fields = state.editorState.fields || {};
    const field = (name, labelKey, value, type = "text") => `
      <label class="editorField">
        <span>${escapeHtml(t(labelKey))}</span>
        <input name="${escapeHtml(name)}" type="${escapeHtml(type)}" value="${escapeHtml(value ?? "")}" ${isEditorReadOnly(kind) ? "readonly" : ""}>
      </label>
    `;

    if (kind === "profile") {
      return [
        field("name", "ui.editor.field.name", fields.name),
        field("fingerprintId", "ui.editor.field.fingerprintId", fields.fingerprintId),
        field("proxyId", "ui.editor.field.proxyId", fields.proxyId),
        field("browserStorageId", "ui.editor.field.browserStorageId", fields.browserStorageId),
        field("runtimeSettingsId", "ui.editor.field.runtimeSettingsId", fields.runtimeSettingsId)
      ].join("");
    }

    if (kind === "fingerprint") {
      return field("name", "ui.editor.field.name", fields.name);
    }

    if (kind === "proxy") {
      return [
        field("name", "ui.editor.field.name", fields.name),
        field("type", "ui.editor.field.proxyType", fields.type || "http"),
        field("host", "ui.editor.field.proxyHost", fields.host || "127.0.0.1"),
        field("port", "ui.editor.field.proxyPort", fields.port || "18080", "number")
      ].join("");
    }

    return `
      <dl class="metaList">
        <div><dt>${escapeHtml(t("ui.editor.field.id"))}</dt><dd>${escapeHtml(fields.id || state.editorState.rowId)}</dd></div>
        <div><dt>${escapeHtml(t("ui.editor.field.name"))}</dt><dd>${escapeHtml(fields.name || "")}</dd></div>
      </dl>
    `;
  }

  function renderEditorNotice(kind) {
    if (!isEditorReadOnly(kind)) return "";
    return `<p class="editorNotice">${escapeHtml(t(`ui.editor.${kind}.readonly`))}</p>`;
  }

  function isEditorReadOnly(kind) {
    return kind === "browserStorage" || kind === "runtimeSettings";
  }

  function renderStatusPoll(poll) {
    return `
      <div class="pollItem" data-status-poll="${poll.id}">
        <span>${escapeHtml(t(poll.labelKey))}</span>
        <code>${escapeHtml(poll.endpoint)}</code>
        <small>${poll.intervalMs}ms</small>
      </div>
    `;
  }

  function bindEvents() {
    document.querySelectorAll("[data-view-target]").forEach((button) => {
      button.addEventListener("click", () => {
        state.activeView = button.getAttribute("data-view-target");
        state.selectedId = "";
        render();
        loadActiveView();
      });
    });

    document.querySelectorAll("[data-row-id]").forEach((button) => {
      button.addEventListener("click", (event) => {
        if (event.target.closest("[data-inline-action], [data-profile-select], [data-resource-action]")) {
          return;
        }
        state.selectedId = button.getAttribute("data-row-id");
        render();
      });
    });

    document.querySelectorAll("[data-profile-select]").forEach((checkbox) => {
      checkbox.addEventListener("click", (event) => {
        event.stopPropagation();
      });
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
        runAction(button.getAttribute("data-action"));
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
        const profileRow = state.viewStates.profiles.rows.find((row) => row.id === profileId);
        state.activeView = viewId;
        state.selectedId = resourceId;
        state.selectedIds = [];
        state.viewStates[viewId] = { ...state.viewStates[viewId], status: "idle" };
        render();
        await loadActiveView({ force: true, silent: true });
        const loadedRow = state.viewStates[viewId]?.rows.find((row) => row.id === resourceId);
        if (profileRow) {
          openEditor(kind, loadedRow || resourceRowFromProfile(kind, profileRow), profileRow.id);
          render();
        }
      });
    });

    document.querySelectorAll("[data-editor-close]").forEach((button) => {
      button.addEventListener("click", () => closeEditor());
    });

    document.querySelector("[data-editor-form]")?.addEventListener("submit", (event) => {
      event.preventDefault();
      saveEditor(new FormData(event.currentTarget));
    });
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
    state.pollTimer = window.setInterval(() => {
      loadActiveView({ force: true, silent: true });
    }, poll.intervalMs);
  }

  function stopStatusPolling() {
    if (state.pollTimer) {
      window.clearInterval(state.pollTimer);
    }
    state.pollTimer = undefined;
    state.pollViewId = "";
  }

  async function loadActiveView(options = {}) {
    const activeView = model.views.find((view) => view.id === state.activeView) ?? model.views[0];
    if (!activeView || (!options.force && state.viewStates[activeView.id]?.status === "ready")) return;

    if (!options.silent) {
      state.viewStates[activeView.id] = {
        ...state.viewStates[activeView.id],
        status: "loading",
        errorKey: ""
      };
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
    const endpoint = model.projectionEndpoints?.[view.resource] || `${model.api.namespace}/${view.resource}`;
    const payload = await requestJson(endpoint, { method: "GET" });
    return normalizeProjectionRows(payload);
  }

  async function runAction(actionId) {
    const action = model.actions.find((entry) => entry.id === actionId);
    const activeView = model.views.find((view) => view.id === state.activeView) ?? model.views[0];
    const rows = state.viewStates[activeView.id]?.rows ?? [];
    const selectedRow = rows.find((row) => row.id === state.selectedId);

    if (!action || !action.endpoint || action.status !== "active") return;

    if (action.editor) {
      openEditor(action.editor, selectedRow);
      render();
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
      state.viewStates[activeView.id] = { ...state.viewStates[activeView.id], status: "idle" };
      await loadActiveView();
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

    if (!response.ok) {
      throw new Error(`Automation API request failed: ${response.status}`);
    }

    return response.status === 204 ? {} : response.json();
  }

  function getLocalApiConnection() {
    return window.maskPilotDesktop?.getConnection?.();
  }

  function resolveApiEndpoint(endpoint, connection) {
    if (!connection?.url || /^https?:\/\//u.test(endpoint)) {
      return endpoint;
    }

    return `${connection.url}${endpoint.startsWith("/") ? "" : "/"}${endpoint}`;
  }

  function normalizeProjectionRows(payload) {
    const items = Array.isArray(payload)
      ? payload
      : payload?.profiles ?? payload?.fingerprints ?? payload?.proxies ?? payload?.items ?? payload?.rows ?? payload?.records ?? payload?.data ?? [];

    if (!Array.isArray(items)) return [];

    return items.map((item, index) => ({
      id: String(item.id ?? item.profileId ?? item.proxyId ?? item.reportId ?? `row-${index + 1}`),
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
    if (["running", "stopped", "ready", "partial", "unverified"].includes(normalized)) {
      return `ui.status.${normalized}`;
    }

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

  function openEditor(kind, row, sourceProfileId = "") {
    if (!row) return;
    state.editorState = {
      status: "open",
      kind,
      rowId: row.id,
      sourceViewId: state.activeView,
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
      },
      messageKey: ""
    };
  }

  function closeEditor() {
    state.editorState = { status: "closed", kind: "", rowId: "", sourceViewId: "", sourceProfileId: "", fields: {}, messageKey: "" };
    render();
  }

  async function saveEditor(formData) {
    const kind = state.editorState.kind;
    if (isEditorReadOnly(kind)) return;

    try {
      await requestJson(editorEndpoint(kind, state.editorState.rowId), {
        method: "PATCH",
        body: JSON.stringify(editorBody(kind, formData))
      });
      state.actionState = { status: "ready", messageKey: "ui.state.actionReady" };
      state.editorState = { status: "closed", kind: "", rowId: "", sourceViewId: "", sourceProfileId: "", fields: {}, messageKey: "" };
      state.viewStates[state.activeView] = { ...state.viewStates[state.activeView], status: "idle" };
      await loadActiveView({ force: true, silent: true });
      if (state.activeView !== "profiles") {
        await refreshView("profiles");
      }
    } catch {
      state.actionState = { status: "failed", messageKey: "ui.state.actionFailed" };
      render();
    }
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

    if (kind === "fingerprint") {
      return { fingerprint: { name: formData.get("name") } };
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
      state.viewStates[viewId] = {
        status: "offline",
        rows: model.sampleRows[viewId] ?? [],
        errorKey: "ui.state.offline"
      };
    }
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
