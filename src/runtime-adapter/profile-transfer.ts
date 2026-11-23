import { createHash } from "node:crypto";
import type { Stats } from "node:fs";
import { lstat, mkdir, open, readFile, readdir, realpath, utimes } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { parseRuntimeArtifactManifest, RUNTIME_ARTIFACT_MANIFEST, MANAGED_SESSION_COOKIES_RUNTIME_CONTRACT } from "../browser-carriers/index.js";
import type { ProfileStorageTransferPlan } from "../browser-bridge/index.js";
import { inspectRuntimeProfileDirectory, publishRuntimeProfileDirectory, discardRuntimeProfileTransfer } from "./profile-directory.js";
import { inspectChromiumProfile, inspectChromiumProfileAtDirectory } from "./profile-inspection.js";
import { verifyChromiumRuntimeArtifact } from "./chromium-runtime-artifact.js";
import type { RuntimeProfileInspection } from "./model.js";

export const NATIVE_PROFILE_TRANSFER_MAX_BYTES = 128 * 1024 * 1024;
const maxEntries = 16384;
const operational = new Set([".maskpilot-owner.json", ".maskpilot-private-directory-v1", "DevToolsActivePort", "SingletonLock", "SingletonCookie", "SingletonSocket"]);

export class NativeProfileTransferError extends Error {
  readonly code = "MP_RUNTIME_PROFILE_TRANSFER";
  constructor(readonly reason: "invalid" | "size-limit" | "runtime-active" | "source-changed" | "unsupported-encryption" | "incompatible" | "unavailable") {
    super("Complete Profile storage transfer could not finish. Preserve the source and check runtime, package, encryption, ownership and size compatibility.");
    this.name = "NativeProfileTransferError";
  }
}
export interface NativeProfileFile {
  readonly path: string;
  readonly bytes: number;
  readonly sha256: string;
  readonly content: string;
  readonly modifiedAt: number;
}
export interface NativeProfileSnapshot {
  readonly format: "maskpilot.native-profile/v1";
  readonly platform: "win32";
  readonly engineProduct: string;
  readonly masterKey: string;
  readonly rawBytes: number;
  readonly directories: readonly { readonly path: string; readonly modifiedAt: number }[];
  readonly files: readonly NativeProfileFile[];
  readonly operationalExclusions: readonly string[];
}
export interface NativeProfileTransferRequest {
  readonly plan: ProfileStorageTransferPlan;
  readonly inspectionPlan?: ProfileStorageTransferPlan;
  readonly executablePath: string;
  readonly userDataRoot: string;
  readonly downloadDirectory?: string;
  readonly protection: {
    readonly protect: (value: Buffer) => Promise<Buffer>;
    readonly unprotect: (value: Buffer) => Promise<Buffer>;
    readonly secureDirectory: (path: string) => Promise<void>;
  };
}
interface Dependencies {
  readonly platform?: NodeJS.Platform;
  readonly inspect?: (input: { profileId: string; executablePath: string; userDataRoot: string }) => Promise<RuntimeProfileInspection>;
  readonly inspectDirectory?: (input: { profileId: string; executablePath: string; directory: string }) => Promise<RuntimeProfileInspection>;
  readonly engine?: (executablePath: string) => Promise<string>;
}

function invalid(): never { throw new NativeProfileTransferError("invalid"); }
function safePath(path: unknown): asserts path is string {
  if (typeof path !== "string" || !path || Buffer.byteLength(path) > 1024 || isAbsolute(path) || /[\x00-\x1f<>:"\\|?*]/u.test(path)) invalid();
  const parts = path.split("/");
  if (parts.some(x => !x || x === "." || x === ".." || /[. ]$/u.test(x) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(x))) invalid();
  if (operational.has(parts[0])) invalid();
}
function bytes(value: unknown, maximum: number): Buffer {
  if (typeof value !== "string" || value.length > Math.ceil(maximum / 3) * 4 || value.length % 4 !== 0 || /[^A-Za-z0-9+/=]/u.test(value)) invalid();
  const result = Buffer.from(value, "base64");
  if (result.length > maximum || result.toString("base64") !== value) invalid();
  return result;
}
function object(value: unknown): value is Record<string, unknown> { return !!value && typeof value === "object" && !Array.isArray(value); }
function modifiedAt(value: unknown): asserts value is number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0 || value > 8640000000000000) invalid();
}
function readState(data: Buffer): Record<string, unknown> {
  const text = data.toString("utf8");
  if (!Buffer.from(text, "utf8").equals(data)) invalid();
  const state: unknown = JSON.parse(text);
  if (!object(state) || !object(state.os_crypt)) throw new NativeProfileTransferError("unsupported-encryption");
  if (Object.keys(state.os_crypt).some(k => !["encrypted_key", "audit_enabled"].includes(k)) || typeof state.os_crypt.encrypted_key !== "string") {
    throw new NativeProfileTransferError("unsupported-encryption");
  }
  const wrapped = bytes(state.os_crypt.encrypted_key, 16384);
  if (wrapped.length < 6 || !wrapped.subarray(0, 5).equals(Buffer.from("DPAPI"))) throw new NativeProfileTransferError("unsupported-encryption");
  return state;
}

