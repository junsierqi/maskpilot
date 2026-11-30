import { artifactPath } from "../scripts/artifacts/paths.mjs";
import { artifactDirectory } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { runNativeObservationCommand } from "./helpers/native-command.mjs";
import { mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, connectChromiumWebSocket } from "./helpers/chromium-cdp.mjs";
import { prepareCapacityPort } from "./helpers/profile-capacity-observation.mjs";
import { assertNativeViewportCapture } from "./helpers/native-viewport-capture.mjs";
import { cleanupNativeFixture, assertProfileStopAcknowledged, assertNativeProfileAbsent, assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";
import { displayContextSnapshot, displaySnapshotIssues } from "../scripts/chromium/display-observation.mjs";

function ownedProfile(root, label) {
  const id = `${label}-${basename(root)}`;
  return { id, fingerprint: `${id}-fp`, settings: `${id}-settings` };
}

async function createOwnedProfile(api, profile) {
  assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
    id: profile.id, name: profile.id, fingerprintId: profile.fingerprint,
    browserStorageId: `${profile.id}-storage`, proxyId: `${profile.id}-proxy`, runtimeSettingsId: profile.settings
  } } })).status, 201);
}

async function nativeAbsence(api, root, id) {
  return assertNativeProfileAbsent({ profileId: id, executablePath: api.connection.productExecutablePath, userDataRoot: join(root, "profiles") });
}

async function stopOwnedProfile(api, root, id) {
  assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id);
  await nativeAbsence(api, root, id);
}

async function closeServer(server) {
  server.closeAllConnections();
  await new Promise((done, reject) => server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done()));
}

test("Windows rendering defaults preserve explicit Runtime Settings across native launches", {
  timeout: 120000, skip: process.platform !== "win32" && "Native Windows integration requires Windows."
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-rendering-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-rendering-product-"));
  const listener = createServer();
  let port;
  let api, failure, running = false;
  const profile = ownedProfile(root, "rendering"), lifetime = [];
  const feature = "CalculateNativeWinOcclusion";
  const cases = [
    { mode: "headful", flags: [], disabled: feature },
    { mode: "headful", flags: ["--disable-features=Earlier", "--disable-features=Unrelated"], disabled: `Unrelated,${feature}` },
    { mode: "headful", flags: [`--enable-features=${feature}`], disabled: undefined },
    { mode: "headful", flags: [`--disable-features=${feature}`], disabled: feature },
    { mode: "headless", flags: [], disabled: undefined },
    { mode: "headful", flags: [], disabled: feature }
  ];
  try {
    await new Promise(complete => listener.listen(0, "127.0.0.1", complete));
    port = listener.address().port;
    await closeServer(listener);
    api = await startLocalApi(root);
    await createOwnedProfile(api, profile);
    for (const row of cases) {
      const extraArgs = [`--remote-debugging-port=${port}`, ...row.flags];
      assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: {
        mode: row.mode, launchArgs: { allowlist: ["--remote-debugging-port=*", "--enable-features=*", "--disable-features=*"], extraArgs }
      } } })).status, 200);
      const saved = await api.request("/v1/runtime-settings");
      assert.equal(saved.status, 200);
      running = true;
      lifetime.push({ phase: "launch-pending", profileId: profile.id });
      const launch = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
      assert.equal(launch.status, 202, JSON.stringify(launch.body));
      assert.equal(launch.body.profile?.id, profile.id); assert.equal(launch.body.profile?.status, "running");
      const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
      const browser = await connectChromiumWebSocket(version.webSocketDebuggerUrl);
      try {
        const info = await browser.send("SystemInfo.getProcessInfo");
        const pid = info.processInfo.find(process => process.type === "browser")?.id;
        assert.ok(Number.isInteger(pid) && pid > 0);
        // Inspect only the task-owned browser identified by its native debugging endpoint.
        const command = await runNativeObservationCommand("powershell", ["-NoProfile", "-Command",
          `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`
        ], { encoding: "utf8", windowsHide: true, timeout: 10000 });
        const disabled = [...command.matchAll(/--disable-features=([^\s"]+)/gu)].map(match => match[1]);
        assert.equal(disabled.at(-1), row.disabled);
        assert.equal(command.includes(`--enable-features=${feature}`), row.flags.some(flag => flag.startsWith("--enable-features=")));
        assert.equal(command.includes("--disable-backgrounding-occluded-windows"), false);
        if (row.flags.includes("--disable-features=Earlier")) assert.deepEqual(disabled, ["Earlier", row.disabled]);
      } finally { browser.close(); }
      if (!row.flags.some(flag => flag.startsWith("--enable-features="))) {
        const screenshot = await api.request(`/v1/profiles/${profile.id}/browser-control`, { method: "POST", body: { action: "screenshot", fullPage: false } });
        assert.equal(screenshot.status, 200);
        assert.equal(Buffer.from(screenshot.body.screenshot.data, "base64").subarray(1, 4).toString(), "PNG");
      }
      await stopOwnedProfile(api, root, profile.id); running = false;
      lifetime.push({ phase: "stopped", profileId: profile.id, nativeAbsent: true });
      const current = await api.request("/v1/runtime-settings");
      assert.equal(current.status, 200);
      assert.deepEqual(current.body, saved.body, "Generated rendering arguments must not rewrite saved settings");
    }
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API native Windows launches", cases: cases.length,
      explicitFeatureChoice: true, unrelatedFeaturesPreserved: true, storedSettingsUnchanged: true, defaultRestored: true, formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-rendering-product-", failure, operations: [
      ...[...(running ? [profile.id] : [])].map(id => () => stopOwnedProfile(api, root, id)),
      () => writeFile(artifactPath("tests", `mp-078-rendering-lifetime-${process.pid}.json`), JSON.stringify(lifetime, null, 2)),
      () => api?.stop(), () => closeServer(listener)
    ] });
  }
});

