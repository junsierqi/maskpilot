import assert from "node:assert/strict";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumWebSocket } from "./helpers/chromium-cdp.mjs";
import { displayContextSnapshot, displaySnapshotIssues } from "../scripts/chromium/display-observation.mjs";

test("Windows rendering defaults preserve explicit Runtime Settings across native launches", {
  timeout: 120000, skip: process.platform !== "win32" && "Native Windows integration requires Windows."
}, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-rendering-product-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-rendering-product-"));
  const listener = createServer();
  await new Promise(complete => listener.listen(0, "127.0.0.1", complete));
  const port = listener.address().port;
  await new Promise(complete => listener.close(complete));
  let api, running = false;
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
    api = await startLocalApi(root);
    for (const row of cases) {
      const extraArgs = [`--remote-debugging-port=${port}`, ...row.flags];
      assert.equal((await api.request("/v1/runtime-settings/runtime-settings-1", { method: "PATCH", body: { runtimeSettings: {
        mode: row.mode, launchArgs: { allowlist: ["--remote-debugging-port=*", "--enable-features=*", "--disable-features=*"], extraArgs }
      } } })).status, 200);
      const saved = await api.request("/v1/runtime-settings");
      assert.equal(saved.status, 200);
      const launch = await api.request("/v1/profiles/profile-1/launch", { method: "POST", body: {} });
      running = launch.body.profile?.status === "running";
      assert.equal(launch.status, 202, JSON.stringify(launch.body));
      const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
      const browser = await connectChromiumWebSocket(version.webSocketDebuggerUrl);
      try {
        const info = await browser.send("SystemInfo.getProcessInfo");
        const pid = info.processInfo.find(process => process.type === "browser")?.id;
        assert.ok(Number.isInteger(pid) && pid > 0);
        // Inspect only the task-owned browser identified by its native debugging endpoint.
        const command = execFileSync("powershell", ["-NoProfile", "-Command",
          `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`
        ], { encoding: "utf8", windowsHide: true, timeout: 10000 });
        const disabled = [...command.matchAll(/--disable-features=([^\s"]+)/gu)].map(match => match[1]);
        assert.equal(disabled.at(-1), row.disabled);
        assert.equal(command.includes(`--enable-features=${feature}`), row.flags.some(flag => flag.startsWith("--enable-features=")));
        assert.equal(command.includes("--disable-backgrounding-occluded-windows"), false);
        if (row.flags.includes("--disable-features=Earlier")) assert.deepEqual(disabled, ["Earlier", row.disabled]);
      } finally { browser.close(); }
      if (!row.flags.some(flag => flag.startsWith("--enable-features="))) {
        const screenshot = await api.request("/v1/profiles/profile-1/browser-control", { method: "POST", body: { action: "screenshot", fullPage: false } });
        assert.equal(screenshot.status, 200);
        assert.equal(Buffer.from(screenshot.body.screenshot.data, "base64").subarray(1, 4).toString(), "PNG");
      }
      assert.equal((await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} })).status, 202); running = false;
      const current = await api.request("/v1/runtime-settings");
      assert.equal(current.status, 200);
      assert.deepEqual(current.body, saved.body, "Generated rendering arguments must not rewrite saved settings");
    }
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API native Windows launches", cases: cases.length,
      explicitFeatureChoice: true, unrelatedFeaturesPreserved: true, storedSettingsUnchanged: true, defaultRestored: true, formalDesktopProven: false }));
  } finally {
    if (running) await api?.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }).catch(() => {});
    await api?.stop(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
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
      observations.set(key, [...(observations.get(key) ?? []), JSON.parse(body)]);
      response.end("ok"); return;
    }
    const port = server.address().port;
    const query = `?profile=${encodeURIComponent(profile)}`;
    response.writeHead(200, { "content-type": "text/html" });
    response.end(`<!doctype html><title>Native screen observation</title><button id="popup" onclick="window.open('/popup${query}', 'display-probe', 'width=600,height=400')">Open native window</button>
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
  let api;
  const running = new Set();
  const profiles = [
    { id: "profile-1", fingerprint: "fingerprint-1", settings: "runtime-settings-1", mode: "headless", display: { width: 1280, height: 720, deviceScaleFactor: 1 } },
    { id: "display-profile-2", fingerprint: "display-fingerprint-2", settings: "display-settings-2", mode: "headful", display: { width: 1512, height: 982, deviceScaleFactor: 2 } }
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
    assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
      id: profiles[1].id, name: "Independent display Profile", fingerprintId: profiles[1].fingerprint,
      browserStorageId: "display-storage-2", proxyId: "display-proxy-2", runtimeSettingsId: profiles[1].settings
    } } })).status, 201);
    for (const profile of profiles) {
      assert.equal((await api.request(`/v1/fingerprints/${profile.fingerprint}`, { method: "PATCH", body: { fingerprint: { schema: { display: profile.display } } } })).status, 200);
      assert.equal((await api.request(`/v1/runtime-settings/${profile.settings}`, { method: "PATCH", body: { runtimeSettings: { mode: profile.mode } } })).status, 200);
      const launch = await api.request(`/v1/profiles/${profile.id}/launch`, { method: "POST", body: {} });
      if (launch.body.profile?.status === "running") running.add(profile.id);
      assert.equal(launch.status, 202, JSON.stringify(launch.body));
      assert.equal((await api.request(`/v1/profiles/${profile.id}/browser-control`, { method: "POST", body: { action: "navigate", url: `http://127.0.0.1:${server.address().port}/?profile=${profile.id}` } })).status, 200);
      for (const context of ["page", "same", "cross"]) {
        assert.deepEqual(displaySnapshotIssues(await observed(profile.id, `${context}-early`), profile.display, false), [], `${profile.mode}/${context}/early screen`);
        assert.deepEqual(displaySnapshotIssues(await observed(profile.id, context), profile.display), [], `${profile.mode}/${context}`);
      }
      const pageMetrics = await observed(profile.id, "page");
      const screenshot = await api.request(`/v1/profiles/${profile.id}/browser-control`, { method: "POST", body: { action: "screenshot", fullPage: false } });
      assert.equal(screenshot.status, 200);
      const pixels = Buffer.from(screenshot.body.screenshot.data, "base64");
      assert.equal(pixels.subarray(1, 4).toString(), "PNG");
      assert.equal(pixels.readUInt32BE(16), Math.round(pageMetrics.viewport.width * profile.display.deviceScaleFactor));
      assert.equal(pixels.readUInt32BE(20), Math.round(pageMetrics.viewport.height * profile.display.deviceScaleFactor));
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
    assert.equal((await api.request(`/v1/profiles/${first.id}/stop`, { method: "POST", body: {} })).status, 202); running.delete(first.id);
    assert.equal((await api.request(`/v1/profiles/${first.id}/launch`, { method: "POST", body: {} })).status, 202); running.add(first.id);
    assert.equal((await api.request(`/v1/profiles/${first.id}/browser-control`, { method: "POST", body: { action: "navigate", url: `http://127.0.0.1:${server.address().port}/?profile=${first.id}` } })).status, 200);
    assert.deepEqual(displaySnapshotIssues(await observed(first.id, "page", 2), first.display), []);
    const portrait = { width: 900, height: 1440, deviceScaleFactor: 1.25 };
    assert.equal((await api.request(`/v1/fingerprints/${first.fingerprint}`, { method: "PATCH", body: { fingerprint: { schema: { display: portrait } } } })).status, 200);
    const changedReport = await api.request(`/v1/profiles/${first.id}/diagnostics`, { method: "POST", body: {} });
    const changedScreen = changedReport.body.report.rows.find(row => row.kind === "observed" && row.requirementId === "display.screen");
    assert.equal(changedScreen.status, "failed"); assert.deepEqual(changedScreen.actual, first.display);
    assert.equal((await api.request(`/v1/profiles/${first.id}/stop`, { method: "POST", body: {} })).status, 202); running.delete(first.id);
    assert.equal((await api.request(`/v1/profiles/${first.id}/launch`, { method: "POST", body: {} })).status, 202); running.add(first.id);
    assert.equal((await api.request(`/v1/profiles/${first.id}/browser-control`, { method: "POST", body: { action: "navigate", url: `http://127.0.0.1:${server.address().port}/?profile=${first.id}` } })).status, 200);
    assert.deepEqual(displaySnapshotIssues(await observed(first.id, "page", 3), portrait), []);
    for (const context of ["same", "cross"]) assert.deepEqual(displaySnapshotIssues(await observed(first.id, context, 3), portrait), []);
    assert.equal((await api.request(`/v1/profiles/${first.id}/stop`, { method: "POST", body: {} })).status, 202); running.delete(first.id);
    const remainingConfigurations = await readdir(join(root, "runtime-configs"));
    assert.equal((await api.request(`/v1/runtime-settings/${first.settings}`, { method: "PATCH", body: { runtimeSettings: {
      launchArgs: { allowlist: ["--force-device-scale-factor=*"], extraArgs: ["--force-device-scale-factor=3"] }
    } } })).status, 200);
    const conflict = await api.request(`/v1/profiles/${first.id}/launch`, { method: "POST", body: {} });
    if (conflict.body.profile?.status === "running") running.add(first.id);
    assert.equal(conflict.status, 503); assert.equal(conflict.body.profile.status, "failed");
    assert.deepEqual(await readdir(join(root, "runtime-configs")), remainingConfigurations);
    const second = profiles[1];
    assert.equal((await api.request(`/v1/profiles/${second.id}/stop`, { method: "POST", body: {} })).status, 202); running.delete(second.id);
    const beforeOversized = await readdir(join(root, "runtime-configs"));
    assert.equal((await api.request(`/v1/fingerprints/${second.fingerprint}`, { method: "PATCH", body: { fingerprint: { schema: { display: { ...second.display, width: 2147483648 } } } } })).status, 200);
    const oversized = await api.request(`/v1/profiles/${second.id}/launch`, { method: "POST", body: {} });
    if (oversized.body.profile?.status === "running") running.add(second.id);
    assert.equal(oversized.status, 503); assert.equal(oversized.body.profile.status, "failed");
    assert.deepEqual(await readdir(join(root, "runtime-configs")), beforeOversized);
    console.log(JSON.stringify({ validationType: "real product-path", modes: profiles.map(profile => profile.mode), contexts: ["page", "same-origin iframe", "cross-origin iframe", "popup"], nativeResize: true, profileIsolation: true, persistedRelaunch: true, screenCssCoherent: true }));
  } finally {
    await writeFile("runtime/mp-078-i16-display-observations.json", JSON.stringify(Object.fromEntries(observations), null, 2));
    for (const id of running) await api?.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }).catch(() => {});
    await api?.stop(); await new Promise(complete => server.close(complete));
    await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});

