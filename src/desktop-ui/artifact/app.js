(function () {
  const model = window.MaskPilotDesktopModel;
  const locales = window.MaskPilotDesktopLocales;

  const state = {
    locale: readSavedLocale(),
    activeView: "profiles",
    selectedId: "",
    selectedIds: [],
    selectedIdsView: "profiles",
    profileSearch: "",
    fingerprintSearch: "",
    evidenceSearch: { diagnostics: "", logs: "", audit: "" },
    evidenceDialog: undefined,
    pollTimer: undefined,
    pollViewId: "",
    viewStates: Object.fromEntries(model.views.map((view) => [
      view.id,
      { status: "idle", rows: [], errorKey: "" }
    ])),
    actionState: { status: "idle", messageKey: "" },
    drawer: { status: "closed", kind: "", rowId: "", sourceProfileId: "", fields: {} },
    wizardStep: "account",
    selectedTemplateId: "fingerprint-1",
    selectedCookieMode: "clean",
    activeCookieProfileId: "",
    cookieSearch: "",
    diagnosticsFilter: "",
    diagnosticsCompareRows: [],
    diagnosticsExportedAt: "",
    actionFeedback: { scope: "", targetId: "", status: "", messageText: "", messageKey: "" },
    dirtyEditor: false,
    lastFocusedInvalid: "",
    validationErrors: {}
  };

  const cookieEditor = window.MaskPilotCookieEditorState.createCookieEditorState({
    createSnapshotId: profileId => `${profileId}-snapshot-${window.crypto.randomUUID()}`,
    defaultSnapshotName: () => t("ui.cookie.newSnapshot")
  });
  const settingsEditor = window.MaskPilotRuntimeSettingsState.createRuntimeSettingsState();
  const projectionState = window.MaskPilotProjectionState;
  const editorWrites = new Set();
  const destructiveWrites = new Set();
  const profileActions = window.MaskPilotProfileActionState.createProfileActionState();
  const viewReadSequences = new Map();
  const pendingViewReads = new Map();
  const viewRefresh = window.MaskPilotViewRefreshState.createViewRefreshState();
  let profileTransferUi;
  let deferredViewRenderTimer;
  let resourceNavigationSequence = 0;
  let shutdownFocus;

  function receiveDesktopShutdown(status) {
    profileTransferUi?.setUnavailable(status === "pending");
    const root = document.getElementById("app");
    if (status === "pending") shutdownFocus = document.activeElement;
    state.desktopShutdown = { status };
    root.inert = status === "pending";
    root.setAttribute("aria-busy", String(status === "pending"));
    root.setAttribute("data-desktop-shutdown", status);
    renderActionStatus();
    if (status === "failed" && shutdownFocus?.isConnected && document.hasFocus()) shutdownFocus.focus();
  }

  function isEditorSaving() { return editorWrites.has(state.drawer.sessionId); }
  function isEditorBusy() { return isEditorSaving() || state.drawer.resourceStatus === "loading"; }
  function canSaveEditor() {
    return !isEditorReadOnly(state.drawer.kind) && !isEditorBusy() && state.drawer.resourceStatus !== "error" && state.drawer.fields.configurationActions?.edit !== false;
  }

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

  function render() {
    const workspaceScroll = ["proxies", "fingerprints", "diagnostics", "logs", "audit", "settings"].includes(state.activeView) ? captureActiveViewScroll(state.activeView) : undefined;
    viewRefresh.clearDeferred();
    const root = document.getElementById("app");
    const activeView = getActiveView();
    const viewState = getViewState(activeView.id);
    const rows = viewState.rows;
    const selectedRow = rows.find((row) => row.id === state.selectedId) ?? rows[0];

    state.selectedId = selectedRow?.id ?? "";
    state.selectedIds = activeSelectedIds(activeView.id).filter((id) => rows.some((row) => row.id === id));
    state.selectedIdsView = activeView.id;

    if (activeView.id === "settings") settingsEditor.receive(rows);
    if (activeView.id === "browserStorage") prepareCookieEditor();
    const templates = getViewState("fingerprints").rows;
    const selectedTemplate = templates.find(row => row.id === state.selectedId) ?? templates[0];
    state.selectedTemplateId = selectedTemplate?.id || state.selectedTemplateId;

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
        ${renderEvidenceDialog()}
      </div>
    `;

    bindEvents();
    syncStatusPolling(activeView);
    restoreActiveViewScroll(workspaceScroll);
    syncEvidenceDialog();
  }

  function renderActionStatus() {
    const strip = document.querySelector(".status-strip");
    if (strip) strip.outerHTML = renderStatusStrip();
  }

  function isDirectProxy(row) {
    return String(row.type || "").toLowerCase() === "direct" || (!row.host && !row.port);
  }

  function isCheckableProxy(row) {
    return Boolean(row && !isDirectProxy(row) && row.host && row.port);
  }

  function prepareCookieEditor() {
    const profiles = getViewState("profiles").rows;
    const profile = profiles.find(row => row.id === state.activeCookieProfileId) ?? profiles.find(row => row.id === state.selectedId) ?? profiles[0];
    state.activeCookieProfileId = profile?.id || "";
    cookieEditor.activate(profile?.id || "profile-local", profile?.browserStorageId || "");
  }

  function receiveCookieProjections(rows, ticket) {
    for (const storage of rows) {
      if (!Array.isArray(storage.snapshots)) continue;
      const owners = storage.profileId ? [storage.profileId] : getViewState("profiles").rows.filter(profile => profile.browserStorageId === storage.id).map(profile => profile.id);
      for (const profileId of owners) cookieEditor.receiveProjection(profileId, storage.id, storage.snapshots.map(snapshotFromApi).filter(Boolean), ticket);
    }
  }

  function selectCookieProfile(profileId) {
    resourceNavigationSequence++;
    syncCookieRowsFromDom();
    state.activeCookieProfileId = profileId;
    state.cookieSearch = "";
  }

  function activeCookieSnapshot() {
    return cookieEditor.view().snapshot;
  }

  function cookieEditorIsVisible(origin, selectionRevision) {
    if (state.activeView !== "browserStorage") return false;
    const current = cookieEditor.view();
    return origin.contextKey === current.contextKey && (selectionRevision === undefined || selectionRevision === current.selectionRevision);
  }

  function snapshotFromApi(snapshot) {
    if (!snapshot || typeof snapshot !== "object") return undefined;
    return {
      id: String(snapshot.id || ""),
      name: String(snapshot.name || t("ui.cookie.snapshot")),
      cookies: Array.isArray(snapshot.cookies) ? snapshot.cookies.map(cookieFromApi) : []
    };
  }

  function cookieExtendedFields(cookie) {
    const fields = {};
    for (const key of ["partitionKey", "priority", "sameParty", "sourceScheme", "sourcePort"]) {
      if (cookie?.[key] !== undefined) fields[key] = key === "partitionKey" && cookie[key] && typeof cookie[key] === "object" ? { ...cookie[key] } : cookie[key];
    }
    return fields;
  }

  function cookieFromApi(cookie) {
    const flags = [
      cookie?.httpOnly ? "HttpOnly" : "",
      cookie?.secure ? "Secure" : "",
      cookie?.sameSite ? `SameSite=${cookie.sameSite}` : ""
    ].filter(Boolean).join("; ");
    return {
      ...cookieExtendedFields(cookie),
      name: String(cookie?.name || ""),
      value: String(cookie?.value || ""),
      domain: String(cookie?.domain || cookie?.url || ""),
      path: String(cookie?.path || "/"),
      expires: cookie?.expires === undefined ? "session" : String(cookie.expires),
      flags
    };
  }

  async function saveActiveCookieSnapshot(rows) {
    const activeStorage = activeCookieStorage();
    if (!activeStorage?.id) throw new Error("Active Browser Storage is missing.");
    const token = cookieEditor.beginSave(rows);
    setActionFeedback("browserStorage", token.snapshotId, "pending", "ui.state.loading");
    renderCookieActionStatus();
    let acknowledgementReceived = false;
    try {
      const response = await requestJson(`/v1/browser-storage/${encodeURIComponent(activeStorage.id)}/snapshots`, {
        method: "POST",
        body: JSON.stringify({ snapshot: { id: token.snapshotId, name: token.snapshot.name, ...capturedCookiePayload(token) } })
      });
      acknowledgementReceived = true;
      const saved = snapshotFromApi(response.snapshot);
      if (!saved) throw new Error("Browser Storage did not return the saved snapshot.");
      cookieEditor.completeSave(token, saved);
      return token;
    } catch (error) {
      cookieEditor.failSave(token);
      throw acknowledgementReceived ? unconfirmedReplyError(error) : error;
    }
  }

  function capturedCookiePayload(token) {
    return token.transfer.dirty
      ? { transfer: { format: token.transfer.format, origin: token.transfer.origin, text: token.transfer.text } }
      : { cookies: token.snapshot.cookies.map(cookieToApi) };
  }

  function cookieBufferPreview(editor) {
    if (editor.bufferDirty) return editor.bufferText;
    return editor.format === "json" ? JSON.stringify(editor.rows.map(cookieToApi), null, 2) : editor.previewStale ? "" : editor.bufferText;
  }

  async function convertActiveCookieTransfer(format) {
    if (!cookieEditor.view().actions.convert) return;
    syncCookieRowsFromDom();
    const token = cookieEditor.beginConvert();
    setActionFeedback("browserStorage", token.snapshotId, "pending", "ui.state.loading");
    renderCookieActionStatus();
    try {
      const response = await requestJson(`/v1/browser-storage/${encodeURIComponent(token.storageId)}/cookie-transfer`, {
        method: "POST", body: JSON.stringify({ ...capturedCookiePayload(token), format, origin: token.transfer.origin })
      });
      const result = response.transfer;
      if (!result || typeof result.text !== "string" || !Array.isArray(result.cookies)) throw new Error("Cookie conversion response is unavailable.");
      const applied = cookieEditor.completeConvert(token, { ...result, rows: result.cookies.map(cookieFromApi) });
      if (cookieEditorIsVisible(token, token.selectionRevision)) setActionFeedback("browserStorage", token.snapshotId, "ready", applied ? "ui.cookie.converted" : "ui.cookie.conversionStale");
    } catch (error) {
      cookieEditor.failConvert(token);
      if (cookieEditorIsVisible(token, token.selectionRevision)) {
        setActionFeedback("browserStorage", token.snapshotId, "failed", error?.status === 400 ? "ui.cookie.transferInvalid" : "ui.cookie.transferUnavailable");
        const current = cookieEditor.view();
        if (current.origin === token.transfer.origin && current.bufferText === (token.transfer.text ?? current.bufferText)) {
          const selector = error?.details?.field === "transfer.origin" ? "#cookie-origin" : "#cookie-buffer";
          const input = document.querySelector(selector);
          input?.setAttribute("aria-invalid", "true");
          if (!isUserEditingControl() || document.activeElement?.matches('[data-cookie-buffer-format]')) input?.focus();
        }
      }
    } finally {
      if (cookieEditorIsVisible(token, token.selectionRevision)) renderCookieActionStatus();
    }
  }

  async function deleteActiveCookieSnapshot(snapshot) {
    const activeStorage = activeCookieStorage();
    if (!activeStorage?.id || !snapshot?.id) throw new Error("Active Browser Storage snapshot is missing.");
    await requestJson(`/v1/browser-storage/${encodeURIComponent(activeStorage.id)}/snapshots/${encodeURIComponent(snapshot.id)}`, {
      method: "DELETE"
    });
  }

  async function renameActiveCookieSnapshot() {
    const token = cookieEditor.beginRename();
    setActionFeedback("browserStorage", token.snapshotId, "pending", "ui.state.loading");
    renderCookieActionStatus();
    try {
      const response = await requestJson(`/v1/browser-storage/${encodeURIComponent(token.storageId)}/snapshots/${encodeURIComponent(token.snapshotId)}`, {
        method: "PATCH", body: JSON.stringify({ snapshot: { name: token.snapshot.name } })
      });
      const saved = snapshotFromApi(response.snapshot);
      if (!saved) throw new Error("Browser Storage did not return the renamed snapshot.");
      cookieEditor.completeRename(token, saved);
    } catch (error) {
      cookieEditor.failRename(token);
      throw error;
    }
  }

  function renderCookieActionStatus(options = {}) {
    if (state.activeView !== "browserStorage") return;
    const editor = cookieEditor.view();
    document.querySelectorAll('.view.active [data-cookie-action]').forEach(button => {
      button.disabled = editor.actions[button.getAttribute("data-cookie-action")] === false;
    });
    document.querySelector('.view.active [data-cookie-snapshot]')?.setAttribute("aria-busy", String(editor.writePending));
    const feedback = document.querySelector('.view.active [data-cookie-action-feedback]');
    if (feedback) feedback.innerHTML = renderCookieActionFeedback();
    const runtimeActions = document.querySelector('.view.active [data-cookie-runtime-actions]');
    if (runtimeActions) {
      runtimeActions.innerHTML = renderCookieRuntimeActions();
      bindActionButtons(runtimeActions);
    }
    for (const [selector, html] of [
      ["#cookie-profile-summary", renderCookieSummary()],
      ["[data-cookie-current-pill]", renderCookieCurrentPill()],
      ["[data-cookie-steps]", renderCookieSteps()]
    ]) {
      const element = document.querySelector(`.view.active ${selector}`);
      if (element) element.innerHTML = html;
    }
    const selected = document.querySelector('.view.active [data-cookie-set-select]');
    if (selected && document.activeElement !== selected) selected.innerHTML = renderCookieSnapshotOptions();
    const name = document.getElementById("cookie-set-name");
    if (name && document.activeElement !== name) name.value = editor.snapshot.name;
    const buffer = document.getElementById("cookie-buffer");
    if (buffer) {
      if (!editor.bufferDirty && document.activeElement !== buffer) buffer.value = cookieBufferPreview(editor);
      buffer.disabled = editor.pending || (editor.format !== "json" && editor.previewStale && !editor.bufferDirty);
    }
    const format = document.querySelector('[data-cookie-buffer-format]');
    if (format) { format.disabled = !editor.actions.convert; format.value = editor.format; }
    document.querySelectorAll('[data-cookie-row-fields]').forEach(fieldset => { fieldset.disabled = editor.pending || editor.bufferDirty; });
    const rows = document.querySelector('.view.active #cookie-row-list');
    if (rows && !options.preserveRows && (options.replaceRows || !document.activeElement?.closest('[data-cookie-row]'))) {
      rows.innerHTML = renderCookieRowList();
      bindCookieRowEvents(rows);
    }
    renderActionStatus();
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
      ...cookieExtendedFields(cookie),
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

  function filterDiagnosticsRows(rows) {
    const filter = state.diagnosticsFilter;
    const filtered = !filter ? rows : rows.filter((row) => (row.statusKey?.split(".").pop() || "unverified") === filter);
    return filterEvidenceRows("diagnostics", filtered);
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

  function filterProfileRows(rows) {
    const query = (state.profileSearch || "").trim().toLowerCase();
    if (!query) return rows;
    const fields = ["id", "name", "fingerprintId", "fingerprintName", "proxyId", "proxyName", "browserStorageId", "browserStorageName", "runtimeSettingsId", "runtimeName"];
    return rows.filter(row => fields.some(field => String(row[field] ?? "").toLowerCase().includes(query)));
  }

  function applyProfileSearch(rows) {
    const visible = new Set(filterProfileRows(rows).map(row => row.id));
    for (const card of document.querySelectorAll("[data-profile-card]")) card.hidden = !visible.has(card.getAttribute("data-row-id"));
    const status = document.querySelector("[data-profile-search-status]");
    if (status) status.textContent = renderProfileSearchStatus(visible.size, rows.length);
    const empty = document.querySelector("[data-profile-search-empty]");
    if (empty) empty.hidden = rows.length === 0 || visible.size > 0;
  }

  function bindProfileSearch() {
    const input = document.querySelector('[data-search="profiles"]');
    if (!input) return;
    // Polling may replace projections while focused controls keep their rendered rows.
    const rows = getViewState("profiles").rows;
    const update = event => {
      state.profileSearch = event.target.value;
      applyProfileSearch(rows);
    };
    input.addEventListener("input", update);
    input.addEventListener("search", update);
  }

  function filterEvidenceRows(viewId, rows) {
    const query = (state.evidenceSearch[viewId] || "").trim().toLowerCase();
    if (!query) return rows;
    return rows.filter(row => {
      const detail = row.detailText || t(row.detailKey);
      const status = t(row.statusKey || "ui.status.unverified");
      const fields = viewId === "audit"
        ? [row.id, row.actor || row.name || t("ui.audit.actor"), row.action || detail, row.scope || row.profileId, status, row.updatedAt]
        : [row.id, row.name || t("ui.logs.launchEvent"), detail, status, row.updatedAt];
      return fields.some(value => String(value ?? "").toLowerCase().includes(query));
    });
  }

  function bindEvidenceSearch() {
    for (const input of document.querySelectorAll("[data-evidence-search]")) {
      const viewId = input.getAttribute("data-evidence-search");
      const rows = getViewState(viewId).rows;
      const update = event => {
        state.evidenceSearch[viewId] = event.target.value;
        const visible = new Set((viewId === "diagnostics" ? filterDiagnosticsRows(rows) : filterEvidenceRows(viewId, rows)).map(row => row.id));
        for (const row of document.querySelectorAll("[data-evidence-row]")) row.hidden = !visible.has(row.getAttribute("data-row-id"));
        const status = document.querySelector("[data-evidence-search-status]");
        if (status) status.textContent = renderEvidenceSearchStatus(visible.size, rows.length);
        const empty = document.querySelector("[data-evidence-search-empty]");
        if (empty) empty.hidden = rows.length === 0 || visible.size > 0;
        if (viewId === "diagnostics") {
          const count = document.querySelector("[data-evidence-summary] > div:last-child strong");
          if (count) count.textContent = String(visible.size);
        }
      };
      input.addEventListener("input", update);
      input.addEventListener("search", update);
    }
  }

  function filterFingerprintRows(rows) {
    const query = (state.fingerprintSearch || "").trim().toLowerCase();
    return query ? rows.filter(row => fingerprintSearchText(row).toLowerCase().includes(query)) : rows;
  }

  function bindFingerprintSearch() {
    const input = document.querySelector('[data-search="fingerprints"]');
    if (!input) return;
    const rows = getViewState("fingerprints").rows;
    const update = event => {
      state.fingerprintSearch = event.target.value;
      const visible = new Set(filterFingerprintRows(rows).map(row => row.id));
      for (const card of document.querySelectorAll("[data-template-list] .template-card")) card.hidden = !visible.has(card.getAttribute("data-row-id"));
      const status = document.querySelector("[data-fingerprint-search-status]");
      if (status) status.textContent = renderFingerprintSearchStatus(visible.size, rows.length);
      const empty = document.querySelector("[data-fingerprint-search-empty]");
      if (empty) empty.hidden = rows.length === 0 || visible.size > 0;
    };
    input.addEventListener("input", update);
    input.addEventListener("search", update);
  }

  function bindEvents() {
    bindFingerprintSearch();
    bindProfileSearch();
    bindEvidenceSearch();
    document.querySelectorAll("[data-view-target]").forEach((button) => {
      button.addEventListener("click", () => {
        if (!closeDrawer({ renderNow: false })) return;
        state.activeView = button.getAttribute("data-view-target");
        state.selectedId = "";
        state.selectedIds = [];
        state.selectedIdsView = state.activeView;
        render();
        loadActiveView();
      });
    });

    document.querySelectorAll("[data-row-id]").forEach((element) => {
      element.addEventListener("click", (event) => {
        if (["diagnostics", "logs", "audit"].includes(state.activeView) || event.target.closest("[data-inline-action], [data-profile-select], [data-resource-action], [data-report-select], [data-evidence-open]")) return;
        resourceNavigationSequence++;
        state.selectedId = element.getAttribute("data-row-id");
        render();
      });
    });

    document.querySelectorAll("[data-profile-select]").forEach((checkbox) => {
      checkbox.addEventListener("click", (event) => event.stopPropagation());
      checkbox.addEventListener("change", (event) => {
        event.stopPropagation();
        const profileId = checkbox.getAttribute("data-profile-select");
        const scroll = captureActiveViewScroll("profiles");
        resourceNavigationSequence++;
        state.selectedId = profileId;
        state.selectedIdsView = "profiles";
        state.selectedIds = checkbox.checked
          ? Array.from(new Set([...state.selectedIds, profileId]))
          : state.selectedIds.filter((id) => id !== profileId);
        render();
        restoreActiveViewScroll(scroll);
        Array.from(document.querySelectorAll("[data-profile-select]")).find(input => input.getAttribute("data-profile-select") === profileId)?.focus({ preventScroll: true });
      });
    });

    document.querySelectorAll("[data-proxy-select]").forEach((checkbox) => {
      checkbox.addEventListener("click", (event) => event.stopPropagation());
      checkbox.addEventListener("change", (event) => {
        event.stopPropagation();
        const proxyId = checkbox.getAttribute("data-proxy-select");
        resourceNavigationSequence++;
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
        Array.from(document.querySelectorAll("[data-report-select]")).find(input => input.getAttribute("data-report-select") === reportId)?.focus({ preventScroll: true });
      });
    });

    document.querySelectorAll("[data-evidence-open]").forEach(button => {
      button.addEventListener("click", event => {
        event.stopPropagation();
        openEvidenceDetail(button.getAttribute("data-evidence-view"), button.getAttribute("data-evidence-open"));
      });
    });
    document.querySelectorAll("[data-evidence-close]").forEach(button => button.addEventListener("click", closeEvidenceDialog));
    const evidenceDialog = document.querySelector("#evidence-dialog");
    evidenceDialog?.addEventListener("cancel", event => { event.preventDefault(); closeEvidenceDialog(); });
    evidenceDialog?.addEventListener("click", event => {
      if (event.target !== evidenceDialog) return;
      const rect = evidenceDialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) closeEvidenceDialog();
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

    document.querySelector("[data-settings-record]")?.addEventListener("change", event => {
      resourceNavigationSequence++;
      state.selectedId = event.target.value; render();
    });
    document.querySelector("[data-settings-form]")?.addEventListener("submit", event => { event.preventDefault(); saveRuntimeSettings(); });
    for (const input of document.querySelectorAll("[data-settings-form] input:not([readonly]), [data-settings-form] select, [data-settings-form] textarea")) {
      const capture = () => { settingsEditor.edit(selectedSettingsId(), input.name, input.value); input.removeAttribute("aria-invalid"); updateSettingsControls(); };
      input.addEventListener("input", capture); input.addEventListener("change", capture);
    }
    document.querySelector("[data-settings-revert]")?.addEventListener("click", () => { settingsEditor.revert(selectedSettingsId()); render(); });
    document.querySelector("[data-settings-save]")?.addEventListener("click", () => {
      saveRuntimeSettings();
    });

    document.querySelectorAll("[data-refresh-view]").forEach((button) => {
      button.addEventListener("click", () => {
        loadActiveView({ force: true });
      });
    });

    bindActionButtons();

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
        await openBoundResource({ kind, viewId, resourceId, profileId });
      });
    });

    document.querySelector("[data-toggle-quick-proxy]")?.addEventListener("click", toggleQuickProxy);

    document.querySelectorAll("[data-step]").forEach((button) => {
      button.addEventListener("click", () => {
        syncDrawerFieldsFromDom();
        state.wizardStep = button.getAttribute("data-step");
        render();
      });
    });

    document.querySelectorAll("[data-wizard-move]").forEach((button) => {
      button.addEventListener("click", () => {
        syncDrawerFieldsFromDom();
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
        syncDrawerFieldsFromDom();
        state.selectedCookieMode = button.getAttribute("data-cookie");
        state.dirtyEditor = true;
        render();
      });
    });

    document.querySelectorAll("[data-cookie-action]").forEach((button) => {
      button.addEventListener("click", () => {
        runCookieAction(button.getAttribute("data-cookie-action"));
      });
    });

    document.querySelector("[data-cookie-profile-select]")?.addEventListener("change", async event => {
      selectCookieProfile(event.target.value);
      render();
      await loadActiveView({ force: true });
    });

    document.querySelector("[data-cookie-set-select]")?.addEventListener("change", event => {
      syncCookieRowsFromDom();
      cookieEditor.selectSnapshot(event.target.value);
      render();
    });

    document.querySelector("[data-cookie-search]")?.addEventListener("input", (event) => {
      state.cookieSearch = event.target.value || "";
      const list = document.getElementById("cookie-row-list");
      if (list) {
        list.innerHTML = renderCookieRowList();
        bindCookieRowEvents(list);
      }
    });

    document.querySelector("[data-cookie-buffer]")?.addEventListener("input", event => {
      cookieEditor.editBuffer(event.target.value);
      event.target.setAttribute("aria-invalid", "false");
      renderCookieActionStatus();
    });

    document.querySelector("[data-cookie-buffer-format]")?.addEventListener("change", event => {
      convertActiveCookieTransfer(event.target.value);
    });
    document.getElementById("cookie-origin")?.addEventListener("input", event => {
      cookieEditor.editOrigin(event.target.value);
      event.target.setAttribute("aria-invalid", "false");
    });

    document.getElementById("cookie-set-name")?.addEventListener("input", event => {
      cookieEditor.renameSnapshot(event.target.value);
      event.target.setAttribute("aria-invalid", "false");
    });

    bindCookieRowEvents();

    document.querySelectorAll("[data-template-select]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        resourceNavigationSequence++;
        state.selectedTemplateId = button.getAttribute("data-template-select");
        state.selectedId = state.selectedTemplateId;
        runAction("fingerprint.edit");
      });
    });

    document.querySelector("[data-template-create]")?.addEventListener("click", () => {
      openDrawer("fingerprint", { id: "", name: "" });
    });

    document.querySelectorAll("[data-template-duplicate]").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        const row = getViewState("fingerprints").rows.find((entry) => entry.id === button.getAttribute("data-template-duplicate"));
        if (!window.MaskPilotFingerprintEditor.hasSavedSchema(row?.schema)) {
          state.actionState = { status: "failed", messageKey: "ui.editor.resourcesUnavailable" }; renderActionStatus(); return;
        }
        openDrawer("fingerprint", { ...row, id: "", name: `${row.name} Copy` });
      });
    });

    document.querySelectorAll("[data-editor-close]").forEach((button) => {
      button.addEventListener("click", () => closeDrawer());
    });
    document.querySelector("[data-editor-retry-options]")?.addEventListener("click", () => { void loadEditorOptions(state.drawer.sessionId); });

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
      document.getElementById(`editor-${name}-error`)?.remove();
      if (event.target.getAttribute("aria-describedby") === `editor-${name}-error`) event.target.removeAttribute("aria-describedby");
    });

    document.querySelector('[data-editor-kind="fingerprint"] [name="mobileMode"]')?.addEventListener("change", syncFingerprintMode);

    document.querySelector('[data-editor-kind="profile"] [name="fingerprintId"]')?.addEventListener("change", event => {
      syncDrawerFieldsFromDom();
      const selected = getViewState("fingerprints").rows.find(row => row.id === event.target.value);
      const summary = document.querySelector("[data-fingerprint-bound-schema]");
      if (summary) summary.textContent = selected?.schema ? JSON.stringify(selected.schema, null, 2) : t("ui.fingerprint.projectionUnavailable");
    });

    document.querySelector("[data-profile-randomize]")?.addEventListener("click", () => {
      const form = document.querySelector('[data-editor-kind="profile"]');
      const stamp = String(Date.now()).slice(-5);
      const name = form?.querySelector('[name="name"]');
      const platform = form?.querySelector('[name="platformLabel"]');
      const login = form?.querySelector('[name="loginUsername"]');
      if (name) name.value = `Profile ${stamp}`;
      if (platform) platform.value = "Amazon";
      if (login) login.value = `account-${stamp}@example.test`;
      syncDrawerFieldsFromDom();
      state.validationErrors = {};
      state.dirtyEditor = true;
    });
  }

  function bindCookieRowEvents(root = document) {
    root.querySelectorAll("[data-cookie-row] input, [data-cookie-row] select").forEach(field => {
      const sync = () => { syncCookieRowsFromDom(); renderCookieActionStatus({ preserveRows: true }); };
      field.addEventListener("input", sync);
      field.addEventListener("change", sync);
    });
    root.querySelectorAll("[data-cookie-remove]").forEach(button => {
      button.addEventListener("click", () => {
        syncCookieRowsFromDom();
        const rows = cookieEditor.view().rows;
        rows.splice(Number(button.getAttribute("data-cookie-remove")), 1);
        cookieEditor.editRows(rows);
        renderCookieActionStatus({ replaceRows: true });
      });
    });
  }

  function bindActionButtons(root = document) {
    root.querySelectorAll("[data-action]").forEach(button => {
      button.addEventListener("click", () => runAction(button.getAttribute("data-action"), {
        storageId: button.getAttribute("data-storage-id") || "",
        cookieFormat: document.querySelector("[data-cookie-buffer-format]")?.value || "json"
      }));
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
    if (cookieEditor.view().bufferDirty) return;
    const nextRows = cookieEditor.view().rows;
    rows.forEach((row) => {
      const index = Number(row.getAttribute("data-cookie-row"));
      nextRows[index] = {
        ...nextRows[index],
        name: row.querySelector('[name="name"]')?.value || "",
        value: row.querySelector('[name="value"]')?.value || "",
        domain: row.querySelector('[name="domain"]')?.value || "",
        path: row.querySelector('[name="path"]')?.value || "/",
        expires: row.querySelector('[name="expires"]')?.value || "",
        flags: row.querySelector('[name="flags"]')?.value || ""
      };
    });
    cookieEditor.editRows(nextRows);
  }

  async function runCookieAction(action) {
    if (state.activeView !== "browserStorage" || getViewState("browserStorage").status === "loading") return;
    if (cookieEditor.view().actions[action] === false) return;
    syncCookieRowsFromDom();
    const origin = cookieEditor.view();
    if (action === "deleteSnapshot" && (!["ready", "idle"].includes(getViewState("browserStorage").status)
      || !confirmDestructiveAction("ui.confirm.deleteSnapshot", origin.snapshot))) return;
    let selectionRevision = origin.selectionRevision;
    let targetSnapshotId = origin.activeSnapshotId;
    try {
      if (action === "add") cookieEditor.editRows([{ name: "", value: "", domain: "", path: "/", expires: "", flags: "" }, ...origin.rows]);
      if (action === "revert") cookieEditor.revert();
      if (action === "save") {
        await saveActiveCookieSnapshot();
      }
      if (action === "convert") { await convertActiveCookieTransfer(cookieEditor.view().format); return; }
      if (action === "deleteSnapshot") {
        const token = cookieEditor.beginDelete();
        setActionFeedback("browserStorage", token.snapshotId, "pending", "ui.state.loading");
        renderCookieActionStatus();
        try {
          if (token.persisted) await deleteActiveCookieSnapshot(token.snapshot);
          cookieEditor.completeDelete(token);
        } catch (error) {
          cookieEditor.failDelete(token);
          throw error;
        }
      }
      if (action === "new") {
        cookieEditor.newSnapshot();
        selectionRevision = cookieEditor.view().selectionRevision;
        targetSnapshotId = cookieEditor.view().activeSnapshotId;
        render();
        await saveActiveCookieSnapshot();
      }
      if (action === "rename") {
        cookieEditor.renameSnapshot(document.getElementById("cookie-set-name")?.value ?? "");
        await renameActiveCookieSnapshot();
      }
      if (["save", "rename", "new", "deleteSnapshot"].includes(action)) {
        state.viewStates.browserStorage = { ...getViewState("browserStorage"), status: "idle" };
        if (!cookieEditorIsVisible(origin, selectionRevision)) return;
        state.actionState = { status: "ready", messageText: t("ui.cookie.saved") };
        setActionFeedback("browserStorage", activeCookieSnapshot().id, "ready", state.actionState.messageText, { text: true });
      }
    } catch (error) {
      if (!cookieEditorIsVisible(origin, selectionRevision)) return;
      const invalidName = error?.details?.field === "snapshot.name" && cookieEditor.view().snapshot.name === origin.snapshot.name;
      const uncertain = isRequestUncertain(error);
      const messageKey = invalidName ? "ui.cookie.snapshotNameInvalid" : action === "rename" ? typeof error?.status === "number" && error.status < 500 ? "ui.cookie.renameRejected" : "ui.cookie.renameUncertain" : ["save", "new"].includes(action) && uncertain ? "ui.cookie.saveUncertain" : action === "deleteSnapshot" && uncertain ? "ui.state.actionUnconfirmed" : error?.details?.field?.startsWith("transfer") ? "ui.cookie.transferInvalid" : "ui.state.actionFailed";
      const messageText = invalidName ? t(messageKey).replace("{limit}", String(error.details.maxLength)) : undefined;
      state.actionState = { status: "failed", ...(messageText ? { messageText } : { messageKey }) };
      setActionFeedback("browserStorage", targetSnapshotId, "failed", messageText || messageKey, { text: Boolean(messageText) });
      if (invalidName) {
        const input = document.getElementById("cookie-set-name");
        input?.setAttribute("aria-invalid", "true");
        if (!isUserEditingControl()) input?.focus();
      }
      if (error?.details?.field?.startsWith("transfer") && cookieEditor.view().bufferText === origin.bufferText && cookieEditor.view().origin === origin.origin) {
        const input = document.querySelector(error.details.field === "transfer.origin" ? "#cookie-origin" : "#cookie-buffer");
        input?.setAttribute("aria-invalid", "true");
        if (!isUserEditingControl()) input?.focus();
      }
    }
    if (["add", "revert"].includes(action)) renderCookieActionStatus({ replaceRows: true });
    else if (cookieEditorIsVisible(origin, selectionRevision) && cookieEditor.view().activeSnapshotId === targetSnapshotId && isUserEditingControl()) renderCookieActionStatus();
    else render();
  }

  function isStoppableProfile(row) {
    return row?.availableActions?.includes("stop") === true;
  }

  async function openBoundResource({ kind, viewId, resourceId, profileId }) {
    if (!closeDrawer({ renderNow: false })) return;
    if (kind === "browserStorage") selectCookieProfile(profileId);
    const navigation = ++resourceNavigationSequence;
    state.activeView = viewId;
    state.selectedId = resourceId;
    state.selectedIds = [];
    state.selectedIdsView = viewId;
    render();
    await loadActiveView({ viewId, force: true, silent: true });
    if (navigation !== resourceNavigationSequence || state.activeView !== viewId || state.drawer.status === "open") return;
    const loaded = getViewState(viewId), loadedRow = loaded.rows.find(row => row.id === resourceId);
    if (loaded.status !== "ready" || !loadedRow) {
      state.actionState = { status: "failed", messageKey: "ui.editor.resourcesUnavailable" };
      renderActionStatus();
      return;
    }
    state.selectedId = resourceId;
    openDrawer(kind, loadedRow, profileId);
  }

  function isStartableProfile(row) {
    return row?.availableActions?.includes("launch") === true;
  }

  async function loadActiveView(options = {}) {
    const viewId = options.viewId || state.activeView;
    if (options.automatic && pendingViewReads.has(viewId)) return;
    pendingViewReads.set(viewId, (pendingViewReads.get(viewId) || 0) + 1);
    try { await readActiveView(options); }
    finally {
      const count = (pendingViewReads.get(viewId) || 1) - 1;
      if (count) pendingViewReads.set(viewId, count);
      else pendingViewReads.delete(viewId);
    }
  }

  async function readActiveView(options = {}) {
    const activeView = options.viewId ? model.views.find(view => view.id === options.viewId) : getActiveView();
    if (!activeView || (!options.force && getViewState(activeView.id).status === "ready")) return;
    const readSequence = (viewReadSequences.get(activeView.id) || 0) + 1;
    viewReadSequences.set(activeView.id, readSequence);

    if (!options.silent) {
      state.viewStates[activeView.id] = { ...getViewState(activeView.id), status: "loading", errorKey: "" };
      render();
    }

    try {
      const cookieRead = activeView.id === "browserStorage" ? cookieEditor.beginProjectionRead() : undefined;
      const cookieContext = activeView.id === "browserStorage" ? cookieEditor.view() : undefined;
      const rows = await enrichProjectionRows(activeView, await readProjectionRows(activeView), cookieContext);
      if (viewReadSequences.get(activeView.id) !== readSequence) return;
      if (activeView.id === "browserStorage") receiveCookieProjections(rows, cookieRead);
      if (activeView.id === "settings") settingsEditor.receive(rows);
      state.viewStates[activeView.id] = projectionState.received(rows);
    } catch (error) {
      if (viewReadSequences.get(activeView.id) !== readSequence) return;
      state.viewStates[activeView.id] = projectionState.failed(getViewState(activeView.id), error);
    }

    const shouldRender = state.activeView === activeView.id && !(options.silent && (state.drawer.status === "open" || state.evidenceDialog || isUserEditingControl()));
    const scrollSnapshot = shouldRender && options.silent ? captureActiveViewScroll(activeView.id) : undefined;
    if (shouldRender) {
      if (options.silent && viewRefresh.isPointerActive()) {
        viewRefresh.defer(activeView.id);
        return;
      }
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
      scrollLeft: view.scrollLeft,
      tableScrollLeft: viewId === "proxies" ? view.querySelector(".table-scroll")?.scrollLeft : undefined
    };
  }

  function restoreActiveViewScroll(snapshot) {
    if (!snapshot) return;
    const view = document.querySelector(`.view.active[data-view="${cssEscapeValue(snapshot.viewId)}"]`);
    if (!view) return;
    view.scrollTop = Math.min(snapshot.scrollTop, Math.max(0, view.scrollHeight - view.clientHeight));
    view.scrollLeft = Math.min(snapshot.scrollLeft, Math.max(0, view.scrollWidth - view.clientWidth));
    if (snapshot.tableScrollLeft !== undefined) {
      const table = view.querySelector(".table-scroll");
      if (table) table.scrollLeft = Math.min(snapshot.tableScrollLeft, Math.max(0, table.scrollWidth - table.clientWidth));
    }
  }

  function cssEscapeValue(value) {
    return window.CSS?.escape ? window.CSS.escape(String(value)) : String(value).replaceAll('"', '\\"');
  }

  function isUserEditingControl() {
    const active = document.activeElement;
    if (!active || active === document.body) return false;
    return Boolean(active.closest("input, select, textarea, [contenteditable='true']")
      || active.closest('[data-evidence-open], [data-action="diagnostics.compare"]'));
  }

  function scheduleDeferredViewRender() {
    if (deferredViewRenderTimer !== undefined) return;
    // Native mouseup/click must finish before replacing their original control.
    deferredViewRenderTimer = window.setTimeout(() => {
      deferredViewRenderTimer = undefined;
      const blocked = state.drawer.status === "open" || state.evidenceDialog || isUserEditingControl() || state.desktopShutdown?.status === "pending";
      if (!viewRefresh.take(state.activeView, blocked)) return;
      const scroll = captureActiveViewScroll(state.activeView);
      render(); restoreActiveViewScroll(scroll);
    }, 0);
  }

  function trackViewPointerInteractions() {
    document.addEventListener("pointerdown", event => {
      if (event.isTrusted && document.getElementById("app").contains(event.target)) viewRefresh.beginPointer(event.pointerId);
    }, true);
    for (const type of ["pointerup", "pointercancel"]) document.addEventListener(type, event => {
      if (!event.isTrusted) return;
      viewRefresh.endPointer(event.pointerId); scheduleDeferredViewRender();
    }, true);
    const cancel = () => { viewRefresh.cancelPointers(); scheduleDeferredViewRender(); };
    window.addEventListener("blur", cancel);
    document.addEventListener("visibilitychange", () => { if (document.hidden) cancel(); });
  }

  async function readProjectionRows(view) {
    const endpoint = resolveViewEndpoint(view.id);
    const payload = await requestJson(endpoint, { method: "GET" });
    return normalizeProjectionRows(projectionState.listPayload(payload));
  }

  async function enrichProjectionRows(view, rows, cookieContext) {
    if (view.id !== "browserStorage") return rows;
    const selected = rows.find(row => row.id === cookieContext.storageId && (!row.profileId || row.profileId === cookieContext.profileId));
    if (!selected) return rows;
    const detail = await requestJson(`/v1/browser-storage/${encodeURIComponent(selected.id)}`, { method: "GET" });
    if (!Array.isArray(detail?.browserStorage?.snapshots)) throw new Error("Browser Storage snapshots are unavailable.");
    return rows.map(row => row.id === selected.id ? { ...row, snapshots: detail.browserStorage.snapshots, initialization: detail.browserStorage.initialization } : row);
  }

  function confirmDestructiveAction(messageKey, target) {
    if (!target?.id) return false;
    try {
      if (typeof window.confirm === "function") {
        const values = { name: target.name || target.id, id: target.id };
        const message = t(messageKey).replace(/\{(name|id)\}/gu, (_, key) => values[key]);
        return window.confirm(message) === true;
      }
    } catch {}
    state.actionState = { status: "failed", messageKey: "ui.confirm.unavailable" };
    renderActionStatus();
    return false;
  }

  async function runAction(actionId, options = {}) {
    if (actionId === "profile.import" || actionId === "profile.export") {
      if (profileActions.isPending() || getViewState("profiles").status !== "ready") return;
      const row = getViewState("profiles").rows.find(item => item.id === state.selectedId);
      if (actionId === "profile.export" && row?.configurationActions?.bindResources !== true) return;
      profileTransferUi ??= window.MaskPilotProfileTransferUi.createProfileTransferUi({ requestJson, t, isRequestUncertain,
        async onImported(id) {
          for (const viewId of ["fingerprints", "proxies", "browserStorage", "settings"]) state.viewStates[viewId] = { ...getViewState(viewId), status: "idle" };
          await loadActiveView({ viewId: "profiles", force: true, silent: true });
          state.selectedId = id; render();
        }
      });
      await profileTransferUi.open(actionId === "profile.export" ? "export" : "import", row); return;
    }
    if (actionId === "settings.update") { await saveRuntimeSettings(); return; }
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

    if (/^profile\.(?:delete|start|stop|diagnose|batchStart|batchStop|batchDiagnose)$/u.test(action.id)) {
      await runProfileRuntimeAction(action, selectedRow);
      return;
    }

    const deleting = ["proxy.delete", "fingerprint.delete"].includes(action.id);
    const destructiveKey = `${action.id}:${selectedRow?.id}`;
    if (deleting) {
      if (!selectedRow || getViewState(activeView.id).status !== "ready" || destructiveWrites.has(destructiveKey)) return;
      if (!confirmDestructiveAction(action.id === "fingerprint.delete" ? "ui.confirm.deleteFingerprint" : "ui.confirm.deleteProxy", selectedRow)) return;
      destructiveWrites.add(destructiveKey);
      state.actionState = { status: "loading", messageKey: "ui.state.loading" };
      render();
    }
    try {
      const selectedRows = action.batch
        ? activeSelectedIds(activeView.id).map((id) => rows.find((row) => row.id === id)).filter(Boolean)
        : [selectedRow].filter(Boolean);
      const targetRows = action.id === "proxy.batchCheck" ? selectedRows.filter(isCheckableProxy) : selectedRows;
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
      state.viewStates[activeView.id] = { ...getViewState(activeView.id), status: "idle" };
      await loadActiveView({ ...(deleting ? { viewId: activeView.id } : {}), force: true, silent: true, automatic: !deleting });
    } catch (error) {
      const messageKey = error?.details?.reason === "resource-in-use" ? "ui.editor.resourceInUse" : isRequestUncertain(error) ? "ui.state.actionUnconfirmed" : "ui.state.actionFailed";
      state.actionState = { status: "failed", messageKey };
      if (selectedRow) setActionFeedback(activeView.id === "profiles" ? "profile" : activeView.id, selectedRow.id, "failed", messageKey);
    } finally {
      if (deleting) destructiveWrites.delete(destructiveKey);
    }

    if (!deleting || (state.activeView === activeView.id && state.drawer.status !== "open" && !isUserEditingControl())) render();
    else renderActionStatus();
  }

  async function runProfileRuntimeAction(action, selectedRow) {
    if (profileActions.isPending() || getViewState("profiles").status !== "ready") return;
    const selection = () => JSON.stringify([state.selectedId, activeSelectedIds("profiles")]);
    const originalSelection = selection();
    const rows = getViewState("profiles").rows;
    const targets = action.batch
      ? activeSelectedIds("profiles").map(id => rows.find(row => row.id === id)).filter(Boolean)
      : [selectedRow].filter(Boolean);
    const launching = ["profile.start", "profile.batchStart"].includes(action.id);
    const stopping = ["profile.stop", "profile.batchStop"].includes(action.id);
    const deleting = action.id === "profile.delete";
    if (deleting && (!selectedRow || selectedRow.configurationActions?.delete !== true
      || !confirmDestructiveAction("ui.confirm.deleteProfile", selectedRow))) return;
    const token = profileActions.begin(action.id, targets.map(row => ({
      id: row.id, name: row.name,
      eligible: deleting ? row.configurationActions?.delete === true : launching ? isStartableProfile(row) : stopping ? isStoppableProfile(row) : true
    })));
    if (!token) return;

    const operationId = `profile-action-${token.sequence}`;
    const responses = [];
    if (state.actionFeedback.scope === "profile" && targets.some(row => row.id === state.actionFeedback.targetId)) {
      state.actionFeedback = { scope: "", targetId: "", status: "", messageText: "", messageKey: "" };
    }
    state.actionState = { status: "loading", messageKey: "ui.profileActions.running", operationId };
    render();
    for (const row of targets) {
      if (!profileActions.start(token, row.id)) continue;
      if (state.activeView === "profiles" && state.drawer.status !== "open" && !isUserEditingControl()) render();
      try {
        const response = await requestJson(resolveEndpoint(action.endpoint, row), { method: action.method || "POST" });
        responses.push(response);
        const known = deleting
          ? response?.result?.id === row.id && response.result.status === "deleted" ? "succeeded" : "uncertain"
          : receiveProfileCommand(row.id, response?.profile, launching ? "running" : stopping ? "stopped" : undefined);
        profileActions.settle(token, row.id, known ?? "succeeded");
      } catch (error) {
        const known = receiveProfileCommand(row.id, error?.profile, launching ? "running" : stopping ? "stopped" : undefined, error?.details?.unavailableFields);
        profileActions.settle(token, row.id, known ?? (error?.details?.commandResult === "known" || error?.details?.outcome === "uncertain" || typeof error?.status !== "number" ? "uncertain" : "failed"));
      }
    }
    const result = profileActions.view();
    const failed = result.items.some(item => ["failed", "uncertain"].includes(item.status));
    if (launching || deleting) state.viewStates.browserStorage = { ...getViewState("browserStorage"), status: "idle" };
    if (deleting) state.viewStates.proxies = { ...getViewState("proxies"), status: "idle" };
    if (responses.some(response => response?.report)) {
      state.viewStates.diagnostics = { ...getViewState("diagnostics"), status: "idle" };
    }
    if (state.actionState.operationId === operationId) {
      state.actionState = { status: failed ? "failed" : "ready", messageKey: failed ? "ui.profileActions.checkResults" : "ui.profileActions.completed", operationId };
    }
    if (!action.batch && targets[0] && state.activeView === "profiles") {
      setActionFeedback("profile", targets[0].id, failed ? "failed" : "ready", failed ? "ui.state.actionFailed" : "ui.profileActions.completed");
    }
    await loadActiveView({ viewId: "profiles", force: true, silent: true, preserveRowsOnError: true });
    profileActions.finish(token);
    if (getViewState("profiles").status !== "ready" && state.actionState.operationId === operationId) {
      state.actionState = { status: "failed", messageKey: "ui.profileActions.refreshRequired", operationId };
    }
    const canRender = state.activeView === "profiles" && state.drawer.status !== "open" && !isUserEditingControl();
    if (!failed && responses.length && !launching && !stopping && !deleting && canRender && selection() === originalSelection) {
      showDiagnosticsRunResults(responses);
      render();
    } else if (canRender) render();
    renderActionStatus();
  }

  function showDiagnosticsRunResults(responses) {
    const reportRows = responses
      .flatMap((response) => normalizeProjectionRows(response?.report ? { items: [response.report] } : response))
      .filter((row) => row.id);
    const currentRows = getViewState("diagnostics").rows;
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
      state.evidenceDialog = { viewId: "diagnostics", rowId: reportRows[0].id, mode: "detail" };
      setActionFeedback("diagnostics", reportRows[0].id, "ready", t("ui.diagnostics.generated").replace("{name}", reportRows[0].name), { text: true });
    }
  }

  function receiveProfileCommand(profileId, profile, expectedStatus, unavailableFields = []) {
    const previous = getViewState("profiles"), row = previous.rows.find(row => row.id === profileId);
    const known = projectProfileCommand(row, profile, expectedStatus, Array.isArray(unavailableFields) ? unavailableFields : []);
    if (!known) return undefined;
    viewReadSequences.set("profiles", (viewReadSequences.get("profiles") || 0) + 1);
    state.viewStates.profiles = { ...previous, rows: previous.rows.map(row => row.id === profileId ? known.row : row) };
    return known.outcome;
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
      if (selectedRows.length < 2) return;
      state.evidenceDialog = { viewId: "diagnostics", mode: "compare" };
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
      query: state.evidenceSearch.diagnostics || "",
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
    if (state.activeView !== "browserStorage" || getViewState("browserStorage").status === "loading") return;
    const action = model.actions.find(entry => entry.id === actionId);
    if (!action || action.status !== "active" || storageId !== activeCookieStorage()?.id || cookieEditor.view().pending || cookieEditor.view().writePending) return;
    syncCookieRowsFromDom();
    const origin = cookieEditor.view();
    if (actionId === "browserStorage.clear" && (!["ready", "idle"].includes(getViewState("browserStorage").status)
      || !confirmDestructiveAction("ui.confirm.clearCookies", { id: storageId,
        name: `${getViewState("profiles").rows.find(row => row.id === origin.profileId)?.name || origin.profileId} (${origin.profileId})` }))) return;
    const token = cookieEditor.beginRuntime();
    const operationId = `cookie-runtime-${token.sequence}`;
    let outcome = { status: "ready", messageKey: "ui.cookie.liveCompleted" };
    let mutationStarted = false;
    let acknowledgementReceived = false;
    setActionFeedback("browserStorage", origin.activeSnapshotId, "pending", "ui.state.loading");
    state.actionState = { status: "loading", messageKey: "ui.state.loading", operationId };
    render();
    try {
      let body = storageActionBody(actionId, {});
      let importedRows;
      if (actionId === "browserStorage.importCookies") {
        body = capturedCookiePayload(token);
        const prepared = await requestJson(`/v1/browser-storage/${encodeURIComponent(token.storageId)}/cookie-transfer`, {
          method: "POST", body: JSON.stringify({ ...body, format: "json" })
        });
        if (!Array.isArray(prepared.transfer?.cookies)) throw new Error("Validated Cookie transfer is unavailable.");
        body = { cookies: prepared.transfer.cookies };
        importedRows = prepared.transfer.cookies.map(cookieFromApi);
      }
      mutationStarted = true;
      const response = await requestJson(resolveEndpoint(action.endpoint, { id: storageId }), { method: "POST", body: JSON.stringify(body) });
      acknowledgementReceived = true;
      if (importedRows) cookieEditor.acceptImport(token, importedRows);
      if (actionId === "browserStorage.exportCookies") {
        const exported = snapshotFromApi(response.result);
        if (!exported) throw new Error("Cookie export did not return a snapshot.");
        cookieEditor.acceptExport(token, exported, response.result.transfer);
        state.viewStates.browserStorage = { ...getViewState("browserStorage"), status: "idle" };
      }
      if (cookieEditorIsVisible(origin)) setActionFeedback("browserStorage", activeCookieSnapshot().id, "ready", "ui.cookie.liveCompleted");
    } catch (error) {
      const reason = error instanceof SyntaxError ? t("ui.cookie.invalidJson") : error instanceof Error ? error.message : "";
      outcome = { status: "failed", messageText: mutationStarted && (acknowledgementReceived || isRequestUncertain(error)) ? t("ui.state.actionUnconfirmed") : `${t("ui.cookie.liveFailed")} ${reason}` };
      if (cookieEditorIsVisible(origin)) setActionFeedback("browserStorage", origin.activeSnapshotId, "failed", outcome.messageText, { text: true });
    } finally {
      cookieEditor.finishRuntime(token);
      if (state.actionState.operationId === operationId) state.actionState = outcome;
      if (cookieEditorIsVisible(origin)) render();
    }
  }

  function storageActionBody(actionId, options) {
    if (!actionId.startsWith("browserStorage.")) return undefined;
    syncCookieRowsFromDom();
    if (actionId === "browserStorage.importCookies") {
      return {
        cookies: cookieEditor.view().rows,
        format: options.cookieFormat || "json",
        source: "desktop-ui"
      };
    }
    if (actionId === "browserStorage.exportCookies") {
      return {
        format: cookieEditor.view().format,
        origin: cookieEditor.view().origin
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

  function selectedSettingsId() { return document.querySelector("[data-settings-form]")?.getAttribute("data-settings-id") || ""; }

  function canSaveSettings(id) {
    const editor = settingsEditor.view(id);
    return getViewState("settings").status === "ready" && editor?.canEdit === true && editor.dirty && !editor.pending;
  }

  function updateSettingsControls() {
    const editor = settingsEditor.view(selectedSettingsId()); if (!editor) return;
    const available = getViewState("settings").status === "ready";
    const fieldset = document.querySelector("[data-settings-fields]");
    if (fieldset) fieldset.disabled = editor.pending || !editor.canEdit || !available;
    for (const save of document.querySelectorAll('[data-settings-save], [data-action="settings.update"]')) save.disabled = !canSaveSettings(editor.id);
    const revert = document.querySelector("[data-settings-revert]");
    if (revert) revert.disabled = !editor.dirty || editor.pending;
    const feedback = document.querySelector("[data-settings-feedback]");
    if (feedback) { feedback.textContent = editor.feedback ? t(`ui.settings.${editor.feedback}`) : ""; feedback.setAttribute("data-status", editor.feedback); }
  }

  async function saveRuntimeSettings() {
    const id = selectedSettingsId();
    if (getViewState("settings").status !== "ready") return;
    const token = settingsEditor.begin(id); updateSettingsControls();
    if (!token) { if (settingsEditor.view(id)?.field === "repairJson") document.querySelector('[name="repairJson"]')?.focus(); return; }
    let failure;
    try {
      const response = await requestJson(`/v1/runtime-settings/${encodeURIComponent(token.id)}`, {
        method: "PATCH", body: JSON.stringify({ runtimeSettings: token.patch })
      });
      const row = response.runtimeSettings;
      settingsEditor.settle(token, row);
      if (settingsEditor.view(token.id)?.feedback === "saved") {
        viewReadSequences.set("settings", (viewReadSequences.get("settings") || 0) + 1);
        const rows = getViewState("settings").rows.map(existing => existing.id === token.id ? normalizeProjectionRows({ items: [row] })[0] : existing);
        state.viewStates.settings = { status: "ready", rows, errorKey: "" };
      }
    } catch (error) { failure = error; settingsEditor.settle(token, undefined, error); }
    // A request receipt cannot navigate, refresh another context or replace a newer editor/focused control.
    if (state.activeView !== "settings" || selectedSettingsId() !== token.id || state.drawer.status === "open") return;
    const editor = settingsEditor.view(token.id);
    if (!isUserEditingControl() && editor.feedback === "saved") render();
    else updateSettingsControls();
    if (failure?.status === 400) {
      const field = editor.repair ? "repairJson" : { "paths.userDataRoot": "userDataRoot", "paths.downloadRoot": "downloadRoot", "paths.productExecutablePath": "productExecutablePath" }[editor.field] ?? (editor.field.startsWith("launchArgs.extraArgs") ? "extraArgs" : editor.field);
      const input = document.querySelector(`[data-settings-form] [name="${cssEscapeValue(field)}"]`);
      if (input) { input.setAttribute("aria-invalid", "true"); input.focus(); }
    }
  }

  function resolveViewEndpoint(viewId) {
    const view = model.views.find((entry) => entry.id === viewId) ?? getActiveView();
    return model.projectionEndpoints?.[view.resource] || `${model.api.namespace}/${view.resource}`;
  }

  function openDrawer(kind, row, sourceProfileId = "") {
    if (!row) row = createDraftRow(kind);
    if (kind === "fingerprint" && row.id && !window.MaskPilotFingerprintEditor.hasSavedSchema(row.schema)) {
      state.actionState = { status: "failed", messageKey: "ui.editor.resourcesUnavailable" }; renderActionStatus(); return;
    }
    if (kind === "profile" && row.configurationActions?.edit === false) return;
    resourceNavigationSequence++;
    state.wizardStep = "account";
    state.selectedCookieMode = kind === "profile" && row.id ? "unchanged" : "clean";
    state.drawer = {
      status: "open",
      kind,
      rowId: row.id,
      sessionId: window.crypto.randomUUID(),
      resourceStatus: kind === "profile" ? "loading" : "ready",
      sourceProfileId,
      originalFingerprintSchema: kind === "fingerprint" ? row.schema : undefined,
      originalFingerprintTemplateId: kind === "fingerprint" ? row.templateId : undefined,
      fields: {
        ...(kind === "fingerprint" ? window.MaskPilotFingerprintEditor.project(row.schema) : {}),
        schemaMetadataFields: kind === "fingerprint" ? row.schemaMetadataFields : undefined,
        id: row.id || `${kind}-${window.crypto.randomUUID()}`,
        name: row.name,
        groupLabel: row.groupLabel || "",
        platformLabel: row.platformLabel || "",
        loginUsername: row.loginUsername || "",
        notes: row.notes || "",
        startupUrl: row.startupUrl || "",
        fingerprintId: row.fingerprintId,
        proxyId: row.proxyId,
        proxyName: row.proxyName,
        proxyType: row.proxyType,
        configurationActions: row.configurationActions,
        browserStorageId: row.browserStorageId,
        runtimeSettingsId: row.runtimeSettingsId,
        type: row.type,
        host: row.host,
        port: row.port
      }
    };
    state.drawer.originalFields = { ...state.drawer.fields, proxySelection: row.proxyId || "" };
    render();
    if (kind === "fingerprint") {
      const form = document.querySelector('#asset-drawer.open [data-editor-form]');
      if (form) state.drawer.initialFingerprintInputs = { ...state.drawer.fields, ...Object.fromEntries(new FormData(form).entries()) };
    }
    if (kind === "profile") void loadEditorOptions(state.drawer.sessionId);
  }

  async function loadEditorOptions(sessionId) {
    if (state.drawer.sessionId !== sessionId || state.drawer.status !== "open") return;
    state.drawer.resourceStatus = "loading";
    render();
    try {
      const ids = ["proxies", "fingerprints"];
      const rows = await Promise.all(ids.map(id => readProjectionRows(model.views.find(view => view.id === id))));
      ids.forEach((id, index) => { state.viewStates[id] = { status: "ready", rows: rows[index], errorKey: "" }; });
      if (state.drawer.sessionId === sessionId) state.drawer.resourceStatus = "ready";
    } catch {
      if (state.drawer.sessionId === sessionId) state.drawer.resourceStatus = "error";
    }
    if (state.drawer.sessionId === sessionId && state.drawer.status === "open") render();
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
    if (isEditorSaving() && options.force !== true) {
      if (typeof window.confirm === "function" && !window.confirm(t("ui.editor.closePending"))) return false;
    }
    else if (state.dirtyEditor && options.force !== true) {
      const canClose = typeof window.confirm === "function" ? window.confirm(t("ui.editor.discard")) : true;
      if (!canClose) return false;
    }
    resourceNavigationSequence++;
    state.drawer = { status: "closed", kind: "", rowId: "", sourceProfileId: "", fields: {} };
    state.dirtyEditor = false;
    state.validationErrors = {};
    if (options.renderNow !== false) render();
    return true;
  }

  function handleEditorEscape(event) {
    if (event.key !== "Escape" || event.isComposing || event.keyCode === 229 || event.defaultPrevented || state.drawer.status !== "open") return;
    event.preventDefault();
    closeDrawer();
  }

  function openEvidenceDetail(viewId, rowId) {
    if (!["diagnostics", "logs", "audit"].includes(viewId) || state.activeView !== viewId || state.drawer.status === "open" || state.evidenceDialog) return;
    const projection = getViewState(viewId);
    if (!["ready", "idle"].includes(projection.status) || !projection.rows.some(row => row.id === rowId)) return;
    state.selectedId = rowId;
    state.evidenceDialog = { viewId, rowId, mode: "detail" };
    render();
  }

  function closeEvidenceDialog() {
    const origin = state.evidenceDialog;
    if (!origin) return;
    state.evidenceDialog = undefined;
    state.diagnosticsCompareRows = [];
    render();
    const opener = origin.mode === "compare"
      ? document.querySelector('[data-action="diagnostics.compare"]')
      : Array.from(document.querySelectorAll("[data-evidence-open]")).find(button => button.getAttribute("data-evidence-view") === origin.viewId && button.getAttribute("data-evidence-open") === origin.rowId && !button.disabled);
    (opener || document.querySelector("[data-refresh-view]"))?.focus({ preventScroll: true });
  }

  function syncEvidenceDialog() {
    const dialog = document.querySelector("#evidence-dialog");
    if (!dialog || dialog.open) return;
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
  }

  async function saveEditor(formData) {
    const kind = state.drawer.kind;
    if (state.drawer.status !== "open" || !canSaveEditor()) return;
    if (kind === "profile" && !validateAllWizardSteps()) return;
    syncDrawerFieldsFromDom();
    if (["fingerprint", "proxy"].includes(kind) && !validateAssetName(formData)) return;
    const origin = { sessionId: state.drawer.sessionId, rowId: state.drawer.rowId, viewId: kind === "profile" ? "profiles" : kind === "fingerprint" ? "fingerprints" : "proxies" };
    const visible = () => state.drawer.status === "open" && state.drawer.sessionId === origin.sessionId;
    const operationId = `editor-${origin.sessionId}`;
    try {
      const body = editorBody(kind, formData);
      editorWrites.add(origin.sessionId);
      state.actionState = { status: "loading", messageKey: "ui.editor.saving", operationId };
      render();
      await requestJson(editorEndpoint(kind, origin.rowId), {
        method: origin.rowId ? "PATCH" : "POST",
        body: JSON.stringify(body),
        ...(!origin.rowId ? { headers: { "Idempotency-Key": operationId } } : {})
      });
      if (kind === "profile" && Object.hasOwn(body.profile, "initialCookies")) state.viewStates.browserStorage = { ...getViewState("browserStorage"), status: "idle" };
      state.viewStates[origin.viewId] = { ...getViewState(origin.viewId), status: "idle" };
      if (state.actionState.operationId === operationId) {
        state.actionState = { status: "ready", messageText: t("ui.state.actionSent").replace("{action}", t("ui.editor.save")) };
        renderActionStatus();
      }
      if (visible()) closeDrawer({ renderNow: false, force: true });
      if (state.activeView === origin.viewId && state.drawer.status === "closed") await loadActiveView({ force: true, silent: true, automatic: true });
    } catch (error) {
      const messageKey = error?.details?.reason === "runtime-active" ? "ui.editor.stopBeforeBindings" : error?.details?.reason === "resource-invalid" ? "ui.editor.resourcesUnavailable" : isRequestUncertain(error) ? "ui.editor.unconfirmed" : "ui.state.actionFailed";
      if (state.actionState.operationId === operationId || visible() && !editorWrites.has(origin.sessionId)) {
        state.actionState = { status: "failed", messageKey };
        renderActionStatus();
      }
      if (!visible()) return;
      if (kind === "fingerprint") {
        const fieldName = window.MaskPilotFingerprintEditor.errorField(error);
        if (fieldName) {
          state.validationErrors = { ...state.validationErrors, [fieldName]: "ui.validation.fieldInvalid" };
          window.setTimeout(() => {
            if (!visible()) return;
            const target = document.querySelector(`#asset-drawer.open [name="${cssEscapeValue(fieldName)}"]`);
            const field = target?.closest("[data-android-fields]")?.hidden
              ? document.querySelector('#asset-drawer.open [name="mobileMode"]') : target;
            const section = field?.closest("details"); if (section) section.open = true;
            field?.setAttribute("aria-invalid", "true"); field?.scrollIntoView({ block: "center" }); field?.focus();
          }, 0);
        }
      }
      if (error?.details?.reason === "resource-invalid") state.drawer.resourceStatus = "error";
      if (kind === "profile" && error?.details?.field) {
        const fieldName = { "annotations.groupLabel":"groupLabel", "annotations.platformLabel":"platformLabel", "annotations.loginUsername":"loginUsername", "annotations.notes":"notes", "annotations":"notes", "startupUrl":"startupUrl" }[error.details.field];
        if (fieldName) {
          const field = document.querySelector(`#profile-drawer.open [name="${fieldName}"]`);
          if (field) showInvalidField(field, "account");
          return;
        }
      }
      if (kind === "profile" && state.selectedCookieMode === "json" && (error instanceof SyntaxError && !isRequestUncertain(error) || /Cookie /u.test(error?.message || ""))) {
        const field = document.querySelector('#profile-drawer.open [name="initialCookies"]');
        if (field) showInvalidField(field, "cookies");
        return;
      }
      if (kind === "profile" && /Quick Proxy/u.test(error?.message || "")) {
        const field = document.querySelector('#profile-drawer.open [name="quickProxyUrl"]');
        if (field) showInvalidField(field, "proxy");
        return;
      }
    } finally {
      editorWrites.delete(origin.sessionId);
      if (visible() || state.drawer.status === "closed" && state.activeView === origin.viewId) render();
    }
  }

  function validateAssetName(formData) {
    if (String(formData.get("name") || "").trim()) return true;
    state.validationErrors = { ...state.validationErrors, name: "ui.validation.assetNameRequired" };
    render();
    const field = document.querySelector('#asset-drawer.open [name="name"]');
    field?.scrollIntoView({ block: "center" });
    field?.focus({ preventScroll: true });
    return false;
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

  function toggleQuickProxy() {
    if (state.drawer.status !== "open" || state.drawer.kind !== "profile" || isEditorBusy() || state.drawer.fields.configurationActions?.bindResources === false) return;
    syncDrawerFieldsFromDom();
    state.drawer.quickProxyExpanded = !state.drawer.quickProxyExpanded;
    const expanded = state.drawer.quickProxyExpanded;
    document.querySelector("#quick-proxy-box")?.classList.toggle("open", expanded);
    const button = document.querySelector("[data-toggle-quick-proxy]");
    if (button) {
      button.setAttribute("aria-expanded", String(expanded));
      button.textContent = t(expanded ? "ui.profileWizard.hideQuickProxy" : "ui.profileWizard.quickAddProxy");
    }
  }

  function syncFingerprintMode() {
    syncDrawerFieldsFromDom();
    state.dirtyEditor = true;
    const group = document.querySelector("[data-android-fields]");
    if (!group) return;
    group.hidden = state.drawer.fields.mobileMode !== "android";
    group.querySelectorAll("input, select, textarea").forEach(field => { field.disabled = group.hidden || isEditorSaving(); });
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
    if (name === "quickProxyUrl") state.drawer.quickProxyExpanded = true;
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

  function quickProxyFromForm(formData) {
    const quickProxyName = String(formData.get("quickProxyName") || "").trim();
    const quickProxyUrl = String(formData.get("quickProxyUrl") || "").trim();
    if (!quickProxyName && !quickProxyUrl) return undefined;
    return { name: quickProxyName, url: quickProxyUrl, country: String(formData.get("quickProxyCountry") || ""), city: String(formData.get("quickProxyCity") || "") };
  }

  function initialCookiesFromForm(formData) {
    if (state.selectedCookieMode === "clean" && state.drawer.rowId) return [];
    if (state.selectedCookieMode !== "json") return undefined;
    return JSON.parse(String(formData.get("initialCookies") || "[]").trim() || "[]");
  }

  function editorEndpoint(kind, id) {
    if (kind === "profile") return id ? `/v1/profiles/${encodeURIComponent(id)}` : "/v1/profiles";
    if (kind === "fingerprint") return id ? `/v1/fingerprints/${encodeURIComponent(id)}` : "/v1/fingerprints";
    if (kind === "proxy") return id ? `/v1/proxies/${encodeURIComponent(id)}` : "/v1/proxies";
    return "";
  }

  function editorBody(kind, formData) {
    if (kind === "profile") {
      const profileId = String(formData.get("profileId") || state.drawer.fields.id || "");
      const initialCookies = initialCookiesFromForm(formData);
      const quickProxy = quickProxyFromForm(formData);
      const original = state.drawer.originalFields || {};
      const profile = state.drawer.rowId ? {} : {
        id: profileId, name: formData.get("name"), fingerprintId: formData.get("fingerprintId"),
        proxyId: formData.get("proxyId") || `${profileId}-proxy`,
        browserStorageId: formData.get("browserStorageId") || `${profileId}-browser-storage`,
        runtimeSettingsId: formData.get("runtimeSettingsId") || `${profileId}-runtime-settings`
      };
      if (state.drawer.rowId) {
        for (const field of ["name", "fingerprintId", "browserStorageId", "runtimeSettingsId"]) {
          if (formData.has(field) && String(formData.get(field)) !== String(original[field] || "")) profile[field] = formData.get(field);
        }
        if (!quickProxy && formData.has("proxyId") && String(formData.get("proxyId")) !== String(original.proxySelection ?? original.proxyId ?? "")) {
          if (formData.get("proxyId")) profile.proxyId = formData.get("proxyId");
          else profile.proxyMode = "direct";
        }
      }
      const annotations = {};
      for (const field of ["groupLabel", "platformLabel", "loginUsername", "notes"]) {
        if (formData.has(field) && (!state.drawer.rowId || String(formData.get(field)) !== String(original[field] || ""))) annotations[field] = String(formData.get(field));
      }
      if (Object.keys(annotations).length) profile.annotations = annotations;
      if (formData.has("startupUrl") && (!state.drawer.rowId || String(formData.get("startupUrl")) !== String(original.startupUrl || ""))) profile.startupUrl = String(formData.get("startupUrl"));
      return {
        profile: {
          ...profile,
          ...(initialCookies !== undefined ? { initialCookies } : {}),
          ...(quickProxy ? { quickProxy } : {})
        }
      };
    }

    if (kind === "fingerprint") {
      return {
        fingerprint: window.MaskPilotFingerprintEditor.submission({
          id: state.drawer.fields.id, name: formData.get("name"), sourceSchema: state.drawer.originalFingerprintSchema,
          sourceTemplateId: state.drawer.originalFingerprintTemplateId,
          initialInputs: state.drawer.initialFingerprintInputs, formData, existing: Boolean(state.drawer.rowId)
        })
      };
    }
    if (kind === "proxy") {
      return {
        proxy: {
          ...(!state.drawer.rowId ? { id: state.drawer.fields.id } : {}),
          name: formData.get("name"),
          type: formData.get("type"),
          host: formData.get("host"),
          port: Number(formData.get("port"))
        }
      };
    }

    return {};
  }

  async function refreshView(viewId) {
    const view = model.views.find((entry) => entry.id === viewId);
    if (!view) return;

    await loadActiveView({ viewId, force: true, silent: true });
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
      if (state.evidenceDialog) return;
      if (state.activeView === "profiles" && profileActions.isPending()) return;
      loadActiveView({ force: true, silent: true, automatic: true });
    }, poll.intervalMs);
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

  function isEditorReadOnly(kind) {
    return kind === "browserStorage" || kind === "runtimeSettings";
  }

  const { requestJson: sendJson, isRequestUncertain, unconfirmedReplyError, getLocalApiConnection, normalizeProjectionRows, statusKey, resolveEndpoint, projectProfileCommand } = window.MaskPilotDesktopClient.createClient(model);

  function invalidateOperationalEvidence() {
    for (const viewId of ["logs", "audit"]) {
      viewReadSequences.set(viewId, (viewReadSequences.get(viewId) || 0) + 1);
      state.viewStates[viewId] = { ...getViewState(viewId), status: "idle" };
    }
  }

  async function requestJson(endpoint, options) {
    if (!["POST", "PUT", "PATCH", "DELETE"].includes((options?.method || "GET").toUpperCase())) return sendJson(endpoint, options);
    // A failed or unconfirmed command can also have persisted operational evidence.
    invalidateOperationalEvidence();
    try { return await sendJson(endpoint, options); }
    finally {
      invalidateOperationalEvidence();
      if (["logs", "audit"].includes(state.activeView)) void loadActiveView({ viewId: state.activeView, force: true, silent: true });
    }
  }
  const { renderSidebar, renderTopbar, renderStatusStrip, renderMainViews, renderProfileDrawer, renderAssetDrawer, renderEvidenceDialog, renderCookieActionFeedback, renderCookieRuntimeActions, renderProfileSearchStatus, renderEvidenceSearchStatus, fingerprintSearchText, renderFingerprintSearchStatus,
    renderCookieCurrentPill, renderCookieSteps, renderCookieSummary, renderCookieSnapshotOptions, renderCookieRowList } = window.MaskPilotDesktopViews.createViews({
    getSettingsEditorView: id => settingsEditor.view(id),
    canSaveSettings,
    getCookieEditorView: () => cookieEditor.view(),
    cookieBufferPreview,
    getProfileActionView: () => profileActions.view(),
    isProfileActionPending: id => profileActions.isPending(id),
    isDestructivePending: (actionId, id) => destructiveWrites.has(`${actionId}:${id}`),
    activeCookieStorage,
    activeSelectedIds,
    filterProfileRows,
    filterFingerprintRows,
    filterEvidenceRows,
    filterDiagnosticsRows,
    getActiveView,
    getLocalApiConnection,
    getViewState,
    isCheckableProxy,
    isDirectProxy,
    isEditorReadOnly,
    isEditorBusy,
    isEditorSaving,
    canSaveEditor,
    isStartableProfile,
    isStoppableProfile,
    model,
    resolveViewEndpoint,
    state,
    statusKey,
    t
  });

  trackViewPointerInteractions();
  render();
  loadActiveView();
  window.maskPilotDesktop?.onShutdownState?.(receiveDesktopShutdown);
  window.addEventListener("keydown", handleEditorEscape);
  for (const event of ["pointerdown", "keydown"]) window.addEventListener(event, () => {
    if (state.desktopShutdown?.status !== "failed") return;
    state.desktopShutdown = undefined;
    document.getElementById("app").removeAttribute("data-desktop-shutdown");
    renderActionStatus();
  }, { capture: true });
})();
