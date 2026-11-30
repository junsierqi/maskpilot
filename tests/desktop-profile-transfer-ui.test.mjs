import "../scripts/artifacts/environment.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

async function rendererChecks() {
  const wait = async predicate => { const end = Date.now() + 3000; while (!predicate()) { if (Date.now() > end) throw Error("Renderer condition timed out"); await new Promise(done => setTimeout(done, 10)); } };
  const check = (condition, name) => { if (!condition) throw Error(name); };
  const results = [];
  for (const locale of ["en", "zh-CN"]) {
    const calls = [], imports = [], exportBodies = []; let release, hold = false, failImport = true, portablePreview = false, downloads = 0, importedId, exportFailure, previewFailure;
    const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = () => { downloads++; };
    const controller = window.MaskPilotProfileTransferUi.createProfileTransferUi({ t: key => window.MaskPilotDesktopLocales[locale][key] ?? key,
      isRequestUncertain: error => !error.status, onImported: async id => { importedId = id; },
      requestJson: async (path, options) => {
        calls.push(path); const body = options.body ? JSON.parse(options.body) : undefined;
        if (path === "/v1/runtime-settings") return { items: [{ id: "local", name: "Local <safe>", validation: { status: "valid" } }] };
        if (path.endsWith("/export")) { exportBodies.push(body); check(typeof body.includePortable === "boolean", "UI explicitly selects complete native or complete native plus logical backup"); if (exportFailure) throw Object.assign(Error("raw private details"), { status: 503, details: { reason: exportFailure } }); if (hold) await new Promise(done => { release = done; }); return { result: { filename: "fixture.mpprofile", data: btoa("encrypted-fixture") } }; }
        if (path.endsWith("import-preview")) { if (previewFailure) throw Object.assign(Error("raw private details"), { status: 400, details: { reason: previewFailure } }); return { result: { profileName: "Fixture <safe>", engineProduct: "Chrome/149.0.7827.115", files: 3, rawBytes: 1024, ...(portablePreview ? { transferMode: "portable", targetEngineProduct: "Chrome/122.0.6261.112", portableCookies: 3, appliedCookies: 2, localStorageAreas: 2, skippedCookies: [{ area: "cookies", index: 1, reason: "partition-dimension" }], notRestored: ["indexedDB", "cookieTimestamps"], fingerprintIgnoredFields: ["schema.futureGroup"], requiresCompatibilityAcknowledgement: true, compatibilityToken: "a".repeat(64) } : {}) } }; }
        imports.push(body);
        if (failImport) { failImport = false; throw Object.assign(Error("Fixture unavailable"), { status: 503 }); }
        return { result: { profile: { id: "fresh-imported" } } };
      }
    });
    const field = name => document.querySelector(`[name="${name}"]`), button = name => document.querySelector(`[data-transfer-${name}]`);
    const input = (name, value) => { field(name).value = value; field(name).dispatchEvent(new Event("input", { bubbles: true })); };
    const submit = () => document.querySelector("[data-transfer-form]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await controller.open("export", { id: "fixture", name: "Private fixture" });
    check(field("includePortable").checked, "cross-version data defaults on without selecting individual Cookies or sites");
    check(field("ack").getBoundingClientRect().width === 16 && field("ack").getBoundingClientRect().height === 16, "consent uses a standard bounded checkbox");
    input("password", "fixture password value"); input("confirmPassword", "wrong value"); field("ack").checked = true; submit();
    await new Promise(done => setTimeout(done, 0)); check(!calls.length, "mismatched passwords must not dispatch");
    input("confirmPassword", "fixture password value");
    for (const [reason, key] of [["source-changed", "sourceChanged"], ["size-limit", "sizeLimit"], ["unsupported-encryption", "unsupportedEncryption"], ["native-cookie-encoding-unsupported", "unsupportedCookieEncoding"]]) {
      exportFailure = reason; submit(); await wait(() => !controller.isPending());
      check(button("message").textContent === window.MaskPilotDesktopLocales[locale]["ui.transfer." + key], "known owner failures use safe localized feedback");
    }
    exportFailure = undefined; hold = true; submit(); await wait(() => release);
    check(controller.isPending() && field("password").disabled === false && field("password").closest("fieldset").disabled, "pending transfer must disable form");
    controller.close(); check(controller.isOpen(), "pending close must refuse");
    const cancel = new Event("cancel", { cancelable: true }); document.querySelector("dialog").dispatchEvent(cancel); check(cancel.defaultPrevented && controller.isOpen(), "pending Escape must refuse");
    release(); await wait(() => !controller.isPending()); check(downloads === 1 && field("password").value === "" && field("confirmPassword").value === "", "export download clears password");
    check(exportBodies.every(body => body.includePortable === true), "default and failed exports retain logical inclusion");
    hold = false; input("password", "fixture password value"); input("confirmPassword", "fixture password value");
    field("includePortable").checked = false; field("includePortable").dispatchEvent(new Event("input", { bubbles: true })); submit();
    await wait(() => !controller.isPending());
    check(downloads === 2 && exportBodies.at(-1).includePortable === false && field("password").value === "", "native-only full backup is explicit and clears password after success");
    const old = document.querySelector("dialog"); controller.close(); check(!old.isConnected && !controller.isOpen(), "close removes transient dialog");
    await controller.open("import");
    const compatibilityConsent = () => field("compatibilityAck").closest("label");
    const compatibilityHidden = () => getComputedStyle(compatibilityConsent()).display === "none" && compatibilityConsent().getBoundingClientRect().height === 0;
    check(compatibilityHidden(), "compatibility acknowledgement is not rendered before an omissions preview");
    check(field("ack").getBoundingClientRect().height === 16, "private-data acknowledgement stays visible without omissions");
    check(field("target").options[1].textContent === "Local <safe> (local)" && !field("target").querySelector("safe"), "target labels use escaped actual projection names without invented browser versions");
    const transfer = new DataTransfer(); transfer.items.add(new File([new Uint8Array(100).fill(1)], "fixture.mpprofile")); field("file").files = transfer.files; field("file").dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => !controller.isPending()); input("password", "fixture password value"); input("target", "local"); input("name", "New environment");
    check(button("submit").disabled, "import requires successful preview");
    previewFailure = "profile-transfer-fingerprint-conflict"; button("preview").click(); await wait(() => !controller.isPending());
    check(button("submit").disabled && button("message").textContent === window.MaskPilotDesktopLocales[locale]["ui.transfer.fingerprintConflict"], "conflicting identity remains unavailable with actionable feedback");
    previewFailure = undefined; button("preview").click(); await wait(() => !controller.isPending());
    check(compatibilityHidden() && !field("compatibilityAck").required, "preview without omissions keeps compatibility acknowledgement hidden and optional");
    portablePreview = true; button("preview").click(); await wait(() => !controller.isPending());
    check(!compatibilityHidden() && compatibilityConsent().getBoundingClientRect().height > 0 && field("compatibilityAck").required, "omissions preview renders the separate required compatibility acknowledgement");
    check(!button("submit").disabled, "valid preview enables import");
    check(button("summary").textContent.includes("Fixture <safe>") && !button("summary").querySelector("safe"), "preview text is never HTML");
    check(button("summary").textContent.includes(window.MaskPilotDesktopLocales[locale]["ui.transfer.area.cookieTimestamps"]), "known timestamp limitation is localized before acknowledgement");
    field("ack").checked = true; field("ack").dispatchEvent(new Event("input", { bubbles: true })); check(!button("submit").disabled, "privacy acknowledgement retains successful preview");
    submit(); await new Promise(done => setTimeout(done, 0)); check(imports.length === 0, "omissions require a separate compatibility acknowledgement");
    check(button("summary").textContent.includes("2/3") && button("summary").textContent.includes("schema.futureGroup"), "report exposes applied total and ignored fingerprint field");
    field("compatibilityAck").checked = true; field("compatibilityAck").dispatchEvent(new Event("input", { bubbles: true })); check(!button("submit").disabled, "compatibility acknowledgement retains preview");
    submit(); await wait(() => !controller.isPending()); check(imports[0].compatibilityToken === "a".repeat(64) && imports[0].acceptCompatibilityWarnings === true, "import binds acknowledged compatibility report"); check(imports.length === 1 && field("password").closest("fieldset").disabled && !button("submit").disabled, "uncertain import retains frozen retry body");
    submit(); await wait(() => !controller.isPending());
    check(imports.length === 2 && JSON.stringify(imports[0]) === JSON.stringify(imports[1]) && importedId === "fresh-imported", "retry uses exactly the same stable import attempt");
    check(field("password").value === "" && button("submit").disabled, "confirmed import clears secret and prevents accidental repeat");
    controller.close();
    await controller.open("import");
    const nextFile = new DataTransfer(); nextFile.items.add(new File([new Uint8Array(100).fill(1)], "fixture.mpprofile"));
    field("file").files = nextFile.files; field("file").dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => !controller.isPending()); input("password", "fixture password value"); input("target", "local");
    button("preview").click(); await wait(() => !controller.isPending());
    check(!button("submit").disabled, `new deliberate import requires preview: file=${field("file").files.length}, passwordValid=${field("password").checkValidity()}, targetValid=${field("target").checkValidity()}, message=${button("message").textContent}`);
    field("ack").checked = true; field("compatibilityAck").checked = true;
    input("name", "Changed draft"); check(button("submit").disabled && !field("compatibilityAck").checked, "draft edit clears report and acknowledgement");
    check(compatibilityHidden(), "editing a checked preview removes its stale compatibility acknowledgement from layout");
    button("preview").click(); await wait(() => !controller.isPending()); field("compatibilityAck").checked = true;
    controller.setUnavailable(true); const countBeforeShutdown = calls.length; submit(); await new Promise(done => setTimeout(done, 0));
    check(calls.length === countBeforeShutdown && document.querySelector("dialog").inert, "host shutdown blocks new dialog operations");
    controller.setUnavailable(false); submit(); await wait(() => !controller.isPending());
    check(imports.length === 3 && imports[2].importId !== imports[0].importId, `a new deliberate import after acknowledgement gets a fresh identifier: count=${imports.length}, different=${imports[2]?.importId !== imports[0]?.importId}, message=${button("message").textContent}`);
    controller.close(); HTMLAnchorElement.prototype.click = click;
    results.push({ locale, mismatchRefused: true, pendingCancelRefused: true, previewRequired: true, safeSummary: true, stableRetry: true, clearedSecrets: true });
  }
  return results;
}

