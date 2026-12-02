param(
  [string]$ConfigPath = "config/chromium/chromium-paths.local.json",
  [switch]$SkipRuntimeProbe
)

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "../..")).Path
. (Join-Path $PSScriptRoot '../artifacts/engineering-output.ps1')
$nodeExecutable = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source

function Read-CompletedToolLog([string]$Path) {
  $stream = [IO.File]::Open($Path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
  try {
    $reader = [IO.StreamReader]::new($stream)
    try { return $reader.ReadToEnd() }
    finally { $reader.Dispose() }
  }
  finally { $stream.Dispose() }
}

function Invoke-PackageNode([string[]]$NativeArguments) {
  $stdoutPath = New-EngineeringTemporaryFile
  $stderrPath = New-EngineeringTemporaryFile
  $previousTemporaryEnvironment = Set-EngineeringTemporaryEnvironment
  try {
    $quoted = foreach ($argument in $NativeArguments) {
      if ($argument -match '[\s"]' -or $argument.Length -eq 0) {
        '"' + (($argument -replace '(\\*)"', '$1$1\"') -replace '(\\+)$', '$1$1') + '"'
      } else { $argument }
    }
    $native = Start-Process -FilePath $nodeExecutable -ArgumentList ($quoted -join ' ') -WindowStyle Hidden -Wait -PassThru -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath
    [Console]::Out.Write((Read-CompletedToolLog $stdoutPath))
    [Console]::Error.Write((Read-CompletedToolLog $stderrPath))
    return $native.ExitCode
  }
  finally {
    Restore-EngineeringTemporaryEnvironment $previousTemporaryEnvironment
    Remove-Item -LiteralPath $stdoutPath, $stderrPath -Force -ErrorAction SilentlyContinue
  }
}

function Resolve-RepositoryPath([string]$Value) {
  if ([string]::IsNullOrWhiteSpace($Value)) { throw "Chromium package paths must be nonempty." }
  if ([IO.Path]::IsPathRooted($Value)) { return [IO.Path]::GetFullPath($Value) }
  return [IO.Path]::GetFullPath((Join-Path $repoRoot $Value))
}

$fullConfigPath = Resolve-RepositoryPath $ConfigPath

if (!(Test-Path -LiteralPath $fullConfigPath)) {
  throw "Missing $ConfigPath. Copy a chromium-paths.*.example.json file to chromium-paths.local.json first."
}

$config = Get-Content -LiteralPath $fullConfigPath -Raw | ConvertFrom-Json
$config.buildDir = Resolve-RepositoryPath $config.buildDir
$config.distDir = Get-EngineeringOutputPath $config.distDir

function Assert-PackageTarget([string]$Target) {
  $Target = [IO.Path]::GetFullPath($Target)
  $prefix = $config.distDir.TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
  if (!$Target.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw "Package target escaped the configured distribution directory."
  }
  $guardArgs = @((Join-Path $PSScriptRoot "assert-package-roots.mjs"), $Target, $config.buildDir)
  if ($config.sourceDir) { $guardArgs += Resolve-RepositoryPath $config.sourceDir }
  $guardExit = Invoke-PackageNode $guardArgs
  if ($guardExit -ne 0) { throw "Package target path validation failed; protected roots were not changed." }
  $ancestor = [IO.DirectoryInfo]::new($Target)
  while ($ancestor) {
    if ($ancestor.Exists -and (($ancestor.Attributes -band [IO.FileAttributes]::ReparsePoint) -ne 0)) {
      throw "Package target must not traverse a reparse point."
    }
    $ancestor = $ancestor.Parent
  }
  if (Test-Path -LiteralPath $Target) {
    if (!(Test-Path -LiteralPath $Target -PathType Container)) { throw "Package target is not a directory." }
    if (Get-ChildItem -LiteralPath $Target -Force -Recurse -Attributes ReparsePoint | Select-Object -First 1) {
      throw "Package target contains a reparse point; existing data was not removed."
    }
  }
}

function Assert-PackageNotRunning([string]$Target) {
  if ($config.targetOs -ne "win") { return }
  $prefix = $Target + [IO.Path]::DirectorySeparatorChar
  $active = Get-CimInstance Win32_Process -ErrorAction Stop | Where-Object {
    $_.ExecutablePath -and $_.ExecutablePath.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)
  } | Select-Object -First 1
  if ($active) { throw "Packaged Chromium is running. Stop its Profiles before packaging." }
}

