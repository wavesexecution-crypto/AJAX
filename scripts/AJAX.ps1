<#
.SYNOPSIS
  AJAX one-command launcher. Invoked as `AJAX` from any PowerShell terminal
  via the profile function registered for this script.

.DESCRIPTION
  Starts the OpenCode server dependency (if needed), then the AJAX backend
  as a hidden background process, checks health, and prints a concise
  status block in the calling terminal. No new windows, no browser.

  Actions: start (default) | status | stop | help
#>
param(
  [Parameter(Position = 0)]
  [ValidateSet('start', 'status', 'stop', 'help')]
  [string]$Action = 'start'
)

$ErrorActionPreference = 'Continue'

$AjaxRoot = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $AjaxRoot 'package.json'))) { $AjaxRoot = 'D:\AJAX' }
$EnvFile = Join-Path $AjaxRoot '.env.local'
$LogDir = Join-Path $AjaxRoot 'logs'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null

# ---------- env file helpers (values are never printed) ----------
function Read-AjaxEnv {
  $h = @{}
  if (Test-Path $EnvFile) {
    foreach ($line in Get-Content $EnvFile) {
      if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$') {
        $h[$matches[1]] = $matches[2].Trim().Trim('"').Trim("'")
      }
    }
  }
  return $h
}

function Set-AjaxEnvValue {
  param([string]$Key, [string]$Value)
  $lines = @()
  if (Test-Path $EnvFile) { $lines = @(Get-Content $EnvFile) }
  $found = $false
  $out = @()
  foreach ($l in $lines) {
    if ($l -match "^\s*$Key\s*=") { $out += "$Key=$Value"; $found = $true } else { $out += $l }
  }
  if (-not $found) { $out += "$Key=$Value" }
  $enc = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllLines($EnvFile, [string[]]$out, $enc)
}

$script:SavedEnv = @{}
function Push-Env {
  param([string]$Name, [string]$Value)
  if (-not $script:SavedEnv.ContainsKey($Name)) {
    $script:SavedEnv[$Name] = [Environment]::GetEnvironmentVariable($Name, 'Process')
  }
  [Environment]::SetEnvironmentVariable($Name, $Value, 'Process')
}
function Pop-Env {
  foreach ($k in @($script:SavedEnv.Keys)) {
    [Environment]::SetEnvironmentVariable($k, $script:SavedEnv[$k], 'Process')
  }
  $script:SavedEnv.Clear()
}

function New-SecretLike {
  return 'ajax-' + [guid]::NewGuid().ToString('N')
}

# ---------- probes ----------
function Test-HttpJson {
  param([string]$Uri, $Headers, [int]$TimeoutSec = 2)
  try {
    $h = @{}
    if ($Headers) { $h = $Headers }
    return Invoke-RestMethod -Uri $Uri -Headers $h -TimeoutSec $TimeoutSec -ErrorAction Stop
  } catch {
    return $null
  }
}

function Test-PortListening {
  param([int]$Port)
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $async = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
    if (-not $async.AsyncWaitHandle.WaitOne(300)) { return $false }
    $client.EndConnect($async)
    return $true
  } catch {
    return $false
  } finally {
    $client.Close()
  }
}

function Test-AjaxRunning {
  param([int]$Port)
  $r = Test-HttpJson -Uri "http://127.0.0.1:$Port/health"
  return ($null -ne $r -and $r.service -eq 'ajax-bridge')
}

function Test-OpenCode {
  param([string]$Base, [string]$Password)
  if (-not $Base) { return $false }
  $headers = @{}
  if ($Password) {
    $pair = 'opencode:' + $Password
    $headers['Authorization'] = 'Basic ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($pair))
  }
  $r = Test-HttpJson -Uri ($Base.TrimEnd('/') + '/api/info') -Headers $headers
  return ($null -ne $r -and [bool]$r.version)
}

function Get-BearerToken {
  param($Cfg)
  foreach ($k in @('AJAX_OPERATOR_TOKEN', 'AJAX_ADMIN_TOKEN', 'AJAX_VIEWER_TOKEN')) {
    if ($Cfg.ContainsKey($k) -and $Cfg[$k]) { return $Cfg[$k] }
  }
  return ''
}

