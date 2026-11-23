import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { lstat, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:net";
import { COOKIE_ENCODING_RUNTIME_CONTRACT, MANAGED_SESSION_COOKIES_RUNTIME_CONTRACT, PORTABLE_LOCAL_STORAGE_RUNTIME_CONTRACT, RUNTIME_ARTIFACT_MANIFEST, parseRuntimeArtifactManifest } from "../browser-carriers/index.js";
import { parseNativeProfileSnapshot, restoreNativeProfile, NativeProfileTransferError, type NativeProfileTransferRequest, type NativeProfileSnapshot } from "./profile-transfer.js";
import { publishRuntimeProfileDirectory, RuntimeProfileStorageReleaseUnconfirmedError } from "./profile-directory.js";
import { verifyChromiumRuntimeArtifact } from "./chromium-runtime-artifact.js";
import { chromiumProcessEnvironment } from "./chromium-environment.js";
import { buildChromiumLaunchArgs } from "./launch-arguments.js";
import { getAvailablePort, waitForChromiumReady, waitForChromiumExit, terminateChromiumProcess } from "./chromium-process.js";
import { waitForChromiumNativeShutdownResult, CHROMIUM_NORMAL_SHUTDOWN_GRACE_MS } from "./chromium-native-lifecycle.js";
import { connectChromiumEndpoint, readChromiumInventory, type ChromiumConnection } from "./chromium-connection.js";
import { assertChromiumCookieStoreReady } from "./chromium-cookie-store.js";
import { assertChromiumRuntimeConfigurationReady } from "./chromium-runtime-config.js";
import { portableCookieForNative, portableCookieFromNative, PortableCookieCompatibilityError, type NativeWireCookie } from "./portable-cookies.js";
import type { RuntimeCookie } from "./browser-cookies.js";

export interface RuntimePortableStorage {
  readonly format: "maskpilot.browser-storage/v1";
  readonly cookies: readonly RuntimeCookie[];
  readonly localStorage: readonly { readonly storageKey: string; readonly entries: readonly (readonly [string, string])[] }[];
}
function unavailable(): never { throw new NativeProfileTransferError("unavailable"); }
function invalid(): never { throw new NativeProfileTransferError("invalid"); }

/** Native tagged LocalStorage bytes are converted to logical UTF16 code units. */
export function decodeNativeStorageString(encoded: unknown): string {
  if (typeof encoded !== "string" || encoded.length > 16 * 1024 * 1024) invalid();
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.toString("base64") !== encoded || !bytes.length || (bytes[0] !== 0 && bytes[0] !== 1) || (bytes[0] === 0 && (bytes.length - 1) % 2)) invalid();
  return bytes.subarray(1).toString(bytes[0] === 0 ? "utf16le" : "latin1");
}
export function encodeNativeStorageString(value: string): string {
  const latin1 = /^[\u0000-\u00ff]*$/u.test(value);
  return Buffer.concat([Buffer.from([latin1 ? 1 : 0]), Buffer.from(value, latin1 ? "latin1" : "utf16le")]).toString("base64");
}
function transport(input: unknown): RuntimePortableStorage {
  if (!input || typeof input !== "object" || Array.isArray(input)) invalid();
  const data = input as RuntimePortableStorage;
  if (data.format !== "maskpilot.browser-storage/v1" || !Array.isArray(data.cookies) || data.cookies.length > 100000 || !Array.isArray(data.localStorage) || data.localStorage.length > 16384
      || Buffer.byteLength(JSON.stringify(data)) > 32 * 1024 * 1024) invalid();
  let count = data.cookies.length;
  for (const cookie of data.cookies) if (!cookie || typeof cookie.name !== "string" || typeof cookie.value !== "string") invalid();
  for (const area of data.localStorage) {
    if (!area || typeof area.storageKey !== "string" || !area.storageKey || area.storageKey.length > 8192 || !Array.isArray(area.entries)) invalid();
    for (const entry of area.entries) if (++count > 200000 || !Array.isArray(entry) || entry.length !== 2 || entry.some(value => typeof value !== "string")) invalid();
  }
  return data;
}
function cookieKey(cookie: RuntimeCookie): string {
  return JSON.stringify([cookie.name, cookie.domain ?? new URL(cookie.url!).hostname, cookie.path ?? "/", cookie.partitionKey?.topLevelSite, cookie.partitionKey?.hasCrossSiteAncestor]);
}
function verifyCookies(expected: readonly RuntimeCookie[], native: readonly NativeWireCookie[]): void {
  const actual = new Map(native.map(raw => { const cookie = portableCookieFromNative(raw); return [cookieKey(cookie), cookie] as const; }));
  if (actual.size !== expected.length || native.length !== expected.length) unavailable();
  for (const cookie of expected) {
    const observed = actual.get(cookieKey(cookie)); if (!observed) unavailable();
    if (observed.expires !== cookie.expires) unavailable();
    for (const key of Object.keys(cookie) as (keyof RuntimeCookie)[]) {
      if (cookie[key] === undefined || key === "partitionKey") continue;
      const value = key === "sameParty" && observed[key] === undefined ? false : observed[key];
      if (JSON.stringify(value) !== JSON.stringify(cookie[key])) unavailable();
    }
  }
}
export async function inspectPortableStorageCompatibility(input: unknown, executablePath: string): Promise<{ readonly engineProduct: string; readonly unsupportedCookies: readonly { readonly index: number; readonly reason: "partition-dimension" | "same-party" }[] }> {
  const data = transport(input);
  const executable = await verifyChromiumRuntimeArtifact(executablePath, [MANAGED_SESSION_COOKIES_RUNTIME_CONTRACT, ...(data.localStorage.length ? [PORTABLE_LOCAL_STORAGE_RUNTIME_CONTRACT] : [])]);
  const manifest = parseRuntimeArtifactManifest(JSON.parse(await readFile(join(dirname(executable), RUNTIME_ARTIFACT_MANIFEST), "utf8")));
  const major = Number(manifest.engineProduct.split("/")[1]?.split(".")[0]);
  if (major !== 122 && major !== 149) throw new NativeProfileTransferError("incompatible");
  const unsupportedCookies: { index: number; reason: "partition-dimension" | "same-party" }[] = [];
  for (const [index, cookie] of data.cookies.entries()) {
    try { portableCookieForNative(cookie, major); }
    catch (error) { if (error instanceof PortableCookieCompatibilityError) unsupportedCookies.push({ index, reason: error.reason }); else invalid(); }
  }
  return { engineProduct: manifest.engineProduct, unsupportedCookies };
}
export async function validatePortableStorageCompatibility(input: unknown, executablePath: string): Promise<{ readonly engineProduct: string }> {
  const result = await inspectPortableStorageCompatibility(input, executablePath);
  if (result.unsupportedCookies.length) throw new NativeProfileTransferError("incompatible");
  return { engineProduct: result.engineProduct };
}

