<#
.SYNOPSIS
  Installs (idempotently) the "AJAX OpenCode (4097)" Scheduled Task that
  runs scripts\opencode-supervisor.ps1 hidden at user logon.

.DESCRIPTION
  - If a task with the same name already exists, its definition is first
    exported to logs\scheduled-task-backup-<timestamp>.xml (backup before
    modifying, per safety policy), then the task is replaced.
  - MultipleInstances=IgnoreNew plus the supervisor's own named mutex
    prevent duplicate servers/supervisors.
#>
$ErrorActionPreference = 'Stop'

$AjaxRoot = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $AjaxRoot 'package.json'))) { $AjaxRoot = 'D:\AJAX' }
$Supervisor = Join-Path $AjaxRoot 'scripts\opencode-supervisor.ps1'
$LogDir = Join-Path $AjaxRoot 'logs'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$TaskName = 'AJAX OpenCode (4097)'

if (Get-ScheduledTask -TaskName $TaskName -ErrorAction SilentlyContinue) {
  $backup = Join-Path $LogDir ("scheduled-task-backup-{0}.xml" -f (Get-Date -Format 'yyyyMMdd-HHmmss'))
  Export-ScheduledTask -TaskName $TaskName | Set-Content -Path $backup -Encoding UTF8
  Write-Host "Existing task backed up to: $backup"
  Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false
}

$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Supervisor`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $env:USERNAME
# Explicit long limit (PT8760H = 1 year, renewed at each logon) instead of
# PT0S, whose interpretation as "no limit" is not portable across hosts.
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Days 365) `
  -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
$principal = New-ScheduledTaskPrincipal -UserId $env:USERNAME -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger `
  -Settings $settings -Principal $principal `
  -Description 'AJAX: keeps the dedicated OpenCode server on http://127.0.0.1:4097 alive (scripts\opencode-supervisor.ps1).' | Out-Null

Write-Host "Installed scheduled task: $TaskName (AtLogon, hidden, IgnoreNew)"
Get-ScheduledTask -TaskName $TaskName | Format-Table TaskName, State
