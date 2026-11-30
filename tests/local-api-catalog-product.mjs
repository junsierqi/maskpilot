import { artifactPath } from "../scripts/artifacts/paths.mjs";
import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import test from "node:test";
import { register } from "tsx/esm/api";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage, navigateChromiumFixture } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeApiFixture, assertProfileStopAcknowledged, assertNativeFixtureRootAbsent } from "./helpers/native-fixture-cleanup.mjs";

register();
const { generateFingerprintFromDeviceProfile, resolveClientHints } = await import("../src/fingerprint-core/index.ts");

async function snapshot() {
  const canvas = typeof document === "object" ? document.createElement("canvas") : new OffscreenCanvas(2, 2);
  const gl = canvas.getContext("webgl"), extension = gl?.getExtension("WEBGL_debug_renderer_info");
  return { userAgent: navigator.userAgent, platform: navigator.platform, memory: navigator.deviceMemory,
    hints: await navigator.userAgentData.getHighEntropyValues(["platformVersion", "architecture", "bitness", "model"]),
    vendor: extension ? gl.getParameter(extension.UNMASKED_VENDOR_WEBGL) : null,
    renderer: extension ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) : null };
}

test("generated Windows macOS Linux and Android catalogs preserve native identity headers workers and independent restart", { timeout: 180000 }, async () => {
  assert.ok(process.env.MASKPILOT_CHROMIUM_PATH, "Select the owned product executable");
  const root = await mkdtemp(join(tmpdir(), "maskpilot-catalog-product-")), requests = [], evidence = [], running = new Set();
  const server = createServer((request, response) => {
    requests.push({ path: request.url, headers: request.headers });
    response.writeHead(200, { "content-type": "text/html", "cache-control": "no-store",
      "accept-ch": "Sec-CH-UA-Platform-Version, Sec-CH-UA-Arch, Sec-CH-UA-Bitness, Sec-CH-UA-Model" });
    response.end('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Catalog identity</title>');
  });
  let api, page, failure;
  const call = async (path, method = "GET", body, expected = 200) => {
    const result = await api.request(path, { method, body });
    assert.equal(result.status, expected, JSON.stringify(result.body)); return result.body;
  };
  const stop = async id => {
    page?.close(); page = undefined;
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id);
    running.delete(id); await assertNativeFixtureRootAbsent(root);
  };
  try {
    await new Promise(done => server.listen(0, "127.0.0.1", done));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const listener = createServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
    const port = listener.address().port; await new Promise(done => listener.close(done));
    api = await startLocalApi(root, { ipc: true });
    const profiles = [];
    for (const catalog of ["desktop_windows_chrome_us", "desktop_macos_chrome_us", "desktop_linux_chrome_us", "future_android_chrome"]) {
      const id = `${catalog}-${basename(root)}`, fp = id + "-fp", settings = id + "-rs";
      // Public Core catalog generation is setup, not an invented API catalog route.
      const generated = generateFingerprintFromDeviceProfile({ id: fp, name: catalog, profileId: id, catalogEntryId: catalog });
      await call("/v1/profiles", "POST", { profile: { id, name: catalog, fingerprintId: fp, runtimeSettingsId: settings,
        browserStorageId: id + "-bs", proxyId: id + "-proxy", startupUrl: `${origin}/startup?profile=${id}` } }, 201);
      await call(`/v1/fingerprints/${fp}`, "PATCH", { fingerprint: { schema: generated.schema, templateId: generated.templateId } });
      await call(`/v1/runtime-settings/${settings}`, "PATCH", { runtimeSettings: { mode: "headless", launchArgs: {
        allowlist: ["--remote-debugging-port=*"], extraArgs: [`--remote-debugging-port=${port}`]
      } } });
      profiles.push({ id, fp, catalog, schema: generated.schema });
    }
    for (const phase of [0, 1]) {
      for (const profile of profiles) {
        const { id, schema, catalog, fp } = profile, start = requests.length;
        running.add(id);
        const launch = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
        assert.equal(launch.status, 202, JSON.stringify(launch.body)); assert.equal(launch.body.profile?.status, "running");
        page = await connectChromiumPage(port);
        const engine = (await page.send("Browser.getVersion")).product;
        if (process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR) assert.match(engine, new RegExp(`^Chrome/${process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR}\\.`));
        const path = `/accepted?profile=${id}&phase=${phase}`;
        await navigateChromiumFixture(page, origin + path);
        const expression = `(async()=>{const read=${snapshot.toString()};const main=await read();
          const blob=URL.createObjectURL(new Blob(['('+read.toString()+')().then(value=>postMessage(value))'],{type:'text/javascript'}));
          const worker=new Worker(blob);try{return {main,worker:await new Promise((resolve,reject)=>{worker.onmessage=e=>resolve(e.data);worker.onerror=()=>reject(new Error('Catalog worker failed'));})};}
          finally{worker.terminate();URL.revokeObjectURL(blob);}})()`;
        const actual = await page.evaluate(expression), hints = resolveClientHints(schema);
        evidence.push({ catalog, phase, engine, actual });
        // Preserve observations before assertions and independently from cleanup.
        await writeFile(artifactPath("tests", `catalog-native-${process.pid}.json`), JSON.stringify(evidence, null, 2));
        for (const context of [actual.main, actual.worker]) {
          assert.equal(context.userAgent, schema.browser.userAgent); assert.equal(context.platform, schema.hardware.platform);
          assert.equal(context.memory, schema.hardware.deviceMemory); assert.equal(context.hints.platform, hints.platform);
          assert.equal(context.hints.platformVersion, hints.platformVersion); assert.equal(context.hints.architecture, hints.architecture);
          assert.equal(context.hints.bitness, hints.bitness); assert.equal(context.hints.mobile, hints.mobile);
          assert.equal(context.hints.model, hints.model ?? "");
          assert.equal(context.vendor, schema.graphics.webglVendor); assert.equal(context.renderer, schema.graphics.webglRenderer);
        }
        const first = requests.slice(start).find(row => row.path === `/startup?profile=${id}`), accepted = requests.find(row => row.path === path);
        assert.ok(first && accepted); assert.equal(first.headers["user-agent"], schema.browser.userAgent);
        assert.equal(first.headers["sec-ch-ua-platform"], JSON.stringify(hints.platform));
        assert.equal(first.headers["sec-ch-ua-mobile"], hints.mobile ? "?1" : "?0");
        for (const [header, value] of [["platform-version", hints.platformVersion], ["arch", hints.architecture], ["bitness", hints.bitness], ["model", hints.model ?? ""]]) {
          assert.equal(accepted.headers[`sec-ch-ua-${header}`], JSON.stringify(value));
        }
        const report = (await call(`/v1/profiles/${id}/diagnostics`, "POST", {}, 202)).report;
        const failedRows = report.rows.filter(row => row.status === "failed");
        const fonts = report.rows.find(row => row.kind === "observed" && row.requirementId === "fontText.expectedFamilies");
        evidence.push({ catalog, phase, diagnosticReportId: report.reportId, acceptance: report.acceptance, failedRows, fonts });
        await writeFile(artifactPath("tests", `catalog-native-${process.pid}.json`), JSON.stringify(evidence, null, 2));
        assert.deepEqual(failedRows, [], `${catalog} default diagnostic requirements must not fail`);
        assert.equal(report.acceptance.failed, 0);
        assert.equal(fonts?.status, "passed", `${catalog} configured native fonts must be available`);
        assert.ok(schema.fontText.expectedFamilies.length > 0, "A default must retain an explicit nonempty font restriction");
        assert.deepEqual(fonts.expected, schema.fontText.expectedFamilies);
        assert.deepEqual(fonts.actual, schema.fontText.expectedFamilies);
        const retained = await page.evaluate("({cookie:document.cookie,storage:localStorage.getItem('catalog-owner')})");
        assert.equal(retained.storage, phase === 0 ? null : id);
        if (phase === 0) await page.evaluate(`(()=>{localStorage.setItem('catalog-owner',${JSON.stringify(id)});document.cookie='catalog-owner=${id}; Path=/; Max-Age=3600';return true})()`);
        else { assert.match(retained.cookie, new RegExp(`(?:^|; )catalog-owner=${id}(?:;|$)`)); assert.ok(first.headers.cookie?.includes(`catalog-owner=${id}`)); }
        const saved = (await call("/v1/fingerprints")).fingerprints.find(row => row.id === fp);
        assert.deepEqual(saved.schema, schema);
        await stop(id);
      }
      if (phase === 0) { await api.shutdown(); api = await startLocalApi(root, { ipc: true }); }
    }
    console.log(JSON.stringify({ validationType: "real product-path", entry: "public Core catalog -> Local API -> Profile/Bridge/owned native",
      catalogs: profiles.map(row => row.catalog), phases: 2, pageAndWorker: true, independentRequestHeaders: true,
      sameOriginStateIsolationAndRestart: true, defaultDiagnosticFailures: 0, configuredNativeFontsObserved: true,
      formalDesktopCatalogGenerationProven: false, physicalOperatingSystemsProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeApiFixture({ root, prefix: "maskpilot-catalog-product-", api, failure, before: [
      () => page?.close(),
      ...[...running].map(id => () => stop(id)),
      () => writeFile(artifactPath("tests", `catalog-native-${process.pid}.json`), JSON.stringify(evidence, null, 2))
    ], after: [async () => { server.closeAllConnections(); await new Promise((done, reject) => server.close(error => error && error.code !== "ERR_SERVER_NOT_RUNNING" ? reject(error) : done())); }] });
  }
});
