(function () {
  function received(rows) {
    if (!Array.isArray(rows)) throw new TypeError("Projection rows must be an array.");
    return { status: "ready", rows, errorKey: rows.length ? "" : "ui.state.empty" };
  }
  function failed(previous, error) {
    const isApiError = typeof error?.status === "number" || String(error?.message || "").includes("Automation API request failed");
    return { status: isApiError ? "error" : "offline", rows: previous?.rows ?? [], errorKey: isApiError ? "ui.state.error" : "ui.state.offline" };
  }
  function listPayload(payload) {
    if (Array.isArray(payload)) return checkedRows(payload);
    if (!payload || typeof payload !== "object") throw new TypeError("Live projection is unavailable.");
    const key = ["profiles", "fingerprints", "proxies", "reports", "items", "rows", "records", "data"].find(key => Object.hasOwn(payload, key));
    if (!key || !Array.isArray(payload[key])) throw new TypeError("Live projection list is unavailable.");
    return checkedRows(payload[key]);
  }
  function checkedRows(rows) {
    for (const row of rows) {
      if (!row || typeof row !== "object" || Array.isArray(row)) throw new TypeError("Live projection row identity is unavailable.");
      // Validate the same primary identity the API projection helper will render.
      const id = row.reportId ?? row.id ?? row.profileId ?? row.fingerprintId ?? row.proxyId;
      if (typeof id !== "string" || !id.trim()) throw new TypeError("Live projection row identity is unavailable.");
    }
    return rows;
  }
  window.MaskPilotProjectionState = { received, failed, listPayload };
})();
