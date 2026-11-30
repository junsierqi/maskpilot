import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import vm from "node:vm";
import { startLocalApi } from "./helpers/local-api-process.mjs";

test("Desktop known command receipts advance Core facts and outcomes without fabricating unavailable diagnostics", async () => {
  const profile = { id: "known", name: "Known", status: "running", references: { fingerprintId: "fp", proxyId: "proxy", browserStorageId: "storage", runtimeSettingsId: "settings" },
    createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-02T00:00:00.000Z", availableActions: ["stop"], configurationActions: { edit: true, bindResources: false, initializeCookies: false },
    startupUrl: "https://known.example/", proxyName: "Known proxy", proxyType: "http", diagnostics: { status: "failed", reportId: "known-report", createdAt: "2026-01-02T00:00:00.000Z" } };
  const { diagnostics, ...withoutDiagnostics } = profile;
  const receipt = { ...withoutDiagnostics, status: "stopped", updatedAt: "2026-01-03T00:00:00.000Z", availableActions: ["launch"] };
  const failure = { error: { message: "Details unavailable", code: "MP_AUTOMATION_UNAVAILABLE", details: { commandResult: "known", unavailableFields: ["diagnostics"] } }, profile: receipt };
  const scope = { window: {}, AbortController, setTimeout, clearTimeout, fetch: async () => ({ ok: false, status: 503, json: async () => failure }) };
  vm.runInNewContext(await readFile("src/desktop-ui/artifact/api-client.js", "utf8"), scope);
  const client = scope.window.MaskPilotDesktopClient.createClient({ api: { requestIdHeader: "x-request", tokenHeader: "x-token" } });
  await assert.rejects(client.requestJson("/v1/profiles/known/stop", { method: "POST" }), error => {
    assert.deepEqual(error.profile, receipt); assert.equal(error.details.commandResult, "known"); return true;
  });
  const previous = { ...client.normalizeProjectionRows({ profiles: [profile] })[0], fingerprintName: "Known fingerprint" };
  const stopped = client.projectProfileCommand(previous, receipt, "stopped", ["diagnostics"]);
  assert.equal(stopped.outcome, "succeeded"); assert.equal(stopped.row.statusKey, "ui.status.stopped"); assert.equal(stopped.row.updatedAt, receipt.updatedAt);
  assert.equal(stopped.row.diagnosticsKey, "ui.status.failed"); assert.equal(stopped.row.diagnosticsReportId, "known-report"); assert.equal(stopped.row.fingerprintName, "Known fingerprint");
  assert.deepEqual(Array.from(stopped.row.availableActions), []); assert.equal(previous.statusKey, "ui.status.running"); assert.equal(previous.availableActions[0], "stop");
  const failed = client.projectProfileCommand(previous, { ...receipt, status: "failed" }, "running", ["diagnostics"]);
  assert.equal(failed.outcome, "failed"); assert.equal(failed.row.statusKey, "ui.status.failed"); assert.equal(failed.row.diagnosticsReportId, "known-report");
  const unavailable = client.projectProfileCommand(previous, { ...receipt, diagnostics: { status: "unverified" }, startupUrl: "", proxyName: "", proxyType: "direct" }, "stopped", ["diagnostics", "runtimeSettings", "proxy"]);
  assert.equal(unavailable.row.diagnosticsReportId, "known-report"); assert.equal(unavailable.row.startupUrl, profile.startupUrl); assert.equal(unavailable.row.proxyName, "Known proxy");
  const current = client.projectProfileCommand(previous, { ...receipt, references: { ...receipt.references, fingerprintId: "new-fp" }, diagnostics: { status: "passed", reportId: "new-report" } }, "stopped");
  assert.equal(current.row.fingerprintId, "new-fp"); assert.equal(current.row.fingerprintName, "new-fp"); assert.equal(current.row.diagnosticsKey, "ui.status.ready"); assert.equal(current.row.diagnosticsReportId, "new-report");
  const newer = { ...previous, updatedAt: "2026-01-04T00:00:00.000Z" };
  assert.equal(client.projectProfileCommand(newer, receipt, "stopped").row, newer, "An older receipt cannot overwrite a newer known row");
  for (const invalid of [{ ...receipt, id: "foreign" }, { ...receipt, references: undefined }, { ...receipt, updatedAt: "bad" }, { ...receipt, status: "invented" }, { ...receipt, configurationActions: null }]) assert.equal(client.projectProfileCommand(previous, invalid, "stopped"), undefined);
});

