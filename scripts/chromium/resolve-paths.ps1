param(
  [string]$ConfigPath = "config/chromium/chromium-paths.local.json"
)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "../..")
$fullConfigPath = Join-Path $repoRoot $ConfigPath

if (!(Test-Path -LiteralPath $fullConfigPath)) {
  $example = Join-Path $repoRoot "config/chromium/chromium-paths.windows.example.json"
  throw "Missing $ConfigPath. Copy $example to $fullConfigPath and edit local paths."
}

$config = Get-Content -LiteralPath $fullConfigPath -Raw | ConvertFrom-Json

[PSCustomObject]@{
  RepoRoot = $repoRoot.Path
  SourceMode = $config.sourceMode
  SourceRoot = $config.sourceRoot
  SourceDir = $config.sourceDir
  BuildDir = $config.buildDir
  DistDir = $config.distDir
  PatchDir = $config.patchDir
  OverlayDir = $config.overlayDir
  DepotToolsDir = $config.depotToolsDir
  TargetOs = $config.targetOs
  TargetCpu = $config.targetCpu
  GnArgs = $config.gnArgs
} | Format-List