test("whole environment modal executes password preview pending cancel retry and secret cleanup in the actual renderer", { timeout: 45000 }, () => {
  const root = mkdtempSync(join(tmpdir(), "maskpilot-transfer-renderer-"));
  const electron = resolve("node_modules/electron/dist", readFileSync("node_modules/electron/path.txt", "utf8").trim()), resultPath = join(root, "result.json");
  const asset = name => pathToFileURL(resolve("src/desktop-ui/artifact", name)).href;
  try {
    writeFileSync(join(root, "index.html"), `<!doctype html><link rel="stylesheet" href="${asset("styles.css")}"><button>Return focus</button><script src="${asset("locales.js")}"></script><script src="${asset("profile-transfer-ui.js")}"></script>`);
    writeFileSync(join(root, "main.cjs"), `const {app,BrowserWindow}=require('electron');const fs=require('node:fs');app.whenReady().then(async()=>{const win=new BrowserWindow({show:false,webPreferences:{nodeIntegration:false,contextIsolation:true}});try{await win.loadFile(${JSON.stringify(join(root, "index.html"))});const result=await win.webContents.executeJavaScript('('+${JSON.stringify(rendererChecks.toString())}+')()');fs.writeFileSync(${JSON.stringify(resultPath)},JSON.stringify(result));app.quit();}catch(error){console.error(error.message);app.exit(1);}});`);
    execFileSync(electron, [join(root, "main.cjs")], { timeout: 35000, windowsHide: true, stdio: "pipe" });
    const result = JSON.parse(readFileSync(resultPath, "utf8")); assert.equal(result.length, 2); assert.ok(result.every(row => row.stableRetry && row.clearedSecrets));
  } finally { assert.ok(root.startsWith(join(tmpdir(), "maskpilot-transfer-renderer-"))); rmSync(root, { recursive: true, force: true }); }
});
