param(
  [string]$ConfigPath = "config/chromium/chromium-paths.local.json",
  [switch]$Offline
)

$ErrorActionPreference = "Stop"
$repoRoot = Resolve-Path (Join-Path $PSScriptRoot "../..")
. (Join-Path $PSScriptRoot '../artifacts/engineering-output.ps1')
$fullConfigPath = Join-Path $repoRoot $ConfigPath

if (!(Test-Path -LiteralPath $fullConfigPath)) {
  throw "Missing $ConfigPath. Copy a chromium-paths.*.example.json file to chromium-paths.local.json first."
}

$config = Get-Content -LiteralPath $fullConfigPath -Raw | ConvertFrom-Json
$config.buildDir = Get-EngineeringOutputPath $config.buildDir

if (!(Test-Path -LiteralPath $config.sourceDir)) {
  throw "Chromium source dir not found: $($config.sourceDir)"
}

if (!(Test-Path -LiteralPath $config.depotToolsDir)) {
  throw "depot_tools not found: $($config.depotToolsDir)"
}

$buildLauncher = Join-Path $config.depotToolsDir "autoninja.bat"
if (!(Test-Path -LiteralPath $buildLauncher -PathType Leaf)) {
  throw "Windows Chromium build launcher not found: $buildLauncher"
}

function Read-CompletedToolLog([string]$Path) {
  $stream = [IO.File]::Open($Path, [IO.FileMode]::Open, [IO.FileAccess]::Read, [IO.FileShare]::ReadWrite)
  try {
    $reader = [IO.StreamReader]::new($stream)
    try { return $reader.ReadToEnd() }
    finally { $reader.Dispose() }
  }
  finally { $stream.Dispose() }
}

function Invoke-WindowsBuildLauncher([string]$Launcher, [string[]]$NativeArguments) {
  if (!(Test-Path -LiteralPath $Launcher -PathType Leaf)) {
    throw "Windows Chromium launcher not found: $Launcher"
  }
  $stdoutPath = New-EngineeringTemporaryFile
  $stderrPath = New-EngineeringTemporaryFile
  $previousTemporaryEnvironment = Set-EngineeringTemporaryEnvironment
  try {
    $quoted = foreach ($argument in $NativeArguments) {
      if ($argument -match '[\s"]' -or $argument.Length -eq 0) {
        '"' + (($argument -replace '(\\*)"', '$1$1\"') -replace '(\\+)$', '$1$1') + '"'
      } else { $argument }
    }
    $native = Start-Process -FilePath $Launcher -ArgumentList ($quoted -join ' ') -WindowStyle Hidden -Wait -PassThru -RedirectStandardOutput $stdoutPath -RedirectStandardError $stderrPath
    [Console]::Out.Write((Read-CompletedToolLog $stdoutPath))
    [Console]::Error.Write((Read-CompletedToolLog $stderrPath))
    return $native.ExitCode
  }
  finally {
    Restore-EngineeringTemporaryEnvironment $previousTemporaryEnvironment
    Remove-Item -LiteralPath $stdoutPath, $stderrPath -Force -ErrorAction SilentlyContinue
  }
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
    $generationExitCode = Invoke-WindowsBuildLauncher (Join-Path $config.depotToolsDir "gn.bat") @("gen", $config.buildDir, "--args=$($config.gnArgs)")
    if ($generationExitCode -ne 0) {
      throw "Chromium GN generation failed with exit code $generationExitCode."
    }
  }

  $buildArgs = @("-C", $config.buildDir, "chrome")
  if ($Offline) { $buildArgs = @("--offline") + $buildArgs }
  $buildExitCode = Invoke-WindowsBuildLauncher $buildLauncher $buildArgs
  if ($buildExitCode -ne 0) {
    throw "Chromium build failed with exit code $buildExitCode."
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
