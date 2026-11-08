(function () {
  const model = window.MaskPilotDesktopModel;
  const locales = window.MaskPilotDesktopLocales;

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
  const profileActions = window.MaskPilotProfileActionState.createProfileActionState();
  const viewReadSequences = new Map();
  const pendingViewReads = new Map();
  let resourceNavigationSequence = 0;
  let shutdownFocus;

  function receiveDesktopShutdown(status) {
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
      </div>
    `;

    bindEvents();
    syncStatusPolling(activeView);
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
    if (rows && !options.preserveRows && !document.activeElement?.closest('[data-cookie-row]')) {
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
    if (!filter) return rows;
    return rows.filter((row) => (row.statusKey?.split(".").pop() || "unverified") === filter);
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

  function bindEvents() {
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
        if (event.target.closest("[data-inline-action], [data-profile-select], [data-resource-action]")) return;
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
        resourceNavigationSequence++;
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
      render();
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
      button.addEventListener("click", () => {
        resourceNavigationSequence++;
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
        render();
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
    if (!["add", "revert"].includes(action) && cookieEditorIsVisible(origin, selectionRevision) && cookieEditor.view().activeSnapshotId === targetSnapshotId && isUserEditingControl()) renderCookieActionStatus();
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

    const shouldRender = state.activeView === activeView.id && !(options.silent && (state.drawer.status === "open" || isUserEditingControl()));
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

  async function runAction(actionId, options = {}) {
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

    if (/^profile\.(?:start|stop|diagnose|batchStart|batchStop|batchDiagnose)$/u.test(action.id)) {
      await runProfileRuntimeAction(action, selectedRow);
      return;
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
      await loadActiveView({ force: true, silent: true, automatic: true });
    } catch (error) {
      const messageKey = error?.details?.reason === "resource-in-use" ? "ui.editor.resourceInUse" : isRequestUncertain(error) ? "ui.state.actionUnconfirmed" : "ui.state.actionFailed";
      state.actionState = { status: "failed", messageKey };
      if (selectedRow) setActionFeedback(activeView.id === "profiles" ? "profile" : activeView.id, selectedRow.id, "failed", messageKey);
    }

    render();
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
    const token = profileActions.begin(action.id, targets.map(row => ({
      id: row.id, name: row.name,
      eligible: launching ? isStartableProfile(row) : stopping ? isStoppableProfile(row) : true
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
        const known = receiveProfileCommand(row.id, response?.profile, launching ? "running" : stopping ? "stopped" : undefined);
        profileActions.settle(token, row.id, known ?? "succeeded");
      } catch (error) {
        const known = receiveProfileCommand(row.id, error?.profile, launching ? "running" : stopping ? "stopped" : undefined, error?.details?.unavailableFields);
        profileActions.settle(token, row.id, known ?? (error?.details?.commandResult === "known" || error?.details?.outcome === "uncertain" || typeof error?.status !== "number" ? "uncertain" : "failed"));
      }
    }
    const result = profileActions.view();
    const failed = result.items.some(item => ["failed", "uncertain"].includes(item.status));
    if (launching) state.viewStates.browserStorage = { ...getViewState("browserStorage"), status: "idle" };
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
    if (!failed && responses.length && !launching && !stopping && canRender && selection() === originalSelection) {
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
    if (state.activeView !== "browserStorage" || getViewState("browserStorage").status === "loading") return;
    const action = model.actions.find(entry => entry.id === actionId);
    if (!action || action.status !== "active" || storageId !== activeCookieStorage()?.id || cookieEditor.view().pending || cookieEditor.view().writePending) return;
    syncCookieRowsFromDom();
    const origin = cookieEditor.view();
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
      fields: {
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
      if (form) state.drawer.initialFingerprintInputs = Object.fromEntries(new FormData(form).entries());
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

  async function saveEditor(formData) {
    const kind = state.drawer.kind;
    if (state.drawer.status !== "open" || !canSaveEditor()) return;
    if (kind === "profile" && !validateAllWizardSteps()) return;
    syncDrawerFieldsFromDom();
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
      const initial = state.drawer.initialFingerprintInputs;
      const schemaChanged = !initial || Array.from(formData.entries()).some(([key, value]) => !["name", "fingerprintId"].includes(key) && String(value) !== String(initial[key] ?? ""));
      return {
        fingerprint: {
          ...(!state.drawer.rowId ? { id: String(formData.get("fingerprintId") || "").trim() || state.drawer.fields.id } : {}),
          name: formData.get("name"),
          ...(!state.drawer.rowId || schemaChanged ? { schema: !schemaChanged && state.drawer.originalFingerprintSchema ? state.drawer.originalFingerprintSchema : fingerprintSchemaFromForm(formData) } : {})
        }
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

  const { requestJson, isRequestUncertain, unconfirmedReplyError, getLocalApiConnection, normalizeProjectionRows, statusKey, resolveEndpoint, projectProfileCommand } = window.MaskPilotDesktopClient.createClient(model);
  const { renderSidebar, renderTopbar, renderStatusStrip, renderMainViews, renderProfileDrawer, renderAssetDrawer, renderCookieActionFeedback, renderCookieRuntimeActions,
    renderCookieCurrentPill, renderCookieSteps, renderCookieSummary, renderCookieSnapshotOptions, renderCookieRowList } = window.MaskPilotDesktopViews.createViews({
    getSettingsEditorView: id => settingsEditor.view(id),
    canSaveSettings,
    getCookieEditorView: () => cookieEditor.view(),
    cookieBufferPreview,
    getProfileActionView: () => profileActions.view(),
    isProfileActionPending: id => profileActions.isPending(id),
    activeCookieStorage,
    activeSelectedIds,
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

  render();
  loadActiveView();
  window.maskPilotDesktop?.onShutdownState?.(receiveDesktopShutdown);
  for (const event of ["pointerdown", "keydown"]) window.addEventListener(event, () => {
    if (state.desktopShutdown?.status !== "failed") return;
    state.desktopShutdown = undefined;
    document.getElementById("app").removeAttribute("data-desktop-shutdown");
    renderActionStatus();
  }, { capture: true });
})();
