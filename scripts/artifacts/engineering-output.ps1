$script:MaskPilotEngineeringNode = (Get-Command node.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Source
$script:MaskPilotEngineeringPaths = Join-Path $PSScriptRoot 'paths.mjs'
$script:MaskPilotEngineeringScratch = $null
function Invoke-EngineeringPathCli([string[]]$NativeArguments) {
    $previousExtensions = $env:PATHEXT
    try {
        if (!($env:PATHEXT -split ';' | Where-Object { $_ -ieq '.EXE' })) { $env:PATHEXT = '.EXE;' + $env:PATHEXT }
        $result = & $script:MaskPilotEngineeringNode $script:MaskPilotEngineeringPaths @NativeArguments
        if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace([string]$result)) { throw 'Engineering output path validation failed.' }
        return [string]$result
    } finally { [Environment]::SetEnvironmentVariable('PATHEXT',$previousExtensions,'Process') }
}
function Get-EngineeringOutputPath([string]$Value) {
    return Invoke-EngineeringPathCli @('validate',$Value)
}
function Get-EngineeringScratchDirectory {
    if (!$script:MaskPilotEngineeringScratch -or !(Test-Path -LiteralPath $script:MaskPilotEngineeringScratch -PathType Container)) {
        $script:MaskPilotEngineeringScratch = Invoke-EngineeringPathCli @('directory','scratch')
    }
    $ancestor = [IO.DirectoryInfo]::new($script:MaskPilotEngineeringScratch)
    while ($ancestor) {
        if (!$ancestor.Exists -or ($ancestor.Attributes -band [IO.FileAttributes]::ReparsePoint)) { throw 'Managed engineering scratch has an unavailable or linked ancestor.' }
        $ancestor = $ancestor.Parent
    }
    return $script:MaskPilotEngineeringScratch
}
function New-EngineeringTemporaryFile {
    $target = Join-Path (Get-EngineeringScratchDirectory) ([Guid]::NewGuid().ToString('N')+'.tmp')
    $file = [IO.File]::Open($target,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    $file.Dispose()
    return $target
}
function Set-EngineeringTemporaryEnvironment {
    $previous = @{}
    $scratch = Get-EngineeringScratchDirectory
    foreach ($key in @('TEMP','TMP','TMPDIR')) {
        $previous[$key] = [Environment]::GetEnvironmentVariable($key,'Process')
        [Environment]::SetEnvironmentVariable($key,$scratch,'Process')
    }
    $previous['PYTHONDONTWRITEBYTECODE'] = [Environment]::GetEnvironmentVariable('PYTHONDONTWRITEBYTECODE','Process')
    $env:PYTHONDONTWRITEBYTECODE = '1'
    return $previous
}
function Restore-EngineeringTemporaryEnvironment($Previous) {
    if ($null -eq $Previous) { return }
    foreach ($key in @('TEMP','TMP','TMPDIR','PYTHONDONTWRITEBYTECODE')) { [Environment]::SetEnvironmentVariable($key,$Previous[$key],'Process') }
}