/** Validate the complete native payload before a caller may create destination state. */
export function parseNativeProfileSnapshot(input: unknown): NativeProfileSnapshot {
  try {
    if (!object(input) || Object.keys(input).some(k => !["format", "platform", "engineProduct", "masterKey", "rawBytes", "directories", "files", "operationalExclusions"].includes(k))
        || input.format !== "maskpilot.native-profile/v1" || input.platform !== "win32"
        || typeof input.engineProduct !== "string" || !/^Chrome\/(?:122|149)\.[0-9]+\.[0-9]+\.[0-9]+$/u.test(input.engineProduct)
        || !Number.isSafeInteger(input.rawBytes) || Number(input.rawBytes) < 0 || Number(input.rawBytes) > NATIVE_PROFILE_TRANSFER_MAX_BYTES
        || !Array.isArray(input.files) || !Array.isArray(input.directories) || input.files.length + input.directories.length > maxEntries
        || !Array.isArray(input.operationalExclusions) || input.operationalExclusions.some(x => typeof x !== "string" || !operational.has(x))) invalid();
    const key = bytes(input.masterKey, 32); if (key.length !== 32) invalid(); key.fill(0);
    const paths = new Set<string>(), files = new Set<string>(); let total = 0;
    for (const dir of input.directories) {
      if (!object(dir) || Object.keys(dir).some(k => !["path", "modifiedAt"].includes(k))) invalid();
      safePath(dir.path); modifiedAt(dir.modifiedAt);
      const name = dir.path.toLowerCase(); if (paths.has(name)) invalid(); paths.add(name);
    }
    for (const file of input.files) {
      if (!object(file) || Object.keys(file).some(k => !["path", "bytes", "sha256", "content", "modifiedAt"].includes(k))) invalid();
      safePath(file.path); modifiedAt(file.modifiedAt);
      const name = file.path.toLowerCase(); if (paths.has(name)) invalid(); paths.add(name); files.add(name);
      if (!Number.isSafeInteger(file.bytes) || Number(file.bytes) < 0 || typeof file.sha256 !== "string" || !/^[a-f0-9]{64}$/u.test(file.sha256)) invalid();
      total += Number(file.bytes); if (total > NATIVE_PROFILE_TRANSFER_MAX_BYTES) throw new NativeProfileTransferError("size-limit");
      const content = bytes(file.content, Number(file.bytes));
      if (content.length !== file.bytes || createHash("sha256").update(content).digest("hex") !== file.sha256) invalid();
      if (name === "local state") readState(content);
      if (name === "last version" && content.toString("utf8").trim() !== input.engineProduct.slice(7)) invalid();
    }
    if (total !== input.rawBytes || !files.has("local state") || !files.has("last version")) invalid();
    for (const name of paths) {
      const parts = name.split("/"); parts.pop();
      while (parts.length) { if (files.has(parts.join("/")) || !paths.has(parts.join("/"))) invalid(); parts.pop(); }
    }
    return input as unknown as NativeProfileSnapshot;
  } catch (error) { if (error instanceof NativeProfileTransferError) throw error; return invalid(); }
}

async function engine(executablePath: string, requireSessionRestoration = true): Promise<string> {
  const verified = await verifyChromiumRuntimeArtifact(executablePath, requireSessionRestoration ? [MANAGED_SESSION_COOKIES_RUNTIME_CONTRACT] : []);
  const path = join(dirname(verified), RUNTIME_ARTIFACT_MANIFEST);
  const info = await lstat(path); if (info.size > 2 * 1024 * 1024 || !info.isFile()) invalid();
  return parseRuntimeArtifactManifest(JSON.parse(await readFile(path, "utf8"))).engineProduct;
}
function assertRequest(request: NativeProfileTransferRequest, direction: "export" | "import", dependencies: Dependencies) {
  const plan = request.plan;
  if ((dependencies.platform ?? process.platform) !== "win32" || !plan?.id || !plan.profileId || plan.target !== "chromium"
      || plan.storageTransfer?.direction !== direction || !plan.storageTransfer.browserStorageId || !plan.storageTransfer.fingerprintId
      || !request.userDataRoot || !request.executablePath || !request.protection?.secureDirectory || !request.protection.protect || !request.protection.unprotect) invalid();
  if (plan.storageTransfer.transactionId !== undefined && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(plan.storageTransfer.transactionId)) invalid();
}
function identity(info: Stats): string { return `${info.dev}:${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}`; }

