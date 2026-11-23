import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, open, readFile, readdir, realpath, rename, rm } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

const namespace = ".maskpilot-native-v1";
const layoutMarker = ".layout.json";
const ownerMarker = ".maskpilot-owner.json";
const directoryLocks = new Map<string, Promise<void>>();

/** A still-live helper cannot authorize deleting its transient or staged storage. */
export class RuntimeProfileStorageReleaseUnconfirmedError extends Error {
  readonly code = "MP_RUNTIME_STORAGE_RELEASE_UNCONFIRMED";
  constructor() { super("Temporary Profile helper release is unconfirmed. Preserve its owned storage before retrying."); this.name = "RuntimeProfileStorageReleaseUnconfirmedError"; }
}

/** Publish only a fresh owner; never replace an existing browser directory. */
export async function publishRuntimeProfileDirectory<T>(input: {
  readonly profileId: string;
  readonly userDataRoot: string;
  readonly prepare: (stage: string) => Promise<T>;
  readonly transferToken?: string;
}): Promise<{ readonly path: string; readonly result: T }> {
  await mkdir(resolve(input.userDataRoot), { recursive: true });
  const root = await realpath(resolve(input.userDataRoot));
  return withDirectoryLock(root, async () => {
    const container = join(root, namespace);
    await initializeContainer(root, container);
    const target = join(container, profileDirectoryKey(input.profileId));
    await requireAbsentTransferTarget(target);
    const stage = join(container, `.import-${randomUUID()}`);
    await mkdir(stage);
    const original = await lstat(stage, { bigint: true });
    let published = false, retainStage = false;
    try {
      await claimMarker(join(stage, ownerMarker), { schemaVersion: 1, profileId: input.profileId, ...(input.transferToken ? { transferToken: input.transferToken } : {}) });
      const result = await input.prepare(stage);
      await requireOwner(stage, input.profileId);
      await requireAbsentTransferTarget(target);
      await rename(stage, target);
      published = true;
      return { path: target, result };
    } catch (error) {
      retainStage = error instanceof RuntimeProfileStorageReleaseUnconfirmedError;
      throw error;
    } finally {
      if (!published && !retainStage) {
        const current = await lstat(stage, { bigint: true });
        const child = relative(container, stage);
        if (current.isDirectory() && !current.isSymbolicLink() && current.dev === original.dev && current.ino === original.ino
            && child.startsWith(".import-") && !child.includes(sep) && await realpath(stage) === stage) {
          await rm(stage, { recursive: true, force: true });
        } else throw new RuntimeProfileDirectoryError("ownership");
      }
    }
  });
}

/** Recovery removes only directories bearing the exact private import transaction tag. */
export async function discardRuntimeProfileTransfer(input: { readonly profileId: string; readonly userDataRoot: string; readonly transferToken: string; readonly confirmInactive: (directory: string) => Promise<void> }): Promise<void> {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u.test(input.transferToken)) throw new RuntimeProfileDirectoryError("ownership");
  const root = await existingRealpath(resolve(input.userDataRoot)); if (!root) return;
  await withDirectoryLock(root, async () => {
    const container = join(root, namespace); if (!await plainDirectory(root, container)) return;
    const layout = await readMarker(join(container, layoutMarker));
    if (layout?.schemaVersion !== 1 || layout.kind !== "profile-directories") throw new RuntimeProfileDirectoryError("ownership");
    const targetName = profileDirectoryKey(input.profileId);
    for (const name of await readdir(container)) {
      if (name !== targetName && !/^\.import-[a-f0-9-]{36}$/u.test(name)) continue;
      const path = join(container, name); if (!await plainDirectory(root, path)) throw new RuntimeProfileDirectoryError("ownership");
      const marker = await readMarker(join(path, ownerMarker));
      if (marker?.transferToken !== input.transferToken) continue;
      if (marker.profileId !== input.profileId || marker.schemaVersion !== 1) throw new RuntimeProfileDirectoryError("ownership");
      const original = await lstat(path, { bigint: true });
      await input.confirmInactive(path);
      const current = await lstat(path, { bigint: true });
      const currentOwner = await readMarker(join(path, ownerMarker));
      const child = relative(container, path);
      if (!current.isDirectory() || current.isSymbolicLink() || current.dev !== original.dev || current.ino !== original.ino
          || currentOwner?.schemaVersion !== 1 || currentOwner.profileId !== input.profileId || currentOwner.transferToken !== input.transferToken
          || child !== name || await realpath(path) !== path) throw new RuntimeProfileDirectoryError("ownership");
      await rm(path, { recursive: true, force: true });
    }
  });
}

