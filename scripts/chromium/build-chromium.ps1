param(
  [string]$ConfigPath = "config/chromium/chromium-paths.local.json",
  [switch]$Offline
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

if (!(Test-Path -LiteralPath $config.depotToolsDir)) {
  throw "depot_tools not found: $($config.depotToolsDir)"
}

$previousPath = $env:PATH
$previousToolchain = $env:DEPOT_TOOLS_WIN_TOOLCHAIN
$locationPushed = $false
try {
  $env:PATH = "$($config.depotToolsDir);$env:PATH"
  $env:DEPOT_TOOLS_WIN_TOOLCHAIN = "0"
  Push-Location $config.sourceDir
  $locationPushed = $true

  if (!(Test-Path -LiteralPath $config.buildDir)) {
    gn gen $config.buildDir --args="$($config.gnArgs)"
    if ($LASTEXITCODE -ne 0) {
      throw "Chromium GN generation failed with exit code $LASTEXITCODE."
    }
  }

  $buildArgs = @("-C", $config.buildDir, "chrome")
  if ($Offline) { $buildArgs = @("--offline") + $buildArgs }
  autoninja @buildArgs
  if ($LASTEXITCODE -ne 0) {
    throw "Chromium build failed with exit code $LASTEXITCODE."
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
