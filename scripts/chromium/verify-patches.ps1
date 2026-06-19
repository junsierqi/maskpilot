param(
  [string]$ConfigPath = "config/chromium/chromium-paths.local.json",
  [string]$PatchDir = "browser/chromium/patchsets/chromium-122",
  [switch]$Reverse,
  [switch]$Worktree
)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "../..")
$fullConfigPath = Join-Path $repoRoot $ConfigPath

if (!(Test-Path -LiteralPath $fullConfigPath)) {
  throw "Missing $ConfigPath. Copy a chromium-paths.*.example.json file to chromium-paths.local.json first."
}

$config = Get-Content -LiteralPath $fullConfigPath -Raw | ConvertFrom-Json
$sourceDir = Resolve-Path -LiteralPath $config.sourceDir
$patchRoot = Resolve-Path -LiteralPath (Join-Path $repoRoot $PatchDir)
$seriesPath = Join-Path $patchRoot "series"

if (!(Test-Path -LiteralPath $seriesPath)) {
  throw "Missing patch series file: $seriesPath"
}

$patches = @(Get-Content -LiteralPath $seriesPath |
  Where-Object { $_.Trim() -and !$_.Trim().StartsWith("#") } |
  ForEach-Object { Join-Path $patchRoot $_.Trim() })

if ($patches.Count -eq 0) {
  Write-Host "No patches listed in $seriesPath"
  exit 0
}

Push-Location $sourceDir
try {
  foreach ($patch in $patches) {
    if (!(Test-Path -LiteralPath $patch)) {
      throw "Patch file listed in series does not exist: $patch"
    }
  }

  if ($Worktree) {
    $worktreePatches = @($patches)
    if ($Reverse) {
      [array]::Reverse($worktreePatches)
    }

    foreach ($patch in $worktreePatches) {
      $mode = if ($Reverse) { "--reverse --check" } else { "--check" }
      Write-Host "Checking worktree $patch $mode"
      if ($Reverse) {
        git apply --reverse --check $patch
      } else {
        git apply --check $patch
      }

      if ($LASTEXITCODE -ne 0) {
        throw "git apply worktree check failed for $patch"
      }
    }

    exit 0
  }

  $tempIndex = Join-Path ([System.IO.Path]::GetTempPath()) ("maskpilot-chromium-index-" + [System.Guid]::NewGuid().ToString("N"))
  $previousIndex = $env:GIT_INDEX_FILE
  $env:GIT_INDEX_FILE = $tempIndex

  try {
    git read-tree HEAD
    if ($LASTEXITCODE -ne 0) {
      throw "Failed to initialize temporary git index from HEAD."
    }

    foreach ($patch in $patches) {
      Write-Host "Checking clean-index apply $patch"
      git apply --cached --check $patch
      if ($LASTEXITCODE -ne 0) {
        throw "git apply --cached --check failed for $patch"
      }

      git apply --cached $patch
      if ($LASTEXITCODE -ne 0) {
        throw "git apply --cached failed for $patch"
      }
    }

    if ($Reverse) {
      $reversePatches = @($patches)
      [array]::Reverse($reversePatches)
      foreach ($patch in $reversePatches) {
        Write-Host "Checking clean-index reverse $patch"
        git apply --cached --reverse --check $patch
        if ($LASTEXITCODE -ne 0) {
          throw "git apply --cached --reverse --check failed for $patch"
        }

        git apply --cached --reverse $patch
        if ($LASTEXITCODE -ne 0) {
          throw "git apply --cached --reverse failed for $patch"
        }
      }
    }
  }
  finally {
    if ($previousIndex) {
      $env:GIT_INDEX_FILE = $previousIndex
    } else {
      Remove-Item Env:GIT_INDEX_FILE -ErrorAction SilentlyContinue
    }
    Remove-Item -LiteralPath $tempIndex -Force -ErrorAction SilentlyContinue
  }
}
finally {
  Pop-Location
}