function Get-StatusBlock {
  param($Cfg, [int]$Port)
  $result = @{ Bridge = $false; OpenCode = $false; Mcp = $false; TaskEngine = $false }
  if (-not (Test-AjaxRunning $Port)) { return $result }
  $result.Bridge = $true
  $token = Get-BearerToken $Cfg
  $headers = @{}
  if ($token) { $headers['Authorization'] = 'Bearer ' + $token }
  $detail = Test-HttpJson -Uri "http://127.0.0.1:$Port/api/health?detail=1" -Headers $headers -TimeoutSec 5
  if ($detail -and $detail.opencode) { $result.OpenCode = [bool]$detail.opencode.ok }
  try {
    $body = @{ jsonrpc = '2.0'; id = 1; method = 'initialize'; params = @{ protocolVersion = '2025-03-26' } } | ConvertTo-Json -Depth 5 -Compress
    $mcp = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/mcp" -Method Post -Headers $headers -ContentType 'application/json' -Body $body -TimeoutSec 5 -ErrorAction Stop
    $result.Mcp = ($mcp.result.serverInfo.name -eq 'ajax-bridge')
  } catch {}
  $summary = Test-HttpJson -Uri "http://127.0.0.1:$Port/api/tasks/summary" -Headers $headers -TimeoutSec 5
  $result.TaskEngine = ($null -ne $summary -and $null -ne $summary.counts)
  return $result
}

function Show-StatusBlock {
  param($Status)
  function Word([bool]$Ok, [string]$Good, [string]$Bad) { if ($Ok) { return $Good } else { return $Bad } }
  Write-Host 'AJAX'
  Write-Host ("Communication Bridge: " + (Word $Status.Bridge 'ONLINE' 'OFFLINE'))
  Write-Host ("OpenCode Connection: " + (Word $Status.OpenCode 'CONNECTED' 'NOT CONNECTED'))
  Write-Host ("MCP Server: " + (Word $Status.Mcp 'CONNECTED' 'NOT CONNECTED'))
  Write-Host ("Task Engine: " + (Word $Status.TaskEngine 'READY' 'NOT READY'))
}

# ---------- dependency startup ----------
function Start-DedicatedOpenCode {
  param([int]$Port, [string]$Password)
  Push-Env 'OPENCODE_SERVER_PASSWORD' $Password
  try {
    $proc = Start-Process 'opencode.cmd' -ArgumentList 'serve', '--hostname', '127.0.0.1', '--port', "$Port" `
      -WorkingDirectory $AjaxRoot -RedirectStandardOutput (Join-Path $LogDir 'opencode-serve.log') `
      -RedirectStandardError (Join-Path $LogDir 'opencode-serve.err.log') -WindowStyle Hidden -PassThru
    if ($proc) { Set-Content -Path (Join-Path $LogDir 'opencode.pid') -Value $proc.Id -Encoding ascii }
  } finally {
    Pop-Env
  }
  $base = "http://127.0.0.1:$Port"
  for ($i = 0; $i -lt 40; $i++) {
    if (Test-OpenCode $base $Password) { return $true }
    Start-Sleep -Milliseconds 500
  }
  return $false
}

function Ensure-OpenCode {
  param($Cfg)
  $base = ''
  if ($Cfg.ContainsKey('OPENCODE_BASE_URL')) { $base = $Cfg['OPENCODE_BASE_URL'] }
  $pw = ''
  if ($Cfg.ContainsKey('OPENCODE_SERVER_PASSWORD') -and $Cfg['OPENCODE_SERVER_PASSWORD']) { $pw = $Cfg['OPENCODE_SERVER_PASSWORD'] }
  elseif ($Cfg.ContainsKey('OPENCODE_PASSWORD')) { $pw = $Cfg['OPENCODE_PASSWORD'] }

  if ($base -and $base -ne 'auto') {
    if (Test-OpenCode $base $pw) { return @{ Ok = $true; Base = $base; Password = $pw } }
    $port = 4096
    try { $port = ([Uri]$base).Port } catch {}
    if (-not $pw) { $pw = New-SecretLike; Set-AjaxEnvValue 'OPENCODE_SERVER_PASSWORD' $pw; $Cfg['OPENCODE_SERVER_PASSWORD'] = $pw }
    $ok = Start-DedicatedOpenCode $port $pw
    return @{ Ok = $ok; Base = $base; Password = $pw }
  }

  # auto: background service first (CLI-managed auth), then dedicated fallback
  $svcUrl = ''
  try {
    $statusOut = (& opencode service status 2>$null | Out-String)
    $m = [regex]::Match($statusOut, 'https?://[^\s"'']+')
    if ($m.Success) { $svcUrl = $m.Value.TrimEnd('/') }
  } catch {}
  if ($svcUrl -and (Test-OpenCode $svcUrl $pw)) {
    return @{ Ok = $true; Base = $svcUrl; Password = $pw }
  }
  $port = 4097
  while ((Test-PortListening $port) -and -not (Test-OpenCode "http://127.0.0.1:$port" $pw)) { $port++ }
  if (-not $pw) { $pw = New-SecretLike; Set-AjaxEnvValue 'OPENCODE_SERVER_PASSWORD' $pw; $Cfg['OPENCODE_SERVER_PASSWORD'] = $pw }
  $base = "http://127.0.0.1:$port"
  Set-AjaxEnvValue 'OPENCODE_BASE_URL' $base
  $Cfg['OPENCODE_BASE_URL'] = $base
  $ok = Start-DedicatedOpenCode $port $pw
  return @{ Ok = $ok; Base = $base; Password = $pw }
}

