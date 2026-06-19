param(
  [string]$ConfigPath = "config/chromium/chromium-paths.local.json",
  [string]$OutputDir = ""
)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "../..")
$fullConfigPath = Join-Path $repoRoot $ConfigPath

if (!(Test-Path -LiteralPath $fullConfigPath)) {
  throw "Missing $ConfigPath. Copy a chromium-paths.*.example.json file to chromium-paths.local.json first."
}

$config = Get-Content -LiteralPath $fullConfigPath -Raw | ConvertFrom-Json
$sourceDir = Resolve-Path -LiteralPath $config.sourceDir
$targetDir = if ($OutputDir) { $OutputDir } else { $config.patchDir }

if (!(Test-Path -LiteralPath $targetDir)) {
  New-Item -ItemType Directory -Path $targetDir | Out-Null
}

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$patchFile = Join-Path $targetDir "maskpilot-$timestamp.patch"

Push-Location $sourceDir
try {
  git diff --binary > $patchFile
  Write-Host "Exported patch to $patchFile"
}
finally {
  Pop-Location
}
