import assert from "node:assert/strict";
import { readFile, rename, mkdir, rm } from "node:fs/promises";
import { join, dirname, resolve } from "node:path";
import { createServer } from "node:http";
import { nativeGraphicsBackendArgs } from "../../tests/helpers/native-graphics-backend.mjs";
import { closeWindowsWithUserAction } from "./native-desktop-controls.mjs";
import { acceptMediaMetadataEditor } from "./media-metadata-editor-acceptance.mjs";
import { acceptGpuConstraintsEditor } from "./gpu-constraints-editor-acceptance.mjs";

export async function acceptFingerprintEditor(context) {
  const { appData, debugPort, controls, startDesktop, request, normalExit, capture, waitFor, getDesktop, setStep } = context;
  const { clickControl, clickDisabledControl, replaceInputText, selectOptionWithKeys, evaluateBoolean, evaluateJson, withRequestGate } = controls;
  const drawer = "#asset-drawer.open", save = `${drawer} [data-editor-save]`;
  const fingerprintPath = join(appData, "persistence", "fingerprints.json"), backupPath = fingerprintPath + ".native-owned-backup";
  assert.equal(dirname(resolve(fingerprintPath)), resolve(appData, "persistence"));
  let storageFault = false;
  const positionFacts = [];
  const timezoneFacts = [];
  const doNotTrackRequests = [];
  const server = createServer(async (request, response) => {
    const tag = new URL(request.url, "http://fixture.invalid").searchParams.get("tag");
    if (tag?.startsWith("dnt-")) doNotTrackRequests.push({ tag, header: request.headers.dnt ?? null });
    if (request.method === "POST" && request.url === "/timezone-facts") {
      let body = ""; for await (const chunk of request) { body += chunk; assert.ok(body.length <= 8192); }
      timezoneFacts.push(JSON.parse(body)); response.writeHead(204); response.end(); return;
    }
    if (request.method === "POST" && request.url === "/position-facts") {
      let body = ""; for await (const chunk of request) body += chunk;
      positionFacts.push(JSON.parse(body)); response.writeHead(204); response.end(); return;
    }
    response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store" });
    response.end(`<!doctype html><html><title>Fingerprint configuration acceptance</title><body>Controlled native fingerprint acceptance
      <button id="read-fixed-location">Read controlled native location</button><script>
        let newerZoneSupported;try{new Intl.DateTimeFormat('en',{timeZone:'America/Coyhaique'});newerZoneSupported=true;}catch(error){if(error.name!=='RangeError')throw error;newerZoneSupported=false;}
        fetch('/timezone-facts',{method:'POST',body:JSON.stringify({tag:new URL(location.href).searchParams.get('tag'),zone:Intl.DateTimeFormat().resolvedOptions().timeZone,newerZoneSupported})});
        document.querySelector('#read-fixed-location').onclick=()=>{
          const report=result=>fetch('/position-facts',{method:'POST',body:JSON.stringify(result)});
          navigator.geolocation.getCurrentPosition(position=>report({latitude:position.coords.latitude,longitude:position.coords.longitude,accuracy:position.coords.accuracy,native:position instanceof GeolocationPosition}),error=>report({error:error.code}),{maximumAge:0,timeout:2000});
        };
      </script></body></html>`);
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  async function read() { const response = await request("/v1/fingerprints"); assert.equal(response.status, 200); return response.body.fingerprints; }
  const source = async () => (await read()).find(row => row.id === "fingerprint-1");
  async function settled() { await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('.view.active .status-line-inline')"), "actual Fingerprint list settled", 10000); }
  async function fingerprints() { await clickControl(debugPort, '[data-view-target="fingerprints"]'); await settled(); await clickControl(debugPort, '.view.active [data-refresh-view]'); await settled(); }
  async function edit() { await fingerprints(); await clickControl(debugPort, '[data-inline-row="fingerprint-1"][data-inline-action="fingerprint.edit"]'); }
  async function section(id) {
    if (!await evaluateBoolean(debugPort, `document.querySelector('[data-fingerprint-section="${id}"]')?.open === true`)) await clickControl(debugPort, `[data-fingerprint-section="${id}"] > summary`);
  }
  async function value(name, expected) { assert.equal(await evaluateJson(debugPort, `document.querySelector('${drawer} [name="${name}"]').value`), expected); }
  async function closeDraft(selector) {
    const cdp = await controls.connectRenderer(debugPort); let accepted;
    const off = cdp.on("Page.javascriptDialogOpening", () => { accepted = cdp.send("Page.handleJavaScriptDialog", { accept: true }); });
    try {
      await cdp.send("Page.enable"); await clickControl(debugPort, `${selector} [data-editor-close]`);
      await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('.drawer.open')"), "actual Fingerprint draft discard completed", 10000);
      if (accepted) await accepted;
    } finally { off(); cdp.close(); }
  }
  async function runtime(action) {
    await clickControl(debugPort, '[data-view-target="profiles"]'); await settled();
    await clickControl(debugPort, `[data-inline-row="profile-1"][data-inline-action="profile.${action}"]`);
    const next = action === "start" ? "stop" : "start";
    await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector('[data-inline-row="profile-1"][data-inline-action="profile.${next}"]:not(:disabled)'))`), "actual native " + action, 60000);
  }
  async function observed() {
    const response = await request("/v1/profiles/profile-1/browser-control", "POST", { action: "evaluateJson", expression: "({secure:window.isSecureContext,width:screen.width,height:screen.height,dpr:devicePixelRatio,language:navigator.language,cpu:navigator.hardwareConcurrency,memory:navigator.deviceMemory})" });
    assert.equal(response.status, 200, JSON.stringify(response.body)); return response.body.evaluation.value;
  }
  async function nativeReport() {
    let report;
    await withRequestGate(debugPort, [{ urlPattern: "*/v1/profiles/profile-1/diagnostics", requestStage: "Response" }], async gate => {
      let held; gate.handle(event => event.request.method === "POST" ? (held = event) : gate.continue(event));
      await clickControl(debugPort, '[data-inline-row="profile-1"][data-inline-action="profile.diagnose"]');
      await waitFor(() => held, "actual native Diagnose report response", 60000);
      assert.equal(held.responseStatusCode, 202); await gate.continue(held); await gate.waitForResponse(held, 202);
      const body = await gate.send("Network.getResponseBody", { requestId: held.networkId });
      report = JSON.parse(body.result.base64Encoded ? Buffer.from(body.result.body, "base64").toString() : body.result.body).report;
    });
    await waitFor(() => evaluateBoolean(debugPort, "document.querySelector('.view.active')?.dataset.view === 'diagnostics' && !document.querySelector('.view.active .status-line-inline')"), "actual Diagnose receipt rendered", 10000);
    return report;
  }

  try {
  await startDesktop();
  setStep("native optional text unset, cancel, explicit empty and reopen");
  const absentText = await source();
  assert.equal(absentText.schema.browser.clientHintsPlatformVersion, undefined); assert.equal(absentText.schema.graphics.canvasNoiseSeed, undefined);
  const absentBytes = await readFile(fingerprintPath);
  await edit();
  await selectOptionWithKeys(debugPort, `${drawer} [name="clientHintsPlatformVersionEmpty"]`, "true");
  await section("graphics"); await selectOptionWithKeys(debugPort, `${drawer} [name="canvasNoiseSeedEmpty"]`, "true");
  await section("identity"); await value("clientHintsPlatformVersionEmpty", "true");
  await closeDraft(drawer); assert.deepEqual(await readFile(fingerprintPath), absentBytes);
  await edit(); await value("clientHintsPlatformVersionEmpty", "false");
  await selectOptionWithKeys(debugPort, `${drawer} [name="clientHintsPlatformVersionEmpty"]`, "true");
  await section("graphics"); await value("canvasNoiseSeedEmpty", "false");
  await selectOptionWithKeys(debugPort, `${drawer} [name="canvasNoiseSeedEmpty"]`, "true");
  await clickControl(debugPort, save); await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "explicit empty text saved", 10000);
  const emptyText = await source(); assert.equal(emptyText.schema.browser.clientHintsPlatformVersion, ""); assert.equal(emptyText.schema.graphics.canvasNoiseSeed, "");
  await edit(); await value("clientHintsPlatformVersion", ""); await section("graphics"); await value("canvasNoiseSeed", ""); await closeDraft(drawer);
  setStep("real saved Fingerprint setup and reference-only native Profile wizard");
  const gpuArgs = [...nativeGraphicsBackendArgs];
  assert.equal((await request("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { allowlist: gpuArgs, extraArgs: gpuArgs } } })).status, 200);
  assert.equal((await request("/v1/profiles/profile-1", "PATCH", { profile: { startupUrl: origin } })).status, 200);
  assert.equal((await request("/v1/fingerprints/fingerprint-1", "PATCH", { fingerprint: { templateId: "desktop_windows_chrome_us", schema: {
    locale: { locale: "fr-FR", languages: ["fr-FR", "fr"], timezone: "Europe/Paris" },
    display: { width: 1440, height: 900, deviceScaleFactor: 1.25 }, hardware: { concurrency: 12, deviceMemory: 16, platform: "Win32" },
    graphics: { canvasNoiseSeed: "saved-fingerprint-editor-seed" }, media: { plugins: "hidden", pdfViewer: "real", auditMarker: "preserved-native-metadata" },
    network: { portAllowlist: [8080, 9090] }, capabilities: { permissions: [{ name: "geolocation", state: "denied" }] }
  } } })).status, 200);
  let before = await source();
  await clickControl(debugPort, '[data-view-target="profiles"]'); await settled();
  await clickControl(debugPort, '[data-inline-row="profile-1"][data-inline-action="profile.edit"]');
  await clickControl(debugPort, '#profile-drawer.open [data-step="fingerprint"]');
  await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('[data-fingerprint-bound-schema]')) && document.querySelector('[data-fingerprint-bound-schema]').textContent.includes('fr-FR')"), "native wizard projects saved Fingerprint without unwired inputs", 10000);
  assert.equal(await evaluateBoolean(debugPort, "!document.querySelector('#profile-drawer.open [name=\"userAgent\"]') && Boolean(document.querySelector('#profile-drawer.open [name=\"fingerprintId\"]'))"), true);
  await closeDraft("#profile-drawer.open");

  setStep("native unset optional architecture can explicitly become an empty string");
  assert.equal(before.schema.browser.clientHintsArchitecture, undefined);
  await edit(); await selectOptionWithKeys(debugPort, `${drawer} [name="clientHintsArchitecture"]`, "");
  await clickControl(debugPort, save); await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "explicit empty optional value saved", 10000);
  before = await source(); assert.equal(before.schema.browser.clientHintsArchitecture, "");

  setStep("saved advanced fields and actual sparse PATCH preserve a newer editor");
  await edit();
  assert.equal(await evaluateBoolean(debugPort, "document.querySelector('[data-fingerprint-metadata-notice]')?.textContent.includes('schema.media.auditMarker') && document.querySelector('[data-fingerprint-metadata-notice]').textContent.includes('do not configure browser behavior')"), true);
  for (const [name, expected] of Object.entries({ assetBrowserMajor: String(before.schema.browser.majorVersion), assetLanguage: "fr-FR", assetLanguages: '["fr-FR","fr"]', assetTimezone: "Europe/Paris", screenWidth: "1440", screenHeight: "900", assetDeviceScale: "1.25", cpuCores: "12", memoryGb: "16", hardwarePlatform: "Win32", canvasNoiseSeed: "saved-fingerprint-editor-seed", pluginsPolicy: "hidden", pdfViewerPolicy: "real", portGuardAllowlist: "[8080,9090]" })) await value(name, expected);
  assert.equal(await evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open [name=\"assetGeolocation\"]') && !document.querySelector('#asset-drawer.open [name=\"webgpuExpectedLimits\"]')"), true);
  await section("hardware"); await replaceInputText(debugPort, `${drawer} [name="screenWidth"]`, "1600");
  await withRequestGate(debugPort, [{ urlPattern: "*/v1/fingerprints/fingerprint-1", requestStage: "Response" }], async gate => {
    let held; gate.handle(event => event.request.method === "PATCH" ? (held = event) : gate.continue(event));
    await clickControl(debugPort, save); await waitFor(() => held, "actual sparse update committed response held", 10000);
    assert.equal(held.responseStatusCode, 200); assert.deepEqual(JSON.parse(held.request.postData).fingerprint, { schema: { display: { width: 1600 } } });
    await clickDisabledControl(debugPort, save); assert.equal(await evaluateBoolean(debugPort, "document.querySelector('#asset-drawer.open [name=\"screenWidth\"]').disabled"), true);
    assert.deepEqual((await source()).schema, { ...before.schema, display: { ...before.schema.display, width: 1600 } });
    await closeDraft(drawer); await clickControl(debugPort, '[data-template-create]');
    await replaceInputText(debugPort, `${drawer} [name="name"]`, "Newer independent Fingerprint draft");
    await gate.continue(held); await gate.waitForResponse(held, 200);
    await value("name", "Newer independent Fingerprint draft");
    assert.equal(await evaluateBoolean(debugPort, "document.activeElement?.name === 'name'"), true);
  });
  await closeDraft(drawer); const committed = await source();
  assert.equal(committed.createdAt, before.createdAt); assert.equal(committed.templateId, before.templateId);

  setStep("owner rejection and local JSON failure retain native input/focus with no writes");
  await edit(); await section("hardware"); await replaceInputText(debugPort, `${drawer} [name="screenWidth"]`, "0");
  const bytes = await readFile(join(appData, "persistence", "fingerprints.json"));
  await clickControl(debugPort, save);
  await waitFor(() => evaluateBoolean(debugPort, "document.activeElement?.name === 'screenWidth' && document.activeElement.getAttribute('aria-invalid') === 'true'"), "actual owner field feedback", 10000);
  await value("screenWidth", "0"); assert.deepEqual(await readFile(join(appData, "persistence", "fingerprints.json")), bytes);
  await replaceInputText(debugPort, `${drawer} [name="screenWidth"]`, "1600");
  await section("identity"); await replaceInputText(debugPort, `${drawer} [name="assetBrowserMajor"]`, "9007199254740992"); await clickControl(debugPort, save);
  await waitFor(() => evaluateBoolean(debugPort, "document.activeElement?.name === 'assetBrowserMajor' && document.activeElement.getAttribute('aria-invalid') === 'true'"), "native unsafe integer owner feedback", 10000);
  assert.deepEqual(await readFile(fingerprintPath), bytes);
  await replaceInputText(debugPort, `${drawer} [name="assetBrowserMajor"]`, String(before.schema.browser.majorVersion));
  await section("graphics"); await replaceInputText(debugPort, `${drawer} [name="fonts"]`, "[invalid"); await clickControl(debugPort, save);
  await waitFor(() => evaluateBoolean(debugPort, "document.activeElement?.name === 'fonts' && document.activeElement.getAttribute('aria-invalid') === 'true'"), "local invalid JSON focus", 10000);
  await value("fonts", "[invalid"); assert.deepEqual(await readFile(join(appData, "persistence", "fingerprints.json")), bytes);
  await capture("fingerprint-invalid-retained.png"); await closeDraft(drawer);

  setStep("native storage unavailability retains draft with an uncertain receipt and refresh recovery");
  await edit(); await replaceInputText(debugPort, `${drawer} [name="name"]`, "Storage recovery input");
  const faultBytes = await readFile(fingerprintPath);
  await rename(fingerprintPath, backupPath); storageFault = true; await mkdir(fingerprintPath);
  await withRequestGate(debugPort, [{ urlPattern: "*/v1/fingerprints/fingerprint-1", requestStage: "Response" }], async gate => {
    let held; gate.handle(event => event.request.method === "PATCH" ? (held = event) : gate.continue(event));
    await clickControl(debugPort, save); await waitFor(() => held, "actual unavailable storage response", 10000);
    assert.equal(held.responseStatusCode, 503); await gate.continue(held); await gate.waitForResponse(held, 503);
  });
  await waitFor(() => evaluateBoolean(debugPort, "document.querySelector('#asset-drawer.open [name=\"name\"]')?.value === 'Storage recovery input' && document.querySelector('.status-strip').textContent.includes('could not be confirmed') && !document.querySelector('#asset-drawer.open [data-editor-save]').disabled"), "actual unavailable write retains native draft and uncertain feedback", 10000);
  await capture("fingerprint-storage-unconfirmed.png"); assert.deepEqual(await readFile(backupPath), faultBytes);
  await rm(fingerprintPath, { recursive: true }); await rename(backupPath, fingerprintPath); storageFault = false;
  await closeDraft(drawer); await edit(); assert.equal((await source()).name, before.name);
  await replaceInputText(debugPort, `${drawer} [name="name"]`, "Storage recovery input"); await clickControl(debugPort, save);
  await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "native save succeeds after restored storage and fresh read", 10000);
  assert.equal((await source()).name, "Storage recovery input");
  await edit(); await replaceInputText(debugPort, `${drawer} [name="name"]`, before.name); await clickControl(debugPort, save);
  await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "native source name restoration", 10000);

  setStep("native Duplicate with one changed field preserves all saved source data");
  await fingerprints(); await clickControl(debugPort, '[data-template-duplicate="fingerprint-1"]');
  await replaceInputText(debugPort, `${drawer} [name="name"]`, "Configured copy"); await section("hardware");
  await replaceInputText(debugPort, `${drawer} [name="screenWidth"]`, "1800"); await clickControl(debugPort, save);
  await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "actual configured copy saved", 10000);
  const copy = (await read()).find(row => row.name === "Configured copy"); assert.ok(copy && copy.id !== before.id);
  assert.deepEqual(copy.schema, { ...committed.schema, display: { ...committed.schema.display, width: 1800 } }); assert.equal(copy.templateId, committed.templateId);
  assert.deepEqual(copy.schemaMetadataFields, ["schema.media.auditMarker"]);

  setStep("actual native launch/immutable running configuration/Stop and relaunch/diagnostics");
  await runtime("start"); assert.deepEqual(await observed(), { secure: true, width: 1600, height: 900, dpr: 1.25, language: "fr-FR", cpu: 12, memory: 16 });
  await edit(); await section("hardware"); await replaceInputText(debugPort, `${drawer} [name="screenWidth"]`, "1700"); await clickControl(debugPort, save);
  await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "configuration for next launch saved", 10000);
  assert.equal((await observed()).width, 1600); await runtime("stop"); await runtime("start"); assert.equal((await observed()).width, 1700);
  const screen = (await nativeReport()).rows.find(row => row.kind === "observed" && row.requirementId === "display.screen");
  assert.equal(screen.status, "passed"); assert.deepEqual(screen.actual, { width: 1700, height: 900, deviceScaleFactor: 1.25 });
  await capture("fingerprint-native-diagnostics.png"); await runtime("stop");
  assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit(); await startDesktop(); await edit();
  await value("screenWidth", "1700"); await value("assetLanguage", "fr-FR"); await value("canvasNoiseSeed", "saved-fingerprint-editor-seed");
  assert.deepEqual((await read()).find(row => row.id === copy.id).schema, copy.schema);
  setStep("native field-level input and persisted reopen for all38 supported controls");
  const typedFields = [];
  const groups = {
    identity: { assetBrowserMajor: "127", userAgent: before.schema.browser.userAgent.replace(/Chrome\/\d+(?:\.\d+)*/, "Chrome/127.0.0.0"), clientHintsPlatform: "Windows", clientHintsPlatformVersion: "10.0.0", clientHintsArchitecture: "x86", clientHintsBitness: "64", clientHintsMobile: "false", clientHintsBrands: '[{"brand":"Chromium","version":"127"}]' },
    locale: { assetLanguage: "de-DE", assetLanguages: '["de-DE","de"]', assetTimezone: "Europe/Berlin", geolocationMode: "override", geolocationLatitude: "0", geolocationLongitude: "0", geolocationAccuracy: "0" },
    hardware: { screenWidth: "1800", screenHeight: "1000", assetDeviceScale: "1.5", cpuCores: "6", memoryGb: "8", hardwarePlatform: "Win32" },
    graphics: { assetWebglVendor: "Configured vendor", assetWebglRenderer: "Configured renderer", canvasNoiseSeed: "typed-native-seed", canvasNoise: "off", audioNoise: "stable", webgpuMode: "report-only", fonts: '["Arial","Family, with comma"]', clientRectsNoise: "stable-noise" },
    capabilities: { pluginsPolicy: "real", pdfViewerPolicy: "hidden", mediaDevicesMode: "empty", speechOverride: "empty", highSignalApisPolicy: "hidden", webrtc: "block", portGuard: "block-localhost", portGuardAllowlist: JSON.stringify([server.address().port]), permissionsJson: JSON.stringify([{ name: "geolocation", state: "denied", origin }]) }
  };
  for (const [group, entries] of Object.entries(groups)) {
    await section(group);
    for (const [name, text] of Object.entries(entries)) {
      const selector = `${drawer} [name="${name}"]`;
      if (await evaluateBoolean(debugPort, `document.querySelector(${JSON.stringify(selector)})?.tagName === 'SELECT'`)) await selectOptionWithKeys(debugPort, selector, text);
      else await replaceInputText(debugPort, selector, text);
      await value(name, text); typedFields.push(name);
    }
  }
  assert.equal(typedFields.length, 38); await clickControl(debugPort, save);
  await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "actual all-field configuration save", 10000);
  const allFieldsSaved = await source();
  assert.equal(allFieldsSaved.schema.browser.majorVersion, 127); assert.equal(allFieldsSaved.schema.browser.clientHintsMobile, false);
  assert.equal(allFieldsSaved.schema.locale.timezone, "Europe/Berlin"); assert.equal(allFieldsSaved.schema.hardware.platform, "Win32");
  assert.deepEqual(allFieldsSaved.schema.fontText.expectedFamilies, ["Arial", "Family, with comma"]);
  assert.equal(allFieldsSaved.schema.media.plugins, "real"); assert.equal(allFieldsSaved.schema.media.pdfViewer, "hidden");
  assert.deepEqual(allFieldsSaved.schema.capabilities.permissions, [{ name: "geolocation", state: "denied", origin }]);
  assert.equal(allFieldsSaved.templateId, before.templateId); assert.equal(allFieldsSaved.createdAt, before.createdAt);
  assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit(); await startDesktop(); await edit();
  for (const entries of Object.values(groups)) for (const [name, text] of Object.entries(entries)) await value(name, text);
  await capture("fingerprint-all-fields-reopened.png");

  setStep("native invalid timezone rejects without writes, then platform/empty metadata/alias Diagnose matches");
  await section("locale"); await replaceInputText(debugPort, `${drawer} [name="assetTimezone"]`, "Not/A_Timezone");
  const invalidTimezoneBytes = await readFile(join(appData, "persistence", "fingerprints.json")); await clickControl(debugPort, save);
  await waitFor(() => evaluateBoolean(debugPort, "document.activeElement?.name === 'assetTimezone' && document.activeElement.getAttribute('aria-invalid') === 'true'"), "native invalid timezone owner feedback", 10000);
  assert.deepEqual(await readFile(join(appData, "persistence", "fingerprints.json")), invalidTimezoneBytes);
  for (const offset of ["+05:00", "-08:00"]) {
    await replaceInputText(debugPort, `${drawer} [name="assetTimezone"]`, offset); await clickControl(debugPort, save);
    await waitFor(() => evaluateBoolean(debugPort, "document.activeElement?.name === 'assetTimezone' && document.activeElement.getAttribute('aria-invalid') === 'true'"), "native numeric offset rejected", 10000);
    assert.deepEqual(await readFile(fingerprintPath), invalidTimezoneBytes);
  }
  await replaceInputText(debugPort, `${drawer} [name="assetTimezone"]`, "US/Eastern");
  await section("identity");
  const macUa = allFieldsSaved.schema.browser.userAgent.replace(/\([^)]*\)/, "(Macintosh; Intel Mac OS X 10_15_7)");
  await replaceInputText(debugPort, `${drawer} [name="userAgent"]`, macUa);
  await replaceInputText(debugPort, `${drawer} [name="clientHintsPlatform"]`, "macOS");
  await replaceInputText(debugPort, `${drawer} [name="clientHintsPlatformVersion"]`, "");
  await selectOptionWithKeys(debugPort, `${drawer} [name="clientHintsArchitecture"]`, "");
  await selectOptionWithKeys(debugPort, `${drawer} [name="clientHintsBitness"]`, "");
  await section("hardware"); await replaceInputText(debugPort, `${drawer} [name="hardwarePlatform"]`, "MacIntel");
  await clickControl(debugPort, save); await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "native identity and alias configuration saved", 10000);
  await runtime("start"); const identityReport = await nativeReport();
  const identityRow = id => identityReport.rows.find(row => row.kind === "observed" && row.requirementId === id);
  for (const id of ["identity.platform", "identity.clientHintsMetadata", "identity.clientHintsFullVersions", "identity.browserMajor", "locale.timezone"]) assert.equal(identityRow(id)?.status, "passed", id);
  assert.equal(identityRow("identity.platform").actual, "MacIntel"); assert.equal(identityRow("identity.browserMajor").actual, 127);
  assert.equal(identityRow("identity.clientHintsMetadata").actual.platformVersion, ""); assert.equal(identityRow("identity.clientHintsMetadata").actual.architecture, ""); assert.equal(identityRow("identity.clientHintsMetadata").actual.bitness, "");
  assert.equal(identityRow("locale.timezone").actual, "America/New_York"); assert.equal((await source()).schema.locale.timezone, "US/Eastern");
  assert.equal(identityRow("fontText.expectedFamilies").status, "failed", "Missing configured local family must be a genuine observed failure");
  assert.equal(identityRow("context.propagation").status, "partial");
  assert.equal(identityRow("network.webRtc").status, "unverified");
  assert.equal(identityRow("identity.clientHintsFullVersions").actual.uaFullVersion,"127.0.0.0");
  await capture("fingerprint-native-identity-diagnostics.png");
  setStep("native same-major UA edit exposes full-version mismatch until Stop and relaunch");
  await edit(); await section("identity");
  const nextUa=macUa.replace("Chrome/127.0.0.0","Chrome/127.7.8.9");assert.notEqual(nextUa,macUa);
  await replaceInputText(debugPort, `${drawer} [name="userAgent"]`, nextUa);
  await clickControl(debugPort, save);await waitFor(()=>evaluateBoolean(debugPort,"!document.querySelector('#asset-drawer.open')"),"native same-major version saved",10000);
  await clickControl(debugPort, '[data-view-target="profiles"]');await settled();
  const fullMismatch=(await nativeReport()).rows.find(row=>row.kind==="observed"&&row.requirementId==="identity.clientHintsFullVersions");
  assert.equal(fullMismatch.status,"failed");assert.equal(fullMismatch.expected.uaFullVersion,"127.7.8.9");assert.equal(fullMismatch.actual.uaFullVersion,"127.0.0.0");
  assert.equal(await evaluateBoolean(debugPort,"Boolean(document.querySelector('[data-observed-requirement=\"identity.clientHintsFullVersions\"]'))"),true);
  await capture("fingerprint-native-full-version-mismatch.png");
  await runtime("stop");await runtime("start");
  const fullRestored=(await nativeReport()).rows.find(row=>row.kind==="observed"&&row.requirementId==="identity.clientHintsFullVersions");
  assert.equal(fullRestored.status,"passed");assert.equal(fullRestored.actual.uaFullVersion,"127.7.8.9");
  await capture("fingerprint-native-full-version-relaunched.png");await runtime("stop");
  assert.ok(closeWindowsWithUserAction(getDesktop().pid)>0);await normalExit();await startDesktop();await edit();
  await value("userAgent",nextUa);await closeDraft(drawer);
  await runtime("start");
  assert.equal((await nativeReport()).rows.find(row=>row.kind==="observed"&&row.requirementId==="identity.clientHintsFullVersions")?.status,"passed");
  await runtime("stop");
  setStep("native Unicode platform input survives child transport, Diagnose and normal relaunch");
  const unicodePlatform="Configured \u5e73\u53f0 \u{1f680}";
  await edit();await section("hardware");await replaceInputText(debugPort, `${drawer} [name="hardwarePlatform"]`, unicodePlatform);
  await clickControl(debugPort,save);await waitFor(()=>evaluateBoolean(debugPort,"!document.querySelector('#asset-drawer.open')"),"native Unicode platform saved",10000);
  assert.equal((await source()).schema.hardware.platform,unicodePlatform);await runtime("start");
  const unicodeRow=(await nativeReport()).rows.find(row=>row.kind==="observed"&&row.requirementId==="identity.platform");
  assert.equal(unicodeRow.status,"passed");assert.equal(unicodeRow.actual,unicodePlatform);
  await capture("fingerprint-native-unicode-platform.png");await runtime("stop");
  await edit();await section("hardware");await value("hardwarePlatform",unicodePlatform);
  await replaceInputText(debugPort, `${drawer} [name="hardwarePlatform"]`, "MacIntel");await clickControl(debugPort,save);
  await waitFor(()=>evaluateBoolean(debugPort,"!document.querySelector('#asset-drawer.open')"),"native platform restored",10000);
  setStep("native configured samples and truthful scoped Diagnose after local font repair");
  await edit(); await section("graphics");
  await replaceInputText(debugPort, `${drawer} [name="fonts"]`, '["Arial"]');
  await selectOptionWithKeys(debugPort, `${drawer} [name="webgpuMode"]`, "disabled");
  await clickControl(debugPort, save); await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "native sampled configuration saved", 10000);
  await runtime("start"); const sampledReport = await nativeReport();
  const sampled = id => sampledReport.rows.find(row => row.kind === "observed" && row.requirementId === id);
  for (const id of ["graphics.webgl", "graphics.canvasNoise", "graphics.audioNoise", "graphics.webgpu", "fontText.expectedFamilies", "fontText.clientRects", "media.pdfViewer", "media.mediaDevices", "capabilities.permissions"]) assert.equal(sampled(id)?.status, "passed", id + ": " + JSON.stringify(sampled(id)));
  assert.equal(sampled("media.speechVoices").status, "partial");
  assert.equal(sampled("graphics.webgl").actual.vendor, "Configured vendor");
  assert.equal(sampled("media.pdfViewer").actual, false);
  assert.equal(sampled("context.propagation").status, "partial");
  assert.equal(sampled("network.webRtc").status, "unverified");
  assert.equal(await evaluateBoolean(debugPort, "document.querySelector('[data-observed-requirement=\"graphics.webgl\"] dd:last-of-type')?.textContent.includes('Configured vendor') && document.querySelector('[data-observed-requirement=\"media.pdfViewer\"] dd:last-of-type')?.textContent === 'false'"), true);
  await clickControl(debugPort, '[data-observed-requirement="media.pdfViewer"] > span');
  await capture("fingerprint-native-calibrated-diagnostics.png"); await runtime("stop");
  setStep("native fixed location invalid, cancel, saved permission, actual callback and Diagnose");
  const locationBytes = await readFile(fingerprintPath);
  await edit(); await section("locale"); await replaceInputText(debugPort, `${drawer} [name="geolocationLatitude"]`, "91"); await clickControl(debugPort, save);
  await waitFor(() => evaluateBoolean(debugPort, "document.activeElement?.name === 'geolocationLatitude' && document.activeElement.getAttribute('aria-invalid') === 'true'"), "native invalid location focus", 10000);
  assert.deepEqual(await readFile(fingerprintPath), locationBytes);
  await replaceInputText(debugPort, `${drawer} [name="geolocationLatitude"]`, "-33.865143"); await closeDraft(drawer); assert.deepEqual(await readFile(fingerprintPath), locationBytes);
  await edit(); await section("locale"); await value("geolocationLatitude", "0");
  for (const [name, text] of Object.entries({ geolocationLatitude: "-33.865143", geolocationLongitude: "151.2099", geolocationAccuracy: "12.5" })) await replaceInputText(debugPort, `${drawer} [name="${name}"]`, text);
  await section("capabilities"); await replaceInputText(debugPort, `${drawer} [name="permissionsJson"]`, JSON.stringify([{ name: "geolocation", state: "granted", origin }]));
  await clickControl(debugPort, save); await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "fixed location saved", 10000);
  const fixedLocation = { mode: "override", latitude: -33.865143, longitude: 151.2099, accuracy: 12.5 }; assert.deepEqual((await source()).schema.location, fixedLocation);
  await runtime("start");
  const locationReady = await request("/v1/profiles/profile-1/browser-control", "POST", { action: "waitForSelector", selector: "#read-fixed-location", timeoutMs: 5000 });
  assert.equal(locationReady.status, 200, JSON.stringify(locationReady.body));
  const nativeLocation = await request("/v1/profiles/profile-1/browser-control", "POST", { action: "click", selector: "#read-fixed-location" });
  assert.equal(nativeLocation.status, 200, JSON.stringify(nativeLocation.body));
  await waitFor(() => positionFacts.length, "actual controlled native position callback", 5000);
  assert.deepEqual(positionFacts.at(-1), { latitude: fixedLocation.latitude, longitude: fixedLocation.longitude, accuracy: fixedLocation.accuracy, native: true });
  const locationReport = await nativeReport(), locationRow = locationReport.rows.find(row => row.kind === "observed" && row.requirementId === "locale.geolocation");
  assert.equal(locationRow.status, "passed", JSON.stringify(locationRow)); assert.equal(locationRow.actual.latitude, fixedLocation.latitude);
  await clickControl(debugPort, '[data-observed-requirement="locale.geolocation"] > span');
  assert.equal(await evaluateBoolean(debugPort, `(() => { const text = document.querySelector('[data-observed-requirement="locale.geolocation"] dd:last-of-type')?.textContent || ''; return text.includes('-33.865143') && text.includes('151.2099') && text.includes('12.5'); })()`), true);
  await capture("fingerprint-native-fixed-location.png"); await runtime("stop");
  setStep("native Duplicate resets inherited fixed coordinates through Core creation merge");
  const fixedSource = await source();
  await fingerprints(); await clickControl(debugPort, '[data-template-duplicate="fingerprint-1"]');
  await replaceInputText(debugPort, `${drawer} [name="name"]`, "Native location copy"); await section("locale");
  await selectOptionWithKeys(debugPort, `${drawer} [name="geolocationMode"]`, "native");
  await clickControl(debugPort, save); await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "native location copy saved", 10000);
  const nativeCopy = (await read()).find(row => row.name === "Native location copy");
  assert.ok(nativeCopy && nativeCopy.id !== fixedSource.id);
  assert.deepEqual(nativeCopy.schema, { ...fixedSource.schema, location: { mode: "native" } });
  assert.deepEqual(await source(), fixedSource);
  await fingerprints(); await clickControl(debugPort, `[data-inline-row="${nativeCopy.id}"][data-inline-action="fingerprint.edit"]`);
  await section("locale"); await value("geolocationMode", "native");
  for (const field of ["geolocationLatitude", "geolocationLongitude", "geolocationAccuracy"]) await value(field, "");
  await closeDraft(drawer);
  await edit(); await section("locale"); await selectOptionWithKeys(debugPort, `${drawer} [name="geolocationMode"]`, "native");
  await clickControl(debugPort, save); await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "native location restored", 10000);
  assert.deepEqual((await source()).schema.location, { mode: "native" });
  await runtime("start"); const nativeOnly = (await nativeReport()).rows.find(row => row.kind === "observed" && row.requirementId === "locale.geolocation");
  assert.equal(nativeOnly.status, "partial"); assert.match(nativeOnly.message, /does not request physical location/); await runtime("stop");
  setStep("native timezone support failure or positive execution, corrective edit and retry");
  assert.ok(timezoneFacts.length, "Actual native timezone capability must have been observed");
  const newerSupported = timezoneFacts[0].newerZoneSupported;
  assert.equal(typeof newerSupported, "boolean");
  assert.equal(timezoneFacts.every(row => row.newerZoneSupported === newerSupported), true);
  await edit(); await section("locale"); await replaceInputText(debugPort, `${drawer} [name="assetTimezone"]`, "America/Coyhaique");
  await clickControl(debugPort, save); await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "newer named timezone stored", 10000);
  assert.equal((await source()).schema.locale.timezone, "America/Coyhaique");
  assert.equal((await request("/v1/profiles/profile-1", "PATCH", { profile: { startupUrl: origin + "/?tag=newer-timezone" } })).status, 200);
  if (newerSupported) {
    await runtime("start"); await waitFor(() => timezoneFacts.some(row => row.tag === "newer-timezone"), "newer timezone first script", 5000);
    assert.equal(timezoneFacts.find(row => row.tag === "newer-timezone").zone, "America/Coyhaique");
    assert.equal((await nativeReport()).rows.find(row => row.kind === "observed" && row.requirementId === "locale.timezone").status, "passed");
    await runtime("stop");
  } else {
    await clickControl(debugPort, '[data-view-target="profiles"]'); await settled();
    await withRequestGate(debugPort, [{ urlPattern: "*/v1/profiles/profile-1/launch", requestStage: "Response" }], async gate => {
      let held; gate.handle(event => event.request.method === "POST" ? (held = event) : gate.continue(event));
      await clickControl(debugPort, '[data-inline-row="profile-1"][data-inline-action="profile.start"]');
      await waitFor(() => held, "native unsupported timezone Start response", 60000);
      assert.equal(held.responseStatusCode, 503); await gate.continue(held); await gate.waitForResponse(held, 503);
    });
    await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('[data-inline-row=\"profile-1\"][data-inline-action=\"profile.start\"]:not(:disabled)')) && !document.querySelector('.view.active .status-line-inline')"), "failed Start exposes retry", 10000);
    assert.equal(timezoneFacts.some(row => row.tag === "newer-timezone"), false);
    const logs = await request("/v1/profiles/profile-1/launch-logs"); assert.equal(logs.status, 200);
    assert.ok(logs.body.launchLogs.some(row => row.errorCode === "MP_RUNTIME_TIMEZONE_UNSUPPORTED" && /does not support the configured timezone/.test(row.detail)));
    await clickControl(debugPort, '[data-view-target="logs"]'); await settled();
    await waitFor(() => evaluateBoolean(debugPort, "document.querySelector('.view.active').textContent.includes('does not support the configured timezone')"), "actual log renders corrective timezone reason", 10000);
    await capture("fingerprint-native-timezone-rejected.png");
  }
  await edit(); await section("locale"); await value("assetTimezone", "America/Coyhaique");
  await replaceInputText(debugPort, `${drawer} [name="assetTimezone"]`, "US/Eastern"); await clickControl(debugPort, save);
  await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "native timezone corrected", 10000);
  assert.equal((await request("/v1/profiles/profile-1", "PATCH", { profile: { startupUrl: origin + "/?tag=repaired-timezone" } })).status, 200);
  await runtime("start"); await waitFor(() => timezoneFacts.some(row => row.tag === "repaired-timezone"), "repaired native timezone first script", 5000);
  assert.equal(timezoneFacts.find(row => row.tag === "repaired-timezone").zone, "America/New_York");
  assert.equal((await nativeReport()).rows.find(row => row.kind === "observed" && row.requirementId === "locale.timezone").status, "passed");
  await runtime("stop");
  setStep("native Do Not Track field cancellation and coherent browser/header transitions");
  const beforeDnt = await readFile(fingerprintPath);
  await edit(); await section("capabilities"); await value("doNotTrack", "native");
  await selectOptionWithKeys(debugPort, `${drawer} [name="doNotTrack"]`, "enabled");
  await closeDraft(drawer); assert.deepEqual(await readFile(fingerprintPath), beforeDnt);
  let nativeDnt;
  for (const [index, policy] of ["native", "enabled", "disabled", "native"].entries()) {
    const beforePolicy = await source();
    if (index !== 0) {
      await edit(); await section("capabilities");
      await selectOptionWithKeys(debugPort, `${drawer} [name="doNotTrack"]`, policy);
      await clickControl(debugPort, save); await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "native Do Not Track choice saved", 10000);
      assert.deepEqual((await source()).schema, { ...beforePolicy.schema, privacy: { ...beforePolicy.schema.privacy, doNotTrack: policy } });
    }
    const tag = "dnt-" + index;
    assert.equal((await request("/v1/profiles/profile-1", "PATCH", { profile: { startupUrl: origin + "/?tag=" + tag } })).status, 200);
    await runtime("start");
    const actualReply = await request("/v1/profiles/profile-1/browser-control", "POST", { action: "evaluateJson", expression: "({value:navigator.doNotTrack})" });
    assert.equal(actualReply.status, 200); const actual = actualReply.body.evaluation.value.value;
    if (index === 0) { assert.ok(actual === null || actual === "1"); nativeDnt = actual; }
    const expected = policy === "native" ? nativeDnt : policy === "enabled" ? "1" : null;
    assert.equal(actual, expected);
    await waitFor(() => doNotTrackRequests.some(row => row.tag === tag), "native first Do Not Track request", 5000);
    assert.equal(doNotTrackRequests.find(row => row.tag === tag).header, expected);
    const dntReport = (await nativeReport()).rows.find(row => row.kind === "observed" && row.requirementId === "privacy.doNotTrack");
    assert.equal(dntReport.status, policy === "native" ? "partial" : "passed"); assert.equal(dntReport.actual, expected);
    if (policy === "enabled") {
      await edit(); await section("capabilities"); await selectOptionWithKeys(debugPort, `${drawer} [name="doNotTrack"]`, "disabled");
      await clickControl(debugPort, save); await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "running Do Not Track edit saved", 10000);
      await clickControl(debugPort, '[data-view-target="profiles"]'); await settled();
      const mismatch = (await nativeReport()).rows.find(row => row.kind === "observed" && row.requirementId === "privacy.doNotTrack");
      assert.equal(mismatch.status, "failed"); assert.equal(mismatch.actual, "1");
      await capture("fingerprint-native-dnt-live-mismatch.png");
      await edit(); await section("capabilities"); await selectOptionWithKeys(debugPort, `${drawer} [name="doNotTrack"]`, "enabled");
      await clickControl(debugPort, save); await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#asset-drawer.open')"), "Do Not Track explicit intent restored", 10000);
    }
    await runtime("stop");
  }
  const mediaAcceptance = await acceptMediaMetadataEditor(context, { edit, section, runtime, nativeReport, source, fingerprints, settled, closeDraft, value, origin });
  const gpuAcceptance = await acceptGpuConstraintsEditor(context, { edit, section, runtime, nativeReport, source, fingerprints, settled, closeDraft, value, origin });
  assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit(); await startDesktop(); await edit();
  await value("hardwarePlatform", "MacIntel"); await value("clientHintsArchitecture", ""); await value("clientHintsBitness", ""); await value("assetTimezone", "US/Eastern");
  await value("geolocationMode", "native"); await value("geolocationLatitude", ""); await value("geolocationLongitude", ""); await value("geolocationAccuracy", "");
  await section("capabilities"); await value("doNotTrack", "native");
  assert.deepEqual((await read()).find(row => row.id === nativeCopy.id).schema, nativeCopy.schema);
  await closeDraft(drawer); assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit();
  return { savedFieldProjection: true, sparsePatchAndNewerDraftFocus: true, ownerAndLocalInvalidNoWrites: true, duplicatePreservesSourceSchemaAndTemplate: true,
    referenceOnlyWizard: true, nativeConfiguredValues: true, immutableRunningConfiguration: true, stopRelaunchAppliesSavedChange: true, nativeDiagnosticScreenMatches: true, normalReopenPreservesExactValues: true, nativeFieldInputInventory: typedFields,
    unsetToExplicitEmpty: true, invalidTimezoneNoWrite: true, independentPlatformAndEmptyMetadataObserved: true, canonicalAliasAndDeclaredVersionDiagnosed: true, nativeFullVersionMismatchAndRelaunch: true, nativeUnicodePlatformRoundtrip: true,
    nativeCalibratedSamplesDiagnosed: true, actualMissingFontFailureAndNativeRepair: true, unsupportedPassiveContextsAndWebRtcExplicit: true, softwareGpuControlNotPhysicalIdentity: true,
    unsafeIntegerRejectedWithoutWrites: true, opaqueMetadataPreservedAndExplained: true, storageFailureRetainsDraftAndUncertainReceipt: true, restoredStorageNativeSave: true,
    fixedLocationNativeControlsAndCallbacks: true, locationInvalidAndCancelNoWrite: true, nativeLocationRestoredWithoutPhysicalRead: true,
    duplicateNativeLocationResetAndReopen: true, numericTimezoneOffsetRejectedWithoutWrites: true,
    nativeTimezoneCapabilityBranchAndCorrectiveRetry: true, nativeNewerTimezoneSupported: newerSupported,
    nativeDoNotTrackCancelSaveFirstHeaderGetterLiveMismatchStopAndReopen: true, doNotTrackRequests, ...mediaAcceptance, ...gpuAcceptance };
  } finally {
    if (storageFault) {
      assert.equal(dirname(resolve(fingerprintPath)), resolve(appData, "persistence"));
      await rm(fingerprintPath, { recursive: true, force: true }); await rename(backupPath, fingerprintPath);
    }
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  }
}
