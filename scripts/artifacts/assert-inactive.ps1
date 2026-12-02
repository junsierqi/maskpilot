param([Parameter(Mandatory=$true)][string]$SourceList)
$ErrorActionPreference='Stop'
$sources=Get-Content -LiteralPath $SourceList -Raw -Encoding UTF8|ConvertFrom-Json
$names=@('chrome.exe','MaskPilot.exe','electron.exe','node.exe','gn.exe','ninja.exe','siso.exe','clang-cl.exe','cl.exe','link.exe','lld-link.exe','python.exe','python3.exe','ssh.exe','scp.exe','sftp.exe','plink.exe','putty.exe','robocopy.exe')
foreach($item in @(Get-CimInstance Win32_Process | Where-Object {$_.Name -in $names})){
    if(!$item.ExecutablePath -or !$item.CommandLine){
        $fresh=Get-CimInstance Win32_Process -Filter ('ProcessId='+$item.ProcessId)
        if(!$fresh){continue}
        $item=$fresh
        if(!$item.ExecutablePath -or !$item.CommandLine){throw ('Artifact ownership metadata is unavailable for '+$item.Name+' ('+$item.ProcessId+').')}
    }
    $command=$item.CommandLine.Replace('/','\')
    foreach($source in $sources){
        $root=([string]$source).Replace('/','\').TrimEnd('\')
        $rootPattern=[regex]::Escape($root)+'(?=[\\/\s"'':]|$)'
        if($item.ExecutablePath.Equals($root,[StringComparison]::OrdinalIgnoreCase) -or $item.ExecutablePath.StartsWith($root+'\',[StringComparison]::OrdinalIgnoreCase) -or [regex]::IsMatch($command,$rootPattern,[Text.RegularExpressions.RegexOptions]::IgnoreCase)){
            throw ('Artifact source is referenced by a live '+$item.Name+' process ('+$item.ProcessId+').')
        }
    }
}
Write-Output 'Artifact source process metadata known; no matching live process.'