export async function describeProfileStorageRuntime(executablePath: string): Promise<{ readonly engineProduct: string; readonly portableStorage: boolean }> {
  const executable = await verifyChromiumRuntimeArtifact(executablePath, []);
  const manifest = parseRuntimeArtifactManifest(JSON.parse(await readFile(join(dirname(executable), RUNTIME_ARTIFACT_MANIFEST), "utf8")));
  return { engineProduct: manifest.engineProduct, portableStorage: manifest.contracts.includes(PORTABLE_LOCAL_STORAGE_RUNTIME_CONTRACT) && manifest.contracts.includes(MANAGED_SESSION_COOKIES_RUNTIME_CONTRACT) && manifest.contracts.includes(COOKIE_ENCODING_RUNTIME_CONTRACT) };
}

async function privateRoot<T>(request: NativeProfileTransferRequest, operation: (root: string) => Promise<T>): Promise<T> {
  const root = await realpath(await mkdtemp(join(tmpdir(), "maskpilot-storage-transfer-")));
  const identity = await lstat(root);
  let retainRoot = false;
  try { await request.protection.secureDirectory(root); return await operation(root); }
  catch (error) { retainRoot = error instanceof RuntimeProfileStorageReleaseUnconfirmedError; throw error; }
  finally {
    if (!retainRoot) {
      const current = await lstat(root);
      if (!current.isDirectory() || current.isSymbolicLink() || current.dev !== identity.dev || current.ino !== identity.ino || await realpath(root) !== resolve(root)) unavailable();
      await rm(root, { recursive: true, maxRetries: 10, retryDelay: 100 });
    }
  }
}

