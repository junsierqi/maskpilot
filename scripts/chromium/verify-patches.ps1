param(
  [string]$ConfigPath = "config/chromium/chromium-paths.local.json",
  [string]$PatchDir = "",
  [switch]$Reverse,
  [switch]$Worktree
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
$selectedPatchDir = if ($PatchDir) { $PatchDir } else { $config.patchDir }
if (!$selectedPatchDir) { throw "Missing patchDir in local Chromium config or -PatchDir." }
$patchRoot = Resolve-Path -LiteralPath (Join-Path $repoRoot $selectedPatchDir)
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

  $tempIndex = Join-Path (Get-EngineeringScratchDirectory) ("maskpilot-chromium-index-" + [System.Guid]::NewGuid().ToString("N"))
  $previousIndex = $env:GIT_INDEX_FILE
  $env:GIT_INDEX_FILE = $tempIndex

  try {
    git read-tree HEAD
    if ($LASTEXITCODE -ne 0) {
      throw "Failed to initialize temporary git index from HEAD."
    }

    if ($Worktree) {
      # Replace only queue-owned paths with current worktree content. HEAD supplies
      # file modes without reading or modifying the caller's index.
      $affectedPaths = [System.Collections.Generic.HashSet[string]]::new()
      foreach ($patch in $patches) {
        # Git apply reports the destination path for renames. Read both
        # directions so deleted/renamed source paths are refreshed as well.
        foreach ($direction in @("forward", "reverse")) {
          $statArgs = @("--numstat", "-z")
          if ($direction -eq "reverse") { $statArgs += "--reverse" }
          $stats = @(git apply @statArgs $patch)
          if ($LASTEXITCODE -ne 0) {
            throw "Cannot inspect worktree paths for $patch"
          }
          foreach ($record in ($stats -join "`n").Split([char]0)) {
            if (!$record) { continue }
            $columns = $record.Split([char]9, 3)
            if ($columns.Length -ne 3 -or !$columns[2]) {
              throw "Invalid patch path metadata in $patch"
            }
            [void]$affectedPaths.Add($columns[2])
          }
        }
      }

      $sourceRoot = [System.IO.Path]::GetFullPath($sourceDir).TrimEnd('\', '/') + [System.IO.Path]::DirectorySeparatorChar
      foreach ($path in $affectedPaths) {
        $fullPath = [System.IO.Path]::GetFullPath((Join-Path $sourceDir $path))
        if (!$fullPath.StartsWith($sourceRoot, [System.StringComparison]::OrdinalIgnoreCase)) {
          throw "Patch path is outside the source checkout: $path"
        }
        if (Test-Path -LiteralPath $fullPath) {
          git --literal-pathspecs add --force -- $path
        } else {
          git --literal-pathspecs update-index --force-remove -- $path
        }
        if ($LASTEXITCODE -ne 0) {
          throw "Cannot snapshot worktree path: $path"
        }
      }
    }

    $applyPatches = @($patches)
    $applyArgs = @("--cached", "--whitespace=error-all")
    $label = "clean-index apply"
    if ($Worktree) {
      $label = "worktree snapshot apply"
      if ($Reverse) {
        [array]::Reverse($applyPatches)
        $applyArgs += "--reverse"
        $label = "worktree snapshot reverse"
      }
    }
    foreach ($patch in $applyPatches) {
      Write-Host "Checking $label $patch"
      git apply @applyArgs --check $patch
      if ($LASTEXITCODE -ne 0) {
        throw "git apply $label check failed for $patch"
      }

      git apply @applyArgs $patch
      if ($LASTEXITCODE -ne 0) {
        throw "git apply $label failed for $patch"
      }
    }

    if ($Reverse -and !$Worktree) {
      $reversePatches = @($patches)
      [array]::Reverse($reversePatches)
      foreach ($patch in $reversePatches) {
        Write-Host "Checking clean-index reverse $patch"
        git apply --cached --reverse --check --whitespace=error-all $patch
        if ($LASTEXITCODE -ne 0) {
          throw "git apply --cached --reverse --check failed for $patch"
        }

        git apply --cached --reverse --whitespace=error-all $patch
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
    Remove-Item -LiteralPath ($tempIndex + ".lock") -Force -ErrorAction SilentlyContinue
  }
}
finally {
  Pop-Location
}
