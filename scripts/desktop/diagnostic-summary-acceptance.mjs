import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { createServer as createHttpServer } from "node:http";
import { releaseNativeResources } from "../../tests/helpers/native-fixture-cleanup.mjs";
import { connectChromiumPage } from "../../tests/helpers/chromium-cdp.mjs";
import { registerPrivateDebuggerFixture, unauthenticatedDebuggerFetch } from "../../tests/helpers/private-debugger-client.mjs";
import { join } from "node:path";
import { closeWindowsWithUserAction } from "./native-desktop-controls.mjs";

export async function acceptDiagnosticSummary(context) {
  const { appData, debugPort, controls, startDesktop, refresh, profiles, request, normalExit, capture, waitFor, rootPids, getDesktop, setStep } = context;
  const { clickControl, clickDisabledControl, evaluateBoolean } = controls;
  const start = '[data-inline-row="profile-1"][data-inline-action="profile.start"]', stop = '[data-inline-row="profile-1"][data-inline-action="profile.stop"]';
  const card = '[data-profile-card][data-row-id="profile-1"]', summarySelector = `${card} [data-profile-diagnostics]`;
  await startDesktop();
  setStep("native missing summary and Diagnose report projection");
  assert.deepEqual((await profile()).diagnostics, { status: "unverified" });
  assert.equal(await evaluateBoolean(debugPort, `document.querySelector(${JSON.stringify(summarySelector)})?.dataset.reportId === '' && document.querySelector(${JSON.stringify(summarySelector + " strong")})?.textContent === 'Unverified'`), true);
  await diagnose();
  await returnToProfiles();
  const planned = await assertSummary(); assert.notEqual(planned.status, "passed", "non-running observations cannot establish accepted browser behavior");

  setStep("real native error-page launch exposes failed latest report while runtime remains running");
  const closedPort = await unusedPort();
  assert.equal((await request("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { startupUrl: `http://127.0.0.1:${closedPort}/diagnostic-failure` } })).status, 200);
  await clickControl(debugPort, start); await state("running", stop);
  const failed = await assertSummary(); assert.equal(failed.status, "failed"); assert.notEqual(failed.reportId, planned.reportId);
  assert.equal(await evaluateBoolean(debugPort, "document.querySelector('[data-profile-readiness]')?.dataset.attention === 'true'"), true, "failed report must not produce a ready workspace");
  await controls.evaluate(debugPort, `document.querySelector(${JSON.stringify(summarySelector)}).scrollIntoView({block:'center',behavior:'instant'})`);
  await capture("profile-failed-diagnostic-summary.png");
  await clickControl(debugPort, stop); await state("stopped", start);
  assert.deepEqual((await profile()).diagnostics, failed);
  const previousDesktop = getDesktop().pid;
  assert.ok(closeWindowsWithUserAction(previousDesktop) > 0); await normalExit();
  await startDesktop(); assert.notEqual(getDesktop().pid, previousDesktop); assert.deepEqual(await assertSummary(), failed);

  setStep("new actual report replaces failure and corrupt summary preserves known row with explicit error");
  assert.equal((await request("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { startupUrl: "" } })).status, 200);
  await clickControl(debugPort, start); await state("running", stop);
  const replaced = await assertSummary(); assert.notEqual(replaced.reportId, failed.reportId);
  await clickControl(debugPort, stop); await state("stopped", start);
  const file = join(appData, "persistence", "diagnosticReports.json"), bytes = await readFile(file);
  let disabledPointer;
  try {
    await writeFile(file, "{controlled-diagnostic-summary-unavailable");
    await clickControl(debugPort, ".view.active [data-refresh-view]");
    await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('.view.active .status-line-inline.error'))"), "native unavailable summary feedback", 10000);
    assert.equal(await evaluateBoolean(debugPort, `document.querySelector(${JSON.stringify(summarySelector)})?.dataset.reportId === ${JSON.stringify(replaced.reportId)}`), true);
    disabledPointer = await clickDisabledControl(debugPort, start);
    const unavailable = await request("/v1/profiles"); assert.equal(unavailable.status, 503);
    assert.equal(await readFile(file, "utf8"), "{controlled-diagnostic-summary-unavailable");
    await capture("profile-summary-unavailable.png");
  } finally { await writeFile(file, bytes); }
  await refresh(); assert.deepEqual(await assertSummary(), replaced);
  assert.equal((await request("/v1/profiles", "POST", { profile: { id: "summary-other", name: "Other summary", fingerprintId: "fingerprint-1", proxyId: "proxy-1", browserStorageId: "summary-other-storage", runtimeSettingsId: "summary-other-settings" } })).status, 201);
  assert.equal((await request("/v1/profiles/summary-other/diagnostics", "POST", {})).status, 202);
  await refresh(); assert.deepEqual(await assertSummary(), replaced);
  assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit();
  await startDesktop(); assert.deepEqual(await assertSummary(), replaced);
  const capabilities = (await request("/v1/capabilities")).body.capabilities;
  assert.deepEqual(capabilities.operations.find(operation => operation.id === "profile.launch").responseSchema.properties.profile.properties.diagnostics.required, ["status"]);
  setStep("known native Stop and failed Start survive unavailable diagnostic projection");
  await clickControl(debugPort, start); await state("running", stop);
  await unavailableCommand("stop", "stopped", stop, start);
  await unavailableCommand("launch", "failed", start, start);
  assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit();
  await startDesktop(); assert.equal((await profile()).status, "failed");
  assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit();
  setStep("native renderer fault and real Diagnose retain unavailable page evidence, then recover");
  const site=createHttpServer((_request,response)=>{response.writeHead(200,{"content-type":"text/html"});response.end("<!doctype html><title>Formal renderer lifecycle</title>");});
  let native,faultFailure;
  const rendererFaultEvidence={};
  const recordRendererPhase=()=>writeFile(join(appData,"native-renderer-lifecycle-observations.json"),JSON.stringify(rendererFaultEvidence,null,2));
  try{
    await new Promise(done=>site.listen(0,"127.0.0.1",done));const nativePort=await unusedPort();
    await startDesktop();rendererFaultEvidence.phase="default-desktop-ready";await recordRendererPhase();
    assert.equal((await request("/v1/runtime-settings/runtime-settings-1","PATCH",{runtimeSettings:{startupUrl:`http://127.0.0.1:${site.address().port}/`,launchArgs:{allowlist:["--remote-debugging-port=*"],extraArgs:[`--remote-debugging-port=${nativePort}`]}}})).status,200);
    await clickControl(debugPort,start);await state("running",stop);
    const before=await latestReport();rendererFaultEvidence.beforeReport={reportId:before.reportId,status:before.status,timezone:sample(before,"locale.timezone")};await recordRendererPhase();assert.equal(sample(before,"locale.timezone")?.status,"passed",JSON.stringify(rendererFaultEvidence.beforeReport));
    const nativeInventory = `http://127.0.0.1:${nativePort}/json/list`;
    const denied = await unauthenticatedDebuggerFetch(nativeInventory, { signal: AbortSignal.timeout(1000), redirect: "error" });
    rendererFaultEvidence.debuggerAdmission = { unauthenticatedStatus: denied.status };
    await denied.body?.cancel(); await recordRendererPhase();
    assert.equal(denied.status, 403);
    registerPrivateDebuggerFixture(appData);
    const admitted = await fetch(nativeInventory, { signal: AbortSignal.timeout(1000), redirect: "error" });
    rendererFaultEvidence.debuggerAdmission.authenticatedStatus = admitted.status;
    await admitted.body?.cancel(); await recordRendererPhase();
    assert.equal(admitted.status, 200);
    native=await connectChromiumPage(nativePort);
    rendererFaultEvidence.beforeFault={phase:"controlled-page-ready",endpoint:native.endpoint,product:(await native.send("Browser.getVersion")).product,page:await native.evaluate("({url:location.href,title:document.title})")};
    await recordRendererPhase();
    assert.equal(rendererFaultEvidence.beforeFault.page.url,`http://127.0.0.1:${site.address().port}/`);assert.equal(rendererFaultEvidence.beforeFault.page.title,"Formal renderer lifecycle");
    let nativeCrash=false;native.on("Inspector.targetCrashed",()=>{nativeCrash=true;});
    rendererFaultEvidence.nativeFault=await native.send("Page.crash").then(()=>({unexpectedCompletion:true}),error=>({error:error.message}));
    rendererFaultEvidence.phase="renderer-crash-observed";rendererFaultEvidence.nativeCrashEvent=nativeCrash;await recordRendererPhase();
    assert.equal(nativeCrash,true);native.close();native=undefined;
    assert.equal((await request("/v1/profiles/profile-1/runtime-status")).body.status,"running");
    await diagnose();const unavailable=await latestReport();assert.notEqual(unavailable.reportId,before.reportId);
    const row=sample(unavailable,"locale.timezone");assert.equal(row?.status,"unverified",JSON.stringify(row));assert.equal(row.actual,undefined);assert.match(row.message,/renderer crashed/u);assert.doesNotMatch(row.message,/timed out/u);
    assert.equal(await evaluateBoolean(debugPort,"document.querySelector('[data-observed-requirement=\"locale.timezone\"]')?.textContent.includes('Unverified')"),true);
    await captureTimezoneRow("native-renderer-crash-unverified.png","unverified");
    rendererFaultEvidence.reportIds={before:before.reportId,unavailable:unavailable.reportId};rendererFaultEvidence.unavailableRow=row;await recordRendererPhase();
    await returnToProfiles();await state("running",stop);await assertSummary();
    await clickControl(debugPort,stop);await state("stopped",start);assert.deepEqual(rootPids(),[]);
    await clickControl(debugPort,start);await state("running",stop);await diagnose();const recovered=await latestReport();
    rendererFaultEvidence.reportIds.recovered=recovered.reportId;rendererFaultEvidence.phase="native-recovery-observed";rendererFaultEvidence.recoveredReportStatus=recovered.status;rendererFaultEvidence.recoveredRow=sample(recovered,"locale.timezone");await recordRendererPhase();
    assert.equal(rendererFaultEvidence.recoveredRow?.status,"passed",JSON.stringify(rendererFaultEvidence.recoveredRow));
    await captureTimezoneRow("native-renderer-recovery-passed.png","ready");
    await returnToProfiles();await clickControl(debugPort,stop);await state("stopped",start);assert.deepEqual(rootPids(),[]);
    assert.ok(closeWindowsWithUserAction(getDesktop().pid)>0);await normalExit();
  }catch(error){faultFailure=error;throw error;}finally{
    await releaseNativeResources({failure:faultFailure,operations:[()=>native?.close(),async()=>{
      site.closeAllConnections();if(site.listening)await new Promise((done,reject)=>site.close(error=>error?reject(error):done()));
    }]});
  }
  return { nativeMissingSummaryHonest: true, nativeDiagnoseLatestReport: true, realErrorPageRunningWithFailedSummary: true,
    normalReopenRetainsLatestSummary: true, replacementMatchesActualReport: true, otherProfileDoesNotLeak: true,
    actualUnavailableSummaryPreservesKnownRowsAndDisablesActions: true, disabledPointer, sourceIsSavedReportNotRuntimeStatus: true,
    actualStopAndFailedStartRetainKnownResultsUnderSummaryFailure: true, displayedCoreStateAndActionOutcomeMatchKnownResult: true, unavailableSummaryNeverBecomesUnverified: true, knownFailureSurvivesNormalReopen: true, rendererFaultEvidence };

  async function captureTimezoneRow(name,status){
    const selector='[data-observed-requirement="locale.timezone"]';
    await controls.evaluate(debugPort,`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({block:'center',behavior:'instant'})`);
    const observed=await controls.evaluateJson(debugPort,`(()=>{const row=document.querySelector(${JSON.stringify(selector)}),rect=row.getBoundingClientRect();return {status:row.querySelector('[data-status]')?.dataset.status,top:rect.top,bottom:rect.bottom,height:innerHeight}})()`);
    rendererFaultEvidence.visibleRows??={};rendererFaultEvidence.visibleRows[status]=observed;await recordRendererPhase();
    assert.equal(observed.status,status);assert.ok(observed.top>=0&&observed.bottom<=observed.height,"The observed timezone card must be visible in the native capture");
    await capture(name);
  }
  function sample(report,id){return report.rows.find(row=>row.kind==="observed"&&row.requirementId===id);}
  async function latestReport(){const response=await request("/v1/profiles/profile-1/diagnostics");assert.equal(response.status,200);return [...response.body.reports].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)||(a.reportId<b.reportId?1:a.reportId>b.reportId?-1:0))[0];}
  async function diagnose() {
    await clickControl(debugPort, '[data-inline-row="profile-1"][data-inline-action="profile.diagnose"]');
    await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('.view.active[data-view=\"diagnostics\"]')) && !document.querySelector('.view.active .status-line-inline') && Boolean(document.querySelector('#evidence-dialog[open]'))"), "native Diagnose report dialog", 60000);
    const latest = await latestReport();
    assert.equal(await controls.evaluate(debugPort, "document.querySelector('#evidence-dialog[open]')?.dataset.evidenceDialogId"), latest.reportId);
  }
  async function returnToProfiles() {
    await clickControl(debugPort, '#evidence-dialog[open] [data-evidence-close]');
    await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('#evidence-dialog[open]')"), "native report dialog dismissed", 10000);
    await clickControl(debugPort, '[data-view-target="profiles"]');
    await refresh();
  }

  async function unavailableCommand(action, expected, control, nextControl) {
    const preserved = await readFile(file), corrupt = "{controlled-command-summary-unavailable";
    const knownReportId = await controls.evaluateJson(debugPort, `document.querySelector(${JSON.stringify(summarySelector)})?.dataset.reportId`);
    try {
      await controls.withRequestGate(debugPort, [{ urlPattern: "*/v1/profiles", requestStage: "Request" }, { urlPattern: `*/v1/profiles/profile-1/${action}`, requestStage: "Response" }], async gate => {
        let response, releaseReads = false; const reads = [];
        gate.handle(async event => {
          if (event.request.method === "POST") response = event;
          else if (!releaseReads) reads.push(event);
          else await gate.continue(event);
        });
        await writeFile(file, corrupt);
        await clickControl(debugPort, control); await waitFor(() => response, "actual unavailable command response", 60000);
        assert.equal(response.responseStatusCode, 503);
        assert.equal((await request("/v1/profiles/profile-1/runtime-status")).body.status, expected);
        assert.deepEqual(rootPids(), []);
        await gate.continue(response); await gate.waitForResponse(response, 503);
        const result = await gate.send("Network.getResponseBody", { requestId: response.networkId });
        const body = JSON.parse(result.result.base64Encoded ? Buffer.from(result.result.body, "base64").toString("utf8") : result.result.body);
        assert.equal(body.profile.id, "profile-1"); assert.equal(body.profile.status, expected); assert.equal(body.status, expected);
        assert.equal(body.profile.diagnostics, undefined); assert.equal(body.error.details.commandResult, "known"); assert.deepEqual(body.error.details.unavailableFields, ["diagnostics"]);
        releaseReads = true; for (const read of reads) await gate.continue(read);
        await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('.view.active .status-line-inline.error'))"), "actual command unavailable projection feedback", 10000);
        const outcome = expected === "stopped" ? "succeeded" : "failed";
        await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector(${JSON.stringify(card + ' .profile-state [data-status="' + expected + '"]')})) && Boolean(document.querySelector('[data-profile-action-result="profile-1"][data-result="${outcome}"]')) && document.querySelector('.status-strip')?.dataset.status === 'error'`), "native known command state/outcome is distinct from unavailable details", 10000);
        assert.equal(await controls.evaluateJson(debugPort, `document.querySelector(${JSON.stringify(summarySelector)})?.dataset.reportId`), knownReportId, "Unavailable diagnostics retain the actual last-known report instead of fabricating an Unverified summary");
        await clickDisabledControl(debugPort, nextControl);
        assert.equal((await request("/v1/profiles")).status, 503); assert.equal(await readFile(file, "utf8"), corrupt);
        await capture(`profile-command-${action}-projection-unavailable.png`);
        await clickControl(debugPort, '[data-view-target="profiles"]');
        await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('.view.active .status-line-inline.error')) && document.querySelector('.status-strip')?.dataset.status === 'error'"), "known command summary stays honest after native navigation", 10000);
        await capture(`profile-command-${action}-projection-unavailable-summary.png`);
      });
    } finally { await writeFile(file, preserved); }
    await refresh(); await state(expected, nextControl);
  }

  async function profile() { return (await profiles()).find(row => row.id === "profile-1"); }
  async function state(status, selector) {
    await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector(${JSON.stringify(selector)})?.matches(':not(:disabled)'))`), "native runtime " + status, 60000);
    assert.equal((await profile()).status, status);
    assert.equal(await evaluateBoolean(debugPort, `Boolean(document.querySelector(${JSON.stringify(card + ' .profile-state [data-status="' + status + '"]')}))`), true);
  }
  async function assertSummary() {
    const row = await profile(), response = await request("/v1/profiles/profile-1/diagnostics"); assert.equal(response.status, 200);
    const latest = [...response.body.reports].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || (a.reportId < b.reportId ? 1 : a.reportId > b.reportId ? -1 : 0))[0]; assert.ok(latest);
    const expected = { status: latest.status, reportId: latest.reportId, planId: latest.planId, createdAt: latest.createdAt };
    assert.deepEqual(row.diagnostics, expected); assert.equal(row.diagnosticsStatus, expected.status);
    const label = { pending: "Pending", passed: "Ready", failed: "Failed", partial: "Partial", unverified: "Unverified" }[expected.status];
    await waitFor(() => evaluateBoolean(debugPort, `document.querySelector(${JSON.stringify(summarySelector)})?.dataset.reportId === ${JSON.stringify(expected.reportId)} && document.querySelector(${JSON.stringify(summarySelector + ' strong')})?.textContent === ${JSON.stringify(label)} && document.querySelector(${JSON.stringify(summarySelector)})?.dataset.reportCreatedAt === ${JSON.stringify(expected.createdAt)}`), "native latest status/report/time matches saved report", 10000);
    return expected;
  }
}
async function unusedPort() { const server = createServer(); await new Promise(resolve => server.listen(0, "127.0.0.1", resolve)); const port = server.address().port; await new Promise(resolve => server.close(resolve)); return port; }
