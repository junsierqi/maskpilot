import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { closeWindowsWithUserAction } from "./native-desktop-controls.mjs";

export async function acceptOperationEvidence(context) {
  const { appData, debugPort, controls, startDesktop, refresh, profiles, request, normalExit, capture, waitFor, rootPids, getDesktop, setStep } = context;
  const { clickControl, evaluateBoolean, evaluateJson, connectRenderer } = controls;
  const file = join(appData, "persistence", "auditEvents.json"), start = '[data-inline-row="profile-1"][data-inline-action="profile.start"]', stop = '[data-inline-row="profile-1"][data-inline-action="profile.stop"]';
  const queriedViews = [];
  await startDesktop();
  const observer = await connectRenderer(debugPort);
  observer.on("Network.requestWillBeSent", event => { if (/\/v1\/(?:audit-events|launch-logs)$/u.test(event.request.url)) queriedViews.push(event.request.url); });
  await observer.send("Network.enable");
  try {
    setStep("native lifecycle before any evidence view and actual intent failure");
    await clickControl(debugPort, start); await state("running", stop);
    assert.equal((await request("/v1/profiles/profile-1/browser-control", "POST", { action: "pageState" })).status, 200);
    const bytes = await readFile(file), profileBytes = await readFile(join(appData, "persistence", "profiles.json")), roots = rootPids(); assert.equal(roots.length, 1);
    await writeFile(file, "{controlled-intent-evidence-failure");
    try {
      await clickControl(debugPort, stop); await result("failed");
      assert.equal((await profiles()).find(row => row.id === "profile-1").status, "running");
      assert.deepEqual(await readFile(join(appData, "persistence", "profiles.json")), profileBytes);
      assert.equal(roots.every(row => alive(row.pid)), true);
      assert.equal(await readFile(file, "utf8"), "{controlled-intent-evidence-failure");
    } finally { await writeFile(file, bytes); }
    await refresh(); await clickControl(debugPort, stop); await state("stopped", start);
    assert.equal(roots.some(row => alive(row.pid)), false);
    const stoppedEvidence = await readFile(file), stoppedProfileBytes = await readFile(join(appData, "persistence", "profiles.json"));
    await writeFile(file, "{controlled-launch-intent-failure");
    try {
      await clickControl(debugPort, start); await result("failed");
      assert.equal((await profiles()).find(row => row.id === "profile-1").status, "stopped");
      assert.deepEqual(await readFile(join(appData, "persistence", "profiles.json")), stoppedProfileBytes);
      assert.equal(rootPids().length, 0);
    } finally { await writeFile(file, stoppedEvidence); }
    const saved = JSON.parse(await readFile(file, "utf8"));
    assert.ok(saved.some(row => row.data.kind === "browser-control" && row.data.status === "completed"));
    for (const status of ["starting", "running", "stopping", "stopped"]) assert.ok(saved.some(row => row.data.kind === "profile-operation" && row.data.status === status), status);
    assert.deepEqual(queriedViews, [], "owning actions persist before the first evidence query");
    const pid = getDesktop().pid;
    assert.ok(closeWindowsWithUserAction(pid) > 0); await normalExit(); observer.close();
    await startDesktop(); assert.notEqual(getDesktop().pid, pid);

    setStep("native log and audit navigation after normal restart");
    const expectedAudit = saved.map(row => row.id).sort();
    const expectedLogs = saved.filter(row => row.data.kind === "profile-operation" && row.data.action !== "create").map(row => `launch-${row.id}`).sort();
    await controls.withRequestGate(debugPort, [{urlPattern:"*/v1/launch-logs",requestStage:"Request"}], async gate => {
      let held; gate.handle(event => { held=event; });
      await clickControl(debugPort, '[data-view-target="logs"]');
      await waitFor(() => Boolean(held), "first native log read held", 10000);
      assert.deepEqual(await rowIds(), [], "initial/loading evidence must not show sample history");
      await gate.continue(held); await gate.waitForResponse(held,200); await loaded();
    });
    assert.deepEqual(await rowIds(), expectedLogs); await capture("durable-launch-logs.png");
    await view("audit"); assert.deepEqual(await rowIds(), expectedAudit); await capture("durable-audit.png");
    const audit = await request("/v1/audit-events"); assert.equal(audit.status, 200); assert.deepEqual(audit.body.items.map(row => row.id).sort(), expectedAudit);

    setStep("actual corrupt and empty evidence are not fabricated history");
    const retained = await readFile(file);
    try {
      await writeFile(file, "{controlled-evidence-read-failure"); await clickControl(debugPort, ".view.active [data-refresh-view]");
      await waitFor(() => evaluateBoolean(debugPort, "Boolean(document.querySelector('.view.active .status-line-inline.error'))"), "native corrupt-read feedback", 10000);
      assert.deepEqual(await rowIds(), expectedAudit);
      await capture("evidence-unavailable.png");
      await writeFile(file, "[]"); await clickControl(debugPort, ".view.active [data-refresh-view]");
      await loaded(); assert.deepEqual(await rowIds(), []);
      await view("logs"); await clickControl(debugPort, ".view.active [data-refresh-view]"); await loaded(); assert.deepEqual(await rowIds(), []);
    } finally { await writeFile(file, retained); }
    await view("profiles"); await clickControl(debugPort, start); await state("running", stop);

    setStep("actual native terminal evidence failure retains stopped state and uncertainty");
    const before = await readFile(file), known = new Set(JSON.parse(before.toString("utf8")).map(row => row.id));
    let acknowledgedIntent;
    const injectFailure = (async () => {
      await waitFor(async () => {
        const current = await readFile(file), rows = JSON.parse(current.toString("utf8"));
        if (!rows.some(row => !known.has(row.id) && row.data.kind === "profile-operation" && row.data.action === "stop" && row.data.status === "stopping")) return false;
        acknowledgedIntent = current; await writeFile(file, "{controlled-final-evidence-failure"); return true;
      }, "actual Stop intent acknowledged before final evidence fault", 10000);
    })();
    // Observe/reject the promise immediately so a failed pointer cannot leave an unhandled fault timer.
    const faultResult = injectFailure.then(() => ({ ok: true }), error => ({ error }));
    try {
      await clickControl(debugPort, stop);
      const injected = await faultResult; if (injected.error) throw injected.error;
      await result("uncertain");
      assert.equal((await profiles()).find(row => row.id === "profile-1").status, "stopped");
      assert.equal(rootPids().length, 0);
      assert.equal(await evaluateBoolean(debugPort, "document.querySelector('[data-profile-action-result=\"profile-1\"]')?.textContent.includes('Refresh before retrying')"), true);
      await capture("evidence-terminal-uncertain.png");
    } finally { await faultResult; await writeFile(file, acknowledgedIntent ?? before); }
    await refresh(); await clickControl(debugPort, start); await state("running", stop);
    await clickControl(debugPort, stop); await state("stopped", start);
    assert.ok(closeWindowsWithUserAction(getDesktop().pid) > 0); await normalExit();
    return { noEvidenceViewBeforeNormalRestart: true, uniqueAcknowledgedFacts: saved.length, nativeLogsAndAuditMatchCanonicalIds: true, firstHeldLogReadHasNoSampleHistory: true,
      browserControlCompatibility: true, actualIntentFailurePreservesProfileBytesAndBrowser: true, actualStartIntentFailureLeavesStoppedAndNoBrowser: true, corruptReadRetainsKnownRowsAndEmptyHasNoSampleHistory: true,
      actualTerminalEvidenceFailurePreservesStoppedAndShowsUncertain: true, restoredDependencyAllowsNativeStartStop: true };
  } finally { observer.close(); }

  async function loaded() { await waitFor(() => evaluateBoolean(debugPort, "!document.querySelector('.view.active .status-line-inline')"), "native evidence projection loaded", 10000); }
  async function view(id) { await clickControl(debugPort, `[data-view-target="${id}"]`); await loaded(); }
  async function rowIds() { return (await evaluateJson(debugPort, "[...document.querySelectorAll('.view.active .row.log[data-row-id]')].map(row=>row.dataset.rowId)")).sort(); }
  async function result(status) { await waitFor(() => evaluateBoolean(debugPort, `document.querySelector('[data-profile-action-results]')?.getAttribute('aria-busy') === 'false' && document.querySelector('[data-profile-action-result="profile-1"]')?.dataset.result === ${JSON.stringify(status)}`), "native command result " + status, 15000); }
  async function state(status, selector) {
    await waitFor(() => evaluateBoolean(debugPort, `Boolean(document.querySelector(${JSON.stringify(selector)})?.matches(':not(:disabled)'))`), "native lifecycle " + status, 60000);
    assert.equal((await profiles()).find(row => row.id === "profile-1").status, status);
  }
}
function alive(pid) { try { process.kill(pid, 0); return true; } catch { return false; } }
