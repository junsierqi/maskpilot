import { execFile } from "node:child_process";
import { lstat, realpath, stat } from "node:fs/promises";
import { basename, isAbsolute, join, resolve } from "node:path";
import { promisify } from "node:util";
import { inspectRuntimeProfileDirectory } from "./profile-directory.js";
import { chromiumProcessEnvironment } from "./chromium-environment.js";
import type { RuntimeProfileInspection } from "./model.js";

interface ProcessMetadata { readonly pid: number; readonly executablePath: string | null; readonly arguments: readonly string[] | null }
const execute = promisify(execFile);

/** Read-only evidence. No process is adopted, signalled or stopped by this capability. */
export async function inspectChromiumProfile(input: {
  readonly profileId: string; readonly executablePath?: string; readonly userDataRoot: string;
}, dependencies: { readonly platform?: NodeJS.Platform; readonly readProcesses?: (name: string) => Promise<readonly ProcessMetadata[]> } = {}): Promise<RuntimeProfileInspection> {
  const unavailable = (reason: RuntimeProfileInspection["reason"]): RuntimeProfileInspection => ({ state: "unavailable", source: "native-process-list", reason });
  if ((dependencies.platform ?? process.platform) !== "win32") return unavailable("unsupported-platform");
  let directory: string, executable: string;
  try {
    if (!input.executablePath) return unavailable("directory-unavailable");
    executable = await realpath(resolve(input.executablePath));
    if (!(await stat(executable)).isFile()) return unavailable("directory-unavailable");
    directory = await inspectRuntimeProfileDirectory(input);
  } catch { return unavailable("directory-unavailable"); }
  return inspectResolvedChromiumProfile(input.profileId, executable, directory, dependencies);
}

/** Used only after the caller verifies the exact transfer-stage ownership markers. */
export async function inspectChromiumProfileAtDirectory(input: {
  readonly profileId: string; readonly executablePath: string; readonly directory: string;
}, dependencies: { readonly platform?: NodeJS.Platform; readonly readProcesses?: (name: string) => Promise<readonly ProcessMetadata[]> } = {}): Promise<RuntimeProfileInspection> {
  const unavailable = (reason: RuntimeProfileInspection["reason"]): RuntimeProfileInspection => ({ state: "unavailable", source: "native-process-list", reason });
  if ((dependencies.platform ?? process.platform) !== "win32") return unavailable("unsupported-platform");
  try {
    const executable = await realpath(resolve(input.executablePath));
    const directory = await realpath(resolve(input.directory));
    const info = await lstat(input.directory);
    if (!(await stat(executable)).isFile() || !info.isDirectory() || info.isSymbolicLink()) return unavailable("directory-unavailable");
    return inspectResolvedChromiumProfile(input.profileId, executable, directory, dependencies);
  } catch { return unavailable("directory-unavailable"); }
}

async function inspectResolvedChromiumProfile(expectedProfileId: string, executable: string, directory: string,
  dependencies: { readonly readProcesses?: (name: string) => Promise<readonly ProcessMetadata[]> }): Promise<RuntimeProfileInspection> {
  const unavailable = (reason: RuntimeProfileInspection["reason"]): RuntimeProfileInspection => ({ state: "unavailable", source: "native-process-list", reason });
  try {
    const rows = await (dependencies.readProcesses ?? readWindowsProcesses)(basename(executable));
    if (!Array.isArray(rows) || rows.length > 10000) return unavailable("process-unavailable");
    let active = false;
    for (const row of rows) {
      if (!row || !Number.isInteger(row.pid) || row.pid <= 0 || typeof row.executablePath !== "string" || !row.executablePath
          || !Array.isArray(row.arguments) || row.arguments.length === 0 || row.arguments.length > 4096 || !row.arguments.every((value: unknown) => typeof value === "string")) return unavailable("process-unavailable");
      if (switchValue(row.arguments, "type") !== undefined) continue;
      const profileId = switchValue(row.arguments, "maskpilot-profile-id"), path = switchValue(row.arguments, "user-data-dir");
      if (!path || !isAbsolute(path)) {
        if (profileId === expectedProfileId) return unavailable("ambiguous-binding");
        continue;
      }
      let actualDirectory: string;
      try { actualDirectory = await realpath(path); }
      catch {
        if (profileId === expectedProfileId || identity(resolve(path)) === identity(directory)) return unavailable("ambiguous-binding");
        continue;
      }
      if (identity(actualDirectory) !== identity(directory)) {
        if (profileId === expectedProfileId) return unavailable("ambiguous-binding");
        continue;
      }
      const actualExecutable = await realpath(row.executablePath);
      if (identity(actualExecutable) !== identity(executable) || profileId !== expectedProfileId) return unavailable("ambiguous-binding");
      active = true;
    }
    return { state: active ? "active" : "absent", source: "native-process-list" };
  } catch { return unavailable("process-unavailable"); }
}

