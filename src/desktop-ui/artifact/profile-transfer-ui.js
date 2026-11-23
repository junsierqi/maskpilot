(function () {
  function createProfileTransferUi({ requestJson, t, onImported, isRequestUncertain }) {
    let dialog, pending = false, unavailable = false, source, data = "", preview, importBody, attemptHash, returnFocus;
    const attempts = new Map();
    const text = key => t(`ui.transfer.${key}`);
    function failureText(error, fallback) {
      switch (error?.details?.reason) {
        case "source-changed": return text("sourceChanged");
        case "size-limit": return text("sizeLimit");
        case "unsupported-encryption": return text("unsupportedEncryption");
        case "native-cookie-encoding-unsupported": return text("unsupportedCookieEncoding");
        case "profile-transfer-fingerprint-conflict": return text("fingerprintConflict");
        case "profile-transfer-compatibility-review": return text("compatibilityChanged");
        case "profile-transfer-portable-missing": return text("portableMissing");
        case "profile-transfer-portable-runtime": return text("portableRuntime");
        case "profile-transfer-receipt-unavailable": return text("receiptUnavailable");
        default: return text(fallback);
      }
    }
    const escape = value => String(value ?? "").replace(/[&<>"']/gu, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const field = name => dialog?.querySelector(`[name="${name}"]`);
    const message = value => { if (dialog) dialog.querySelector("[data-transfer-message]").textContent = value; };
    function busy(value) {
      pending = value;
      if (!dialog) return;
      dialog.setAttribute("aria-busy", String(value));
      dialog.querySelector("fieldset").disabled = value || Boolean(importBody);
      dialog.querySelector("[data-transfer-close]").disabled = value;
      dialog.querySelector("[data-transfer-submit]").disabled = value || (!source && !preview && !importBody);
    }
    function close() {
      if (pending || !dialog) return;
      if (importBody && !window.confirm(text("leaveUnconfirmed"))) return;
      const old = dialog; dialog = undefined; data = ""; preview = undefined; importBody = undefined; attemptHash = undefined; source = undefined;
      old.querySelectorAll("input").forEach(input => { input.value = ""; }); old.close(); old.remove();
      if (returnFocus?.isConnected) returnFocus.focus(); returnFocus = undefined;
    }
    function invalidate() {
      preview = undefined;
      const consent = field("compatibilityAck"); if (consent) { consent.checked = false; consent.required = false; consent.closest("label").hidden = true; }
      dialog.querySelector("[data-transfer-summary]").textContent = "";
      if (!source) dialog.querySelector("[data-transfer-submit]").disabled = true;
      message("");
    }
    function body() { return { data, password: field("password").value, targetRuntimeSettingsId: field("target").value }; }
    async function loadFile() {
      invalidate(); data = "";
      const file = field("file").files?.[0]; if (!file) return;
      if (file.size > 256 * 1024 * 1024 + 1024 * 1024 || file.size < 68) { message(text("invalidFile")); return; }
      busy(true); message(text("reading"));
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let binary = "";
        for (let offset = 0; offset < bytes.length; offset += 4096) binary += String.fromCharCode(...bytes.subarray(offset, offset + 4096));
        data = btoa(binary); bytes.fill(0); message("");
      } catch { message(text("invalidFile")); }
      finally { busy(false); }
    }
    async function inspect() {
      if (unavailable || pending || !dialog || !data || !field("password").reportValidity() || !field("target").reportValidity()) return;
      busy(true); message(text("checking"));
      try {
        const result = await requestJson("/v1/profiles/import-preview", { method: "POST", body: JSON.stringify(body()) });
        preview = result?.result;
        if (!preview?.engineProduct || !Number.isSafeInteger(preview.files)) throw Error("Invalid preview");
        dialog.querySelector("[data-transfer-summary]").textContent = text("summary").replace("{name}", preview.profileName).replace("{engine}", preview.engineProduct).replace("{files}", String(preview.files)).replace("{mib}", (preview.rawBytes / 1048576).toFixed(1));
        const report = [];
        if (preview.transferMode) report.push(text(preview.transferMode === "portable" ? "portableMode" : "nativeMode").replace("{target}", preview.targetEngineProduct));
        if (preview.transferMode === "portable") report.push(text("portableCounts").replace("{applied}", String(preview.appliedCookies)).replace("{total}", String(preview.portableCookies)).replace("{areas}", String(preview.localStorageAreas)));
        for (const issue of preview.skippedCookies ?? []) report.push(text("skippedCookie").replace("{area}", text(issue.area === "initialization" ? "initializationArea" : "cookiesArea")).replace("{index}", String(issue.index + 1)).replace("{reason}", text(issue.reason === "same-party" ? "samePartyReason" : "partitionReason")));
        if (preview.notRestored?.length) report.push(text("notRestored").replace("{areas}", preview.notRestored.map(area => text("area." + area)).join(", ")));
        if (preview.fingerprintIgnoredFields?.length) report.push(text("ignoredFields").replace("{fields}", preview.fingerprintIgnoredFields.join(", ")));
        dialog.querySelector("[data-transfer-summary]").textContent += report.length ? "\n" + report.join("\n") : "";
        const consent = field("compatibilityAck"); consent.checked = false; consent.required = Boolean(preview.requiresCompatibilityAcknowledgement); consent.closest("label").hidden = !consent.required;
        if (consent.required && !/^[a-f0-9]{64}$/u.test(preview.compatibilityToken ?? "")) throw Error("Invalid compatibility preview");
        message(text("review"));
      } catch (error) { preview = undefined; message(failureText(error, "previewFailed")); }
      finally { busy(false); }
    }
    async function submit(event) {
      event.preventDefault(); if (unavailable || pending || !dialog) return;
      const current = dialog;
      if (!importBody && (!field("password").reportValidity() || !field("ack").reportValidity())) return;
      if (source && field("password").value !== field("confirmPassword").value) { message(text("passwordMismatch")); field("confirmPassword").focus(); return; }
      if (!source && !importBody && (!preview || !field("compatibilityAck").reportValidity())) return;
      const exporting = Boolean(source);
      busy(true); message(text("working"));
      try {
        if (exporting) {
          const result = (await requestJson(`/v1/profiles/${encodeURIComponent(source.id)}/export`, { method: "POST", body: JSON.stringify({ password: field("password").value, includePortable: field("includePortable").checked }) }))?.result;
          if (!result?.data || !/^[\w.-]+\.mpprofile$/u.test(result.filename)) throw Error("Invalid export");
          const binary = atob(result.data), bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
          const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" })); bytes.fill(0);
          const link = document.createElement("a"); link.href = url; link.download = result.filename; document.body.appendChild(link); link.click(); link.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 30000);
          message(text("exported")); field("password").value = ""; field("confirmPassword").value = "";
        } else {
          if (!importBody) {
            const hash = [...new Uint8Array(await window.crypto.subtle.digest("SHA-256", Uint8Array.from(atob(data), c => c.charCodeAt(0))))].map(x => x.toString(16).padStart(2, "0")).join("");
            const importId = attempts.get(hash) ?? window.crypto.randomUUID(); attempts.set(hash, importId);
            attemptHash = hash;
            importBody = { ...body(), importId, ...(preview.compatibilityToken ? { compatibilityToken: preview.compatibilityToken } : {}), acceptCompatibilityWarnings: field("compatibilityAck").checked, ...(field("name").value.trim() ? { name: field("name").value.trim() } : {}) };
          }
          const result = await requestJson("/v1/profiles/import", { method: "POST", body: JSON.stringify(importBody) });
          if (!result?.result?.profile?.id) throw Error("Unconfirmed import");
          const id = result.result.profile.id;
          attempts.delete(attemptHash); attemptHash = undefined;
          importBody = undefined; data = ""; preview = undefined;
          current.querySelectorAll("input").forEach(input => { input.value = ""; });
          message(text("imported"));
          // Projection refresh cannot turn an acknowledged import into a failed import.
          try { await onImported(id); } catch { message(text("importedRefresh")); }
        }
      } catch (error) {
        const uncertain = !exporting && (isRequestUncertain(error) || !error?.status || error.status >= 500);
        if (!uncertain) importBody = undefined;
        message(uncertain ? text("unconfirmed") : failureText(error, "failed"));
        if (uncertain) current.querySelector("[data-transfer-submit]").textContent = text("retry");
      } finally { if (dialog === current) busy(false); }
    }
    async function open(mode, row) {
      if (unavailable || dialog || pending) return;
      source = mode === "export" ? row : undefined;
      if (mode === "export" && !source) return;
      returnFocus = document.activeElement;
      dialog = document.createElement("dialog"); dialog.className = "profile-transfer-dialog"; dialog.setAttribute("aria-labelledby", "transfer-title");
      dialog.innerHTML = `<form novalidate data-transfer-form><h2 id="transfer-title">${escape(text(mode === "export" ? "exportTitle" : "importTitle"))}</h2>
        <p>${escape(text("help"))}</p><p>${escape(text("limits"))}</p><p>${escape(text("reuse"))}</p>
        <fieldset class="form-grid">${source ? `<p class="span-2">${escape(source.name)} (${escape(source.id)})</p>` : `
          <label class="span-2">${escape(text("file"))}<input type="file" name="file" accept=".mpprofile" required></label>
          <label class="span-2">${escape(text("target"))}<select name="target" required><option value="">${escape(text("loading"))}</option></select></label>
          <label class="span-2">${escape(text("name"))}<input name="name" maxlength="4096"></label>`}
        ${source ? `<label class="span-2 transfer-consent"><input type="checkbox" name="includePortable" checked><span>${escape(text("includePortable"))}</span></label><p class="span-2">${escape(text("includePortableHelp"))}</p>` : ""}
        <label class="span-2">${escape(text("password"))}<input type="password" name="password" minlength="12" maxlength="1024" autocomplete="new-password" required></label>
        ${source ? `<label class="span-2">${escape(text("confirmPassword"))}<input type="password" name="confirmPassword" autocomplete="new-password" required></label>` : `<button class="button secondary" type="button" data-transfer-preview>${escape(text("preview"))}</button>`}
        ${source ? "" : `<label class="span-2 transfer-consent" hidden><input type="checkbox" name="compatibilityAck"><span>${escape(text("compatibilityAck"))}</span></label>`}
        <label class="span-2 transfer-consent"><input type="checkbox" name="ack" required><span>${escape(text("ack"))}</span></label></fieldset>
        <p data-transfer-summary></p><p role="status" aria-live="polite" data-transfer-message></p>
        <div class="transfer-footer"><button class="button secondary" type="button" data-transfer-close>${escape(text("close"))}</button>
        <button class="button primary" type="submit" data-transfer-submit ${source ? "" : "disabled"}>${escape(text(source ? "export" : "import"))}</button></div></form>`;
      document.body.appendChild(dialog); dialog.showModal();
      dialog.addEventListener("cancel", event => { event.preventDefault(); close(); });
      dialog.querySelector("[data-transfer-close]").addEventListener("click", close);
      dialog.querySelector("form").addEventListener("submit", submit);
      dialog.querySelector("fieldset").addEventListener("input", event => { if (!pending && !importBody && !["ack", "compatibilityAck"].includes(event.target.name)) invalidate(); });
      field("file")?.addEventListener("change", loadFile);
      dialog.querySelector("[data-transfer-preview]")?.addEventListener("click", inspect);
      if (!source) {
        const current = dialog; busy(true);
        try {
          const result = await requestJson("/v1/runtime-settings", { method: "GET" });
          const rows = result?.items ?? result?.runtimeSettings;
          if (!Array.isArray(rows)) throw Error("Unavailable settings");
          const eligible = rows.filter(x => x.id && x.validation?.status !== "invalid");
          field("target").innerHTML = `<option value="">${escape(text("choose"))}</option>` + eligible.map(x => {
            const name = typeof x.name === "string" && x.name.trim() ? x.name.trim() : x.id;
            return `<option value="${escape(x.id)}">${escape(name)}${name !== x.id ? ` (${escape(x.id)})` : ""}</option>`;
          }).join("");
          if (!eligible.length) message(text("noSettings"));
        } catch { message(text("settingsFailed")); }
        finally { if (dialog === current) busy(false); }
      }
    }
    return { open, close, isOpen: () => Boolean(dialog), isPending: () => pending,
      setUnavailable(value) { unavailable = Boolean(value); if (dialog) dialog.inert = unavailable; }
    };
  }
  window.MaskPilotProfileTransferUi = { createProfileTransferUi };
})();
