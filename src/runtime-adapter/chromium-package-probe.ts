import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { connectChromiumEndpoint, readChromiumInventory, createChromiumReaderContext, type ChromiumConnection } from "./chromium-connection.js";
import { assertChromiumCookieStoreReady } from "./chromium-cookie-store.js";
import { getAvailablePort, waitForChromiumReady, waitForChromiumExit, terminateChromiumProcess } from "./chromium-process.js";
import { buildChromiumLaunchArgs } from "./launch-arguments.js";
import { COOKIE_STORE_RUNTIME_CONTRACT, MEDIA_METADATA_RUNTIME_CONTRACT, WINDOWS_STORAGE_RUNTIME_CONTRACT, WINDOWS_PROFILE_DIRECTORY_RUNTIME_CONTRACT, WINDOWS_NETWORK_SANDBOX_RUNTIME_CONTRACT, PRIVATE_DEBUGGER_RUNTIME_CONTRACT, NATIVE_SHUTDOWN_RUNTIME_CONTRACT } from "../browser-carriers/index.js";
import { readChromiumMediaMetadataState } from "./chromium-media-metadata.js";
import { readChromiumGraphicsConstraintsState } from "./chromium-graphics-constraints.js";
import { GPU_CONSTRAINTS_RUNTIME_CONTRACT } from "../browser-carriers/index.js";
import { ANDROID_MOBILE_RUNTIME_CONTRACT } from "../browser-carriers/index.js";
import { readChromiumMobileState, readChromiumNativeMobileModel } from "./chromium-mobile.js";
import { PROXY_AUTHENTICATION_RUNTIME_CONTRACT } from "../browser-carriers/chromium-proxy-auth.js";
import { CHROMIUM_CAPABILITIES_METHOD } from "../browser-carriers/index.js";
import { MANAGED_SESSION_COOKIES_RUNTIME_CONTRACT } from "../browser-carriers/index.js";
import { PORTABLE_LOCAL_STORAGE_RUNTIME_CONTRACT } from "../browser-carriers/index.js";
import { COOKIE_ENCODING_RUNTIME_CONTRACT } from "../browser-carriers/index.js";
import { assertChromiumRuntimeConfigurationReady } from "./chromium-runtime-config.js";
import { chromiumProcessEnvironment } from "./chromium-environment.js";
import { waitForChromiumNativeShutdownResult } from "./chromium-native-lifecycle.js";

