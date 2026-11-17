import assert from "node:assert/strict";
import { realpath } from "node:fs/promises";
import { runNativeObservationCommand } from "./native-command.mjs";

/** Observe only controlled renderer snapshots scoped to this fixture and executable. */
export async function readRendererConfigurationSwitches({ root, executablePath, profileId }) {
  assert.equal(process.platform, "win32");
  const canonicalRoot = await realpath(root);
  const script = String.raw`
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class MaskPilotTestChildArguments {
  [DllImport("shell32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr CommandLineToArgvW(string text, out int count);
  [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr pointer);
  public static string[] Read(string text) {
    int count; IntPtr memory=CommandLineToArgvW(text,out count);
    if(memory==IntPtr.Zero) throw new InvalidOperationException("Native argument observation unavailable.");
    try { string[] values=new string[count]; for(int i=0;i<count;i++) values[i]=Marshal.PtrToStringUni(Marshal.ReadIntPtr(memory,i*IntPtr.Size)); return values; }
    finally {LocalFree(memory);}
  }
}
'@
function Normalize-OwnedPath([string]$path) {
  if ($path.StartsWith('\\?\UNC\',[StringComparison]::OrdinalIgnoreCase)) { $path='\\'+$path.Substring(8) }
  elseif ($path.StartsWith('\\?\',[StringComparison]::OrdinalIgnoreCase)) { $path=$path.Substring(4) }
  return [IO.Path]::GetFullPath($path)
}
$roots = @($env:MASKPILOT_TEST_CHILD_ROOT,$env:MASKPILOT_TEST_CHILD_CANONICAL_ROOT) | ForEach-Object { (Normalize-OwnedPath $_).TrimEnd('\','/') + [IO.Path]::DirectorySeparatorChar }
$values = @(Get-CimInstance -ClassName Win32_Process -ErrorAction Stop | Where-Object { $_.ExecutablePath -and $_.ExecutablePath.Equals($env:MASKPILOT_TEST_CHILD_EXECUTABLE,[StringComparison]::OrdinalIgnoreCase) } | ForEach-Object {
  $arguments = [MaskPilotTestChildArguments]::Read($_.CommandLine)
  if (($arguments -contains '--type=renderer') -and ($arguments -contains ('--maskpilot-profile-id=' + $env:MASKPILOT_TEST_CHILD_PROFILE))) {
    $path = @($arguments | Where-Object { $_.StartsWith('--maskpilot-runtime-config=') })
    $snapshot = @($arguments | Where-Object { $_.StartsWith('--maskpilot-renderer-config=') })
    $contained = $false
    if ($path.Count -eq 1) { $configuration=Normalize-OwnedPath $path[0].Substring('--maskpilot-runtime-config='.Length); foreach($root in $roots) { if($configuration.StartsWith($root,[StringComparison]::OrdinalIgnoreCase)) {$contained=$true} } }
    if ($path.Count -eq 1 -and $snapshot.Count -eq 1 -and $contained) {
      $snapshot[0].Substring('--maskpilot-renderer-config='.Length)
    }
  }
})
ConvertTo-Json -InputObject @($values) -Compress -Depth 5
`;
  const output = await runNativeObservationCommand("powershell", ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script,"utf16le").toString("base64")], {
    env: { ...process.env, MASKPILOT_TEST_CHILD_ROOT: root, MASKPILOT_TEST_CHILD_CANONICAL_ROOT: canonicalRoot, MASKPILOT_TEST_CHILD_EXECUTABLE: executablePath, MASKPILOT_TEST_CHILD_PROFILE: profileId },
    encoding: "utf8", windowsHide: true, timeout: 15000, maxBuffer: 2 * 1024 * 1024
  });
  const values = JSON.parse(output.replace(/^\uFEFF/u,""));
  assert.ok(Array.isArray(values) && values.length > 0 && values.length < 64, "Controlled native renderer configuration must be observable.");
  for (const value of values) assert.ok(typeof value === "string" && value.length < 1024 * 1024);
  return values;
}