export async function captureNativeProfile(request: NativeProfileTransferRequest, dependencies: Dependencies = {}): Promise<NativeProfileSnapshot> {
  let master: Buffer | undefined;
  try {
    assertRequest(request, "export", dependencies);
    const inspect = dependencies.inspect ?? inspectChromiumProfile;
    const inspectInput = { profileId: request.plan.profileId, executablePath: request.executablePath, userDataRoot: request.userDataRoot };
    if ((await inspect(inspectInput)).state !== "absent") throw new NativeProfileTransferError("runtime-active");
    const engineProduct = await (dependencies.engine ? dependencies.engine(request.executablePath) : engine(request.executablePath, false));
    const root = await inspectRuntimeProfileDirectory(inspectInput);
    const signatures = new Map<string, string>(), directories: { path: string; modifiedAt: number }[] = [], files: NativeProfileFile[] = [], exclusions: string[] = [];
    let total = 0;
    async function walk(directory: string) {
      const names = (await readdir(directory)).sort();
      for (const name of names) {
        const path = join(directory, name), relativeName = relative(root, path).split(sep).join("/");
        if (directory === root && operational.has(name)) { exclusions.push(name); continue; }
        safePath(relativeName);
        const before = await lstat(path);
        if (before.isSymbolicLink() || (!before.isDirectory() && (!before.isFile() || before.nlink !== 1))) invalid();
        const resolved = await realpath(path), child = relative(root, resolved);
        if (isAbsolute(child) || child === ".." || child.startsWith(`..${sep}`)) invalid();
        if (signatures.size >= maxEntries) throw new NativeProfileTransferError("size-limit");
        signatures.set(relativeName, identity(before));
        if (before.isDirectory()) { directories.push({ path: relativeName, modifiedAt: before.mtimeMs }); await walk(path); continue; }
        total += before.size; if (total > NATIVE_PROFILE_TRANSFER_MAX_BYTES) throw new NativeProfileTransferError("size-limit");
        const file = await open(path, "r"); let data: Buffer;
        try { if (identity(await file.stat()) !== identity(before)) throw new NativeProfileTransferError("source-changed"); data = await file.readFile(); }
        finally { await file.close(); }
        if (data.length !== before.size || identity(await lstat(path)) !== identity(before)) throw new NativeProfileTransferError("source-changed");
        files.push({ path: relativeName, bytes: data.length, sha256: createHash("sha256").update(data).digest("hex"), content: data.toString("base64"), modifiedAt: before.mtimeMs });
      }
    }
    await walk(root);
    const local = files.find(x => x.path.toLowerCase() === "local state"); if (!local) throw new NativeProfileTransferError("unsupported-encryption");
    const state = readState(Buffer.from(local.content, "base64"));
    const wrapped = Buffer.from((state.os_crypt as Record<string, string>).encrypted_key, "base64");
    master = await request.protection.unprotect(wrapped.subarray(5));
    if (master.length !== 32) throw new NativeProfileTransferError("unsupported-encryption");
    // Rewalk names/signatures after reads, then independently check native absence again.
    const after = new Map<string, string>();
    async function verify(directory: string) {
      for (const name of (await readdir(directory)).sort()) {
        if (directory === root && operational.has(name)) continue;
        const path = join(directory, name), relativeName = relative(root, path).split(sep).join("/");
        const info = await lstat(path); if (info.isSymbolicLink()) throw new NativeProfileTransferError("source-changed");
        after.set(relativeName, identity(info)); if (info.isDirectory()) await verify(path);
      }
    }
    await verify(root);
    if (after.size !== signatures.size || [...signatures].some(([path, signature]) => after.get(path) !== signature)
        || (await inspect(inspectInput)).state !== "absent") throw new NativeProfileTransferError("source-changed");
    return parseNativeProfileSnapshot({ format: "maskpilot.native-profile/v1", platform: "win32", engineProduct, masterKey: master.toString("base64"), rawBytes: total, files, directories, operationalExclusions: exclusions });
  } catch (error) { if (error instanceof NativeProfileTransferError) throw error; throw new NativeProfileTransferError("unavailable"); }
  finally { master?.fill(0); }
}