/** Build-time native capability probe. It never opens an existing Profile directory. */
export async function probeChromiumPackage(executablePath: string): Promise<{ readonly engineProduct: string; readonly contracts: readonly string[] }> {
  const directory = await mkdtemp(join(tmpdir(), "maskpilot-package-probe-"));
  const profileId = randomUUID();
  const configPath = join(directory, "runtime.json");
  let child: ReturnType<typeof spawn> | undefined;
  let connection: ChromiumConnection | undefined;
  let pageConnection: ChromiumConnection | undefined;
  let completed = false;
  try {
    await writeFile(configPath, JSON.stringify({ schemaVersion: 1, profileId, fingerprint: {} }), { flag: "wx", mode: 0o600 });
    const port = await getAvailablePort();
    child = spawn(resolve(executablePath), [...buildChromiumLaunchArgs({ profileId, userDataDir: join(directory, "profile"),
      cdpPort: port, runtimeConfigPath: configPath, startupUrl: "about:blank" }), "--headless=new"],
      { cwd: directory, windowsHide: true, stdio: ["ignore", "ignore", "pipe"], env: chromiumProcessEnvironment() });
    const spawnFailure = new Promise<never>((_, reject) => child!.once("error", reject));
    await Promise.race([waitForChromiumReady(child, port, { requireNativeShutdownResult: process.platform === "win32" }), spawnFailure]);
    const origin = new URL(`http://127.0.0.1:${port}`);
    const version = await readChromiumInventory(origin, "/json/version") as { webSocketDebuggerUrl?: unknown };
    connection = await connectChromiumEndpoint(origin, version.webSocketDebuggerUrl, "browser");
    await assertChromiumRuntimeConfigurationReady(connection, false);
    if (await assertChromiumCookieStoreReady(connection) !== "ready") throw new Error("Package probe requires a ready persistent Cookie store.");
    const capabilities = await readChromiumMediaMetadataState(connection);
    if (capabilities.contracts.includes(COOKIE_ENCODING_RUNTIME_CONTRACT)) {
      const state = await connection.send<{ cookies?: unknown }>("Storage.getCookies");
      if (!Array.isArray(state.cookies) || state.cookies.length !== 0) throw new Error("Package probe requires its fresh empty checked Cookie store.");
    }
    if (capabilities.contracts.includes(PORTABLE_LOCAL_STORAGE_RUNTIME_CONTRACT)) {
      const state = await connection.send<{ keys?: unknown }>("Storage.getMaskPilotLocalStorageKeys");
      if (!Array.isArray(state.keys) || state.keys.length !== 0) throw new Error("Package probe requires its fresh empty portable store.");
    }
    if (!capabilities.contracts.includes(MANAGED_SESSION_COOKIES_RUNTIME_CONTRACT)) {
      throw new Error("Package probe requires managed session Cookie restoration support.");
    }
    if (process.platform === "win32" && ![WINDOWS_STORAGE_RUNTIME_CONTRACT, WINDOWS_PROFILE_DIRECTORY_RUNTIME_CONTRACT, WINDOWS_NETWORK_SANDBOX_RUNTIME_CONTRACT, PRIVATE_DEBUGGER_RUNTIME_CONTRACT, NATIVE_SHUTDOWN_RUNTIME_CONTRACT].every(contract => capabilities.contracts.includes(contract))) {
      throw new Error("Package probe requires native Windows storage path support.");
    }
    if (process.platform === "win32") {
      const proxy = await connection.send<{ proxyAuthenticationState?: unknown }>(CHROMIUM_CAPABILITIES_METHOD);
      if (!capabilities.contracts.includes(PROXY_AUTHENTICATION_RUNTIME_CONTRACT) || proxy.proxyAuthenticationState !== "not-requested") {
        throw new Error("Package probe requires protected native proxy input support and a valid unconfigured state.");
      }
    }
    if (!capabilities.contracts.includes(MEDIA_METADATA_RUNTIME_CONTRACT) || !capabilities.mediaMetadataValid ||
        capabilities.deviceLabelKinds !== 0 || capabilities.voiceNameAliases !== 0) throw new Error("Package probe requires native media metadata support and a valid empty configuration.");
    const gpu = await readChromiumGraphicsConstraintsState(connection);
    if (!gpu.contracts.includes(GPU_CONSTRAINTS_RUNTIME_CONTRACT) || !gpu.gpuConstraintsValid || gpu.gpuConstraintRules !== 0) {
      throw new Error("Package probe requires native GPU constraint support and a valid empty configuration.");
    }
    const mobile = await readChromiumMobileState(connection);
    if (!capabilities.contracts.includes(ANDROID_MOBILE_RUNTIME_CONTRACT) || !mobile.valid || mobile.configured) {
      throw new Error("Package probe requires native mobile support and a valid empty configuration.");
    }
    const pages = await readChromiumInventory(origin, "/json/list");
    const blank = Array.isArray(pages) ? pages.find(page => page?.type === "page" && page.url === "about:blank") : undefined;
    if (!blank) throw new Error("Package probe requires its own native blank page.");
    pageConnection = await connectChromiumEndpoint(origin, blank.webSocketDebuggerUrl, "page");
    await createChromiumReaderContext(pageConnection);
    await readChromiumNativeMobileModel(pageConnection);
    pageConnection.close();
    const actual = await connection.send<{ product?: unknown }>("Browser.getVersion");
    if (typeof actual.product !== "string" || !/^(?:Chrome|Chromium)\/[1-9][0-9]*(?:\.[0-9]+){3}$/u.test(actual.product)) {
      throw new Error("Package probe returned an invalid native engine version.");
    }
    try { await connection.send("Browser.close"); }
    catch { /* The browser can close the connection before acknowledging Browser.close. */ }
    if (!await waitForChromiumExit(child) || child.exitCode !== 0) throw new Error("Package probe did not exit normally.");
    if (process.platform === "win32" && await waitForChromiumNativeShutdownResult(child) !== "complete") {
      throw new Error("Package probe did not confirm native persistent-storage shutdown.");
    }
    completed = true;
    return { engineProduct: actual.product, contracts: [COOKIE_STORE_RUNTIME_CONTRACT, ...capabilities.contracts] };
  } finally {
    pageConnection?.close();
    connection?.close();
    // A failed probe cannot publish a manifest. Retain its directory for diagnosis.
    if (child && child.exitCode === null && child.signalCode === null && child.pid) await terminateChromiumProcess(child);
    if (completed) await rm(directory, { recursive: true, maxRetries: 10, retryDelay: 300 });
    else console.error(`Native package probe failed; temporary evidence retained at ${directory}`);
  }
}