function Ensure-AjaxBackend {
  param($Cfg, [int]$Port)
  if (Test-AjaxRunning $Port) { return @{ Ok = $true; Port = $Port; AlreadyRunning = $true } }

  $chosen = $Port
  $guard = 0
  while ((Test-PortListening $chosen) -and -not (Test-AjaxRunning $chosen) -and $guard -lt 50) {
    $chosen++
    $guard++
  }
  if ($chosen -ne $Port) {
    Set-AjaxEnvValue 'AJAX_PORT' "$chosen"
    $Cfg['AJAX_PORT'] = "$chosen"
    $Port = $chosen
  }

  $bindHost = '127.0.0.1'
  if ($Cfg.ContainsKey('AJAX_HOST') -and $Cfg['AJAX_HOST']) { $bindHost = $Cfg['AJAX_HOST'] }
  try {
    foreach ($k in @($Cfg.Keys)) { Push-Env $k $Cfg[$k] }
    Push-Env 'AJAX_PORT' "$Port"
    Push-Env 'AJAX_HOST' $bindHost
    $proc = Start-Process 'node' -ArgumentList 'src/cli.js', 'serve' -WorkingDirectory $AjaxRoot `
      -RedirectStandardOutput (Join-Path $LogDir 'ajax-serve.log') `
      -RedirectStandardError (Join-Path $LogDir 'ajax-serve.err.log') -WindowStyle Hidden -PassThru
    if ($proc) { Set-Content -Path (Join-Path $LogDir 'ajax.pid') -Value $proc.Id -Encoding ascii }
  } finally {
    Pop-Env
  }
  for ($i = 0; $i -lt 40; $i++) {
    if (Test-AjaxRunning $Port) { return @{ Ok = $true; Port = $Port; AlreadyRunning = $false } }
    Start-Sleep -Milliseconds 500
  }
  return @{ Ok = $false; Port = $Port; AlreadyRunning = $false }
}

function Stop-ProcessByPort {
  param([int]$Port)
  $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
  foreach ($c in $conns) {
    Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
  }
}

# ---------- main ----------
if ($Action -eq 'help') {
  Write-Host 'AJAX - AI-to-Developer Communication Bridge (D:\AJAX)'
  Write-Host '  AJAX          Start the bridge if needed, then show status'
  Write-Host '  AJAX status   Show status without starting anything'
  Write-Host '  AJAX stop     Stop the AJAX backend (and a launcher-started OpenCode server)'
  return $true
}

if (-not (Test-Path $EnvFile)) {
  Write-Host 'AJAX: first-run configuration (.env.local) is missing; generating it (tokens stay in that file)...'
  & node (Join-Path $AjaxRoot 'src\cli.js') init | Out-Null
  if (-not (Test-Path $EnvFile)) {
    Write-Host 'AJAX: configuration failed. Run: cd D:\AJAX; npm run init'
    return $false
  }
}

$cfg = Read-AjaxEnv
$port = 8787
if ($cfg.ContainsKey('AJAX_PORT') -and $cfg['AJAX_PORT']) {
  $parsed = 0
  if ([int]::TryParse($cfg['AJAX_PORT'], [ref]$parsed)) { $port = $parsed }
}

if ($Action -eq 'stop') {
  $stopped = $false
  if (Test-AjaxRunning $port) { Stop-ProcessByPort $port; $stopped = $true }
  $ocPidFile = Join-Path $LogDir 'opencode.pid'
  if (Test-Path $ocPidFile) {
    $ocPid = (Get-Content $ocPidFile -ErrorAction SilentlyContinue | Select-Object -First 1)
    if ($ocPid -match '^\d+$') {
      Stop-Process -Id ([int]$ocPid) -Force -ErrorAction SilentlyContinue
      Remove-Item $ocPidFile -Force -ErrorAction SilentlyContinue
      $stopped = $true
    }
  }
  if ($stopped) { Write-Host 'AJAX Communication Bridge: STOPPED' } else { Write-Host 'AJAX Communication Bridge: not running' }
  return $true
}

if ($Action -eq 'status') {
  $status = Get-StatusBlock $cfg $port
  Show-StatusBlock $status
  return [bool]$status.Bridge
}

# start: dependencies in order (OpenCode first, then AJAX backend), then health
$oc = Ensure-OpenCode $cfg
if ($oc.Base) { $cfg['OPENCODE_BASE_URL'] = $oc.Base }
if ($oc.Password) { $cfg['OPENCODE_SERVER_PASSWORD'] = $oc.Password }
$started = Ensure-AjaxBackend $cfg $port
$status = Get-StatusBlock $cfg $started.Port
Show-StatusBlock $status
return [bool]($status.Bridge -and $status.OpenCode -and $status.Mcp -and $status.TaskEngine)