async function storageBrowser<T>(request: NativeProfileTransferRequest, root: string, directory: string, operation: (connection: ChromiumConnection, major: number) => Promise<T>): Promise<T> {
  if (!request.plan.storageTransfer.offlineInspection || !request.plan.storageTransfer.parentProfileId || process.platform !== "win32") invalid();
  const path = join(root, `storage-${randomUUID()}.json`);
  await writeFile(path, JSON.stringify({ schemaVersion: 1, profileId: request.plan.profileId, fingerprint: {} }), { flag: "wx", mode: 0o600 });
  const deny = createServer(socket => socket.destroy());
  let child: ReturnType<typeof spawn> | undefined, connection: ChromiumConnection | undefined, timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise<void>((done, reject) => { deny.once("error", reject); deny.listen(0, "127.0.0.1", done); });
    const denyAddress = deny.address(); if (!denyAddress || typeof denyAddress === "string") unavailable();
    const port = await getAvailablePort();
    child = spawn(resolve(request.executablePath), [...buildChromiumLaunchArgs({ profileId: request.plan.profileId, userDataDir: directory, cdpPort: port, runtimeConfigPath: path, startupUrl: "about:blank" }),
      "--headless=new", "--disable-extensions", "--disable-quic", "--disable-sync", `--proxy-server=http://127.0.0.1:${denyAddress.port}`, "--proxy-bypass-list=<-loopback>",
      "--host-resolver-rules=MAP * ~NOTFOUND", "--force-webrtc-ip-handling-policy=disable_non_proxied_udp"], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"], env: chromiumProcessEnvironment() });
    const spawnFailure = new Promise<never>((_, reject) => child!.once("error", reject));
    const deadline = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new NativeProfileTransferError("unavailable")), 120000); });
    const work = async () => {
      await waitForChromiumReady(child!, port, { requireNativeShutdownResult: true });
      const origin = new URL(`http://127.0.0.1:${port}`);
      const inventory = await readChromiumInventory(origin, "/json/version") as { webSocketDebuggerUrl?: unknown };
      connection = await connectChromiumEndpoint(origin, inventory.webSocketDebuggerUrl, "browser", 48 * 1024 * 1024);
      await assertChromiumRuntimeConfigurationReady(connection, false);
      if (await assertChromiumCookieStoreReady(connection) !== "ready") unavailable();
      const version = await connection.send<{ product: string }>("Browser.getVersion");
      const result = await operation(connection, Number(version.product.split("/")[1]?.split(".")[0]));
      try { await connection.send("Browser.close"); } catch { /* Acknowledged native exit is checked below. */ }
      if (!await waitForChromiumExit(child!, CHROMIUM_NORMAL_SHUTDOWN_GRACE_MS) || child!.exitCode !== 0 || await waitForChromiumNativeShutdownResult(child!) !== "complete") unavailable();
      return result;
    };
    return await Promise.race([work(), spawnFailure, deadline]);
  } finally {
    if (timer) clearTimeout(timer);
    let cleanupFailed = false;
    try { connection?.close(); } catch { cleanupFailed = true; }
    try { if (child?.pid && child.exitCode === null && child.signalCode === null) await terminateChromiumProcess(child); } catch { cleanupFailed = true; }
    try { if (deny.listening) await new Promise<void>((done, reject) => deny.close(error => error ? reject(error) : done())); } catch { cleanupFailed = true; }
    try { await rm(path, { force: true }); } catch { cleanupFailed = true; }
    if (child?.pid && child.exitCode === null && child.signalCode === null) throw new RuntimeProfileStorageReleaseUnconfirmedError();
    if (cleanupFailed) unavailable();
  }
}

