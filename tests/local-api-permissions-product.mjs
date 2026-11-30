import { artifactPath } from "../scripts/artifacts/paths.mjs";
import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { promisify } from "node:util";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { createPermissionObservationServer } from "./helpers/permissions-observation.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeFixture, assertNativeProfileAbsent, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";


async function createPermissionProfile(api, root, label) {
  const id = `permission-${label}-${basename(root)}`, profile = { id, fp: id + "-fp", settings: id + "-settings" };
  const reply = await api.request("/v1/profiles", { method: "POST", body: { profile: { id, name: `Permissions ${label}`, fingerprintId: profile.fp,
    browserStorageId: id + "-storage", runtimeSettingsId: profile.settings, proxyId: id + "-proxy" } } });
  assert.equal(reply.status, 201, JSON.stringify(reply.body)); assert.equal(reply.body.profile?.id, id); return profile;
}

async function stopPermissionProfile(api, root, id) {
  assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id);
  await assertNativeProfileAbsent({ profileId: id, executablePath: api.connection.productExecutablePath, userDataRoot: join(root, "profiles") });
}

async function archivePermissionCase(name, observations) {
  await mkdir(resolve(artifactDirectory("tests"), "mp-078-permission-release"), { recursive: true });
  await writeFile(artifactPath("tests", `mp-078-permission-release/${name}-${process.pid}.json`), JSON.stringify(observations, null, 2));
}

test("Profile permission expectations apply native origin-scoped state and restore defaults", { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-permissions-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-permissions-product-"));
  const fixture = await createPermissionObservationServer();
  let api, profile, failure, running = false, uncertainLaunch = false, sequence = 0;
  const observations = [];
  try {
    api = await startLocalApi(root); profile = await createPermissionProfile(api, root, "expectations");
    const origin = fixture.origin;
    assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: { mode: "headless" } } })).status, 200);
    for (const state of ["empty", "granted", "denied", "prompt", "default", "empty"]) {
      const permissions = state === "empty" ? [] : [{ name: "geolocation", state, origin }];
      const patched = await api.request(`/v1/fingerprints/${profile.fp}`, { method: "PATCH", body: { fingerprint: { schema: { capabilities: { permissions } } } } });
      assert.equal(patched.status, 200); assert.deepEqual(patched.body.fingerprint.schema.capabilities.permissions, permissions);
      uncertainLaunch = true; const startedAt = Date.now(); observations.push({ phase: "launch-request", state });
      const launch = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
      observations.push({ phase: "launch-reply", state, elapsedMs: Date.now() - startedAt, status: launch.status, profileState: launch.body.profile?.status });
      assert.equal(launch.status, 202, JSON.stringify(launch.body)); assert.equal(launch.body.profile?.id, profile.id); assert.equal(launch.body.profile.status, "running");
      running = true; uncertainLaunch = false;
      const tag = `permission-${sequence++}`;
      const navigation = await api.request(`/v1/profiles/${profile.id}/browser-control`, { method: "POST", body: { action: "navigate", url: `${origin}/?tag=${tag}&frames=1` } });
      assert.equal(navigation.status, 200, JSON.stringify(navigation.body));
      for (const context of ["page", "same", "cross"]) for (const phase of ["early", "settled"]) {
        const row = await fixture.observed(tag, context, phase);
        const expected = context !== "cross" && ["granted", "denied"].includes(state) ? state : "prompt";
        assert.equal(row.state, expected, `${state}/${context}/${phase} must use the native configured permission`);
      }
      assert.equal((await api.request(`/v1/profiles/${profile.id}/browser-control`, { method: "POST", body: { action: "click", selector: "#popup" } })).status, 200);
      assert.equal((await fixture.observed(tag, "popup")).state, ["granted", "denied"].includes(state) ? state : "prompt");
      await stopPermissionProfile(api, root, profile.id); running = false;
    }
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API Profile/native Permissions API", originIsolation: true,
      earlyAndSettledFrames: true, nativeQueries: true, applicableWorkerSamples: fixture.reports.filter(row => row.worker.state !== undefined).length,
      normalRelaunchAndRestoration: true, promptInteractionOrPhysicalLocationProven: false, formalDesktopProven: false }));
  } catch (error) { failure = error; observations.push({ phase: "failure", errorName: error.name }); throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-permissions-product-", failure, retainReason: uncertainLaunch ? "launch-outcome-unconfirmed" : undefined, operations: [
      () => archivePermissionCase("expectations", observations),
      async () => { if (running || uncertainLaunch) await stopPermissionProfile(api, root, profile.id); },
      () => api?.stop(), () => fixture.close()
    ] });
  }
});

