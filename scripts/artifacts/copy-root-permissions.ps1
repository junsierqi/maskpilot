param(
  [Parameter(Mandatory=$true)][string]$Source,
  [Parameter(Mandatory=$true)][string]$Target
)
$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'engineering-output.ps1')
$Target=Get-EngineeringOutputPath $Target
# Robocopy copies descendants, but an existing staging root retains its old DACL.
$section=[Security.AccessControl.AccessControlSections]::Access
$original=Get-Acl -LiteralPath $Source
$destination=[Security.AccessControl.DirectorySecurity]::new()
$destination.SetSecurityDescriptorSddlForm($original.GetSecurityDescriptorSddlForm($section),$section)
[IO.Directory]::SetAccessControl($Target,$destination)