export async function restoreNativeProfile(request: NativeProfileTransferRequest, input: unknown, dependencies: Dependencies = {}): Promise<{ readonly directory: string; readonly fileCount: number }> {
  let master: Buffer | undefined;
  try {
    assertRequest(request, "import", dependencies);
    const snapshot = parseNativeProfileSnapshot(input);
    if (await (dependencies.engine ?? engine)(request.executablePath) !== snapshot.engineProduct) throw new NativeProfileTransferError("incompatible");
    master = Buffer.from(snapshot.masterKey, "base64");
    const wrapped = await request.protection.protect(master);
    if (wrapped.length < 1 || wrapped.length > 16379) throw new NativeProfileTransferError("unsupported-encryption");
    const published = await publishRuntimeProfileDirectory({ profileId: request.plan.profileId, userDataRoot: request.userDataRoot, transferToken: request.plan.storageTransfer.transactionId, async prepare(stage) {
      await request.protection.secureDirectory(stage);
      for (const directory of snapshot.directories) await mkdir(join(stage, ...directory.path.split("/")), { recursive: true });
      for (const file of snapshot.files) {
        const path = join(stage, ...file.path.split("/")); await mkdir(dirname(path), { recursive: true });
        let data = Buffer.from(file.content, "base64");
        if (file.path.toLowerCase() === "local state") {
          const state = readState(data);
          state.os_crypt = { ...(state.os_crypt as Record<string, unknown>), encrypted_key: Buffer.concat([Buffer.from("DPAPI"), wrapped]).toString("base64"), audit_enabled: false };
          data = Buffer.from(JSON.stringify(state), "utf8");
        }
        if (file.path.toLowerCase() === "default/preferences" && request.downloadDirectory) {
          const preferences: unknown = JSON.parse(data.toString("utf8"));
          if (!object(preferences) || (preferences.download !== undefined && !object(preferences.download)) || (preferences.savefile !== undefined && !object(preferences.savefile))) invalid();
          preferences.download = { ...(preferences.download as Record<string, unknown> | undefined), default_directory: resolve(request.downloadDirectory) };
          preferences.savefile = { ...(preferences.savefile as Record<string, unknown> | undefined), default_directory: resolve(request.downloadDirectory) };
          if (object(preferences.selectfile) && "last_directory" in preferences.selectfile) preferences.selectfile.last_directory = resolve(request.downloadDirectory);
          data = Buffer.from(JSON.stringify(preferences), "utf8");
        }
        const output = await open(path, "wx", 0o600);
        try { await output.writeFile(data); await output.sync(); } finally { await output.close(); }
        await utimes(path, new Date(file.modifiedAt), new Date(file.modifiedAt));
      }
      for (const directory of [...snapshot.directories].sort((a, b) => b.path.length - a.path.length)) {
        await utimes(join(stage, ...directory.path.split("/")), new Date(directory.modifiedAt), new Date(directory.modifiedAt));
      }
    } });
    return { directory: published.path, fileCount: snapshot.files.length };
  } catch (error) { if (error instanceof NativeProfileTransferError) throw error; throw new NativeProfileTransferError("unavailable"); }
  finally { master?.fill(0); }
}

export async function discardNativeProfileTransfer(request: NativeProfileTransferRequest, dependencies: Dependencies = {}): Promise<void> {
  assertRequest(request, "import", dependencies);
  const transferToken = request.plan.storageTransfer.transactionId; if (!transferToken) invalid();
  await discardRuntimeProfileTransfer({ profileId: request.plan.profileId, userDataRoot: request.userDataRoot, transferToken, async confirmInactive(directory) {
    const result = await (dependencies.inspectDirectory ?? inspectChromiumProfileAtDirectory)({ profileId: request.plan.profileId, executablePath: request.executablePath, directory });
    if (result.state !== "absent") throw new NativeProfileTransferError("runtime-active");
  } });
}

export async function validateNativeProfileCompatibility(input: unknown, executablePath: string, dependencies: Dependencies = {}): Promise<void> {
  const snapshot = parseNativeProfileSnapshot(input);
  if (await (dependencies.engine ?? engine)(executablePath) !== snapshot.engineProduct) throw new NativeProfileTransferError("incompatible");
}
