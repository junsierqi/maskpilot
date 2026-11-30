import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readFile, symlink, unlink, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { tmpdir } from "node:os";
import { register } from "tsx/esm/api";
import { readRuntimeSettings, startLocalApi } from "./helpers/local-api-process.mjs";
import { cleanupNativeFixture, assertProfileStopAcknowledged } from "./helpers/native-fixture-cleanup.mjs";
import { bindPrivateDebuggerFixture } from "./helpers/private-debugger-client.mjs";
register();
const { getAvailablePort, waitForChromiumReady, waitForChromiumExit, terminateChromiumProcess } = await import("../src/runtime-adapter/chromium-process.ts");
const { connectChromiumEndpoint, readChromiumInventory } = await import("../src/runtime-adapter/chromium-connection.ts");

async function browserConnection(port, options = {}) {
  const origin = new URL(`http://127.0.0.1:${port}`);
  const release = await bindPrivateDebuggerFixture(origin, options);
  try {
    const version = await readChromiumInventory(origin, "/json/version");
    const connection = await connectChromiumEndpoint(origin, version.webSocketDebuggerUrl, "browser");
    return { ...connection, close() { connection.close(); release(); } };
  } catch (error) { release(); throw error; }
}

test("Profile-owned native Cookie readiness distinguishes persistent and memory contexts without sharing Cookies", { timeout: 120000 }, async () => {
  const prefix = "maskpilot-cookie-context-", root = await mkdtemp(join(tmpdir(), prefix));
  const id = `cookie-context-${process.pid}`;
  let api, browser, failure, alias, uncertain = false;
  try {
    api = await startLocalApi(root);
    const created = await api.request("/v1/profiles", { method: "POST", body: { profile: { id, name: id, fingerprintId: `${id}-fp`, browserStorageId: `${id}-bs`, proxyId: `${id}-proxy`, runtimeSettingsId: `${id}-rs` } } });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const port = await getAvailablePort();
    const executable = (await readRuntimeSettings(api.request, `${id}-rs`)).paths.productExecutablePath;
    assert.ok(executable); alias = join(root, "package-alias");
    await symlink(dirname(executable), alias, process.platform === "win32" ? "junction" : "dir");
    const configured = await api.request(`/v1/runtime-settings/${id}-rs`, { method: "PATCH", body: { runtimeSettings: { mode: "headless", paths: { productExecutablePath: join(alias, basename(executable)) }, launchArgs: { extraArgs: [`--remote-debugging-port=${port}`] } } } });
    assert.equal(configured.status, 200);
    uncertain = true;
    const launch = await api.request(`/v1/profiles/${id}/launch`, { method: "POST", body: {} });
    assert.equal(launch.status, 202, JSON.stringify(launch.body)); assert.equal(launch.body.profile.status, "running");
    browser = await browserConnection(port);
    const product = (await browser.send("Browser.getVersion")).product;
    if (process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR) assert.equal(/(?:Chrome|Chromium)\/(\d+)\./u.exec(product)?.[1], process.env.MASKPILOT_EXPECT_CHROMIUM_MAJOR);
    assert.deepEqual(await browser.send("Storage.getCookieStoreState"), { state: "ready" });
    const { browserContextId } = await browser.send("Target.createBrowserContext");
    assert.equal(typeof browserContextId, "string");
    await browser.send("Target.createTarget", { url: "about:blank", browserContextId });
    assert.deepEqual(await browser.send("Storage.getCookieStoreState", { browserContextId }), { state: "memory-only" });
    await browser.send("Storage.setCookies", { browserContextId, cookies: [{ name: "isolated", value: "context-only", url: "https://cookie-context.example.test/" }] });
    assert.equal((await browser.send("Storage.getCookies", { browserContextId })).cookies.length, 1);
    assert.deepEqual((await browser.send("Storage.getCookies")).cookies, []);
    await browser.send("Target.disposeBrowserContext", { browserContextId });
    await assert.rejects(browser.send("Storage.getCookieStoreState", { browserContextId }));
    assert.deepEqual(await browser.send("Storage.getCookieStoreState"), { state: "ready" });
    assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id); uncertain = false;
    console.log(JSON.stringify({ validationType: "real product-path plus actual lower native carrier context checks", entry: "Profile launch -> owned native typed Cookie state -> independent native memory context -> normal Profile Stop", nativeProduct: product, persistentReady: true, knownMemoryOnly: true, isolatedCookies: true, disposedContextRejected: true, aliasedPackageLaunch: true, formalDesktopProven: false }));
  } catch (error) { failure = error; throw error; }
  finally {
    await cleanupNativeFixture({ root, prefix, failure, operations: [async () => { if (uncertain) assertProfileStopAcknowledged(await api.request(`/v1/profiles/${id}/stop`, { method: "POST", body: {} }), id); }, () => browser?.close(), () => api?.stop(), async () => { if (alias) await unlink(alias); }] });
  }
});