test("Profile native screen and CSS device metrics isolate headless and headful contexts", { timeout: 120000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-display-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-display-product-"));
  const observations = new Map();
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    const profile = url.searchParams.get("profile");
    if (url.pathname === "/observe") {
      let body = "";
      for await (const part of request) { body += part; if (body.length > 8192) { response.writeHead(413); response.end(); return; } }
      const key = `${profile}:${url.searchParams.get("context")}`;
      observations.set(key, [...(observations.get(key) ?? []), { ...JSON.parse(body), receivedAt: new Date().toISOString() }]);
      response.end("ok"); return;
    }
    const port = server.address().port;
    const query = `?profile=${encodeURIComponent(profile)}`;
    response.writeHead(200, { "content-type": "text/html" });
    response.end(`<!doctype html><title>Native screen observation</title>
      <div style="position:fixed;left:2px;top:2px;width:6px;height:6px;background:rgb(255,0,0);z-index:2147483647"></div>
      <div style="position:fixed;left:2px;bottom:2px;width:6px;height:6px;background:rgb(0,0,255);z-index:2147483647"></div>
      <button id="popup" onclick="window.open('/popup${query}', 'display-probe', 'width=600,height=400')">Open native window</button>
      <script>
        const observe = ${displayContextSnapshot.toString()};
        const report = (context, value = observe()) => fetch('/observe${query}&context=' + context, { method: 'POST', body: JSON.stringify(value) });
        const reportReady = async context => {
          let value;
          for (let attempt = 0, deadline = performance.now() + 2000; attempt < 40 && performance.now() < deadline; attempt++) {
            value = observe();
            if (Object.values(value.viewport).every(size => Number.isFinite(size) && size > 0)) break;
            await new Promise(complete => setTimeout(complete, 50));
          }
          await report(context, value);
        };
        report(${JSON.stringify(`${url.pathname.slice(1) || "page"}-early`)});
        window.addEventListener('load', async () => {
          await reportReady(${JSON.stringify(url.pathname.slice(1) || "page")});
          ${url.pathname === "/popup" ? "setTimeout(async () => { window.resizeTo(720,540); await new Promise(complete => setTimeout(complete, 200)); await reportReady('resized'); }, 200);" : ""}
        });
      </script>
      ${url.pathname === "/" ? `<iframe src="/same${query}"></iframe><iframe src="http://localhost:${port}/cross${query}"></iframe>` : ""}`);
  });
  let api, failure;
  const running = new Set(), uncertain = new Set(), observers = new Map();
  async function attemptLaunch(id) {
    uncertain.add(id);
    const result = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
    if (result.body.profile?.status === "running") running.add(id);
    return result;
  }
  async function launch(id) {
    const result = await attemptLaunch(id);
    assert.equal(result.status, 202, JSON.stringify(result.body));
    assert.equal(result.body.profile?.id, id); assert.equal(result.body.profile?.status, "running"); uncertain.delete(id);
  }
  async function stop(id) {
    observers.get(id)?.close(); observers.delete(id);
    await stopOwnedProfile(api, root, id);
    running.delete(id); uncertain.delete(id);
  }
  async function confirmFailedLaunchAbsent(id) {
    await assertNativeProfileAbsent({ profileId: id, executablePath: api.connection.productExecutablePath, userDataRoot: join(root, "profiles") });
    uncertain.delete(id);
  }
  const profiles = [
    { ...ownedProfile(root, "display-a"), mode: "headless", display: { width: 1280, height: 720, deviceScaleFactor: 1 } },
    { ...ownedProfile(root, "display-b"), mode: "headful", display: { width: 1512, height: 982, deviceScaleFactor: 2 } }
  ];
  async function observed(profile, context, count = 1) {
    const key = `${profile}:${context}`, deadline = Date.now() + 10000;
    while ((observations.get(key)?.length ?? 0) < count && Date.now() < deadline) await new Promise(complete => setTimeout(complete, 50));
    assert.ok((observations.get(key)?.length ?? 0) >= count, `Missing native ${context} observation for ${profile}`);
    return observations.get(key).at(-1);
  }
  try {
    await new Promise(complete => server.listen(0, "0.0.0.0", complete));
    api = await startLocalApi(root);
    for (const profile of profiles) await createOwnedProfile(api, profile);
    for (const profile of profiles) {
      assert.equal((await api.request(`/v1/fingerprints/${profile.fingerprint}`, { method: "PATCH", body: { fingerprint: { schema: { display: profile.display } } } })).status, 200);
      profile.port = await prepareCapacityPort(async port => {
        assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: {
          mode: profile.mode, launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] }
        } } })).status, 200);
      });
      await launch(profile.id);
      const observer = await connectChromiumPage(profile.port); observers.set(profile.id, observer);
      assert.equal((await api.request(`/v1/profiles/${profile.id}/browser-control`, { method: "POST", body: { action: "navigate", url: `http://127.0.0.1:${server.address().port}/?profile=${profile.id}` } })).status, 200);
      for (const context of ["page", "same", "cross"]) {
        assert.deepEqual(displaySnapshotIssues(await observed(profile.id, `${context}-early`), profile.display, false), [], `${profile.mode}/${context}/early screen`);
        assert.deepEqual(displaySnapshotIssues(await observed(profile.id, context), profile.display), [], `${profile.mode}/${context}`);
      }
      const pageMetrics = await observed(profile.id, "page");
      const captureStartedAt = new Date().toISOString();
      const beforeCapture = await observer.send("Page.getLayoutMetrics");
      const screenshot = await api.request(`/v1/profiles/${profile.id}/browser-control`, { method: "POST", body: { action: "screenshot", fullPage: false } });
      assert.equal(screenshot.status, 200);
      const pixels = Buffer.from(screenshot.body.screenshot.data, "base64");
      const capturePath = artifactPath("tests", `product-display-capture-${process.pid}-${profile.id}`);
      await writeFile(capturePath + ".png", pixels, { flag: "wx" });
      const afterCapture = await observer.send("Page.getLayoutMetrics");
      await writeFile(capturePath + ".json", JSON.stringify({ validationType: "real product-path API capture with supporting native layout reads",
        profile: profile.id, mode: profile.mode, captureStartedAt, captureCompletedAt: new Date().toISOString(),
        loadTimePage: pageMetrics, beforeCapture, afterCapture, deviceScaleFactor: profile.display.deviceScaleFactor,
        limits: "No retry or tolerance; changing native bounds cannot establish this capture" }, null, 2), { flag: "wx" });
      const decoded = assertNativeViewportCapture(pixels, beforeCapture, afterCapture, profile.display.deviceScaleFactor);
      const scale = profile.display.deviceScaleFactor, maximum = 2 ** decoded.bitDepth - 1;
      const pixel = (x, y) => decoded.pixels.slice((y * decoded.width + x) * 4, (y * decoded.width + x) * 4 + 4);
      assert.deepEqual(pixel(Math.round(4 * scale), Math.round(4 * scale)), [maximum, 0, 0, maximum], "Owned top marker must be rendered in the actual API image");
      assert.deepEqual(pixel(Math.round(4 * scale), decoded.height - Math.round(4 * scale)), [0, 0, maximum, maximum], "Owned bottom marker must exclude blank padding or stale geometry");
      const report = await api.request(`/v1/profiles/${profile.id}/diagnostics`, { method: "POST", body: {} });
      const screen = report.body.report.rows.find(row => row.kind === "observed" && row.requirementId === "display.screen");
      assert.equal(screen.status, "passed", JSON.stringify(screen)); assert.deepEqual(screen.actual, profile.display);
      assert.equal((await api.request(`/v1/profiles/${profile.id}/browser-control`, { method: "POST", body: { action: "click", selector: "#popup" } })).status, 200);
      assert.deepEqual(displaySnapshotIssues(await observed(profile.id, "popup"), profile.display), []);
      assert.deepEqual(displaySnapshotIssues(await observed(profile.id, "resized"), profile.display), []);
      const before = observations.get(`${profile.id}:popup`)[0].viewport, after = observations.get(`${profile.id}:resized`)[0].viewport;
      assert.ok(before.width !== after.width || before.height !== after.height, "Native popup resizing must remain effective");
    }
    const first = profiles[0];
    await stop(first.id);
    await launch(first.id);
    assert.equal((await api.request(`/v1/profiles/${first.id}/browser-control`, { method: "POST", body: { action: "navigate", url: `http://127.0.0.1:${server.address().port}/?profile=${first.id}` } })).status, 200);
    assert.deepEqual(displaySnapshotIssues(await observed(first.id, "page", 2), first.display), []);
    const portrait = { width: 900, height: 1440, deviceScaleFactor: 1.25 };
    assert.equal((await api.request(`/v1/fingerprints/${first.fingerprint}`, { method: "PATCH", body: { fingerprint: { schema: { display: portrait } } } })).status, 200);
    const changedReport = await api.request(`/v1/profiles/${first.id}/diagnostics`, { method: "POST", body: {} });
    const changedScreen = changedReport.body.report.rows.find(row => row.kind === "observed" && row.requirementId === "display.screen");
    assert.equal(changedScreen.status, "failed"); assert.deepEqual(changedScreen.actual, first.display);
    await stop(first.id);
    await launch(first.id);
    assert.equal((await api.request(`/v1/profiles/${first.id}/browser-control`, { method: "POST", body: { action: "navigate", url: `http://127.0.0.1:${server.address().port}/?profile=${first.id}` } })).status, 200);
    assert.deepEqual(displaySnapshotIssues(await observed(first.id, "page", 3), portrait), []);
    for (const context of ["same", "cross"]) assert.deepEqual(displaySnapshotIssues(await observed(first.id, context, 3), portrait), []);
    await stop(first.id);
    const remainingConfigurations = await readdir(join(root, "runtime-configs"));
    assert.equal((await api.request(`/v1/runtime-settings/${first.settings}`, { method: "PATCH", body: { runtimeSettings: {
      launchArgs: { allowlist: ["--force-device-scale-factor=*"], extraArgs: ["--force-device-scale-factor=3"] }
    } } })).status, 200);
    const conflict = await attemptLaunch(first.id);
    assert.equal(conflict.status, 503); assert.equal(conflict.body.profile.status, "failed");
    await confirmFailedLaunchAbsent(first.id);
    assert.deepEqual(await readdir(join(root, "runtime-configs")), remainingConfigurations);
    const second = profiles[1];
    await stop(second.id);
    const beforeOversized = await readdir(join(root, "runtime-configs"));
    assert.equal((await api.request(`/v1/fingerprints/${second.fingerprint}`, { method: "PATCH", body: { fingerprint: { schema: { display: { ...second.display, width: 2147483648 } } } } })).status, 200);
    const oversized = await attemptLaunch(second.id);
    assert.equal(oversized.status, 503); assert.equal(oversized.body.profile.status, "failed");
    await confirmFailedLaunchAbsent(second.id);
    assert.deepEqual(await readdir(join(root, "runtime-configs")), beforeOversized);
    console.log(JSON.stringify({ validationType: "real product-path", modes: profiles.map(profile => profile.mode), contexts: ["page", "same-origin iframe", "cross-origin iframe", "popup"], nativeResize: true, profileIsolation: true, persistedRelaunch: true, screenCssCoherent: true,
      stableNativeCaptureBounds: true, independentPngPixelsAndEdgeMarkers: true, captureRetryOrToleranceUsed: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-display-product-", failure, retainReason: uncertain.size ? "launch-outcome-unconfirmed" : undefined, operations: [
      ...[...observers.values()].map(observer => () => observer.close()),
      () => writeFile(resolve(artifactDirectory("tests"), "mp-078-i16-display-observations.json"), JSON.stringify(Object.fromEntries(observations), null, 2)),
      ...[...new Set([...running, ...uncertain])].map(id => () => stop(id)), () => api?.stop(),
      () => closeServer(server)
    ] });
  }
});

