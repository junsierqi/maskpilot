import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import test from "node:test";

test("prepared carriers do not claim application and failed carrier launches clean up runtime resources", () => {
  const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from "node:assert/strict";
    import { createFingerprint } from "./src/fingerprint-core/index.ts";
    import { createExecutionPlan } from "./src/browser-bridge/index.ts";
    import { createDefaultCarrierExecutorRegistry, executeCarrierRequirements, createCarrierExecutorRegistry, createCarrierResult } from "./src/browser-carriers/index.ts";
    import { createChromiumProcessRuntimeAdapter, createRuntimeExecutionBridge, createInMemoryRuntimeSessionRepository, createRuntimeSession, stopRuntimeSession } from "./src/runtime-adapter/index.ts";
    import { mkdtemp, readdir, rm } from "node:fs/promises";
    import { tmpdir } from "node:os";
    import { join } from "node:path";
    import { buildDiagnosticReport } from "./src/diagnostics-center/index.ts";
    import { createMaskPilotApplication } from "./src/automation-api/composition.ts";
    const fingerprint = createFingerprint({ id: "fixture-fingerprint", name: "Fixture" });
    const plan = createExecutionPlan({ profileId: "fixture-profile", fingerprint, runtimeSettings: { id: "runtime", target: "chromium", headless: true } });
    const results = await executeCarrierRequirements(createDefaultCarrierExecutorRegistry(), plan.requirements, { planId: plan.id, profileId: plan.profileId, target: plan.target });
    assert.ok(results.some((result) => result.status === "prepared"));
    assert.equal(results.some((result) => result.status === "applied"), false);
    assert.equal(results.find((result) => result.requirementId === "identity.clientHintsMetadata").status, "prepared");
    const report = buildDiagnosticReport({ plan, carrierResults: results });
    assert.notEqual(report.acceptance.status, "passed");
    assert.equal(report.observedEvidence.length, 0);
    assert.ok(report.carrierEvidence.some((item) => item.status === "pending" && item.message.includes("prepared")));
    for (const throws of [false, true]) {
      let stopped = 0;
      let launched;
      const adapter = {
        kind: "chromium",
        async launch(request) { launched = createRuntimeSession({ request, processId: 1234 }); return launched; },
        async shutdown() { stopped += 1; return stopRuntimeSession(launched); },
        async status() { return launched; },
        async attachCdp() { throw new Error("Not used by this fixture."); }
      };
      const bridge = createRuntimeExecutionBridge({ adapter, sessions: createInMemoryRuntimeSessionRepository(), carrierRegistry: createCarrierExecutorRegistry([{
        kind: "hook", async execute(requirement) { if (throws) throw new Error("Fixture carrier exception."); return createCarrierResult(requirement, "failed"); }
      }]) });
      const result = await bridge.launch({ sessionId: "fixture-session", plan, adapterKind: "chromium", requestedAt: new Date() });
      assert.equal(result.session.status, "failed");
      assert.equal(stopped, 1);
    }
    const app = createMaskPilotApplication();
    await app.seedProfileResources({ profileId:"missing-runtime",profileName:"Missing runtime",fingerprintId:"missing-fp",browserStorageId:"missing-storage",proxyId:"missing-proxy",runtimeSettingsId:"missing-settings" });
    assert.equal((await app.profiles.launch("missing-runtime")).status, "failed");
    const root = await mkdtemp(join(tmpdir(), "maskpilot-failed-runtime-"));
    try {
      const adapter = createChromiumProcessRuntimeAdapter({ defaultExecutablePath: process.execPath, defaultUserDataRoot: join(root, "profiles"), defaultRuntimeConfigRoot: join(root, "configs") });
      for (const cdpPort of [-1, 1.5, 65536, NaN, Infinity]) {
        await assert.rejects(adapter.launch({ sessionId: "invalid-port", plan, adapterKind: "chromium", cdpPort, requestedAt: new Date() }), /port is invalid/);
      }
      await assert.rejects(adapter.launch({ sessionId: "not-a-browser", plan, adapterKind: "chromium", requestedAt: new Date() }));
      await assert.rejects(readdir(join(root, "configs")), error => error.code === "ENOENT");
      await assert.rejects(readdir(join(root, "profiles")), error => error.code === "ENOENT");
    } finally {
      await rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    }
    console.log("prepared evidence, failure cleanup, and unavailable runtime states passed");
  `], { encoding: "utf8", timeout: 20000 });
  assert.match(output, /unavailable runtime states passed/);
});

test("failed startup retains its primary cause and safe distinct terminal cleanup evidence", () => {
  const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
    import assert from 'node:assert/strict';
    import {createFingerprint} from './src/fingerprint-core/index.ts';
    import {createExecutionPlan} from './src/browser-bridge/index.ts';
    import {createDefaultCarrierExecutorRegistry} from './src/browser-carriers/index.ts';
    import {createRuntimeExecutionBridge,createInMemoryRuntimeSessionRepository,createRuntimeSession,stopRuntimeSession,
      RuntimeCookieStoreUnavailableError,RuntimeNativeShutdownError,RuntimeProcessExitError} from './src/runtime-adapter/index.ts';
    const plan=createExecutionPlan({profileId:'cleanup-profile',fingerprint:createFingerprint({id:'cleanup-f',name:'Fixture'}),runtimeSettings:{id:'cleanup-r',target:'chromium',headless:true}});
    for(const mode of ['normal','incomplete','abnormal','forced','unknown','foreign','nonterminal']) {
      const sessions=createInMemoryRuntimeSessionRepository(),events=[];let launched,releases=0;
      const unknown=Error('controlled-unconfirmed-cleanup');
      const adapter={kind:'chromium',async launch(request){launched=createRuntimeSession({request,processId:1234});return launched},
        async completeLaunch(){throw new RuntimeCookieStoreUnavailableError('unavailable')},
        async shutdown(){releases++;if(mode==='unknown')throw unknown;
          const error=mode==='incomplete'?new RuntimeNativeShutdownError():['abnormal','forced'].includes(mode)?new RuntimeProcessExitError(mode==='forced'?'forced-termination':'abnormal-exit'):undefined;
          if(error){error.message='private-cleanup-marker';throw error}
          const stopped=stopRuntimeSession(launched);return mode==='foreign'?{...stopped,id:'foreign'}:mode==='nonterminal'?{...stopped,status:'running'}:stopped},
        async status(){return launched},async attachCdp(){throw Error('unused')}};
      const bridge=createRuntimeExecutionBridge({adapter,sessions,carrierRegistry:createDefaultCarrierExecutorRegistry(),events:{async record(event){events.push(event)}}});
      const launch=()=>bridge.launch({sessionId:'cleanup-session',plan,adapterKind:'chromium',requestedAt:new Date()});
      if(mode==='unknown')await assert.rejects(launch,error=>error===unknown);
      else if(mode==='foreign')await assert.rejects(launch,/outside the tracked/);
      else if(mode==='nonterminal')await assert.rejects(launch,/cleanup was not confirmed/);
      else {
        const result=await launch();assert.equal(result.session.status,'failed');assert.equal(result.session.failure.code,'MP_RUNTIME_COOKIE_STORE_UNAVAILABLE');
        const cleanup=result.events.filter(event=>event.data?.phase==='failed-start-cleanup');assert.equal(cleanup.length,mode==='normal'?0:1);
        if(cleanup.length){assert.equal(cleanup[0].severity,'error');assert.equal(cleanup[0].data.errorCode,mode==='incomplete'?'MP_RUNTIME_NATIVE_SHUTDOWN_UNCONFIRMED':'MP_RUNTIME_ABNORMAL_EXIT');assert.ok(cleanup[0].message.includes('Browser state may be incomplete'));assert.ok(events.some(event=>event.id===cleanup[0].id));}
        assert.equal(JSON.stringify(result).includes('private-cleanup-marker'),false);
        assert.ok(events.some(event=>event.kind==='launch-failed'&&event.message==='MaskPilot runtime launch failed.'));
      }
      assert.equal(releases,1);assert.equal((await sessions.read('cleanup-session')).failure.code,'MP_RUNTIME_COOKIE_STORE_UNAVAILABLE');
      assert.equal(events.some(event=>['launch-ready','stopped'].includes(event.kind)),false);
    }
    console.log(JSON.stringify({validationType:'mock-only',primaryStartupCauseRetained:true,terminalCleanupEvidenceDistinct:true,unknownCleanupPropagated:true,foreignAndNonterminalCleanupRejected:true,noFalseSuccess:true}));
  `], {encoding:"utf8",timeout:20000,windowsHide:true});
  assert.match(output, /"primaryStartupCauseRetained":true/u);
});
