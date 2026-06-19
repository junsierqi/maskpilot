param(
  [string]$ConfigPath = "config/chromium/chromium-paths.local.json",
  [switch]$CanvasNative,
  [switch]$CanvasFloat,
  [switch]$WebGlNative,
  [switch]$FontsNative,
  [switch]$WorkerNative
)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "../..")
$fullConfigPath = Join-Path $repoRoot $ConfigPath

if (!(Test-Path -LiteralPath $fullConfigPath)) {
  throw "Missing $ConfigPath. Copy a chromium-paths.*.example.json file to chromium-paths.local.json first."
}

$config = Get-Content -LiteralPath $fullConfigPath -Raw | ConvertFrom-Json
$chromePath = Join-Path $config.buildDir "chrome.exe"

if (!(Test-Path -LiteralPath $chromePath)) {
  throw "Chromium build output not found: $chromePath"
}

Push-Location $repoRoot
try {
  $nodeArgs = @("scripts/chromium/verify-runtime.mjs", $chromePath)
  if ($CanvasNative) {
    $nodeArgs += "--canvas-native"
  }
  if ($CanvasFloat) {
    $nodeArgs += "--canvas-float"
  }
  if ($WebGlNative) {
    $nodeArgs += "--webgl-native"
  }
  if ($FontsNative) {
    $nodeArgs += "--fonts-native"
  }
  if ($WorkerNative) {
    $nodeArgs += "--worker-native"
  }
  node @nodeArgs
  if ($LASTEXITCODE -ne 0) {
    throw "Chromium runtime verification failed."
  }
}
finally {
  Pop-Location
}
