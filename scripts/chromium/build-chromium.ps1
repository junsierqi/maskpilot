param(
  [string]$ConfigPath = "config/chromium/chromium-paths.local.json"
)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "../..")
$fullConfigPath = Join-Path $repoRoot $ConfigPath

if (!(Test-Path -LiteralPath $fullConfigPath)) {
  throw "Missing $ConfigPath. Copy a chromium-paths.*.example.json file to chromium-paths.local.json first."
}

$config = Get-Content -LiteralPath $fullConfigPath -Raw | ConvertFrom-Json

if (!(Test-Path -LiteralPath $config.sourceDir)) {
  throw "Chromium source dir not found: $($config.sourceDir)"
}

$env:PATH = "$($config.depotToolsDir);$env:PATH"
$env:DEPOT_TOOLS_WIN_TOOLCHAIN = "0"

Push-Location $config.sourceDir
try {
  if (!(Test-Path -LiteralPath $config.buildDir)) {
    gn gen $config.buildDir --args="$($config.gnArgs)"
  }

  autoninja -C $config.buildDir chrome
}
finally {
  Pop-Location
}