test("owned runtime orders initial permission reads preserves native choices and closes lost privileged connections", { timeout: 180000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-permission-startup-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-permission-startup-"));
  const fixture = await createPermissionObservationServer(); const profileId = `permission-startup-${basename(root)}`; let api, failure;
  try {
    api = await startLocalApi(root);
    const { stdout } = await promisify(execFile)(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import assert from "node:assert/strict";
      import {createServer} from "node:http";
      import {ChildProcess} from "node:child_process";
      import {WebSocket as NativeWebSocket} from "undici";
      import {mkdir,readdir,writeFile} from "node:fs/promises";
      import {join} from "node:path";
      import {createFingerprint} from "./src/fingerprint-core/index.ts";
      import {createExecutionPlan} from "./src/browser-bridge/index.ts";
      import {createDefaultCarrierExecutorRegistry} from "./src/browser-carriers/index.ts";
      import {createRuntimeExecutionBridge,createInMemoryRuntimeSessionRepository} from "./src/runtime-adapter/index.ts";
      import {createChromiumProcessRuntimeAdapter} from "./tests/helpers/native-runtime-adapter.mjs";
      import {withChromiumConnection} from "./src/runtime-adapter/chromium-connection.ts";
      import {releaseNativeResources,assertNativeProfileAbsent} from "./tests/helpers/native-fixture-cleanup.mjs";
      const nativeSocketSend=NativeWebSocket.prototype.send,nativeKill=ChildProcess.prototype.kill,sockets=[],navigationErrors=[];
      const faultActivity={closeRefusals:0,startupDrops:0,permissionDrops:0};
      let dropStartup=false,refuseClose=false,refuseKill=false,loseDuringStop=false,failedChild,listenersAtKill;
      ChildProcess.prototype.kill=function(...args){if(refuseKill){
        failedChild=this;listenersAtKill=this.listenerCount("exit");
        if(refuseKill==="exit-race")try{
          assert.ok(Number.isInteger(this.pid)&&this.pid>0);
          const nativeErrors=[],observeError=error=>nativeErrors.push(error.code),blocker=new Int32Array(new SharedArrayBuffer(4));
          this.on("error",observeError);
          try {
            assert.equal(nativeKill.apply(this,args),true);
            const deadline=Date.now()+5000;let accepted=true;
            // Hold only this test process's callback delivery while the owned native handle exits.
            while(accepted&&Date.now()<deadline){Atomics.wait(blocker,0,0,10);accepted=nativeKill.apply(this,args);}
            console.log(JSON.stringify({controlledNativeExitRace:true,accepted,nativeErrors,exitCode:this.exitCode,signalCode:this.signalCode}));
            assert.deepEqual(nativeErrors,[]);assert.equal(this.exitCode,null);assert.equal(this.signalCode,null);
            assert.equal(accepted,false,"Already-exited owned process must produce the native false result");return accepted;
          } finally {this.off("error",observeError);}
        }catch(error){console.log(JSON.stringify({exitRaceFixtureFailure:true,name:error.name,message:error.message,code:error.code,stderr:error.stderr?.toString()}));throw error;}
        if(refuseKill==="false")return false;if(refuseKill==="timeout")return true;throw Error("Controlled termination refusal");
      }return nativeKill.apply(this,args);};
      NativeWebSocket.prototype.send=function(data){
          if(!sockets.includes(this)){sockets.push(this);this.addEventListener("message",event=>{const result=JSON.parse(String(event.data)).result;if(result?.errorText)navigationErrors.push(result.errorText);});}
          const message=JSON.parse(String(data));
          if(refuseClose&&message.method==="Browser.close"){
            faultActivity.closeRefusals++;
            if(loseDuringStop){loseDuringStop=false;const lost=sockets.find(socket=>socket!==this&&socket.readyState===NativeWebSocket.OPEN&&new URL(socket.url).pathname.startsWith("/devtools/browser/"));assert.ok(lost,"The controlled permission transport must actually exist");faultActivity.permissionDrops++;lost.close();}
            queueMicrotask(()=>this.dispatchEvent(new MessageEvent("message",{data:JSON.stringify({id:message.id,error:{code:-32000,message:"Controlled close refusal"}})})));return;
          }
          if(dropStartup&&message.method==="Page.navigate"){dropStartup=false;faultActivity.startupDrops++;this.close();return;}return nativeSocketSend.call(this,data);
      };
      const root=process.env.MASKPILOT_PERMISSION_ROOT,origin=process.env.MASKPILOT_PERMISSION_ORIGIN,configRoot=join(root,"native-configs");
      const adapter=createChromiumProcessRuntimeAdapter({defaultExecutablePath:process.env.MASKPILOT_PERMISSION_EXECUTABLE,defaultUserDataRoot:join(root,"native"),defaultRuntimeConfigRoot:configRoot});
      const bridge=createRuntimeExecutionBridge({adapter,carrierRegistry:createDefaultCarrierExecutorRegistry(),sessions:createInMemoryRuntimeSessionRepository()});
      let failure,sequence=0;const running=new Set(),attempted=new Set();const profileId=process.env.MASKPILOT_PERMISSION_PROFILE_ID;
      const plan=permissions=>createExecutionPlan({profileId,fingerprint:createFingerprint({id:"fp",name:"Startup",schema:{capabilities:{permissions}}}),runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      async function launch(permissions,tag,extra={}) {
        const id=profileId+"-"+sequence++;attempted.add(id);const result=await bridge.launch({sessionId:id,plan:plan(permissions),adapterKind:"chromium",startupUrl:origin+"/?tag="+tag,requestedAt:new Date(),...extra});
        if(result.session.status==="running")running.add(id);return result;
      }
      async function facts(tag,context="page") {
        const deadline=Date.now()+10000;
        while(Date.now()<deadline){const rows=await(await fetch(origin+"/facts?tag="+tag)).json();const row=rows.find(row=>row.context===context&&row.phase==="early");if(row){assert.ok(Object.values(row.contracts).every(Boolean));return row;}await new Promise(done=>setTimeout(done,50));}
        throw Error("Initial native permission report unavailable: "+tag);
      }
      async function stop(id){const stopped=await bridge.shutdown(id,new Date());assert.equal(stopped.id,id);assert.equal(stopped.profileId,profileId);assert.equal(stopped.status,"stopped");running.delete(id);attempted.delete(id);}
      async function configsReleased(){assert.deepEqual((await readdir(configRoot,{recursive:true})).filter(path=>path.endsWith(".json")),[]);}
      try {
        const granted=[{name:"geolocation",state:"granted",origin}],first=await launch(granted,"startup-granted");
        assert.equal(first.session.status,"running");assert.equal((await facts("startup-granted")).state,"granted");
        for(const foreign of [{...first.session,profileId:"foreign"},{...first.session,planId:"foreign"},{...first.session,processId:first.session.processId+1}])
          await assert.rejects(()=>adapter.carrierRuntime(foreign).setPermission({permission:{name:"geolocation"},setting:"denied"}));
        const privileged=sockets.find(socket=>socket.readyState===NativeWebSocket.OPEN&&new URL(socket.url).pathname.startsWith("/devtools/browser/"));assert.ok(privileged);privileged.close();
        await assert.rejects(()=>adapter.carrierRuntime(first.session).setPermission({permission:{name:"geolocation"},setting:"denied"}));
        let lost;const deadline=Date.now()+15000;
        while(Date.now()<deadline){lost=await adapter.status(first.session.id);if(lost?.status!=="running")break;await new Promise(done=>setTimeout(done,50));}
        assert.equal(lost.status,"failed");assert.equal(lost.failure.code,"MP_RUNTIME_PERMISSION_CONNECTION_LOST");assert.equal(lost.failure.reason,"carrier-failure");running.delete(first.session.id);await configsReleased();
        const normal=await launch(granted,"normal-close");assert.equal(normal.session.status,"running");
        const version=await(await fetch(normal.session.cdpEndpoint+"/json/version")).json();const socket=new NativeWebSocket(version.webSocketDebuggerUrl);
        await new Promise((done,reject)=>{socket.addEventListener("open",done,{once:true});socket.addEventListener("error",reject,{once:true});});socket.send(JSON.stringify({id:1,method:"Browser.close"}));
        await new Promise(done=>socket.addEventListener("close",done,{once:true}));
        let closed;for(let attempt=0;attempt<50;attempt++){closed=await adapter.status(normal.session.id);if(closed.status!=="running")break;await new Promise(done=>setTimeout(done,50));}
        assert.equal(closed.status,"stopped");running.delete(normal.session.id);await configsReleased();
        const data=join(root,"native-preference");await mkdir(join(data,"Default"),{recursive:true});
        await writeFile(join(data,"Default","Preferences"),JSON.stringify({profile:{content_settings:{exceptions:{geolocation:{[origin+",*"]:{setting:2}}}}}}));
        for(const [tag,permissions,expected]of [
          ["native-choice",[{name:"geolocation",state:"default",origin}],"denied"],
          ["native-choice-override",granted,"granted"],
          ["native-choice-restored",[...granted,{name:"geolocation",state:"default",origin:origin+"/canonical"}],"denied"]]) {
          const result=await launch(permissions,tag,{userDataDir:data});assert.equal(result.session.status,"running");assert.equal((await facts(tag)).state,expected);await stop(result.session.id);
        }
        const global=await launch([{name:"geolocation",state:"denied"},{name:"notifications",state:"granted"}],"global&frames=1");assert.equal(global.session.status,"running");
        for(const context of ["page","cross"]){const row=await facts("global",context);assert.equal(row.state,"denied");assert.equal(row.notificationState,"granted");}await stop(global.session.id);
        const listener=createServer();await new Promise(done=>listener.listen(0,"127.0.0.1",done));const port=listener.address().port;await new Promise(done=>listener.close(done));
        const network=await launch(granted,"network-error",{startupUrl:"http://127.0.0.1:"+port});assert.equal(network.session.status,"running");
        assert.ok(navigationErrors.some(error=>error.includes("ERR_CONNECTION_REFUSED")));await stop(network.session.id);
        if(process.platform==="win32") {
          const race=await launch(granted,"queued-native-exit");assert.equal(race.session.status,"running");refuseClose=true;refuseKill="exit-race";
          try {await assert.rejects(()=>bridge.shutdown(race.session.id,new Date()),error=>error.code==="MP_RUNTIME_ABNORMAL_EXIT");}finally{refuseClose=false;refuseKill=false;}
          assert.notEqual(failedChild.exitCode??failedChild.signalCode,null,"Shutdown must observe the queued owned exit before completing");
          assert.equal((await adapter.status(race.session.id)).status,"crashed");running.delete(race.session.id);attempted.delete(race.session.id);await configsReleased();
        }
        for(const mode of ["throw","false","timeout"]) {
          const tag="stop-failure-"+mode,retained=await launch(granted,tag);assert.equal(retained.session.status,"running");refuseClose=true;refuseKill=mode;
          await assert.rejects(()=>bridge.shutdown(retained.session.id,new Date()));refuseClose=false;refuseKill=false;
          assert.equal(failedChild.listenerCount("exit"),listenersAtKill-1,"Failed native termination must release its exit listener");
          assert.equal((await adapter.status(retained.session.id)).status,"running");
          await withChromiumConnection(retained.session,"page",connection=>connection.send("Page.navigate",{url:origin+"/?tag="+tag+"-retained"}));
          assert.equal((await facts(tag+"-retained")).state,"granted");await stop(retained.session.id);
        }
        const lostOnStop=await launch(granted,"stop-loss");assert.equal(lostOnStop.session.status,"running");refuseClose=true;refuseKill=true;loseDuringStop=true;
        await assert.rejects(()=>bridge.shutdown(lostOnStop.session.id,new Date()));refuseClose=false;refuseKill=false;
        const lostStop=await adapter.status(lostOnStop.session.id);assert.equal(lostStop.status,"failed");assert.equal(lostStop.failure.code,"MP_RUNTIME_PERMISSION_CONNECTION_LOST");running.delete(lostOnStop.session.id);await configsReleased();
        dropStartup=true;const failed=await launch(granted,"startup-transport-failure");assert.equal(failed.session.status,"failed");assert.equal(failed.session.failure.code,"MP_RUNTIME_STARTUP_FAILED");await configsReleased();
        assert.equal(faultActivity.startupDrops,1);assert.equal(faultActivity.permissionDrops,1);assert.ok(faultActivity.closeRefusals>=(process.platform==="win32"?5:4));
        console.log(JSON.stringify({validationType:"real product-path",entry:"Runtime Adapter/Bridge configured startup and native permission lifetime",provesFormalApiOrDesktopWorkflow:false,
          initialNativeReadConfigured:true,persistentNativeChoiceRetained:true,canonicalDefaultDuplicate:true,globalOriginPolicy:true,
          normalBrowserCloseReconciles:true,networkErrorStartupStillRunning:true,privilegedConnectionLossFailsClosed:true,startupTransportFailureCleanup:true,
          failedStopRetainsNativePermission:true,failedTerminationWaitReleased:true,stopRetry:true,lostConnectionDuringFailedStopClosesBrowser:true,
          queuedNativeExitRace:process.platform==="win32"?"controlled native kill/exit timing, not normal Stop or user-window-close evidence":"not applicable",
          transportFaultInjection:"Scoped Undici send-prototype fault injection around actual owned native sockets; not user-window-close or native crash acceptance",faultActivity}));
      } catch(error){failure=error;throw error;} finally {
        refuseClose=false;refuseKill=false;loseDuringStop=false;NativeWebSocket.prototype.send=nativeSocketSend;ChildProcess.prototype.kill=nativeKill;
        await releaseNativeResources({failure,operations:[
          ...[...attempted].map(id=>async()=>{const session=await adapter.status(id);if(session?.status==="running")await stop(id);}),
          ()=>assertNativeProfileAbsent({profileId,executablePath:process.env.MASKPILOT_PERMISSION_EXECUTABLE,userDataRoot:join(root,"native")})
        ]});
      }
    `], { env: { ...process.env, MASKPILOT_PERMISSION_ROOT: root, MASKPILOT_PERMISSION_ORIGIN: fixture.origin,
      MASKPILOT_PERMISSION_EXECUTABLE: api.connection.productExecutablePath, MASKPILOT_PERMISSION_PROFILE_ID: profileId }, encoding: "utf8", windowsHide: true, timeout: 160000 }).catch(error => {
      if (error.stdout) console.log(error.stdout.trim());
      throw error;
    });
    assert.match(stdout, /"privilegedConnectionLossFailsClosed":true/u); console.log(stdout.trim());
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-permission-startup-", failure, operations: [
      () => archivePermissionCase("startup", { completed: !failure }), () => api?.stop(), () => fixture.close(),
      async () => { if (api) await assertNativeProfileAbsent({ profileId, executablePath: api.connection.productExecutablePath, userDataRoot: join(root, "native") }); }
    ] });
  }
});

test("native permission rejection closes partial launches without persistent overrides or configuration leaks", { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-permission-rejection-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-permission-rejection-"));
  const fixture = await createPermissionObservationServer();
  const listener = createServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
  const port = listener.address().port; await new Promise(done => listener.close(done));
  let api, profile, failure, running = false, uncertainLaunch = false; const observations = [];
  try {
    api = await startLocalApi(root); profile = await createPermissionProfile(api, root, "rejection");
    assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: {
      mode: "headless", launchArgs: { allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${port}`] }
    } } })).status, 200);
    const fingerprintPath = join(root, "persistence", "fingerprints.json");
    const before = await readFile(fingerprintPath);
    assert.equal((await api.request(`/v1/fingerprints/${profile.fp}`, { method: "PATCH", body: { fingerprint: { schema: { capabilities: {
      permissions: [{ name: "geolocation", state: "invalid" }]
    } } } } })).status, 400); assert.deepEqual(await readFile(fingerprintPath), before);
    for (const record of [{ name: "maskpilot-unknown-permission", state: "granted" }, { name: "geolocation", state: "granted", origin: "data:text/plain,opaque" }]) {
      const permissions = [{ name: "geolocation", state: "granted", origin: fixture.origin }, record];
      assert.equal((await api.request(`/v1/fingerprints/${profile.fp}`, { method: "PATCH", body: { fingerprint: { schema: { capabilities: { permissions } } } } })).status, 200);
      const stored = await readFile(fingerprintPath);
      uncertainLaunch = true;
      const response = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
      observations.push({ phase: "rejected-launch", status: response.status, profileState: response.body.profile?.status });
      assert.equal(response.status, 503, JSON.stringify(response.body)); assert.equal(response.body.profile?.id, profile.id); assert.equal(response.body.profile.status, "failed");
      await assertNativeProfileAbsent({ profileId: profile.id, executablePath: api.connection.productExecutablePath, userDataRoot: join(root, "profiles") }); uncertainLaunch = false;
      assert.deepEqual(await readFile(fingerprintPath), stored);
      assert.deepEqual((await readdir(join(root, "runtime-configs"), { recursive: true })).filter(path => path.endsWith(".json")), []);
      const available = createServer(); await new Promise((done, reject) => { available.once("error", reject); available.listen(port, "127.0.0.1", done); });
      await new Promise(done => available.close(done));
    }
    assert.equal((await api.request(`/v1/fingerprints/${profile.fp}`, { method: "PATCH", body: { fingerprint: { schema: { capabilities: { permissions: [] } } } } })).status, 200);
    uncertainLaunch = true;
    const launch = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    assert.equal(launch.status, 202, JSON.stringify(launch.body)); assert.equal(launch.body.profile?.id, profile.id); assert.equal(launch.body.profile.status, "running"); running = true; uncertainLaunch = false;
    assert.equal((await api.request(`/v1/profiles/${profile.id}/browser-control`, { method: "POST", body: { action: "navigate", url: `${fixture.origin}/?tag=rollback` } })).status, 200);
    assert.equal((await fixture.observed("rollback")).state, "prompt");
    await stopPermissionProfile(api, root, profile.id); running = false;
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API native permission failure/retry", unsupportedDescriptorRejected: true,
      opaqueOriginRejected: true, partialLaunchClosed: true, nativePortReleased: true, generatedConfigurationReleased: true, fingerprintBytesUnchanged: true,
      failedProfileRetry: true, nativePermissionRollback: true, formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-permission-rejection-", failure, retainReason: uncertainLaunch ? "launch-outcome-unconfirmed" : undefined, operations: [
      () => archivePermissionCase("rejection", observations), async () => { if (running || uncertainLaunch) await stopPermissionProfile(api, root, profile.id); },
      () => api?.stop(), () => fixture.close()
    ] });
  }
});

