param(
  [string]$ConfigPath = "config/chromium/chromium-paths.local.json",
  [string]$OutputDir = ""
)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "../..")
. (Join-Path $PSScriptRoot '../artifacts/engineering-output.ps1')
$fullConfigPath = Join-Path $repoRoot $ConfigPath

if (!(Test-Path -LiteralPath $fullConfigPath)) {
  throw "Missing $ConfigPath. Copy a chromium-paths.*.example.json file to chromium-paths.local.json first."
}

$config = Get-Content -LiteralPath $fullConfigPath -Raw | ConvertFrom-Json
$sourceDir = Resolve-Path -LiteralPath $config.sourceDir
$targetDir = Get-EngineeringOutputPath $(if ($OutputDir) { $OutputDir } else { 'artifacts/evidence/patch-exports' })

if (!(Test-Path -LiteralPath $targetDir)) {
  New-Item -ItemType Directory -Path $targetDir | Out-Null
}
$targetDir = (Resolve-Path -LiteralPath $targetDir).Path

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$exportId = [System.Guid]::NewGuid().ToString("N")
$patchFile = Join-Path $targetDir "maskpilot-$timestamp-$exportId.patch"
$exportSucceeded = $false

$previousTemporaryEnvironment = $null
Push-Location $sourceDir
try {
  $previousTemporaryEnvironment = Set-EngineeringTemporaryEnvironment
  git diff --binary --output=$patchFile
  if ($LASTEXITCODE -ne 0) {
    throw "Chromium patch export failed with exit code $LASTEXITCODE."
  }
  $exportSucceeded = $true
  Write-Host "Exported patch to $patchFile"
}
finally {
  Restore-EngineeringTemporaryEnvironment $previousTemporaryEnvironment
  Pop-Location
  if (!$exportSucceeded) {
    Remove-Item -LiteralPath $patchFile -Force -ErrorAction SilentlyContinue
  }
}
