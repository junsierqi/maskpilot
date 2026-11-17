import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { cpus } from "node:os";
import { createServer } from "node:net";

const execute = promisify(execFile);

/** Keep the selected port reserved until its immediately preceding configuration acknowledgement. */
export async function prepareCapacityPort(prepare) {
  const server = createServer();
  await new Promise((done, reject) => { server.once("error", reject); server.listen(0, "127.0.0.1", done); });
  const port = server.address().port;
  try { await prepare(port); return port; }
  finally { await new Promise((done, reject) => server.close(error => error ? reject(error) : done())); }
}

export function capacityConfiguration(env) {
  assert.equal(env.MASKPILOT_CAPACITY_RUN, "1", "Capacity acceptance must be explicitly enabled");
  const integer = (key, fallback, min, max) => {
    const raw = env[key] ?? String(fallback);
    assert.match(raw, /^(0|[1-9]\d*)$/u, `${key} must be an integer`);
    const value = Number(raw);
    assert.ok(Number.isSafeInteger(value) && value >= min && value <= max, `${key} exceeds the fixture bounds`);
    return value;
  };
  const trial = env.MASKPILOT_CAPACITY_TRIAL === "1";
  const profiles = integer("MASKPILOT_CAPACITY_PROFILES", 16, 2, 16);
  const soakSeconds = integer("MASKPILOT_CAPACITY_SOAK_SECONDS", 1800, trial ? 15 : 1800, 7200);
  const settleSeconds = integer("MASKPILOT_CAPACITY_SETTLE_SECONDS", 30, trial ? 1 : 15, 120);
  const intervalSeconds = integer("MASKPILOT_CAPACITY_INTERVAL_SECONDS", 15, 5, 60);
  for (const key of ["MASKPILOT_CAPACITY_CHROMIUM_122", "MASKPILOT_CAPACITY_CHROMIUM_149"])
    assert.ok(typeof env[key] === "string" && env[key].length > 0, `Select ${key}`);
  return { trial, profiles, soakSeconds, settleSeconds, intervalSeconds,
    levels: [...new Set([2, 4, 8, 16].filter(value => value <= profiles).concat(profiles))],
    executables: { 122: env.MASKPILOT_CAPACITY_CHROMIUM_122, 149: env.MASKPILOT_CAPACITY_CHROMIUM_149 } };
}

export async function mapCapacity(values, concurrency, action) {
  assert.ok(Number.isInteger(concurrency) && concurrency >= 1 && concurrency <= 16);
  const results = new Array(values.length), errors = [];
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, values.length) }, async () => {
    for (;;) {
      const index = cursor++;
      if (index >= values.length) return;
      try { results[index] = await action(values[index], index); }
      catch (error) { errors.push(error); }
    }
  }));
  if (errors.length) throw new AggregateError(errors, "Capacity operations failed; all admitted operations were settled");
  return results;
}

export function latencySummary(values) {
  assert.ok(values.length > 0 && values.every(value => Number.isFinite(value) && value >= 0));
  const sorted = [...values].sort((a, b) => a - b);
  const quantile = q => sorted[Math.max(0, Math.ceil(q * sorted.length) - 1)];
  return { count: sorted.length, p50Ms: quantile(.5), p95Ms: quantile(.95), maxMs: sorted.at(-1) };
}

export function steadyResourceSummary(samples) {
  assert.ok(samples.length >= 4, "Sustained resource comparison needs four real samples");
  for (const sample of samples) {
    assert.equal(sample.known, true, "Unknown resource observation cannot prove capacity");
    for (const key of ["privateBytes", "workingSetBytes", "handles", "processes", "freePhysicalBytes"])
      assert.ok(Number.isFinite(sample[key]) && sample[key] >= 0, `Invalid ${key} resource sample`);
    assert.ok(sample.processes > 0 && sample.handles > 0, "An empty inventory is not active-browser resource evidence");
  }
  const width = Math.max(1, Math.floor(samples.length / 4));
  const median = (rows, key) => [...rows.map(row => row[key])].sort((a, b) => a - b)[Math.floor(rows.length / 2)];
  const first = samples.slice(0, width), last = samples.slice(-width);
  return { samples: samples.length,
    privateGrowthBytes: median(last, "privateBytes") - median(first, "privateBytes"),
    handleGrowth: median(last, "handles") - median(first, "handles"),
    peakPrivateBytes: Math.max(...samples.map(row => row.privateBytes)),
    peakWorkingSetBytes: Math.max(...samples.map(row => row.workingSetBytes)),
    peakProcesses: Math.max(...samples.map(row => row.processes)),
    minimumFreePhysicalBytes: Math.min(...samples.map(row => row.freePhysicalBytes)) };
}

/** Read only the test sidecar, its children, and native roots bound to this test directory. */
export async function observeCapacityResources(root, sidecarPid) {
  assert.equal(process.platform, "win32", "Current resource sampler is Windows-only");
  assert.ok(Number.isSafeInteger(sidecarPid) && sidecarPid > 0);
  const input = Buffer.from(JSON.stringify({ root, sidecarPid }), "utf8").toString("base64");
  const script = `$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$inputData=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${input}')) | ConvertFrom-Json
$rows=@(Get-CimInstance Win32_Process -ErrorAction Stop)
$ids=[Collections.Generic.HashSet[int]]::new()
$null=$ids.Add([int]$inputData.sidecarPid)
foreach($row in $rows){if($row.Name -ieq 'chrome.exe' -and $row.CommandLine -and $row.CommandLine.IndexOf($inputData.root,[StringComparison]::OrdinalIgnoreCase) -ge 0){$null=$ids.Add([int]$row.ProcessId)}}
do{$added=$false;foreach($row in $rows){if($ids.Contains([int]$row.ParentProcessId) -and $row.ProcessId -ne $PID){if($ids.Add([int]$row.ProcessId)){$added=$true}}}}while($added)
$metrics=@();foreach($processId in $ids){try{$p=Get-Process -Id $processId -ErrorAction Stop;$metrics+=@{pid=$processId;startedAt=$p.StartTime.ToUniversalTime().ToString('o');privateBytes=[double]$p.PrivateMemorySize64;workingSetBytes=[double]$p.WorkingSet64;handles=$p.HandleCount;cpuMs=$p.TotalProcessorTime.TotalMilliseconds}}catch{if(Get-Process -Id $processId -ErrorAction SilentlyContinue){throw}}}
$os=Get-CimInstance Win32_OperatingSystem -ErrorAction Stop
ConvertTo-Json -InputObject @{known=$true;at=[DateTime]::UtcNow.ToString('o');freePhysicalBytes=([double]$os.FreePhysicalMemory*1024);totalPhysicalBytes=([double]$os.TotalVisibleMemorySize*1024);rows=$metrics} -Depth 4 -Compress`;
  const result = await execute("powershell.exe", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
    { windowsHide: true, timeout: 10000, maxBuffer: 1024 * 1024, encoding: "utf8" });
  const value = JSON.parse(result.stdout.trim());
  assert.equal(value.known, true); assert.ok(Array.isArray(value.rows) && value.rows.some(row => row.pid === sidecarPid));
  return { ...value, logicalProcessors: cpus().length, processes: value.rows.length,
    privateBytes: value.rows.reduce((sum, row) => sum + row.privateBytes, 0),
    workingSetBytes: value.rows.reduce((sum, row) => sum + row.workingSetBytes, 0),
    handles: value.rows.reduce((sum, row) => sum + row.handles, 0) };
}