test("native display parser preserves absent invalid and partial configuration behavior", { timeout: 90000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-display-parser-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-display-parser-"));
  let api;
  try {
    api = await startLocalApi(root);
    const output = execFileSync(process.execPath, ["--import", "tsx", "--input-type=module", "-e", `
      import assert from "node:assert/strict";
      import {writeFile} from "node:fs/promises";
      import {join} from "node:path";
      import {createFingerprint} from "./src/fingerprint-core/index.ts";
      import {createExecutionPlan} from "./src/browser-bridge/index.ts";
      import {createChromiumProcessRuntimeAdapter} from "./src/runtime-adapter/index.ts";
      const root=process.env.MASKPILOT_PARSER_ROOT;
      const adapter=createChromiumProcessRuntimeAdapter({defaultExecutablePath:process.env.MASKPILOT_PARSER_EXECUTABLE,defaultUserDataRoot:root});
      const base=createExecutionPlan({profileId:"parser",fingerprint:createFingerprint({id:"fp",name:"Parser"}),runtimeSettings:{id:"settings",target:"chromium",headless:true}});
      const plan={...base,requirements:base.requirements.filter(r=>!r.id.startsWith("display."))};
      const cases=[undefined,{width:1111},{width:"1111",height:777,deviceScaleFactor:1},{width:1111,height:777,deviceScaleFactor:0},{width:1111,height:777,deviceScaleFactor:1e100},{width:1111,height:777,deviceScaleFactor:1e-100},{width:2147483647,height:777,deviceScaleFactor:2},{width:1111,height:777,deviceScaleFactor:1}];
      let baseline;
      for(let index=0;index<cases.length;index++) {
        const id="parser-"+index,path=join(root,id+".json");
        await writeFile(path,JSON.stringify({schemaVersion:1,profileId:id,fingerprint:{display:cases[index]}}));
        let session;
        try {
          session=await adapter.launch({sessionId:id,adapterKind:"chromium",plan:{...plan,id,profileId:id},runtimeConfigPath:path,requestedAt:new Date()});
          assert.equal(session.status,"running");
          const observed=(await adapter.observe(session)).values.screen;
          if(index===0)baseline=observed;
          else if(index===cases.length-1) {
            assert.equal(observed.width,cases[index].width);assert.equal(observed.height,cases[index].height);
            assert.equal(observed.deviceScaleFactor,baseline.deviceScaleFactor,"Rendering scale remains native without the paired launch requirement");
          }
          else assert.deepEqual(observed,baseline,"Invalid native display input must preserve the native screen");
        } finally {if(session)await adapter.shutdown(session.id);}
      }
      console.log(JSON.stringify({validationType:"real product-path",entry:"Runtime Adapter native parser",provesLocalApiWorkflow:false,absentAndInvalidNativeInputPreserved:true,validNativeScreenApplied:true}));
    `], { env: { ...process.env, MASKPILOT_PARSER_ROOT: root, MASKPILOT_PARSER_EXECUTABLE: api.connection.productExecutablePath }, encoding: "utf8", windowsHide: true, timeout: 70000 });
    assert.match(output, /"validNativeScreenApplied":true/u);
    console.log(output.trim());
  } finally {
    await api?.stop(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});

test("native scale switch aliases cannot replace Profile identity through Local API launch", { timeout: 60000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "maskpilot-scale-switch-"));
  assert.equal(dirname(resolve(root)), resolve(tmpdir())); assert.ok(basename(root).startsWith("maskpilot-scale-switch-"));
  let api;
  const running = new Set();
  const flags = ["-force-device-scale-factor=3", " \t--force-device-scale-factor=3 \t"];
  if (process.platform === "win32") flags.push("--FORCE-DEVICE-SCALE-FACTOR=3", "/FORCE-DEVICE-SCALE-FACTOR=3", "\u0085/FORCE-DEVICE-SCALE-FACTOR=3\u0085");
  try {
    api = await startLocalApi(root);
    for (const [index, flag] of flags.entries()) {
      const id = `scale-switch-${index}`;
      assert.equal((await api.request("/v1/profiles", { method: "POST", body: { profile: {
        id, name: id, fingerprintId: `${id}-fp`, browserStorageId: `${id}-storage`, proxyId: `${id}-proxy`, runtimeSettingsId: `${id}-settings`
      } } })).status, 201);
      assert.equal((await api.request(`/v1/runtime-settings/${id}-settings`, { method: "PATCH", body: { runtimeSettings: {
        mode: "headless", launchArgs: { allowlist: [flag], extraArgs: [flag] }
      } } })).status, 200);
      const launch = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
      if (launch.body.profile?.status === "running") running.add(id);
      assert.equal(launch.status, 503, JSON.stringify({ variant: index, response: launch.body }));
      assert.equal(launch.body.profile.status, "failed");
      assert.deepEqual(await readdir(join(root, "runtime-configs")), []);
    }
    console.log(JSON.stringify({ validationType: "real product-path", entry: "Local API", nativeScaleAliasesRejected: flags.length, failedLaunchConfigurationsReleased: true }));
  } finally {
    for (const id of running) await api?.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }).catch(() => {});
    await api?.stop(); await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  }
});
