(function () {
  const model = window.MaskPilotDesktopModel;
  const locales = window.MaskPilotDesktopLocales;
  const icons = {
    profiles: "P",
    fingerprints: "F",
    proxies: "N",
    storage: "S",
    diagnostics: "D",
    settings: "G",
    logs: "L",
    audit: "A",
    plus: "+",
    edit: "E",
    play: ">",
    stop: "[]",
    activity: "~",
    shield: "OK",
    upload: "^",
    download: "v",
    trash: "X",
    save: "OK",
    compare: "<>"
  };

  const state = {
    locale: model.defaultLocale,
    activeView: "profiles",
    selectedId: "",
    viewStates: Object.fromEntries(model.views.map((view) => [
      view.id,
      { status: "idle", rows: model.sampleRows[view.id] ?? [], errorKey: "" }
    ])),
    actionState: { status: "idle", messageKey: "" }
  };

  function t(key) {
    return locales[state.locale]?.[key] ?? locales[model.defaultLocale]?.[key] ?? key;
  }

  function icon(name) {
    return icons[name] ?? "?";
  }

  function render() {
    const root = document.getElementById("app");
    const activeView = model.views.find((view) => view.id === state.activeView) ?? model.views[0];
    const viewState = state.viewStates[activeView.id] ?? { status: "idle", rows: [] };
    const rows = viewState.rows;
    const selectedRow = rows.find((row) => row.id === state.selectedId) ?? rows[0];
    state.selectedId = selectedRow?.id ?? "";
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
              ${renderDetail(activeView, selectedRow)}
            </aside>
          </section>
          <section class="statusStrip">
            ${model.statusPolls.filter((poll) => poll.viewIds.includes(activeView.id)).map(renderStatusPoll).join("")}
          </section>
        </section>
      </section>
    `;

    bindEvents();
  }

  function renderNavigationItem(item) {
    const active = item.id === state.activeView;
    return `
      <button class="navItem" type="button" data-view-target="${item.id}" aria-current="${active ? "page" : "false"}" title="${escapeHtml(t(item.labelKey))}">
        <span class="navIcon" aria-hidden="true">${escapeHtml(icon(item.icon))}</span>
        <span>${escapeHtml(t(item.labelKey))}</span>
      </button>
    `;
  }

  function renderActionButton(actionId) {
    const action = model.actions.find((entry) => entry.id === actionId);
    if (!action) return "";
    const disabled = action.requiresSelection && !state.selectedId;
    return `
      <button class="toolButton" type="button" data-action="${action.id}" data-endpoint="${escapeHtml(action.endpoint)}" ${disabled ? "disabled" : ""} title="${escapeHtml(t(action.labelKey))}">
        <span class="toolIcon" aria-hidden="true">${escapeHtml(icon(action.icon))}</span>
        <span>${escapeHtml(t(action.labelKey))}</span>
      </button>
    `;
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
      button.addEventListener("click", () => {
        state.selectedId = button.getAttribute("data-row-id");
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
  }

  async function loadActiveView() {
    const activeView = model.views.find((view) => view.id === state.activeView) ?? model.views[0];
    if (!activeView || state.viewStates[activeView.id]?.status === "ready") return;

    state.viewStates[activeView.id] = {
      ...state.viewStates[activeView.id],
      status: "loading",
      errorKey: ""
    };
    render();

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
    const selectedRow = (state.viewStates[activeView.id]?.rows ?? []).find((row) => row.id === state.selectedId);

    if (!action || !action.endpoint || action.status === "ui-only") return;

    try {
      await requestJson(resolveEndpoint(action.endpoint, selectedRow), { method: action.method || "POST" });
      state.actionState = { status: "ready", messageKey: "ui.state.actionReady" };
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
      : payload?.items ?? payload?.rows ?? payload?.records ?? payload?.data ?? [];

    if (!Array.isArray(items)) return [];

    return items.map((item, index) => ({
      id: String(item.id ?? item.profileId ?? item.proxyId ?? item.reportId ?? `row-${index + 1}`),
      name: String(item.name ?? item.title ?? item.id ?? item.profileId ?? `Record ${index + 1}`),
      statusKey: statusKey(item.status ?? item.state ?? item.acceptance?.status),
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
