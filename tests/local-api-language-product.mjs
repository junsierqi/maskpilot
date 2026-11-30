import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createServer as createNetServer } from "node:net";
import { mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { startLocalApi } from "./helpers/local-api-process.mjs";
import { connectChromiumPage } from "./helpers/chromium-cdp.mjs";
import { cleanupNativeFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";

for (const mode of ["default", "enabled", "disabled"]) {
  test(`Profile first-request language follows configured intent with native reduction ${mode}`, { timeout: 180000 }, async () => {
    const root = await mkdtemp(join(tmpdir(), "maskpilot-language-product-"));
    const visits = [], observations = [];
    const server = createServer((request, response) => {
      visits.push({ url: request.url, language: request.headers["accept-language"] });
      response.setHeader("cache-control", "no-store");
      if (request.url.endsWith("/worker.js")) {
        response.setHeader("content-type", "text/javascript");
        response.end("fetch('./worker-fetch').then(()=>postMessage({language:navigator.language,languages:navigator.languages}));");
      } else if (request.url.endsWith("/start")) {
        response.writeHead(302, { location: "./page" }); response.end();
      } else if (request.url.endsWith("/page")) {
        response.setHeader("content-type", "text/html");
        response.end(`<!doctype html><script>
          window.early={language:navigator.language,languages:navigator.languages};
          window.done=Promise.all([fetch('./fetch'),new Promise((resolve,reject)=>{
            const worker=new Worker('./worker.js');worker.onmessage=e=>{worker.terminate();resolve(e.data)};worker.onerror=reject;
          })]).then(values=>window.worker=values[1]);
        </script>`);
      } else { response.end("ok"); }
    });
    let api, page, baseline, running = false, baselineRunning = false, failure, previousPersistence;
    try {
      await new Promise(done => server.listen(0, "127.0.0.1", done));
      const probe = createNetServer(); await new Promise(done => probe.listen(0, "127.0.0.1", done));
      const port = probe.address().port; await new Promise(done => probe.close(done));
      const origin = `http://127.0.0.1:${server.address().port}`;
      api = await startLocalApi(root, { ipc: true });
      const request = async (path, method, body, expected = 200) => {
        const reply = await api.request(path, { method, body });
        assert.equal(reply.status, expected, JSON.stringify(reply.body)); return reply.body;
      };
      const feature = "ReduceAcceptLanguage,ReduceAcceptLanguageHTTP";
      const extraArgs = [`--remote-debugging-port=${port}`,
        ...(mode === "default" ? [] : [`--${mode === "enabled" ? "enable" : "disable"}-features=${feature}`])];
      await request("/v1/runtime-settings/runtime-settings-1", "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { extraArgs } } });
      await request("/v1/proxies/proxy-1", "PATCH", { proxy: { type: "direct" } });
      if (mode === "default") {
        await request("/v1/profiles", "POST", { profile: { id: "language-baseline", name: "Independent language",
          fingerprintId: "language-baseline-fp", browserStorageId: "language-baseline-storage",
          proxyId: "language-baseline-proxy", runtimeSettingsId: "language-baseline-settings" } }, 201);
        await request("/v1/fingerprints/language-baseline-fp", "PATCH", { fingerprint: { schema: { locale: { locale: "es-ES", languages: ["es-ES", "es"] } } } });
        await request("/v1/proxies/language-baseline-proxy", "PATCH", { proxy: { type: "direct" } });
        const listener = createNetServer(); await new Promise(done => listener.listen(0, "127.0.0.1", done));
        const baselinePort = listener.address().port; await new Promise(done => listener.close(done));
        await request("/v1/runtime-settings/language-baseline-settings", "PATCH", { runtimeSettings: { mode: "headless", launchArgs: { extraArgs: [`--remote-debugging-port=${baselinePort}`] } } });
        await request("/v1/profiles/language-baseline", "PATCH", { profile: { startupUrl: `${origin}/baseline/start` } });
        await request("/v1/profiles/language-baseline/launch", "POST", {}, 202); baselineRunning = true;
        baseline = await connectChromiumPage(baselinePort);
        const deadline = Date.now() + 15000;
        while (Date.now() < deadline && !await baseline.evaluate("Boolean(window.worker)")) await new Promise(done => setTimeout(done, 50));
        const actual = await baseline.evaluate("({early:window.early,worker:window.worker})");
        const requests = visits.filter(row => row.url.startsWith("/baseline/"));
        observations.push({ mode, index: "baseline", actual, requests });
        await writeFile(join(root, "language-observations.json"), JSON.stringify(observations, null, 2));
        assert.deepEqual(actual, { early: { language: "es-ES", languages: ["es-ES", "es"] }, worker: { language: "es-ES", languages: ["es-ES", "es"] } });
        for (const suffix of ["start", "page", "fetch", "worker.js", "worker-fetch"]) {
          assert.equal(requests.find(row => row.url === `/baseline/${suffix}`)?.language, "es-ES,es;q=0.9");
        }
      }
      for (const [index, languages] of [["fr-FR", "fr"], ["de-DE", "de"], ["de-DE", "de"]].entries()) {
        if (index === 2) {
          await api.stop(); api = await startLocalApi(root, { ipc: true });
          assert.deepEqual(await readFile(join(root, "persistence", "fingerprints.json")), previousPersistence,
            "Reopen must retain the exact saved language record before any new write");
        } else {
          await request("/v1/fingerprints/fingerprint-1", "PATCH", { fingerprint: { schema: { locale: { locale: languages[0], languages } } } });
        }
        const persisted = await readFile(join(root, "persistence", "fingerprints.json"));
        await request("/v1/profiles/profile-1", "PATCH", { profile: { startupUrl: `${origin}/${index}/start` } });
        await request("/v1/profiles/profile-1/launch", "POST", {}, 202); running = true;
        page = await connectChromiumPage(port);
        const deadline = Date.now() + 15000;
        while (Date.now() < deadline && !await page.evaluate("Boolean(window.worker)")) await new Promise(done => setTimeout(done, 50));
        const actual = await page.evaluate("({early:window.early,worker:window.worker})");
        const engine = (await page.send("Browser.getVersion")).product;
        const requests = visits.filter(row => row.url.startsWith(`/${index}/`));
        observations.push({ mode, index, engine, configured: languages, actual, requests });
        // Preserve independent raw observations before any expectation can fail.
        await writeFile(join(root, "language-observations.json"), JSON.stringify(observations, null, 2));
        assert.deepEqual(actual, { early: { language: languages[0], languages }, worker: { language: languages[0], languages } });
        if (baseline) assert.equal(await baseline.evaluate("navigator.language"), "es-ES", "Another running Profile must retain its own language");
        for (const suffix of ["start", "page", "fetch", "worker.js", "worker-fetch"]) {
          const row = requests.find(item => item.url === `/${index}/${suffix}`);
          assert.ok(row, `Missing independently observed ${suffix} request`);
          assert.ok(row.language === languages[0] || row.language.startsWith(`${languages[0]},${languages[1]};q=`), JSON.stringify(row));
          assert.ok(!row.language.includes("en-US"), JSON.stringify(row));
        }
        const stopped = await request("/v1/profiles/profile-1/stop", "POST", {}, 202);
        assert.equal(stopped.profile.status, "stopped"); running = false;
        page.close(); page = undefined;
        assert.deepEqual(await readFile(join(root, "persistence", "fingerprints.json")), persisted);
        previousPersistence = persisted;
        assert.equal((await request("/v1/profiles/profile-1/runtime-status", "GET")).status, "stopped");
        if (index === 1 && baselineRunning) {
          const stopped = await request("/v1/profiles/language-baseline/stop", "POST", {}, 202);
          assert.equal(stopped.profile.status, "stopped"); baselineRunning = false;
          baseline.close(); baseline = undefined;
        }
      }
      console.log(JSON.stringify({ validationType: "real product-path", formalDesktop: false, observations }));
    } catch (error) { failure = error; throw error; }
    finally {
      await cleanupNativeFixture({ root, prefix: "maskpilot-language-product-", failure, operations: [
        async () => { if (running) assertProfileStopAcknowledged(await api.request("/v1/profiles/profile-1/stop", { method: "POST", body: {} }), "profile-1"); },
        async () => { if (baselineRunning) assertProfileStopAcknowledged(await api.request("/v1/profiles/language-baseline/stop", { method: "POST", body: {} }), "language-baseline"); },
        () => page?.close(), () => baseline?.close(), () => api?.stop(),
        () => { server.closeAllConnections(); return new Promise(done => server.close(done)); }
      ] });
    }
  });
}