for (const mode of ["malformed-owned", "unreadable-owned", "unconfigured-native"]) {
  test(`owned native carrier Cookie status handles ${mode} without inventing readiness`, { timeout: 120000 }, async () => {
    const prefix = "maskpilot-cookie-native-config-", root = await mkdtemp(join(tmpdir(), prefix));
    let api, child, browser, failure;
    try {
      api = await startLocalApi(root);
      const settings = await readRuntimeSettings(api.request, "runtime-settings-1");
      const executable = settings.paths.productExecutablePath; assert.ok(executable);
      await api.stop(); api = undefined;
      const port = await getAvailablePort(), config = join(root, "native-config.json");
      const cookiePath = join(root, "native-profile", "Default", "Network", "Cookies"), damaged = Buffer.from("controlled-native-cookie-header-fault");
      if (mode !== "unconfigured-native") { await mkdir(join(root, "native-profile", "Default", "Network"), { recursive: true }); await writeFile(cookiePath, damaged); }
      if (mode === "malformed-owned") await writeFile(config, "{controlled-invalid");
      const args = [`--user-data-dir=${join(root, "native-profile")}`, `--remote-debugging-port=${port}`, "--headless=new", "--no-first-run", "--no-default-browser-check", "--disable-background-networking"];
      if (mode !== "unconfigured-native") args.push(`--maskpilot-profile-id=controlled-config-${process.pid}-${mode}`, `--maskpilot-runtime-config=${config}`);
      args.push("about:blank");
      child = spawn(executable, args, { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
      const failed = new Promise((_, reject) => child.once("error", reject));
      await Promise.race([waitForChromiumReady(child, port), failed]);
      browser = await browserConnection(port, { allowUnowned: mode === "unconfigured-native" });
      if (mode === "unconfigured-native") {
        await assert.rejects(browser.send("Storage.getCookieStoreState"));
        assert.deepEqual((await browser.send("Storage.getCookies")).cookies, []);
      } else {
        assert.deepEqual(await browser.send("Storage.getCookieStoreState"), { state: "unavailable" });
        // Ordinary native command shape stays unchanged; the product gates this call on health.
        assert.deepEqual((await browser.send("Storage.getCookies")).cookies, []);
      }
      try { await browser.send("Browser.close"); } catch { /* Native close may release its own connection before acknowledgement. */ }
      assert.equal(await waitForChromiumExit(child), true); assert.equal(child.exitCode, 0);
      if (mode !== "unconfigured-native") assert.deepEqual(await readFile(cookiePath), damaged, "owned invalid config must preserve native Cookie data");
      console.log(JSON.stringify({ validationType: "actual owned-native lower carrier entry; not Profile or Desktop workflow proof", entry: "isolated native launch -> scoped storage command -> normal browser close", mode, explicitStateOrNativeRejection: true, normalExit: true }));
    } catch (error) { failure = error; throw error; }
    finally {
      await cleanupNativeFixture({ root, prefix, failure, operations: [() => browser?.close(), async () => {
        if (child && child.exitCode === null && child.signalCode === null && child.pid) {
          await terminateChromiumProcess(child);
          throw new Error("Lower native carrier fixture required forced cleanup; normal release was not validated.");
        }
      }, () => api?.stop()] });
    }
  });
}
