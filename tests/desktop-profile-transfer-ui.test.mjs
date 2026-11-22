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
    const calls = [], imports = []; let release, hold = false, failImport = true, downloads = 0, importedId, exportFailure, previewFailure;
    const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = () => { downloads++; };
    const controller = window.MaskPilotProfileTransferUi.createProfileTransferUi({ t: key => window.MaskPilotDesktopLocales[locale][key] ?? key,
      isRequestUncertain: error => !error.status, onImported: async id => { importedId = id; },
      requestJson: async (path, options) => {
        calls.push(path); const body = options.body ? JSON.parse(options.body) : undefined;
        if (path === "/v1/runtime-settings") return { items: [{ id: "local", name: "Local <safe>", validation: { status: "valid" } }] };
        if (path.endsWith("/export")) { if (exportFailure) throw Object.assign(Error("raw private details"), { status: 503, details: { reason: exportFailure } }); if (hold) await new Promise(done => { release = done; }); return { result: { filename: "fixture.mpprofile", data: btoa("encrypted-fixture") } }; }
        if (path.endsWith("import-preview")) { if (previewFailure) throw Object.assign(Error("raw private details"), { status: 400, details: { reason: previewFailure } }); return { result: { profileName: "Fixture <safe>", engineProduct: "Chrome/149.0.7827.115", files: 3, rawBytes: 1024 } }; }
        imports.push(body);
        if (failImport) { failImport = false; throw Object.assign(Error("Fixture unavailable"), { status: 503 }); }
        return { result: { profile: { id: "fresh-imported" } } };
      }
    });
    const field = name => document.querySelector(`[name="${name}"]`), button = name => document.querySelector(`[data-transfer-${name}]`);
    const input = (name, value) => { field(name).value = value; field(name).dispatchEvent(new Event("input", { bubbles: true })); };
    const submit = () => document.querySelector("[data-transfer-form]").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await controller.open("export", { id: "fixture", name: "Private fixture" });
    check(field("ack").getBoundingClientRect().width === 16 && field("ack").getBoundingClientRect().height === 16, "consent uses a standard bounded checkbox");
    input("password", "fixture password value"); input("confirmPassword", "wrong value"); field("ack").checked = true; submit();
    await new Promise(done => setTimeout(done, 0)); check(!calls.length, "mismatched passwords must not dispatch");
    input("confirmPassword", "fixture password value");
    for (const [reason, key] of [["source-changed", "sourceChanged"], ["size-limit", "sizeLimit"], ["unsupported-encryption", "unsupportedEncryption"]]) {
      exportFailure = reason; submit(); await wait(() => !controller.isPending());
      check(button("message").textContent === window.MaskPilotDesktopLocales[locale]["ui.transfer." + key], "known owner failures use safe localized feedback");
    }
    exportFailure = undefined; hold = true; submit(); await wait(() => release);
    check(controller.isPending() && field("password").disabled === false && field("password").closest("fieldset").disabled, "pending transfer must disable form");
    controller.close(); check(controller.isOpen(), "pending close must refuse");
    const cancel = new Event("cancel", { cancelable: true }); document.querySelector("dialog").dispatchEvent(cancel); check(cancel.defaultPrevented && controller.isOpen(), "pending Escape must refuse");
    release(); await wait(() => !controller.isPending()); check(downloads === 1 && field("password").value === "" && field("confirmPassword").value === "", "export download clears password");
    const old = document.querySelector("dialog"); controller.close(); check(!old.isConnected && !controller.isOpen(), "close removes transient dialog");
    await controller.open("import");
    check(field("target").options[1].textContent === "Local <safe> (local)" && !field("target").querySelector("safe"), "target labels use escaped actual projection names without invented browser versions");
    const transfer = new DataTransfer(); transfer.items.add(new File([new Uint8Array(100).fill(1)], "fixture.mpprofile")); field("file").files = transfer.files; field("file").dispatchEvent(new Event("change", { bubbles: true }));
    await wait(() => !controller.isPending()); input("password", "fixture password value"); input("target", "local"); input("name", "New environment");
    check(button("submit").disabled, "import requires successful preview");
    previewFailure = "profile-transfer-fingerprint-conflict"; button("preview").click(); await wait(() => !controller.isPending());
    check(button("submit").disabled && button("message").textContent === window.MaskPilotDesktopLocales[locale]["ui.transfer.fingerprintConflict"], "conflicting identity remains unavailable with actionable feedback");
    previewFailure = undefined; button("preview").click(); await wait(() => !controller.isPending());
    check(!button("submit").disabled, "valid preview enables import");
    check(button("summary").textContent.includes("Fixture <safe>") && !button("summary").querySelector("safe"), "preview text is never HTML");
    field("ack").checked = true; field("ack").dispatchEvent(new Event("input", { bubbles: true })); check(!button("submit").disabled, "privacy acknowledgement retains successful preview");
    submit(); await wait(() => !controller.isPending()); check(imports.length === 1 && field("password").closest("fieldset").disabled && !button("submit").disabled, "uncertain import retains frozen retry body");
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
    field("ack").checked = true;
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