async function requireAbsentTransferTarget(target: string): Promise<void> {
  try { await lstat(target); }
  catch (error) { if (missing(error)) return; throw error; }
  throw new RuntimeProfileDirectoryError("ownership");
}

export interface RuntimeProfileDirectoryBinding {
  readonly profileId: string;
  readonly userDataRoot: string;
}

export class RuntimeProfileDirectoryError extends Error {
  readonly code = "MP_RUNTIME_PROFILE_DIRECTORY";

  constructor(readonly reason: "ownership" | "linked" | "unavailable") {
    super(reason === "ownership"
      ? "Profile directory ownership is conflicting or unknown. Preserve the existing data and resolve its ownership before launching."
      : reason === "linked"
        ? "Profile directory contains a linked or invalid child. Restore an ordinary owned directory before launching."
        : "Profile directory is unavailable. Check the configured root and filesystem permissions before launching.");
    this.name = "RuntimeProfileDirectoryError";
  }
}

export function profileDirectoryKey(profileId: string): string {
  return createHash("sha256").update(profileId, "utf16le").digest("hex");
}

/** Recovery reads existing ownership only; it never creates or adopts a directory. */
export async function inspectRuntimeProfileDirectory(input: { readonly profileId: string; readonly userDataRoot: string }): Promise<string> {
  try {
    const root = await realpath(resolve(input.userDataRoot));
    const container = join(root, namespace);
    if (await plainDirectory(root, container)) {
      const layout = await readMarker(join(container, layoutMarker));
      if (!layout || layout.schemaVersion !== 1 || layout.kind !== "profile-directories") throw new RuntimeProfileDirectoryError("ownership");
      const target = join(container, profileDirectoryKey(input.profileId));
      if (await plainDirectory(root, target)) { await requireOwner(target, input.profileId); return target; }
    }
    const existing = existingCandidate(root, input.profileId);
    if (existing && await plainDirectory(root, existing)) { await requireOwner(existing, input.profileId); return existing; }
    throw new RuntimeProfileDirectoryError("ownership");
  } catch (error) {
    if (error instanceof RuntimeProfileDirectoryError) throw error;
    throw new RuntimeProfileDirectoryError("unavailable");
  }
}

export async function resolveRuntimeProfileDirectory(input: {
  readonly profileId: string;
  readonly userDataRoot: string;
  readonly bindings?: readonly RuntimeProfileDirectoryBinding[];
}): Promise<{ readonly path: string; readonly notice?: string }> {
  try {
    await mkdir(resolve(input.userDataRoot), { recursive: true });
    const root = await realpath(resolve(input.userDataRoot));
    return await withDirectoryLock(root, async () => {
      const container = join(root, namespace);
      await initializeContainer(root, container);
      const target = join(container, profileDirectoryKey(input.profileId));
      const existing = existingCandidate(root, input.profileId);
      const notice = !existing
        ? "Existing directory was not adopted because the Profile ID has no safe existing directory inside the configured root. Existing data requires explicit ownership resolution and remains untouched."
        : undefined;
      if (await plainDirectory(root, target)) {
        await requireOwner(target, input.profileId);
        return { path: target, ...(notice ? { notice } : {}) };
      }

      if (existing && await plainDirectory(root, existing)) {
        const owner = await readMarker(join(existing, ownerMarker));
        if (owner) {
          if (!isOwner(owner)) throw new RuntimeProfileDirectoryError("ownership");
          if (owner.profileId === input.profileId) return { path: existing };
        } else {
          if (!input.bindings?.some(binding => binding.profileId === input.profileId)) throw new RuntimeProfileDirectoryError("ownership");
          const actual = identity(await realpath(existing));
          for (const binding of input.bindings ?? []) {
            if (binding.profileId === input.profileId) continue;
            const candidate = await existingRealpath(resolve(binding.userDataRoot, binding.profileId));
            if (candidate && identity(candidate) === actual) {
              throw new RuntimeProfileDirectoryError("ownership");
            }
          }
          await claimMarker(join(existing, ownerMarker), { schemaVersion: 1, profileId: input.profileId });
          return { path: existing };
        }
      }

      await mkdir(target);
      await claimMarker(join(target, ownerMarker), { schemaVersion: 1, profileId: input.profileId });
      return {
        path: target,
        ...(notice ? { notice } : {})
      };
    });
  } catch (error) {
    if (error instanceof RuntimeProfileDirectoryError) throw error;
    throw new RuntimeProfileDirectoryError("unavailable");
  }
}