function Initialize-PackageDirectory([string]$Target) {
  Assert-PackageTarget $Target
  Assert-PackageNotRunning $Target
  $staging = $Target + ".stage-" + [Guid]::NewGuid().ToString("N")
  Assert-PackageTarget $staging
  [IO.Directory]::CreateDirectory($staging) | Out-Null
  return $staging
}

function Publish-PackageDirectory([string]$Staging, [string]$Target) {
  Assert-PackageTarget $Target
  Assert-PackageTarget $Staging
  Assert-PackageNotRunning $Target
  $backup = $Target + ".previous-" + [Guid]::NewGuid().ToString("N")
  Assert-PackageTarget $backup
  if (Test-Path -LiteralPath $Target) { Move-Item -LiteralPath $Target -Destination $backup }
  try { Move-Item -LiteralPath $Staging -Destination $Target }
  catch {
    $publishError = $_
    try {
      if ((Test-Path -LiteralPath $backup) -and !(Test-Path -LiteralPath $Target)) {
        Move-Item -LiteralPath $backup -Destination $Target
      }
    } catch {
      throw [AggregateException]::new("Package publication and restoration failed; previous data is retained.",
        [Exception[]]@($publishError.Exception, $_.Exception))
    }
    throw $publishError
  }
  if (Test-Path -LiteralPath $backup) {
    Assert-PackageTarget $backup
    Remove-Item -LiteralPath $backup -Recurse -Force
  }
}

function Enable-ChromiumInstallationAccess([string]$Target) {
  $hostExit = Invoke-PackageNode @("--import", "tsx", (Join-Path $repoRoot "scripts/persistence/build-windows-host.mjs"))
  if ($hostExit -ne 0) { throw "Windows packaging protection provider build failed." }
  $protectionExit = Invoke-PackageNode @("--import", "tsx", (Join-Path $repoRoot "scripts/persistence/secure-windows-directory.ts"), "installation", $Target)
  if ($protectionExit -ne 0) { throw "Windows installation directory protection failed; previous package is retained." }
}

function Copy-TargetRuntime([string]$Target, [string[]]$FixturePatterns) {
  if ($SkipRuntimeProbe) { Copy-RuntimeAssets $Target $FixturePatterns; return }
  if (!$config.sourceDir) { throw "An owned Chromium source checkout is required for runtime dependencies." }
  $previousToolchain = $env:DEPOT_TOOLS_WIN_TOOLCHAIN
  try {
    # Match the existing Windows build's installed local toolchain context.
    if ($config.targetOs -eq "win") { $env:DEPOT_TOOLS_WIN_TOOLCHAIN = "0" }
    $copyExit = Invoke-PackageNode @((Join-Path $PSScriptRoot "copy-runtime-dependencies.mjs"), (Resolve-RepositoryPath $config.sourceDir), $config.buildDir, $Target, $config.targetOs)
    if ($copyExit -ne 0) { throw "Chrome target runtime dependency packaging failed; previous package is retained." }
  }
  finally {
    if ($null -eq $previousToolchain) { Remove-Item Env:DEPOT_TOOLS_WIN_TOOLCHAIN -ErrorAction SilentlyContinue }
    else { $env:DEPOT_TOOLS_WIN_TOOLCHAIN = $previousToolchain }
  }
}

function Copy-RuntimeAssets([string]$Target, [string[]]$Patterns) {
  foreach ($pattern in $Patterns) {
    Get-ChildItem -LiteralPath $config.buildDir -Filter $pattern -File | ForEach-Object {
      Copy-Item -LiteralPath $_.FullName -Destination (Join-Path $Target $_.Name) -Force
    }
  }
  # Other root JSON files describe build tools or traces, not browser runtime data.
  $vulkanConfig = Join-Path $config.buildDir "vk_swiftshader_icd.json"
  if (Test-Path -LiteralPath $vulkanConfig -PathType Leaf) { Copy-Item -LiteralPath $vulkanConfig -Destination $Target }
  foreach ($name in @("locales", "resources", "MEIPreload", "angledata")) {
    $directory = Join-Path $config.buildDir $name
    if (Test-Path -LiteralPath $directory -PathType Container) {
      Copy-Item -LiteralPath $directory -Destination (Join-Path $Target $name) -Recurse -Force
    }
  }
}

