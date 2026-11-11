import { createHash } from "node:crypto";
import { type BigIntStats, createReadStream } from "node:fs";
import { open, realpath, stat, lstat } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { parseRuntimeArtifactManifest, RUNTIME_ARTIFACT_MANIFEST } from "../browser-carriers/index.js";
import { RuntimeArtifactVerificationError } from "./model.js";

const verifiedArtifacts = new Map<string, string>();
interface VerifiedArtifact { readonly executable: string; readonly contracts: readonly string[]; }
const pendingArtifacts = new Map<string, Promise<VerifiedArtifact>>();
const manifestLimit = 2 * 1024 * 1024;

function identity(path: string): string { return process.platform === "win32" ? path.toLowerCase() : path; }
function within(root: string, path: string): boolean {
  const child = relative(root, path);
  return child === "" || !isAbsolute(child) && child !== ".." && !child.startsWith(`..${sep}`);
}

interface ArtifactFileState { readonly signature: string; readonly size: bigint; }

async function fileState(path: string): Promise<ArtifactFileState> {
  const info = await stat(path, { bigint: true });
  if (!info.isFile()) throw new Error("Native artifact entry is not a regular file.");
  return stateFromInfo(info);
}

function stateFromInfo(info: BigIntStats): ArtifactFileState {
  return { signature: `${info.dev}:${info.ino}:${info.size}:${info.mtimeNs}:${info.ctimeNs}`, size: info.size };
}

async function fileSignature(path: string): Promise<string> {
  return (await fileState(path)).signature;
}

async function readManifest(path: string): Promise<unknown> {
  const file = await open(path, "r");
  try {
    const buffer = Buffer.alloc(manifestLimit + 1);
    let length = 0;
    while (length < buffer.length) {
      const result = await file.read(buffer, length, buffer.length - length, length);
      if (result.bytesRead === 0) break;
      length += result.bytesRead;
    }
    if (length > manifestLimit) throw new Error("Native artifact manifest exceeds its size limit.");
    return JSON.parse(buffer.subarray(0, length).toString("utf8"));
  } finally { await file.close(); }
}

async function artifactHash(path: string, expectedSize: bigint): Promise<string> {
  // Most declared runtime assets are small. Bound memory and avoid a stream per
  // asset; the complete hash and post-read signature checks still apply.
  if (expectedSize <= 65536n) {
    const file = await open(path, "r");
    try {
      const bytes = Buffer.alloc(Number(expectedSize)); let length = 0;
      while (length < bytes.length) {
        const result = await file.read(bytes, length, bytes.length - length, length);
        if (result.bytesRead === 0) throw new Error("Native package changed during bounded verification.");
        length += result.bytesRead;
      }
      return createHash("sha256").update(bytes).digest("hex");
    } finally { await file.close(); }
  }
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path, { highWaterMark: 1024 * 1024 })) hash.update(chunk);
  return hash.digest("hex");
}

async function parallelEntries<T>(entries: readonly T[], operation: (value: T) => Promise<void>): Promise<void> {
  let next = 0;
  const results = await Promise.allSettled(Array.from({ length: Math.min(32, entries.length) }, async () => {
    for (;;) {
      const index = next++;
      if (index >= entries.length) return;
      await operation(entries[index]);
    }
  }));
  for (const result of results) if (result.status === "rejected") throw result.reason;
}

async function verify(executablePath: string): Promise<VerifiedArtifact> {
  const executable = await realpath(resolve(executablePath));
  let root = dirname(executable), manifestPath: string | undefined;
  for (let depth = 0; depth < 6; depth++) {
    const path = resolve(root, RUNTIME_ARTIFACT_MANIFEST);
    try { await stat(path); manifestPath = path; break; }
    catch (error) { if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error; }
    const parent = dirname(root); if (parent === root) break; root = parent;
  }
  if (!manifestPath) throw new Error("Selected native package has no verified runtime artifact manifest.");
  root = await realpath(root);
  const manifestSignature = await fileSignature(manifestPath);
  const manifest = parseRuntimeArtifactManifest(await readManifest(manifestPath));
  if (identity(await realpath(resolve(root, manifest.executable))) !== identity(executable)) {
    throw new Error("Native artifact manifest belongs to a different executable.");
  }
  const entries = Object.entries(manifest.files).sort(([a], [b]) => a.localeCompare(b));
  const signatures = new Map<string, ArtifactFileState>();
  // Reuse parent resolution within this pass; inspect every leaf separately.
  const parents = new Map<string, Promise<string>>();
  await parallelEntries(entries, async ([path]) => {
    const target = resolve(root, path), parent = dirname(target);
    let resolvedParent = parents.get(parent);
    if (!resolvedParent) { resolvedParent = realpath(parent); parents.set(parent, resolvedParent); }
    if (!within(root, await resolvedParent)) throw new Error("Native artifact entry escaped its package.");
    const info = await lstat(target, { bigint: true });
    if (info.isSymbolicLink()) {
      const canonical = await realpath(target);
      if (!within(root, canonical)) throw new Error("Native artifact entry escaped its package.");
      signatures.set(path, await fileState(canonical));
    } else {
      if (!info.isFile()) throw new Error("Native artifact entry is not a regular file.");
      signatures.set(path, stateFromInfo(info));
    }
  });
  const signature = `${manifestSignature}\n${entries.map(([path]) => `${path}:${signatures.get(path)!.signature}`).join("\n")}`;
  const key = identity(executable);
  if (verifiedArtifacts.get(key) === signature) return { executable, contracts: manifest.contracts };
  await parallelEntries(entries, async ([path, expected]) => {
    const target = resolve(root, path);
    if (await artifactHash(target, signatures.get(path)!.size) !== expected) throw new Error("Native package files do not match their verified artifact manifest.");
    if (await fileSignature(target) !== signatures.get(path)!.signature) throw new Error("Native package changed during verification.");
  });
  if (await fileSignature(manifestPath) !== manifestSignature) throw new Error("Native artifact manifest changed during verification.");
  if (verifiedArtifacts.size >= 32) verifiedArtifacts.delete(verifiedArtifacts.keys().next().value!);
  verifiedArtifacts.set(key, signature);
  return { executable, contracts: manifest.contracts };
}

/** Check a complete published package before the selected binary sees Profile data. */
export async function verifyChromiumRuntimeArtifact(executablePath: string, requiredContracts: readonly string[] = []): Promise<string> {
  const key = identity(resolve(executablePath));
  const result = pendingArtifacts.get(key) ?? verify(executablePath);
  pendingArtifacts.set(key, result);
  try {
    const artifact = await result;
    if (requiredContracts.some(contract => !artifact.contracts.includes(contract))) throw new Error("The selected native package lacks a required execution contract.");
    return artifact.executable;
  } catch (error) { throw new RuntimeArtifactVerificationError({ cause: error }); }
  finally { if (pendingArtifacts.get(key) === result) pendingArtifacts.delete(key); }
}