test("native display parser preserves absent invalid and partial configuration behavior", { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-display-parser-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-display-parser-"));
  let api, failure;
  try {
    api = await startLocalApi(root);
    const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import assert from "node:assert/strict";
      import {writeFile} from "node:fs/promises";
      import {join} from "node:path";
      import {connectChromiumWebSocket} from "./tests/helpers/chromium-cdp.mjs";
      import {releaseNativeResources} from "./tests/helpers/native-fixture-cleanup.mjs";
      import {assertNativeProfileAbsent} from "./tests/helpers/native-fixture-cleanup.mjs";
      import {basename} from "node:path";
      import {createFingerprint} from "./src/fingerprint-core/index.ts";
      import {createExecutionPlan} from "./src/browser-bridge/index.ts";
      import {createChromiumProcessRuntimeAdapter} from "./tests/helpers/native-runtime-adapter.mjs";
      const root=process.env.MASKPILOT_PARSER_ROOT;
      const adapter=createChromiumProcessRuntimeAdapter({defaultExecutablePath:process.env.MASKPILOT_PARSER_EXECUTABLE,defaultUserDataRoot:root});
      const base=createExecutionPlan({profileId:"parser",fingerprint:createFingerprint({id:"fp",name:"Parser"}),runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const plan={...base,requirements:base.requirements.filter(r=>!r.id.startsWith("display."))};
      const cases=[undefined,{width:1111},{width:"1111",height:777,deviceScaleFactor:1},{width:1111,height:777,deviceScaleFactor:0},{width:1111,height:777,deviceScaleFactor:1e100},{width:1111,height:777,deviceScaleFactor:1e-100},{width:2147483647,height:777,deviceScaleFactor:2},{width:1111,height:777,deviceScaleFactor:1}];
      const launchArgs=["--window-position=0,0","--window-size=1280,800"],observations=[];
      let baseline;
      for(let index=0;index<cases.length;index++) {
        const id=basename(root)+"-parser-"+index,path=join(root,id+".json");
        await writeFile(path,JSON.stringify({schemaVersion:1,profileId:id,fingerprint:{display:cases[index]}}));
        let session,connection,caseFailure;
        try {
          session=await adapter.launch({sessionId:id,adapterKind:"chromium",plan:{...plan,id,profileId:id},runtimeConfigPath:path,launchArgs,requestedAt:new Date()});
          assert.equal(session.status,"running");
          const version=await(await fetch(session.cdpEndpoint+"/json/version")).json();
          connection=await connectChromiumWebSocket(version.webSocketDebuggerUrl);
          const native=await connection.send("SystemInfo.getInfo");
          const observed=(await adapter.observe(session)).values.screen;
          observations.push({index,configuration:cases[index]??null,product:version.Browser,commandLine:native.commandLine,observed});
          await writeFile(join(root,"observations.json"),JSON.stringify(observations,null,2));
          for(const flag of ["--headless=new",...launchArgs])assert.ok(native.commandLine.includes(flag),"Missing actual native parser mode/placement: "+flag);
          if(index===0)baseline=observed;
          else if(index===cases.length-1) {
            assert.equal(observed.width,cases[index].width);assert.equal(observed.height,cases[index].height);
            assert.equal(observed.deviceScaleFactor,baseline.deviceScaleFactor,"Rendering scale remains native without the paired launch requirement");
          }
          else assert.deepEqual(observed,baseline,"Invalid native display input must preserve the native screen");
        } catch(error){caseFailure=error;throw error;}finally {
          await releaseNativeResources({failure:caseFailure,operations:[
            ()=>connection?.close(),async()=>{
              const owned=session??await adapter.status(id);
              assert.equal(owned?.id,id,"Native parser launch/release outcome is unconfirmed");assert.equal(owned?.profileId,id);
              const stopped=await adapter.shutdown(id);
              assert.equal(stopped?.id,id);assert.equal(stopped?.profileId,id);assert.equal(stopped?.status,"stopped");
              await assertNativeProfileAbsent({profileId:id,executablePath:process.env.MASKPILOT_PARSER_EXECUTABLE,userDataRoot:root});
            }
          ]});
        }
      }
      console.log(JSON.stringify({validationType:"real product-path",entry:"Runtime Adapter native parser",provesLocalApiWorkflow:false,nativeInputs:cases.length,actualHeadlessModeAndPlacement:true,absentAndInvalidNativeInputPreserved:true,validNativeScreenApplied:true}));
    `], { env: { ...process.env, MASKPILOT_PARSER_ROOT: root, MASKPILOT_PARSER_EXECUTABLE: api.connection.productExecutablePath }, encoding: "utf8", windowsHide: true, timeout: 70000 });
    assert.match(output, /"validNativeScreenApplied":true/u);
    console.log(output.trim());
  } catch(error){failure=error;if(error.stdout)console.log(String(error.stdout));throw error;}finally {
    await cleanupNativeFixture({root,prefix:"maskpilot-display-parser-",failure,
      retainReason:failure?"parser-outcome-unconfirmed":undefined,operations:[()=>api?.stop()]});
  }
});

test("native scale switch aliases cannot replace Profile identity through Local API launch", { timeout: 60000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-scale-switch-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-scale-switch-"));
  let api, failure;
  const running = new Set();
  const flags = ["-force-device-scale-factor=3", " \t--force-device-scale-factor=3 \t"];
  if (process.platform === "win32") flags.push("--FORCE-DEVICE-SCALE-FACTOR=3", "/FORCE-DEVICE-SCALE-FACTOR=3", "\u0085/FORCE-DEVICE-SCALE-FACTOR=3\u0085");
  try {
    api = await startLocalApi(root);
    for (const [index, flag] of flags.entries()) {
      const id = `scale-switch-${basename(root)}-${index}`;
      assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
        id, name: id, fingerprintId: `${id}-fp`, browserStorageId: `${id}-storage`, proxyId: `${id}-proxy`, runtimeSettingsId: `${id}-settings`
      } } })).status, 201);
      assert.equal((await api.request(`/v1/runtime-settings/${id}-settings`, { method: "PATCH", body: { runtimeSettings: {
        mode: "headless", launchArgs: { allowlist: [flag], extraArgs: [flag] }
      } } })).status, 200);
      running.add(id);
      const launch = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
      assert.equal(launch.status, 503, JSON.stringify({ variant: index, response: launch.body }));
      assert.equal(launch.body.profile.status, "failed");
      await assertNativeFixtureRootAbsent(root); running.delete(id);
      await assert.rejects(readdir(join(root, "runtime-configs")), { code: "ENOENT" });
      await assert.rejects(readdir(join(root, "profiles")), { code: "ENOENT" });
    }
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API", nativeScaleAliasesRejected: flags.length, failedLaunchConfigurationsReleased: true }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix: "maskpilot-scale-switch-", failure, operations: [
      ...[...running].map(id => () => stopOwnedProfile(api, root, id)), () => api?.stop()
    ] });
  }
});