$packageFailure = $null
$packageTarget = $null
$packageStaging = $null
$targetDir = $null
try {
switch ($config.targetOs) {
  "win" {
    $sourceBinary = Join-Path $config.buildDir "chrome.exe"
    $targetDir = Join-Path $config.distDir "win64-dev"
    if (!(Test-Path -LiteralPath $sourceBinary -PathType Leaf)) {
      throw "chrome.exe not found: $sourceBinary. Build Chromium first."
    }
    $packageTarget = $targetDir
    $targetDir = Initialize-PackageDirectory $packageTarget
    $packageStaging = $targetDir
    Enable-ChromiumInstallationAccess $targetDir
    Copy-Item -LiteralPath $sourceBinary -Destination (Join-Path $targetDir "chrome.exe") -Force
    Copy-TargetRuntime $targetDir @("*.dll", "*.pak", "*.bin", "*.dat", "*.manifest")
  }
  "linux" {
    $sourceBinary = Join-Path $config.buildDir "chrome"
    $targetDir = Join-Path $config.distDir "linux-dev"
    if (!(Test-Path -LiteralPath $sourceBinary -PathType Leaf)) {
      throw "chrome binary not found: $sourceBinary. Build Chromium first."
    }
    $packageTarget = $targetDir
    $targetDir = Initialize-PackageDirectory $packageTarget
    $packageStaging = $targetDir
    Copy-Item -LiteralPath $sourceBinary -Destination (Join-Path $targetDir "chrome") -Force
    Copy-TargetRuntime $targetDir @("*.so", "*.pak", "*.bin", "*.dat")
  }
  "mac" {
    $sourceApp = Join-Path $config.buildDir "Chromium.app"
    $targetDir = Join-Path $config.distDir "macos-dev"
    $targetApp = Join-Path $targetDir "Chromium.app"
    if (!(Test-Path -LiteralPath $sourceApp -PathType Container)) {
      throw "Chromium.app not found: $sourceApp. Build Chromium first."
    }
    $packageTarget = $targetDir
    $targetDir = Initialize-PackageDirectory $packageTarget
    $packageStaging = $targetDir
    $targetApp = Join-Path $targetDir "Chromium.app"
    Copy-Item -LiteralPath $sourceApp -Destination $targetApp -Recurse -Force
  }
  default {
    throw "Unsupported targetOs: $($config.targetOs)"
  }
}
if (!$SkipRuntimeProbe) {
  $executable = switch ($config.targetOs) {
    "win" { Join-Path $targetDir "chrome.exe" }
    "linux" { Join-Path $targetDir "chrome" }
    "mac" { Join-Path $targetDir "Chromium.app/Contents/MacOS/Chromium" }
  }
  $probeExit = Invoke-PackageNode @("--import", ([Uri](Join-Path $repoRoot "node_modules/tsx/dist/loader.mjs")).AbsoluteUri, (Join-Path $repoRoot "scripts/chromium/verify-package-runtime.ts"), $targetDir, $executable)
  if ($probeExit -ne 0) { throw "Native runtime contract probe failed; previous package is retained." }
  if (!(Test-Path -LiteralPath (Join-Path $targetDir "maskpilot-runtime.json") -PathType Leaf)) {
    throw "Native runtime contract probe did not produce its required artifact manifest; previous package is retained."
  }
} else {
  Write-Warning "Fixture-only package: native runtime probe skipped; this package is not accepted for product launch."
}
Publish-PackageDirectory $targetDir $packageTarget
} catch { $packageFailure = $_; throw }
finally {
  if ($packageStaging -and (Test-Path -LiteralPath $packageStaging)) {
    try {
      Assert-PackageTarget $packageStaging
      Remove-Item -LiteralPath $packageStaging -Recurse -Force
    } catch {
      if ($packageFailure) {
        throw [AggregateException]::new("Packaging and staging cleanup failed; staging data is retained.",
          [Exception[]]@($packageFailure.Exception, $_.Exception))
      }
      throw
    }
  }
}

Write-Host "Packaged Chromium to $packageTarget"
