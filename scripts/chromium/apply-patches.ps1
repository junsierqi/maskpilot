param(
  [string]$ConfigPath = "config/chromium/chromium-paths.local.json",
  [string]$PatchDir = ""
)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "../..")
$fullConfigPath = Join-Path $repoRoot $ConfigPath

if (!(Test-Path -LiteralPath $fullConfigPath)) {
  throw "Missing $ConfigPath. Copy a chromium-paths.*.example.json file to chromium-paths.local.json first."
}

$config = Get-Content -LiteralPath $fullConfigPath -Raw | ConvertFrom-Json
$sourceDir = Resolve-Path -LiteralPath $config.sourceDir
$patchRoot = if ($PatchDir) { $PatchDir } else { $config.patchDir }

if (!(Test-Path -LiteralPath $patchRoot)) {
  throw "Patch dir not found: $patchRoot"
}

$patches = Get-ChildItem -LiteralPath $patchRoot -Filter "*.patch" | Sort-Object Name
if ($patches.Count -eq 0) {
  Write-Host "No patch files found in $patchRoot"
  exit 0
}

Push-Location $sourceDir
try {
  foreach ($patch in $patches) {
    Write-Host "Applying $($patch.FullName)"
    git apply --index $patch.FullName
    if ($LASTEXITCODE -ne 0) {
      throw "Chromium patch apply failed for $($patch.FullName) with exit code $LASTEXITCODE. Earlier patches may already be applied."
    }
  }
}
finally {
  Pop-Location
}
