import "../scripts/artifacts/environment.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import assert from "node:assert/strict";
import { runNativeObservationCommand } from "./helpers/native-command.mjs";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";

test("owned native runtime preserves exact Settings arguments and Cookies through explicit historical-record repair", { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-settings-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-settings-product-"));
  let api, page, running = false;
  const settingsPath = "/v1/runtime-settings/runtime-settings-1";
  const flags = ["--disable-features=Translate,MediaRouter"];
  const cookieValue = "settings-repair-persistent";
  const storage = action => api.request(`/v1/browser-storage/browser-storage-1/${action}`, { method: "POST", body: {} });
  async function patch(value) {
    const result = await api.request(settingsPath, { method: "PATCH", body: { runtimeSettings: value } });
    assert.equal(result.status, 200, JSON.stringify(result.body)); return result.body.runtimeSettings;
  }
  async function nativeRoots() {
    const encoded = Buffer.from(root, "utf8").toString("base64");
    const script = `$ProgressPreference='SilentlyContinue'; $root=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}')); @(Get-CimInstance Win32_Process -Filter "name='chrome.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine -notlike '*--type=*' -and $_.CommandLine.Contains($root) } | Select-Object ProcessId,ExecutablePath,CommandLine) | ConvertTo-Json -Compress`;
    const output = (await runNativeObservationCommand("powershell", ["-NoProfile", "-NonInteractive", "-OutputFormat", "Text", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], { encoding: "utf8", windowsHide: true, timeout: 10000 })).trim();
    const value = output ? JSON.parse(output) : []; return Array.isArray(value) ? value : [value];
  }
  async function launch() {
    const listener = createServer(); await new Promise(resolve => listener.listen(0, "127.0.0.1", resolve));
    const port = listener.address().port; await new Promise(resolve => listener.close(resolve));
    const settings = await patch({ launchArgs: { extraArgs: [...flags, `--remote-debugging-port=${port}`] } });
    const result = await api.request("/v1/profiles/profile-1/launch", { method: "POST", body: {} });
    running = result.body.profile?.status === "running";
    assert.equal(result.status, 202, JSON.stringify(result.body)); assert.equal(running, true);
    page = await connectChromiumPage(port); assert.equal(typeof await page.evaluate("navigator.userAgent"), "string");
    const roots = await nativeRoots(); assert.equal(roots.length, 1);
    assert.equal(resolve(roots[0].ExecutablePath).toLowerCase(), resolve(settings.paths.productExecutablePath).toLowerCase());
    for (const expected of ["--headless=new", "--lang=en-US", flags[0], `--remote-debugging-port=${port}`]) assert.equal(roots[0].CommandLine.includes(expected), true, `Missing owned native argument ${expected.split("=")[0]}`);
    page.close(); page = undefined;
  }
  async function stop() {
    const result = await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} });
    assertProfileStopAcknowledged(result, "profile-1"); running = false; assert.equal((await nativeRoots()).length, 0);
  }
  async function assertCookie() {
    const result = await storage("export-cookies"); assert.equal(result.status, 200);
    assert.equal(result.body.result.cookies.find(cookie => cookie.name === "settings-persistent")?.value, cookieValue);
  }
  let fixtureFailure;
  try {
    api = await startLocalApi(root, { ipc: true });
    const original = await patch({ mode: "headless", browserUiLocale: "en-US" });
    await launch();
    assert.equal((await api.request("/v1/browser-storage/browser-storage-1/import-cookies", { method: "POST", body: { cookies: [{ name: "settings-persistent", value: cookieValue, url: "https://settings.example.test/", expires: Math.floor(Date.now() / 1000) + 86400 }] } })).status, 202);
    await stop(); await launch(); await assertCookie(); await stop();
    const profilesBefore = await readFile(join(root, "persistence", "profiles.json"));
    await api.stop(); api = undefined;
    const file = join(root, "persistence", "runtimeSettings.json");
    const records = JSON.parse(await readFile(file, "utf8")), stored = records.find(record => record.data.kind === "settings" && record.data.id === original.id);
    Object.assign(stored.data, { target: "historical-invalid", mode: "historical-invalid", certificateErrorPolicy: "historical-invalid", allowedCarriers: ["historical-invalid"] });
    const invalid = JSON.stringify(records); await writeFile(file, invalid);
    api = await startLocalApi(root, { ipc: true });
    const inspection = await api.request("/v1/runtime-settings"); assert.equal(inspection.status, 200);
    const inspected = inspection.body.items.find(row => row.id === original.id);
    assert.equal(inspected.validation.status, "invalid"); assert.equal(inspected.repairDraft.mode, "historical-invalid"); assert.equal(inspected.mode, undefined);
    assert.equal(await readFile(file, "utf8"), invalid); assert.deepEqual(await readFile(join(root, "persistence", "profiles.json")), profilesBefore);
    assert.equal((await api.request("/v1/profiles/profile-1/launch", { method: "POST", body: {} })).status, 503);
    assert.equal((await nativeRoots()).length, 0); assert.equal(await readFile(file, "utf8"), invalid);
    assert.equal((await api.request(settingsPath, { method: "PATCH", body: { runtimeSettings: { mode: "headless" } } })).status, 400); assert.equal(await readFile(file, "utf8"), invalid);
    const repaired = await patch({ mode: "headless", target: "chromium", certificateErrorPolicy: "default", allowedCarriers: original.allowedCarriers });
    assert.equal(repaired.id, original.id); assert.equal(repaired.profileId, original.profileId); assert.equal(repaired.createdAt, original.createdAt);
    assert.deepEqual(repaired.paths, original.paths); assert.equal(repaired.browserUiLocale, "en-US"); assert.equal(repaired.launchArgs.extraArgs[0], flags[0]);
    await launch(); await assertCookie(); await stop();
    const saved = (await api.request("/v1/runtime-settings")).body.items.find(row => row.id === original.id);
    await api.stop(); api = await startLocalApi(root, { ipc: true });
    assert.deepEqual((await api.request("/v1/runtime-settings")).body.items.find(row => row.id === original.id), saved);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "authenticated Settings API -> Profile Core -> Browser Bridge -> owned Chromium", exactCommaArgumentAndHeadlessLocaleObserved: true, cookiePositiveControlBeforeFault: true, historicalInvalidReadDoesNotDefaultOrWrite: true, invalidLaunchHasNoNativeRoot: true, incompleteRepairRejected: true, explicitRepairPreservesMetadataPathsAndCookies: true, repairedSettingsSurviveServiceRestart: true, formalDesktopSettingsProven: false }));
  } catch(error) { fixtureFailure=error; throw error; } finally {
    await cleanupNativeApiFixture({root,prefix:"maskpilot-settings-product-",api,failure:fixtureFailure,before:[
      ()=>page?.close(),
      ...(running?[async()=>assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop",{method:"POST",body:{}}),"profile-1")]:[])
    ],after:[]});
  }
});
