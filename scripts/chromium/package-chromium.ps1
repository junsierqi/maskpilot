param(
  [string]$ConfigPath = "config/chromium/chromium-paths.local.json",
  [switch]$SkipRuntimeProbe
)

$ErrorActionPreference = "Stop"
$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "../..")).Path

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
$config.distDir = Resolve-RepositoryPath $config.distDir

function Assert-PackageTarget([string]$Target) {
  $Target = [IO.Path]::GetFullPath($Target)
  $prefix = $config.distDir.TrimEnd('\', '/') + [IO.Path]::DirectorySeparatorChar
  if (!$Target.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase)) {
    throw "Package target escaped the configured distribution directory."
  }
  $guardArgs = @((Join-Path $PSScriptRoot "assert-package-roots.mjs"), $Target, $config.buildDir)
  if ($config.sourceDir) { $guardArgs += Resolve-RepositoryPath $config.sourceDir }
  & node @guardArgs
  if ($LASTEXITCODE -ne 0) { throw "Package target path validation failed; protected roots were not changed." }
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
  # Match Chromium installer ConfigureAppContainerSandbox; grant no write access.
  $acl = Get-Acl -LiteralPath $Target
  foreach ($capability in @(
    "S-1-15-3-1024-3424233489-972189580-2057154623-747635277-1604371224-316187997-3786583170-1043257646",
    "S-1-15-3-1024-2302894289-466761758-1166120688-1039016420-2430351297-4240214049-4028510897-3317428798"
  )) {
    $sid = [Security.Principal.SecurityIdentifier]::new($capability)
    $rule = [Security.AccessControl.FileSystemAccessRule]::new($sid,
      [Security.AccessControl.FileSystemRights]::ReadAndExecute,
      ([Security.AccessControl.InheritanceFlags]::ContainerInherit -bor [Security.AccessControl.InheritanceFlags]::ObjectInherit),
      [Security.AccessControl.PropagationFlags]::None, [Security.AccessControl.AccessControlType]::Allow)
    $acl.AddAccessRule($rule)
  }
  Set-Acl -LiteralPath $Target -AclObject $acl
}

function Copy-TargetRuntime([string]$Target, [string[]]$FixturePatterns) {
  if ($SkipRuntimeProbe) { Copy-RuntimeAssets $Target $FixturePatterns; return }
  if (!$config.sourceDir) { throw "An owned Chromium source checkout is required for runtime dependencies." }
  & node (Join-Path $PSScriptRoot "copy-runtime-dependencies.mjs") (Resolve-RepositoryPath $config.sourceDir) $config.buildDir $Target $config.targetOs
  if ($LASTEXITCODE -ne 0) { throw "Chrome target runtime dependency packaging failed; previous package is retained." }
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
  & node --import ([Uri](Join-Path $repoRoot "node_modules/tsx/dist/loader.mjs")).AbsoluteUri (Join-Path $repoRoot "scripts/chromium/verify-package-runtime.ts") $targetDir $executable
  if ($LASTEXITCODE -ne 0) { throw "Native runtime contract probe failed; previous package is retained." }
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
