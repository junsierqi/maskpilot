import type { ChildProcess } from "node:child_process";

export const CHROMIUM_NORMAL_SHUTDOWN_GRACE_MS = 15000;
const acknowledgementPrefix = "MASKPILOT_NATIVE_SHUTDOWN:";
const resultPrefix = "MASKPILOT_NATIVE_SHUTDOWN_RESULT:";
const receiptDrainMs = 1000;
type ShutdownResult = "complete" | "incomplete" | "unverified" | undefined;
const finished = new WeakMap<ChildProcess, ShutdownResult>();
const tracked = new WeakMap<ChildProcess, {
  acknowledged: boolean;
  completion: Promise<ShutdownResult>;
  release: () => void;
}>();

/** Only the current native child's private control capability can authenticate teardown. */
export function trackChromiumNativeShutdown(child: ChildProcess, endpointValue: string, required = false): void {
  const endpoint = new URL(endpointValue);
  if (endpoint.protocol !== "ws:" || endpoint.hostname !== "127.0.0.1" ||
      endpoint.username || endpoint.password || endpoint.search || endpoint.hash ||
      !/^\/devtools\/browser\/[A-Za-z0-9_-]{1,128}$/u.test(endpoint.pathname) || !child.stderr) {
    throw new Error("Native shutdown tracking requires the owned private browser endpoint.");
  }
  tracked.get(child)?.release();
  finished.delete(child);
  const stream = child.stderr;
  const expected = acknowledgementPrefix + endpoint.pathname;
  const expectedResult = resultPrefix + endpoint.pathname + ":";
  let buffer = "", discardLine = false;
  let result: "complete" | "incomplete" | undefined, invalid = false;
  let exited = false, ended = false, settled = false, normalExit = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let resolveCompletion!: (value: ShutdownResult) => void;
  const completion = new Promise<ShutdownResult>(resolve => { resolveCompletion = resolve; });
  const state = { acknowledged: false, completion, release };
  function finish(): void {
    if (settled) return;
    settled = true;
    const outcome: ShutdownResult = normalExit && !invalid && state.acknowledged && result === "complete" ? "complete"
      : result === "incomplete" ? "incomplete"
      : required || state.acknowledged || invalid ? "unverified" : undefined;
    if (timer) clearTimeout(timer);
    stream.off("data", receive); stream.off("end", onEnd); stream.off("close", onEnd); stream.off("error", onStreamError);
    child.off("exit", onExit);
    if (tracked.get(child) === state) { tracked.delete(child); finished.set(child, outcome); }
    buffer = "";
    if (exited) stream.destroy();
    resolveCompletion(outcome);
  }
  function receive(bytes: Buffer | string): void {
    buffer += String(bytes);
    let end: number;
    while ((end = buffer.indexOf("\n")) >= 0) {
      const line = buffer.slice(0, end).replace(/\r$/u, "");
      buffer = buffer.slice(end + 1);
      if (!discardLine && line === expected) state.acknowledged = true;
      if (!discardLine && line.startsWith(expectedResult)) {
        if (!state.acknowledged) invalid = true;
        if (line === expectedResult + "complete") {
          if (result !== "incomplete") result = "complete";
        } else if (line === expectedResult + "incomplete") result = "incomplete";
        else invalid = true;
      }
      discardLine = false;
    }
    if (buffer.length > 4096) { buffer = ""; discardLine = true; }
    if (exited && (result !== undefined || invalid)) finish();
  }
  function release(): void {
    invalid = true; finish();
  }
  function onEnd(): void {
    ended = true;
    if (exited) finish();
  }
  function onStreamError(): void { invalid = true; onEnd(); }
  function onExit(code: number | null, signal: NodeJS.Signals | null): void {
    exited = true; normalExit = code === 0 && signal === null;
    if (!normalExit || ended || result !== undefined || invalid || (!required && !state.acknowledged)) finish();
    else timer = setTimeout(finish, receiptDrainMs);
  }
  tracked.set(child, state);
  stream.on("data", receive);
  stream.once("end", onEnd); stream.once("close", onEnd);
  stream.once("error", onStreamError);
  child.once("exit", onExit);
  if (child.exitCode !== null || child.signalCode !== null) onExit(child.exitCode, child.signalCode);
}

export function hasChromiumNativeShutdownAcknowledgement(child: ChildProcess): boolean {
  return tracked.get(child)?.acknowledged === true;
}

/** A zero process exit alone cannot prove that the native persistent store finished. */
export async function waitForChromiumNativeShutdownResult(child: ChildProcess): Promise<ShutdownResult> {
  return tracked.get(child)?.completion ?? finished.get(child);
}
