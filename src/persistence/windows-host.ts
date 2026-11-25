import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { Socket } from "node:net";
import { isAbsolute, join, resolve, toNamespacedPath } from "node:path";
import { lstat, realpath } from "node:fs/promises";
import { windowsPersistenceHostFiles } from "./windows-assembly.js";

export class WindowsPersistenceHostError extends Error {
  readonly code: string;
  constructor(readonly phase: string, readonly uncertain = false, nativeCode?: number) {
    super(uncertain ? "Persistence publication could not be confirmed. Refresh stored state before retrying."
      : "Windows persistence ownership is unavailable. Preserve existing data and retry after restoring the local dependency.");
    this.name = "WindowsPersistenceHostError";
    this.code = nativeCode === 5 ? "EPERM" : nativeCode === 32 || nativeCode === 33 ? "EBUSY" : "MP_PERSISTENCE_HOST_UNAVAILABLE";
  }
}

// Record/secret values travel only through JSON stdin; verified code-path metadata bootstraps the child.
const hostScript = String.raw`
$ErrorActionPreference = 'Stop'
$PSModuleAutoLoadingPreference = 'None'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
try {
  $assemblyPath = [Environment]::GetEnvironmentVariable('MASKPILOT_PERSISTENCE_HOST_ASSEMBLY')
  [Environment]::SetEnvironmentVariable('MASKPILOT_PERSISTENCE_HOST_ASSEMBLY', $null)
  [void][Reflection.Assembly]::LoadFrom($assemblyPath)
  [MaskPilotPersistenceHost]::Run()
} catch { [Console]::Out.WriteLine('{"ready":false}') }
`;

interface HostReply { readonly id?: string; readonly ready?: boolean; readonly ok?: boolean; readonly nativeCode?: number; readonly lease?: string; readonly value?: string }
type Pending = { resolve: (reply: HostReply) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout>; operation: string };

function windowsHostEnvironment(assemblyPath: string): NodeJS.ProcessEnv {
  const environment: NodeJS.ProcessEnv = {};
  for (const key of ["SystemRoot", "WINDIR", "COMSPEC", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP", "USERNAME", "USERDOMAIN", "PROCESSOR_ARCHITECTURE", "NUMBER_OF_PROCESSORS"]) {
    if (process.env[key] !== undefined) environment[key] = process.env[key];
  }
  environment.MASKPILOT_PERSISTENCE_HOST_ASSEMBLY = assemblyPath;
  return environment;
}

class WindowsPersistenceHost {
  readonly child: ChildProcessWithoutNullStreams;
  readonly ready: Promise<void>;
  private readyResolve!: () => void;
  private readyReject!: (error: Error) => void;
  private pending = new Map<string, Pending>();
  private leases = new Set<string>();
  private ended = false;
  private closing = false;
  private buffer = "";
  private idle?: ReturnType<typeof setTimeout>;
  private readyTimer: ReturnType<typeof setTimeout>;

  constructor() {
    const systemRoot = process.env.SystemRoot;
    if (!systemRoot || !isAbsolute(systemRoot)) throw new WindowsPersistenceHostError("system-dependency");
    let assemblyPath: string;
    try { assemblyPath = windowsPersistenceHostFiles().assembly; }
    catch { throw new WindowsPersistenceHostError("native-dependency"); }
    this.ready = new Promise((resolve, reject) => { this.readyResolve = resolve; this.readyReject = reject; });
    this.child = spawn(join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"), ["-NoProfile", "-NonInteractive", "-OutputFormat", "Text", "-EncodedCommand", Buffer.from(hostScript, "utf16le").toString("base64")], {
      windowsHide: true, stdio: ["pipe", "pipe", "pipe"], env: windowsHostEnvironment(assemblyPath)
    });
    this.readyTimer = setTimeout(() => this.fail("startup"), 15000);
    this.child.stdout.setEncoding("utf8");
    this.child.stdout.on("data", (chunk: string) => this.receive(chunk));
    this.child.stderr.resume();
    this.child.stdin.on("error", () => this.fail("transport"));
    this.child.once("error", () => this.fail("startup"));
    this.child.once("close", () => this.fail(this.closing ? "closed" : "transport"));

  }

  get unavailable(): boolean { return this.ended || this.closing; }

  private receive(chunk: string): void {
    this.buffer += chunk;
    if (this.buffer.length > 16 * 1024 * 1024) { this.fail("protocol"); return; }
    for (;;) {
      const end = this.buffer.indexOf("\n");
      if (end < 0) return;
      const line = this.buffer.slice(0, end).replace(/^\uFEFF/u, "").trim(); this.buffer = this.buffer.slice(end + 1);
      if (!line) continue;
      let reply: HostReply;
      try { reply = JSON.parse(line); } catch { this.fail("protocol"); return; }
      if (typeof reply.ready === "boolean") {
        clearTimeout(this.readyTimer);
        if (reply.ready) this.readyResolve(); else this.fail("startup");
        continue;
      }
      const pending = reply.id ? this.pending.get(reply.id) : undefined;
      if (!pending || typeof reply.ok !== "boolean") { this.fail("protocol"); return; }
      clearTimeout(pending.timer); this.pending.delete(reply.id!);
      if (reply.ok) {
        if (pending.operation === "lock") this.leases.add(reply.id!);
        pending.resolve(reply);
      } else pending.reject(new WindowsPersistenceHostError(pending.operation, false, reply.nativeCode));
      this.updateReferences();
    }
  }

  private fail(phase: string): void {
    if (this.ended) return;
    this.ended = true; clearTimeout(this.readyTimer); clearTimeout(this.idle);
    this.readyReject(new WindowsPersistenceHostError(phase));
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer); pending.reject(new WindowsPersistenceHostError(pending.operation, pending.operation === "publish"));
    }
    this.pending.clear(); this.leases.clear();
    if (!this.closing && this.child.exitCode === null) this.child.kill();
  }

  private updateReferences(): void {
    clearTimeout(this.idle);
    const active = this.pending.size > 0 || this.leases.size > 0;
    if (active) this.child.ref(); else this.child.unref();
    const streams = [this.child.stdin, this.child.stdout, this.child.stderr];
    for (const stream of streams) if (stream instanceof Socket) { if (active) stream.ref(); else stream.unref(); }
    if (!active && !this.ended && !this.closing) {
      const canUnref = streams.every(stream => stream instanceof Socket);
      this.idle = setTimeout(() => { this.closing = true; this.child.stdin.end(); }, canUnref ? 30000 : 50);
      if (canUnref) this.idle.unref();
    }
  }

  async request(operation: string, values: Readonly<Record<string, string>>): Promise<HostReply> {
    await this.ready;
    if (this.unavailable) throw new WindowsPersistenceHostError(operation);
    const id = randomUUID(); clearTimeout(this.idle); this.child.ref();
    for (const stream of [this.child.stdin, this.child.stdout, this.child.stderr]) if (stream instanceof Socket) stream.ref();
    return new Promise((resolve, reject) => {
      // Installation maintenance validates and resets the complete packaged file tree.
      const timeoutMs = operation === "secure-directory" && values.purpose === "installation" ? 180000 : 15000;
      const timer = setTimeout(() => this.fail("deadline"), timeoutMs);
      this.pending.set(id, { resolve, reject, timer, operation });
      this.child.stdin.write(JSON.stringify({ id, operation, ...values }) + "\n", error => { if (error) this.fail("transport"); });
    });
  }

  async unlock(lease: string): Promise<void> {
    try {
      await this.request("unlock", { lease }); this.leases.delete(lease); this.updateReferences();
    } catch (error) {
      // An unconfirmed release must not leave an indefinitely referenced owner.
      this.fail("release");
      throw error;
    }
  }
}

