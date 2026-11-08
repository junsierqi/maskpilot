(function () {
  const copy = value => JSON.parse(JSON.stringify(value));
  const equal = (left, right) => JSON.stringify(left) === JSON.stringify(right);
  const fields = ["mode", "browserUiLocale", "certificateErrorPolicy", "userDataRoot", "downloadRoot", "productExecutablePath", "extraArgs"];

  function formValues(row) {
    if (row.validation?.status !== "valid") return { repairJson: JSON.stringify(row.repairDraft ?? {}, null, 2) };
    return { mode: row.mode, browserUiLocale: row.browserUiLocale ?? "", certificateErrorPolicy: row.certificateErrorPolicy,
      userDataRoot: row.paths?.userDataRoot ?? "", downloadRoot: row.paths?.downloadRoot ?? "", productExecutablePath: row.paths?.productExecutablePath ?? "",
      extraArgs: (row.launchArgs?.extraArgs ?? []).join("\n") };
  }

  function changedFields(base, next) {
    const result = Object.create(null);
    for (const key of Object.keys(next)) {
      if (equal(base?.[key], next[key])) continue;
      if (next[key] && typeof next[key] === "object" && !Array.isArray(next[key])) result[key] = changedFields(base?.[key], next[key]);
      else result[key] = next[key];
    }
    return result;
  }

  function isReceipt(row, id) {
    return row?.id === id && row.validation?.status === "valid" && row.validation.canEdit === true
      && typeof row.mode === "string" && typeof row.certificateErrorPolicy === "string"
      && typeof row.paths?.userDataRoot === "string" && typeof row.paths?.downloadRoot === "string"
      && Array.isArray(row.launchArgs?.extraArgs) && row.launchArgs.extraArgs.every(value => typeof value === "string");
  }

  function createRuntimeSettingsState() {
    const records = new Map(); let sequence = 0;
    const dirty = record => !equal(record.base, record.draft);
    function receive(rows) {
      for (const row of rows) {
        const existing = records.get(row.id);
        if (!existing) records.set(row.id, { latest: copy(row), base: formValues(row), draft: formValues(row), revision: 0, feedback: "", field: "" });
        else {
          existing.latest = copy(row);
          if (!dirty(existing) && !existing.pending) { existing.base = formValues(row); existing.draft = copy(existing.base); }
        }
      }
    }
    function view(id) {
      const record = records.get(id); if (!record) return undefined;
      return { id, draft: copy(record.draft), latest: copy(record.latest), dirty: dirty(record), pending: !!record.pending,
        canEdit: record.latest.validation?.canEdit === true, repair: Object.hasOwn(record.draft, "repairJson"), feedback: record.feedback, field: record.field };
    }
    function edit(id, field, value) {
      const record = records.get(id);
      if (!record || record.pending || record.latest.validation?.canEdit !== true || !Object.hasOwn(record.draft, field)) return false;
      record.draft[field] = value; record.revision++; record.feedback = ""; record.field = ""; return true;
    }
    function revert(id) {
      const record = records.get(id); if (!record || record.pending) return false;
      record.base = formValues(record.latest); record.draft = copy(record.base); record.revision++; record.feedback = ""; record.field = ""; return true;
    }
    function begin(id) {
      const record = records.get(id);
      if (!record || record.pending || !dirty(record) || record.latest.validation?.canEdit !== true) return undefined;
      let patch;
      if (Object.hasOwn(record.draft, "repairJson")) {
        try { patch = changedFields(JSON.parse(record.base.repairJson), JSON.parse(record.draft.repairJson)); }
        catch { record.feedback = "invalidJson"; record.field = "repairJson"; return undefined; }
      } else {
        patch = {};
        for (const field of fields) {
          if (record.base[field] === record.draft[field]) continue;
          if (["userDataRoot", "downloadRoot", "productExecutablePath"].includes(field)) (patch.paths ??= {})[field] = record.draft[field];
          else if (field === "extraArgs") patch.launchArgs = { extraArgs: record.draft.extraArgs.split(/\r?\n/u).filter(value => value.trim().length > 0) };
          else patch[field] = record.draft[field];
        }
      }
      const token = { id, sequence: ++sequence, revision: record.revision, patch: copy(patch) };
      record.pending = token; record.feedback = "saving"; record.field = ""; return token;
    }
    function settle(token, row, error) {
      const record = records.get(token?.id); if (!record || record.pending !== token) return false;
      record.pending = undefined;
      if (!error && isReceipt(row, token.id)) {
        record.latest = copy(row); record.base = formValues(row);
        if (record.revision === token.revision) record.draft = copy(record.base);
        record.feedback = "saved"; record.field = "";
      } else {
        record.feedback = error?.status === 400 ? "invalid" : error?.details?.outcome === "not-started" ? "unavailable" : "uncertain";
        record.field = error?.details?.field ?? "";
      }
      return true;
    }
    return { receive, view, edit, revert, begin, settle };
  }
  window.MaskPilotRuntimeSettingsState = { createRuntimeSettingsState };
})();