async function withDirectoryLock<T>(root: string, operation: () => Promise<T>): Promise<T> {
  const key = identity(root);
  const previous = directoryLocks.get(key) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>(complete => { release = complete; });
  directoryLocks.set(key, current);
  await previous;
  try { return await operation(); }
  finally {
    release();
    if (directoryLocks.get(key) === current) directoryLocks.delete(key);
  }
}

function identity(path: string): string {
  return process.platform === "win32" ? path.toLowerCase() : path;
}

function existingCandidate(root: string, profileId: string): string | undefined {
  const candidate = resolve(root, profileId);
  const path = relative(root, candidate);
  if (!path || path === ".." || path.startsWith(`..${sep}`) || isAbsolute(path) || identity(path.split(sep)[0]!) === identity(namespace)) return undefined;
  return candidate;
}

async function existingRealpath(path: string): Promise<string | undefined> {
  try { return await realpath(path); }
  catch (error) { if (missing(error)) return undefined; throw error; }
}

async function plainDirectory(root: string, path: string): Promise<boolean> {
  const parts = relative(root, path).split(sep);
  let current = root;
  for (const part of parts) {
    current = join(current, part);
    let info;
    try { info = await lstat(current); }
    catch (error) { if (missing(error)) return false; throw error; }
    if (info.isSymbolicLink() || !info.isDirectory()) throw new RuntimeProfileDirectoryError("linked");
  }
  return true;
}

async function initializeContainer(root: string, container: string): Promise<void> {
  if (!await plainDirectory(root, container)) {
    try { await mkdir(container); }
    catch (error) { if (!exists(error)) throw error; }
  }
  if (!await plainDirectory(root, container)) throw new RuntimeProfileDirectoryError("unavailable");
  const marker = join(container, layoutMarker);
  const value = await readMarker(marker);
  if (value) {
    if (value.schemaVersion !== 1 || value.kind !== "profile-directories") throw new RuntimeProfileDirectoryError("ownership");
    return;
  }
  if ((await readdir(container)).length) throw new RuntimeProfileDirectoryError("ownership");
  await claimMarker(marker, { schemaVersion: 1, kind: "profile-directories" });
}

async function requireOwner(directory: string, profileId: string): Promise<void> {
  const owner = await readMarker(join(directory, ownerMarker));
  if (!owner || !isOwner(owner) || owner.profileId !== profileId) throw new RuntimeProfileDirectoryError("ownership");
}

function isOwner(value: Record<string, unknown>): value is { schemaVersion: 1; profileId: string } {
  return value.schemaVersion === 1 && typeof value.profileId === "string";
}

async function readMarker(path: string): Promise<Record<string, unknown> | undefined> {
  let info;
  try { info = await lstat(path); }
  catch (error) { if (missing(error)) return undefined; throw error; }
  if (info.isSymbolicLink() || !info.isFile() || info.size > 1024 * 1024) throw new RuntimeProfileDirectoryError("ownership");
  for (let attempt = 0; attempt < 20; attempt++) {
    try {
      const value: unknown = JSON.parse(await readFile(path, "utf8"));
      if (!value || typeof value !== "object" || Array.isArray(value)) throw new RuntimeProfileDirectoryError("ownership");
      return value as Record<string, unknown>;
    } catch (error) {
      if (!(error instanceof SyntaxError) || attempt === 19) throw new RuntimeProfileDirectoryError("ownership");
      await new Promise(complete => setTimeout(complete, 10));
    }
  }
  throw new RuntimeProfileDirectoryError("ownership");
}

async function claimMarker(path: string, value: Record<string, unknown>): Promise<void> {
  const serialized = JSON.stringify(value);
  if (Buffer.byteLength(serialized, "utf8") > 1024 * 1024) throw new RuntimeProfileDirectoryError("ownership");
  let file;
  try { file = await open(path, "wx", 0o600); }
  catch (error) {
    if (!exists(error)) throw error;
    const current = await readMarker(path);
    if (!current || current.schemaVersion !== value.schemaVersion || current.kind !== value.kind || current.profileId !== value.profileId) throw new RuntimeProfileDirectoryError("ownership");
    return;
  }
  try { await file.writeFile(serialized, "utf8"); }
  finally { await file.close(); }
}

function missing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

function exists(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "EEXIST";
}
