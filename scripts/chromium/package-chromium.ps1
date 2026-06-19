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

if (!(Test-Path -LiteralPath $config.distDir)) {
  New-Item -ItemType Directory -Path $config.distDir | Out-Null
}

switch ($config.targetOs) {
  "win" {
    $sourceBinary = Join-Path $config.buildDir "chrome.exe"
    $targetDir = Join-Path $config.distDir "win64-dev"
    if (!(Test-Path -LiteralPath $sourceBinary)) {
      throw "chrome.exe not found: $sourceBinary. Build Chromium first."
    }
    if (!(Test-Path -LiteralPath $targetDir)) {
      New-Item -ItemType Directory -Path $targetDir | Out-Null
    }
    Copy-Item -LiteralPath $sourceBinary -Destination (Join-Path $targetDir "chrome.exe") -Force
  }
  "linux" {
    $sourceBinary = Join-Path $config.buildDir "chrome"
    $targetDir = Join-Path $config.distDir "linux-dev"
    if (!(Test-Path -LiteralPath $sourceBinary)) {
      throw "chrome binary not found: $sourceBinary. Build Chromium first."
    }
    if (!(Test-Path -LiteralPath $targetDir)) {
      New-Item -ItemType Directory -Path $targetDir | Out-Null
    }
    Copy-Item -LiteralPath $sourceBinary -Destination (Join-Path $targetDir "chrome") -Force
  }
  "mac" {
    $sourceApp = Join-Path $config.buildDir "Chromium.app"
    $targetDir = Join-Path $config.distDir "macos-dev"
    $targetApp = Join-Path $targetDir "Chromium.app"
    if (!(Test-Path -LiteralPath $sourceApp)) {
      throw "Chromium.app not found: $sourceApp. Build Chromium first."
    }
    if (!(Test-Path -LiteralPath $targetDir)) {
      New-Item -ItemType Directory -Path $targetDir | Out-Null
    }
    if (Test-Path -LiteralPath $targetApp) {
      Remove-Item -LiteralPath $targetApp -Recurse -Force
    }
    Copy-Item -LiteralPath $sourceApp -Destination $targetApp -Recurse -Force
  }
  default {
    throw "Unsupported targetOs: $($config.targetOs)"
  }
}

Write-Host "Packaged Chromium to $targetDir"
