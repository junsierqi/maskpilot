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

$previousPath = $env:PATH
$previousToolchain = $env:DEPOT_TOOLS_WIN_TOOLCHAIN
$locationPushed = $false
try {
  $env:PATH = "$($config.depotToolsDir);$env:PATH"
  $env:DEPOT_TOOLS_WIN_TOOLCHAIN = "0"
  Push-Location $config.sourceDir
  $locationPushed = $true
  gclient sync
  if ($LASTEXITCODE -ne 0) {
    throw "Chromium sync failed with exit code $LASTEXITCODE."
  }
}
finally {
  if ($locationPushed) { Pop-Location }
  $env:PATH = $previousPath
  if ($null -eq $previousToolchain) {
    Remove-Item Env:DEPOT_TOOLS_WIN_TOOLCHAIN -ErrorAction SilentlyContinue
  } else {
    $env:DEPOT_TOOLS_WIN_TOOLCHAIN = $previousToolchain
  }
}
