import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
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
  await clickControl(debugPort, '[data-inline-row="profile-1"][data-inline-action="profile.diagnose"]');
  await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('.view.active[data-view=\"diagnostics\"]')) && !document.querySelector('.view.active .status-line-inline')"), "native Diagnose saved report page", 60000);
  await clickControl(debugPort, '[data-view-target="profiles"]'); await refresh();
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
  return { nativeMissingSummaryHonest: true, nativeDiagnoseLatestReport: true, realErrorPageRunningWithFailedSummary: true,
    normalReopenRetainsLatestSummary: true, replacementMatchesActualReport: true, otherProfileDoesNotLeak: true,
    actualUnavailableSummaryPreservesKnownRowsAndDisablesActions: true, disabledPointer, sourceIsSavedReportNotRuntimeStatus: true,
    actualStopAndFailedStartRetainKnownResultsUnderSummaryFailure: true, displayedCoreStateAndActionOutcomeMatchKnownResult: true, unavailableSummaryNeverBecomesUnverified: true, knownFailureSurvivesNormalReopen: true };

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
