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
    selectedId: ""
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
    const rows = model.sampleRows[activeView.id] ?? [];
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
        <div><dt>${escapeHtml(t("ui.panel.detail"))}</dt><dd>${escapeHtml(t(row.detailKey))}</dd></div>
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
})();
