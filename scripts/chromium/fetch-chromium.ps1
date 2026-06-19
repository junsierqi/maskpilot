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
  throw "depot_tools not found: $($config.depotToolsDir). Install depot_tools first and set depotToolsDir."
}

if (!(Test-Path -LiteralPath $config.sourceRoot)) {
  New-Item -ItemType Directory -Path $config.sourceRoot | Out-Null
}

$env:PATH = "$($config.depotToolsDir);$env:PATH"
$env:DEPOT_TOOLS_WIN_TOOLCHAIN = "0"

Push-Location $config.sourceRoot
try {
  if (Test-Path -LiteralPath (Join-Path $config.sourceRoot "src")) {
    throw "Chromium src already exists at $($config.sourceDir). Use sync-chromium.ps1 instead."
  }

  fetch chromium
}
finally {
  Pop-Location
}