/** Only inert storage files enter the inspection copy; the full source backup remains intact. */
export function portableInspectionSnapshot(input: unknown): NativeProfileSnapshot {
  const snapshot = parseNativeProfileSnapshot(input);
  const files = snapshot.files.filter(file => /^(?:local state|last version)$/iu.test(file.path)
    || /^default\/(?:network\/)?cookies(?:-journal|-wal|-shm)?$/iu.test(file.path) || /^default\/local storage\//iu.test(file.path));
  const directories = snapshot.directories.filter(dir => files.some(file => file.path.toLowerCase().startsWith(dir.path.toLowerCase() + "/")));
  return parseNativeProfileSnapshot({ ...snapshot, files, directories, rawBytes: files.reduce((sum, file) => sum + file.bytes, 0) });
}

export async function capturePortableProfileStorage(request: NativeProfileTransferRequest, snapshot: unknown): Promise<RuntimePortableStorage> {
  const inspection = request.inspectionPlan;
  if (request.plan.storageTransfer.direction !== "export" || !inspection || inspection.storageTransfer.direction !== "import"
      || !inspection.storageTransfer.offlineInspection || inspection.storageTransfer.parentProfileId !== request.plan.profileId
      || inspection.profileId === request.plan.profileId || inspection.storageTransfer.browserStorageId !== request.plan.storageTransfer.browserStorageId
      || inspection.storageTransfer.fingerprintId !== request.plan.storageTransfer.fingerprintId || !inspection.storageTransfer.transactionId
      || inspection.profileId !== "transfer-" + inspection.storageTransfer.transactionId || inspection.requirements.length !== 0) invalid();
  await verifyChromiumRuntimeArtifact(request.executablePath, [PORTABLE_LOCAL_STORAGE_RUNTIME_CONTRACT, MANAGED_SESSION_COOKIES_RUNTIME_CONTRACT, COOKIE_ENCODING_RUNTIME_CONTRACT]);
  return privateRoot(request, async root => {
    const clone = { ...request, plan: inspection, userDataRoot: root };
    const directory = await restoreNativeProfile(clone, portableInspectionSnapshot(snapshot));
    return storageBrowser(clone, root, directory.directory, async connection => {
      const response = await connection.send<{ cookies: NativeWireCookie[] }>("Storage.getCookies");
      if (!Array.isArray(response.cookies) || response.cookies.length > 100000) invalid();
      const cookies = response.cookies.map(portableCookieFromNative);
      const { keys } = await connection.send<{ keys: string[] }>("Storage.getMaskPilotLocalStorageKeys");
      if (!Array.isArray(keys) || keys.length > 16384 || new Set(keys).size !== keys.length) invalid();
      const localStorage: RuntimePortableStorage["localStorage"][number][] = [];
      for (const storageKey of keys) {
        const { items } = await connection.send<{ items: { key: string; value: string }[] }>("Storage.getMaskPilotLocalStorage", { storageKey });
        if (!Array.isArray(items) || items.length > 200000) invalid();
        localStorage.push({ storageKey, entries: items.map(item => [decodeNativeStorageString(item.key), decodeNativeStorageString(item.value)] as const) });
        transport({ format: "maskpilot.browser-storage/v1", cookies, localStorage });
      }
      return transport({ format: "maskpilot.browser-storage/v1", cookies, localStorage });
    });
  });
}

export async function restorePortableProfileStorage(request: NativeProfileTransferRequest, input: unknown): Promise<{ readonly directory: string; readonly fileCount: number }> {
  if (request.plan.storageTransfer.direction !== "import" || !request.plan.storageTransfer.transactionId || !request.plan.storageTransfer.offlineInspection || request.plan.storageTransfer.parentProfileId !== request.plan.profileId) invalid();
  const data = transport(input);
  await validatePortableStorageCompatibility(data, request.executablePath);
  const result = await publishRuntimeProfileDirectory({ profileId: request.plan.profileId, userDataRoot: request.userDataRoot, transferToken: request.plan.storageTransfer.transactionId, async prepare(stage) {
    await request.protection.secureDirectory(stage);
    return privateRoot(request, async root => {
      return storageBrowser(request, root, stage, async (connection, major) => {
        for (let offset = 0; offset < data.cookies.length; offset += 500) await connection.send("Storage.setCookies", { cookies: data.cookies.slice(offset, offset + 500).map(cookie => portableCookieForNative(cookie, major)) });
        for (const area of data.localStorage) for (const [key, value] of area.entries) await connection.send("Storage.setMaskPilotLocalStorageItem", { storageKey: area.storageKey, key: encodeNativeStorageString(key), value: encodeNativeStorageString(value) });
        const actual = await connection.send<{ cookies: NativeWireCookie[] }>("Storage.getCookies");
        if (!Array.isArray(actual.cookies)) unavailable();
        verifyCookies(data.cookies, actual.cookies);
        for (const area of data.localStorage) {
          const { items } = await connection.send<{ items: { key: string; value: string }[] }>("Storage.getMaskPilotLocalStorage", { storageKey: area.storageKey });
          const observed = new Map(items.map(item => [decodeNativeStorageString(item.key), decodeNativeStorageString(item.value)]));
          if (observed.size !== area.entries.length || area.entries.some(([key, value]) => observed.get(key) !== value)) unavailable();
        }
        return data.cookies.length + data.localStorage.reduce((sum, area) => sum + area.entries.length, 0);
      });
    });
  } });
  return { directory: result.path, fileCount: result.result };
}