test("native permission authorization retains launched snapshots independent Profiles and persisted site data", { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-permission-state-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-permission-state-"));
  const fixture = await createPermissionObservationServer();
  const listener = createServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
  const port = listener.address().port; await new Promise(done => listener.close(done));
  let first, other; const running = new Set(), uncertain = new Set(), observations = []; let api, connection, failure, sequence = 0;
  async function configure(profile, state) {
    const response = await api.request(`/v1/fingerprints/${profile.fp}`, { method: "PATCH", body: { fingerprint: { schema: { capabilities: {
      permissions: [{ name: "geolocation", state, origin: fixture.origin }]
    } } } } }); assert.equal(response.status, 200);
  }
  async function launch(profile) {
    uncertain.add(profile.id);
    const response = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
    observations.push({ phase: "launch", profileId: profile.id, status: response.status, profileState: response.body.profile?.status });
    assert.equal(response.status, 202, JSON.stringify(response.body)); assert.equal(response.body.profile?.id, profile.id); assert.equal(response.body.profile.status, "running"); running.add(profile.id); uncertain.delete(profile.id);
    if (profile.id === first.id) {
      connection = await connectChromiumPage(port);
      await connection.send("Emulation.setGeolocationOverride", { latitude: 51.5, longitude: 7.5, accuracy: 5 });
    }
  }
  async function observed(profile, authorize = true) {
    const tag = `authorization-${sequence++}`;
    const response = await api.request(`/v1/profiles/${profile.id}/browser-control`, { method: "POST", body: { action: "navigate", url: `${fixture.origin}/?tag=${tag}&authorize=${authorize ? 1 : 0}` } });
    assert.equal(response.status, 200, JSON.stringify(response.body)); return fixture.observed(tag);
  }
  async function stop(profile) {
    if (profile.id === first.id) { connection?.close(); connection = undefined; }
    if (!running.has(profile.id) && !uncertain.has(profile.id)) return;
    await stopPermissionProfile(api, root, profile.id); running.delete(profile.id); uncertain.delete(profile.id);
  }
  try {
    api = await startLocalApi(root);
    first = await createPermissionProfile(api, root, "authorization"); other = await createPermissionProfile(api, root, "independent");
    for (const profile of [first, other]) assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: {
      mode: "headless", ...(profile.id === first.id ? { launchArgs: { allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${port}`] } } : {})
    } } })).status, 200);
    await configure(first, "granted"); await configure(other, "denied"); await launch(first);
    const granted = await observed(first); assert.equal(granted.state, "granted");
    assert.deepEqual(granted.authorization, { status: "success", latitude: 51.5, longitude: 7.5, accuracy: 5, nativePosition: true });
    await connection.evaluate("(()=>{document.cookie='permission-state=kept; Path=/; Max-Age=3600';localStorage.setItem('permission-state','kept');return true;})()");
    await configure(first, "denied");
    const snapshot = await observed(first); assert.equal(snapshot.state, "granted"); assert.deepEqual(snapshot.authorization, granted.authorization);
    await launch(other); const isolated = await observed(other); assert.equal(isolated.state, "denied"); assert.deepEqual(isolated.authorization, { status: "error", code: 1 });
    assert.equal((await observed(first)).state, "granted");
    await stop(other); await stop(first); await api.stop(); api = await startLocalApi(root);
    await launch(first); const persisted = await observed(first); assert.equal(persisted.state, "denied"); assert.deepEqual(persisted.authorization, { status: "error", code: 1 });
    assert.match(persisted.cookie, /permission-state=kept/u); assert.equal(persisted.storage, "kept"); await stop(first);
    await configure(first, "default"); await launch(first); const restored = await observed(first, false); assert.equal(restored.state, "prompt");
    assert.match(restored.cookie, /permission-state=kept/u); assert.equal(restored.storage, "kept"); await stop(first);
    assert.equal((await api.request(`/v1/runtime-settings/${first.settings}`, { method: "PATCH", body: { runtimeSettings: { mode: "headful" } } })).status, 200);
    await configure(first, "denied"); await launch(first); assert.equal((await observed(first)).state, "denied"); await stop(first);
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API/Profile/native permission authorization", controlledCoordinates: true,
      nativeGrantedAndDenied: true, immutableRunningSnapshot: true, profileIsolation: true, persistedApiRestart: true, nativeOverridesNotPersisted: true,
      cookieAndLocalStorageRetained: true, headful: true, fixtureSupport: "CDP for controlled geolocation and site state only", physicalLocationOrPromptOrDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-permission-state-", failure, retainReason: uncertain.size ? "launch-outcome-unconfirmed" : undefined, operations: [
      () => archivePermissionCase("authorization", observations), () => connection?.close(),
      ...[...new Set([...running, ...uncertain])].map(id => () => stop({ id })), () => api?.stop(), () => fixture.close()
    ] });
  }
});