function identity(path: string): string { return path.toLowerCase(); }
function switchValue(args: readonly string[], name: string): string | undefined {
  let value: string | undefined;
  for (let index = 1; index < args.length; index++) {
    const argument = args[index], normalized = argument.toLowerCase();
    if (argument === "--") break;
    if (normalized === `--${name}`) value = args[index + 1] ?? "";
    else if (normalized.startsWith(`--${name}=`)) value = argument.slice(name.length + 3);
  }
  return value;
}

async function readWindowsProcesses(name: string): Promise<readonly ProcessMetadata[]> {
  // Only base64 data is embedded in the fixed script; paths/IDs are never executable shell text.
  const request = Buffer.from(JSON.stringify({ name }), "utf8").toString("base64");
  const script = `$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
$PSModuleAutoLoadingPreference='None'
Import-Module ([IO.Path]::Combine($PSHOME,'Modules','Microsoft.PowerShell.Utility','Microsoft.PowerShell.Utility.psd1'))
Import-Module ([IO.Path]::Combine($PSHOME,'Modules','CimCmdlets','CimCmdlets.psd1'))
[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
$request=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${request}')) | ConvertFrom-Json
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class MaskPilotRuntimeArguments {
  [DllImport("shell32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr CommandLineToArgvW(string text, out int count);
  [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr memory);
  public static string[] Read(string text) {
    if (String.IsNullOrEmpty(text)) return null;
    int count; IntPtr memory=CommandLineToArgvW(text,out count);
    if(memory==IntPtr.Zero) throw new InvalidOperationException("Native argument parsing unavailable.");
    try { string[] values=new string[count]; for(int i=0;i<count;i++) values[i]=Marshal.PtrToStringUni(Marshal.ReadIntPtr(memory,i*IntPtr.Size)); return values; }
    finally { LocalFree(memory); }
  }
}
'@
$rows=@(Get-CimInstance -ClassName Win32_Process -ErrorAction Stop | Where-Object {$_.Name -ieq $request.name -or ($_.CommandLine -and $_.CommandLine.IndexOf('--maskpilot-profile-id',[StringComparison]::OrdinalIgnoreCase) -ge 0)} | ForEach-Object {
  $arguments=[MaskPilotRuntimeArguments]::Read($_.CommandLine)
  $profileSwitch=@($arguments | Where-Object {$_ -imatch '^--maskpilot-profile-id(?:=|$)'}).Count -gt 0
  if($_.Name -ieq $request.name -or $profileSwitch) {[PSCustomObject]@{pid=$_.ProcessId;executablePath=$_.ExecutablePath;arguments=$arguments}}
})
ConvertTo-Json -InputObject $rows -Compress -Depth 6`;
  const systemRoot = process.env.SystemRoot;
  if (!systemRoot || !isAbsolute(systemRoot)) throw new Error("Windows process inspection dependency is unavailable.");
  const result = await execute(join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")],
    { windowsHide: true, timeout: 5000, maxBuffer: 4 * 1024 * 1024, encoding: "utf8", env: chromiumProcessEnvironment() });
  return JSON.parse(result.stdout.trim()) as readonly ProcessMetadata[];
}