test("Diagnostics selects safe latest summaries with one bulk read, stable ties and explicit missing/invalid facts", () => {
  execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createDiagnosticsRunner,buildDiagnosticReport} from './src/diagnostics-center/index.ts';
    const base=buildDiagnosticReport({plan:{id:'plan',profileId:'one',requirements:[]},createdAt:new Date('2026-01-01T00:00:00Z')});
    const failed=buildDiagnosticReport({plan:{id:'plan',profileId:'one',requirements:[]},observations:[{observable:'fixture',expectedValue:1,actualValue:2,evidenceSource:'fixture-only',comparison:'mismatch',status:'failed'}],createdAt:base.createdAt});
    const old={...base,id:'old',createdAt:new Date('2025-01-01T00:00:00Z')},newer={...failed,id:'a'},tie={...newer,id:'z'},foreign={...base,id:'foreign',profileId:'two'};
    let reads=0;const rows=[tie,old,foreign,newer];const runner=createDiagnosticsRunner({repository:{async save(){},async read(){},async list(){reads++;return rows;},async listByProfile(){assert.fail('bulk read must not scan per Profile');}}});
    const summaries=await runner.summariesByProfile(['one','two','empty']);assert.equal(reads,1);assert.equal(summaries.get('one').reportId,'z');assert.equal(summaries.get('one').status,'failed');assert.equal(summaries.get('two').reportId,'foreign');assert.deepEqual(summaries.get('empty'),{status:'unverified'});
    assert.deepEqual(Object.keys(summaries.get('one')).sort(),['createdAt','planId','reportId','status']);
    assert.equal((await runner.summariesByProfile([])).size,0);assert.equal(reads,1);
    const far={...base,id:'far-future',createdAt:new Date('+010000-01-01T00:00:00.000Z')};rows.push(far);assert.equal((await runner.summariesByProfile(['one'])).get('one').reportId,far.id);rows.pop();
    rows.push({...base,id:'invalid',createdAt:new Date(NaN)});await assert.rejects(runner.summariesByProfile(['one']));rows.pop();
    rows.push({...base,id:'invalid',acceptance:{...base.acceptance,status:'invented'}});await assert.rejects(runner.summariesByProfile(['one']));rows.pop();
    const fallback=createDiagnosticsRunner({repository:{async save(){},async read(){},async listByProfile(id){return rows.filter(row=>row.profileId===id);}}});assert.equal((await fallback.summariesByProfile(['one'])).get('one').reportId,'z');
    const wrong=createDiagnosticsRunner({repository:{async save(){},async read(){},async listByProfile(){return [foreign];}}});await assert.rejects(wrong.summariesByProfile(['one']));
    console.log(JSON.stringify({validationType:'fixture-only',bulkRead:true,orderTieLargeYear:true,missingAndForeign:true,allowlistedSummary:true}));
  `], { windowsHide: true, stdio: "pipe", timeout: 20000 });
});

test("renderer preserves every known Core lifecycle label and both locale dictionaries", async () => {
  const scope = { window: {} };
  vm.runInNewContext(await readFile("src/desktop-ui/artifact/api-client.js", "utf8"), scope);
  vm.runInNewContext(await readFile("src/desktop-ui/artifact/locales.js", "utf8"), scope);
  const client = scope.window.MaskPilotDesktopClient.createClient({});
  for (const status of ["created", "ready", "starting", "running", "stopping", "stopped", "failed", "crashed", "archived"]) {
    const row = client.normalizeProjectionRows({ profiles: [{ id: "one", status, availableActions: [] }] })[0];
    assert.equal(row.statusKey, `ui.status.${status}`);
    assert.equal(row.availableActions.length, 0);
    for (const locale of ["en", "zh-CN"]) assert.equal(typeof scope.window.MaskPilotDesktopLocales[locale][row.statusKey], "string");
  }
  assert.equal(client.statusKey("unsupported"), "ui.status.unverified");
  const projected = client.normalizeProjectionRows({ profiles: [{ id: "one", diagnosticsStatus: "failed", diagnostics: { reportId: "report", createdAt: "2026-01-01T00:00:00.000Z", status: "failed" } }] })[0];
  assert.equal(projected.diagnosticsKey, "ui.status.failed"); assert.equal(projected.diagnosticsReportId, "report");
});

test("actual APIs project saved latest diagnostics across independent services and restart without rewriting Profiles", async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-diagnostic-summary-")); assert.equal(dirname(resolve(root)), resolve(tmpdir()));
  let first, second, reopened;
  try {
    first = await startLocalApi(root); second = await startLocalApi(root);
    const initial = await first.request("/v1/profiles"); assert.equal(initial.status, 200); assert.deepEqual(initial.body.profiles[0].diagnostics, { status: "unverified" });
    assert.equal((await first.request("/v1/profiles", { method: "POST", body: { profile: { id: "summary-other", name: "Other", fingerprintId: "fingerprint-1", proxyId: "proxy-1", browserStorageId: "summary-storage", runtimeSettingsId: "summary-settings" } } })).status, 201);
    const reports = await Promise.all([first, second].map(api => api.request("/v1/profiles/profile-1/diagnostics", { method: "POST", body: {} })));
    assert.equal(reports.every(response => response.status === 202), true);
    const stored = (await first.request("/v1/profiles/profile-1/diagnostics")).body.reports;
    const latest = [...stored].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || (a.reportId < b.reportId ? 1 : a.reportId > b.reportId ? -1 : 0))[0];
    const file = join(root, "persistence", "diagnosticReports.json"), bytes = await readFile(file), profileFile = join(root, "persistence", "profiles.json"), profileBytes = await readFile(profileFile);
    const current = await first.request("/v1/profiles"); assert.equal(current.status, 200);
    const projected = current.body.profiles.find(row => row.id === "profile-1").diagnostics;
    assert.deepEqual(projected, { status: latest.status, reportId: latest.reportId, planId: latest.planId, createdAt: latest.createdAt });
    assert.deepEqual(current.body.profiles.find(row => row.id === "summary-other").diagnostics, { status: "unverified" });
    assert.deepEqual(await readFile(file), bytes); assert.deepEqual(await readFile(profileFile), profileBytes);
    const updated = await first.request("/v1/profiles/profile-1", { method: "PATCH", body: { profile: { name: "Summary preserved" } } }); assert.equal(updated.status, 200); assert.deepEqual(updated.body.profile.diagnostics, projected);
    await first.stop(); first = undefined; await second.stop(); second = undefined;
    reopened = await startLocalApi(root); assert.deepEqual((await reopened.request("/v1/profiles")).body.profiles.find(row => row.id === "profile-1").diagnostics, projected);
    assert.equal((await reopened.request("/v1/profiles", { token: null })).status, 401);
    for (const mutate of [rows => { rows[0].version = 2; }, rows => { rows[0].data.profileId = undefined; }, rows => { rows[0].data.id = "wrong-envelope"; }, rows => { rows[0].data.acceptance.status = "passed"; rows[0].data.acceptance.failed = 1; }]) {
      const changed = JSON.parse(bytes.toString("utf8")); mutate(changed); const invalid = JSON.stringify(changed); await writeFile(file, invalid);
      const unavailable = await reopened.request("/v1/profiles"); assert.equal(unavailable.status, 503); assert.equal(unavailable.headers.get("x-maskpilot-request-id"), unavailable.body.error.requestId);
      assert.equal(JSON.stringify(unavailable.body).includes(root), false); assert.equal(await readFile(file, "utf8"), invalid); assert.equal((await reopened.request("/v1/capabilities")).status, 200);
      await writeFile(file, bytes);
    }
    assert.deepEqual((await reopened.request("/v1/profiles")).body.profiles.find(row => row.id === "profile-1").diagnostics, projected);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "authenticated independent Local API -> Diagnostics Center saved report selection -> Profile projection", missingHonest: true, concurrentReportsAndRestart: true, corruption503AndNoReadWrites: true, nativeFingerprintAcceptanceProven: false, formalDesktopSummaryProven: false }));
  } finally { await first?.stop(); await second?.stop(); await reopened?.stop(); await rm(root, { recursive: true, force: true }); }
});

test("workspace readiness reflects all projected non-ready facts and unavailable or empty reads", async () => {
  const scope = { window: {} };
  for (const file of ["model", "locales", "api-client", "views"]) vm.runInNewContext(await readFile(`src/desktop-ui/artifact/${file}.js`, "utf8"), scope);
  const model = scope.window.MaskPilotDesktopModel, client = scope.window.MaskPilotDesktopClient.createClient(model);
  const state = { activeView: "profiles", selectedId: "", selectedIds: [], actionFeedback: {}, drawer: { status: "closed" } };
  let viewState;
  const views = scope.window.MaskPilotDesktopViews.createViews({ model, state, getActiveView: () => model.views[0], getViewState: () => viewState,
    getLocalApiConnection: () => undefined, activeSelectedIds: () => [], isProfileActionPending: () => false, getProfileActionView: () => undefined,
    isStartableProfile: () => false, isStoppableProfile: () => false, filterProfileRows: rows => rows,
    resolveViewEndpoint: () => "/v1/profiles", t: key => scope.window.MaskPilotDesktopLocales.en[key] ?? key });
  function attention(rows, status = "ready") { viewState = { rows: client.normalizeProjectionRows({ profiles: rows }), status }; return /data-profile-readiness data-attention="true"/u.test(views.renderMainViews()); }
  const ready = { id: "one", name: "One", status: "running", diagnosticsStatus: "passed", availableActions: [] };
  assert.equal(attention([ready]), false, "positive ready control");
  for (const diagnosticsStatus of ["failed", "partial", "pending", "unverified", undefined]) assert.equal(attention([{ ...ready, diagnosticsStatus }]), true, String(diagnosticsStatus));
  for (const status of ["crashed", "failed", "starting", "stopping", "unknown"]) assert.equal(attention([{ ...ready, status }]), true, status);
  for (const status of ["loading", "error", "offline"]) assert.equal(attention([ready], status), true, status);
  assert.equal(attention([]), true);
});
