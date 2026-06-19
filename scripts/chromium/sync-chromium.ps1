param(
  [string]$ConfigPath = "config/chromium/chromium-paths.local.json"
)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "../..")
$fullConfigPath = Join-Path $repoRoot $ConfigPath

if (!(Test-Path -LiteralPath $fullConfigPath)) {
  throw "Missing $ConfigPath. Copy config/chromium/chromium-paths.windows.example.json to chromium-paths.local.json first."
}

$config = Get-Content -LiteralPath $fullConfigPath -Raw | ConvertFrom-Json

if (!(Test-Path -LiteralPath $config.depotToolsDir)) {
  throw "depot_tools not found: $($config.depotToolsDir)."
}

if (!(Test-Path -LiteralPath $config.sourceDir)) {
  throw "Chromium source dir not found: $($config.sourceDir). Run fetch-chromium.ps1 first."
}

$env:PATH = "$($config.depotToolsDir);$env:PATH"
$env:DEPOT_TOOLS_WIN_TOOLCHAIN = "0"

Push-Location $config.sourceDir
try {
  gclient sync
}
finally {
  Pop-Location
}
