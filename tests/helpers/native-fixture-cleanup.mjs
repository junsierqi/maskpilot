import assert from "node:assert/strict";
import { rm, realpath } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { basename, dirname, resolve } from "node:path";

/** Keep native browser data when a release fails or a parser helper has unknown lifetime. */
export async function cleanupNativeFixture({ root, prefix, operations, retainReason, failure }) {
  const target = resolve(root);
  assert.equal(dirname(target), resolve(tmpdir()));
  assert.ok(typeof prefix === "string" && prefix.startsWith("maskpilot-") && basename(target).startsWith(prefix));
  const errors = await attemptReleases(operations);
  if (errors.length || retainReason || failure) console.log(JSON.stringify({ nativeFixtureCleanup: "temporary-data-retained", root: target,
    reason: errors.length ? "cleanup-unconfirmed" : retainReason ?? "validation-failed" }));
  else await rm(target, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
  if (errors.length) {
    // Preserve both errors while keeping failure diagnostics free of Profile values.
    const summaries = [...(failure ? [failure] : []), ...errors].map(error => ({
      name: error?.name,
      code: error?.code,
      actual: typeof error?.actual === "number" ? error.actual : undefined,
      expected: typeof error?.expected === "number" ? error.expected : undefined,
      stack: typeof error?.stack === "string" ? error.stack.split("\n").filter(line => line.trim().startsWith("at ")).slice(0, 3) : []
    }));
    console.log(JSON.stringify({ nativeFixtureCleanupFailures: summaries }));
    throw new AggregateError([...(failure ? [failure] : []), ...errors], "Native fixture cleanup failed; temporary Profile retained.");
  }
}


/** API acceptance is distinct from acknowledged terminal release of the requested Profile. */
export function assertProfileStopped(profile,profileId) {
  assert.equal(typeof profileId,"string");assert.ok(profileId);
  assert.equal(profile?.id,profileId,"Stop acknowledgement must identify the requested Profile");
  assert.equal(profile?.status,"stopped","Stop acknowledgement must be terminal stopped");
}

export function assertProfileStopAcknowledged(response,profileId) {
  assert.equal(response?.status,202,"Stop command must return its expected HTTP status");
  assertProfileStopped(response.body?.profile,profileId);
}


async function attemptReleases(operations) {
  const errors=[];
  for(const operation of operations){try{await operation();}catch(error){errors.push(error);}}
  return errors;
}

/** Direct parser fixtures must release diagnostic pipes separately from native exit. */
export async function releaseNativeParserChild({ child, close, observation, normalExitMs = 10000, terminateMs = 5000 }) {
  const exited = () => child.exitCode !== null || child.signalCode !== null;
  async function wait(milliseconds) {
    if (exited()) return true;
    return new Promise(resolve => {
      const finish = result => { clearTimeout(timer); child.off("exit", onExit); resolve(result); };
      const onExit = () => finish(true);
      const timer = setTimeout(() => finish(false), milliseconds);
      child.once("exit", onExit);
    });
  }
  observation.pid = child.pid;
  let failure;
  try {
    if (!exited()) {
      observation.closeStartedAt = new Date().toISOString();
      const started = Date.now();
      try { await close(); }
      catch (error) { observation.closeError = { name: error.name, message: error.message }; }
      observation.closeCommandMs = Date.now() - started;
      assert.ok(await wait(normalExitMs), "Owned parser browser did not exit normally: " + JSON.stringify(observation));
    }
    assert.equal(child.exitCode, 0, "The direct native parser browser must exit successfully");
    assert.equal(child.signalCode, null);
    observation.normalExit = true;
  } catch (error) { failure = error; throw error; }
  finally {
    await releaseNativeResources({ failure, operations: [
      async () => {
        if (!exited()) {
          observation.forcedRecovery = true;
          child.kill();
          assert.ok(await wait(terminateMs), "Owned parser browser termination is unconfirmed");
        }
      },
      () => {
        observation.exitCode = child.exitCode;
        observation.signal = child.signalCode;
        observation.nativeExitConfirmed = exited();
        // Descendants can inherit stderr after the main process exits. This is
        // reader disposal, never evidence that any native process has stopped.
        child.stderr?.destroy();
        child.unref();
        observation.diagnosticReaderDisposed = child.stderr?.destroyed ?? true;
      }
    ] });
  }
}

/** Release a nested parser case independently without deleting its enclosing fixture. */
export async function releaseNativeResources({operations,failure}) {
  const errors=await attemptReleases(operations);
  if(errors.length)throw new AggregateError([...(failure?[failure]:[]),...errors],"Native fixture resource release failed.");
}


let nativeInspectorPromise;

/** A failed launch is not an active Profile Stop action; independently observe its native release. */
export async function assertNativeProfileAbsent(input, { inspect, timeoutMs = 20000, pollIntervalMs = 100 } = {}) {
  if (!inspect) {
    nativeInspectorPromise ??= (async () => {
      const { tsImport } = await import("tsx/esm/api");
      return (await tsImport("../../src/runtime-adapter/profile-inspection.ts", import.meta.url)).inspectChromiumProfile;
    })();
    inspect = await nativeInspectorPromise;
  }
  const observations = [], deadline = Date.now() + timeoutMs;
  do {
    const observation = structuredClone(await inspect(input)); observations.push(observation);
    if (observation?.state === "absent") return observations;
    if (["ambiguous-binding", "directory-unavailable", "unsupported-platform"].includes(observation?.reason)) break;
    await new Promise(done => setTimeout(done, pollIntervalMs));
  } while (Date.now() < deadline);
  assert.fail("Native Profile absence was not confirmed: " + JSON.stringify(observations));
}


/** Close the real producer before observing absence; a lost receipt can precede spawn. */
export async function cleanupNativeApiFixture({ root, prefix, api, failure, retainReason, before = [], after = [], observeRoot = assertNativeFixtureRootAbsent }) {
  await cleanupNativeFixture({ root, prefix, failure, retainReason, operations: [
    ...before,
    () => api?.shutdown(),
    () => observeRoot(root),
    // Forced service disposal is an independent fallback, never graceful-close evidence.
    () => api?.stop(),
    ...after
  ] });
}

/** Read-only task-root evidence, including ambiguous historical directory markers. */
export async function assertNativeFixtureRootAbsent(root, { inspect, timeoutMs = 20000, pollIntervalMs = 100 } = {}) {
  const logical = resolve(root), actual = await realpath(logical), temporary = await realpath(tmpdir());
  assert.equal(dirname(actual).toLowerCase(), temporary.toLowerCase());
  assert.ok(basename(logical).startsWith("maskpilot-") && basename(actual).startsWith("maskpilot-"));
  assert.ok(Number.isFinite(timeoutMs) && timeoutMs > 0 && Number.isFinite(pollIntervalMs) && pollIntervalMs > 0);
  const roots = [...new Set([logical, actual].flatMap(path => [path, path.replaceAll("\\", "/")]))];
  const observe = inspect ?? readNativeFixtureRoots, observations = [], deadline = Date.now() + timeoutMs;
  do {
    let value;
    try { value = structuredClone(await observe(roots)); }
    catch { value = { known: false, pids: [], reason: "process-unavailable" }; }
    observations.push(value);
    const valid = value && typeof value.known === "boolean" && Array.isArray(value.pids) && value.pids.length <= 10000 &&
      value.pids.every(pid => Number.isInteger(pid) && pid > 0);
    if (valid && value.known && value.pids.length === 0) return observations;
    if (!valid || value.reason === "unsupported-platform") break;
    await new Promise(done => setTimeout(done, pollIntervalMs));
  } while (Date.now() < deadline);
  assert.fail("Native fixture-root absence was not confirmed: " + JSON.stringify(observations));
}

const executeNativeFixtureQuery = promisify(execFile);
async function readNativeFixtureRoots(roots) {
  if (process.platform !== "win32") return { known: false, pids: [], reason: "unsupported-platform" };
  const payload = Buffer.from(JSON.stringify({ roots }), "utf8").toString("base64");
  const script = `$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$PSModuleAutoLoadingPreference='None'
Import-Module ([IO.Path]::Combine($PSHOME,'Modules','Microsoft.PowerShell.Utility','Microsoft.PowerShell.Utility.psd1'))
Import-Module ([IO.Path]::Combine($PSHOME,'Modules','CimCmdlets','CimCmdlets.psd1'))
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$fixtureRequest=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${payload}')) | ConvertFrom-Json
$nativeRows=@(Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object {$_.Name -ieq 'chrome.exe'})
$unknownRows=@($nativeRows | Where-Object {!$_.CommandLine -or !$_.ExecutablePath})
$boundRows=@($nativeRows | Where-Object {
  $commandText=$_.CommandLine
  $commandText -and @($fixtureRequest.roots | Where-Object {$commandText.IndexOf($_,[StringComparison]::OrdinalIgnoreCase) -ge 0}).Count -gt 0
})
ConvertTo-Json -InputObject ([PSCustomObject]@{known=($unknownRows.Count -eq 0);pids=@($boundRows | Select-Object -ExpandProperty ProcessId);unknownCount=$unknownRows.Count}) -Compress -Depth 4`;
  const result = await executeNativeFixtureQuery("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
    { windowsHide: true, timeout: 5000, maxBuffer: 1024 * 1024, encoding: "utf8" });
  return JSON.parse(result.stdout.trim());
}