let sharedHost: WindowsPersistenceHost | undefined;
function host(): WindowsPersistenceHost {
  if (process.platform !== "win32") throw new WindowsPersistenceHostError("unsupported-platform");
  if (!sharedHost || sharedHost.unavailable) sharedHost = new WindowsPersistenceHost();
  return sharedHost;
}

/** Explicit owner maintenance only; ordinary reads never change filesystem security. */
export async function protectWindowsDirectory(path: string, purpose: "data" | "installation" = "data", cache = true): Promise<void> {
  if (process.platform !== "win32") throw new WindowsPersistenceHostError("unsupported-platform");
  if (!isAbsolute(path) || !["data", "installation"].includes(purpose) || typeof cache !== "boolean") throw new WindowsPersistenceHostError("directory-input");
  const target = resolve(path), info = await lstat(target);
  if (!info.isDirectory() || info.isSymbolicLink()) throw new WindowsPersistenceHostError("directory-input");
  const canonical = await realpath(target);
  const deadline = Date.now() + 5000;
  for (;;) {
    try { await host().request("secure-directory", { path: toNamespacedPath(canonical), purpose, cache: cache ? "enabled" : "disabled" }); return; }
    catch (error) {
      if (!(error instanceof WindowsPersistenceHostError) || error.code !== "EBUSY" || Date.now() >= deadline) throw error;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  }
}

/** OS-bound data protection; plaintext and entropy travel only through the owned pipe. */
export function protectWindowsData(value: Buffer, binding: Buffer): Promise<Buffer> {
  return transformWindowsProtectedData("protect", value, binding);
}

export async function transformWindowsProtectedData(operation: "protect" | "unprotect", value: Buffer, binding: Buffer): Promise<Buffer> {
  const reply = await host().request(operation, { value: value.toString("base64"), binding: binding.toString("base64") });
  if (typeof reply.value !== "string" || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(reply.value)) {
    throw new WindowsPersistenceHostError("protection-protocol");
  }
  return Buffer.from(reply.value, "base64");
}

export async function withWindowsFileStoreLock<T>(filePath: string, operation: (publish: (temporary: string) => Promise<void>) => Promise<T>): Promise<T> {
  const owner = host(); await owner.ready;
  const deadline = Date.now() + 5000;
  let lease: string;
  for (;;) {
    try { lease = (await owner.request("lock", { path: resolve(filePath) })).lease!; break; }
    catch (error) {
      if (!(error instanceof WindowsPersistenceHostError) || !["EPERM", "EBUSY"].includes(error.code)) throw error;
      if (Date.now() >= deadline) throw new Error(`Timed out waiting for the persistence write lock: ${filePath}.lock`, { cause: error });
      await new Promise(resolve => setTimeout(resolve, 10));
    }
  }
  let failure: unknown;
  try { return await operation(async temporary => { await owner.request("publish", { lease, temporary: resolve(temporary) }); }); }
  catch (error) { failure = error; throw error; }
  finally {
    try { await owner.unlock(lease); }
    catch (error) { if (failure) throw new AggregateError([failure, error], "Persistence operation and ownership release could not be confirmed."); throw error; }
  }
}
