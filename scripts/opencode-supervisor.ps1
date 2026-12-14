<#
.SYNOPSIS
  AJAX OpenCode supervisor: keeps the dedicated OpenCode server
  (OPENCODE_BASE_URL in .env.local, default http://127.0.0.1:4097) alive.

.DESCRIPTION
  - Idempotent: a named mutex + health check prevent duplicate servers.
  - Starts `opencode serve` (hidden, logs redirected) only when the
    authenticated GET /api/info check fails AND the port is free.
  - Restarts the server if it exits (5s backoff).
  - Reads OPENCODE_SERVER_PASSWORD from .env.local (never printed).
    If it is missing, one is generated and persisted to .env.local,
    mirroring scripts\AJAX.ps1 behaviour.
  - Intended to run detached/hidden via the "AJAX OpenCode (4097)"
    Scheduled Task at user logon (see install-opencode-task.ps1),
    and manually for immediate recovery. Survives terminal closure.
#>
$ErrorActionPreference = 'Continue'

$AjaxRoot = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path (Join-Path $AjaxRoot 'package.json'))) { $AjaxRoot = 'D:\AJAX' }
$EnvFile = Join-Path $AjaxRoot '.env.local'
$LogDir = Join-Path $AjaxRoot 'logs'
New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$SupLog = Join-Path $LogDir 'opencode-supervisor.log'

function Write-SupLog([string]$Msg) {
  $line = "{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $Msg
  try { Add-Content -Path $SupLog -Value $line -Encoding UTF8 } catch {}
}

# ---------- ignore console control events ----------
# A hidden console process can be terminated with STATUS_CONTROL_C_EXIT
# (0xC000013A) when any console in the session is closed or Ctrl+C is sent.
# Install a handler that ignores CTRL_C / CTRL_BREAK / CTRL_CLOSE so the
# supervisor survives terminal closure; logoff/shutdown still terminate it.
try {
  Add-Type -Namespace AjaxSup -Name ConsoleCtrl -MemberDefinition @'
    [DllImport("kernel32.dll")] public static extern bool SetConsoleCtrlHandler(Handler routine, bool add);
    public delegate bool Handler(int type);
'@ -ErrorAction Stop
  $script:CtrlHandler = [AjaxSup.ConsoleCtrl+Handler]{ param($t) return ($t -in @(0, 1, 2)) }
  [AjaxSup.ConsoleCtrl]::SetConsoleCtrlHandler($script:CtrlHandler, $true) | Out-Null
} catch {}

# ---------- single-instance guard ----------
$mutex = New-Object System.Threading.Mutex($false, 'Global\AJAXOpenCodeSupervisor')
$acquired = $false
try { $acquired = $mutex.WaitOne(0) }
catch [System.Threading.AbandonedMutexException] { $acquired = $true }
if (-not $acquired) {
  Write-SupLog 'supervisor already running; exiting'
  return
}

# ---------- env helpers (values never printed) ----------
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
  $found = $false; $out = @()
  foreach ($l in $lines) {
    if ($l -match "^\s*$Key\s*=") { $out += "$Key=$Value"; $found = $true } else { $out += $l }
  }
  if (-not $found) { $out += "$Key=$Value" }
  $enc = New-Object System.Text.UTF8Encoding($false)
  [System.IO.File]::WriteAllLines($EnvFile, [string[]]$out, $enc)
}

$cfg = Read-AjaxEnv
$base = 'http://127.0.0.1:4097'
if ($cfg.ContainsKey('OPENCODE_BASE_URL') -and $cfg['OPENCODE_BASE_URL'] -and $cfg['OPENCODE_BASE_URL'] -ne 'auto') {
  $base = $cfg['OPENCODE_BASE_URL'].TrimEnd('/')
}
$port = 4097
try { $port = ([Uri]$base).Port } catch {}

$password = ''
if ($cfg.ContainsKey('OPENCODE_SERVER_PASSWORD') -and $cfg['OPENCODE_SERVER_PASSWORD']) { $password = $cfg['OPENCODE_SERVER_PASSWORD'] }
elseif ($cfg.ContainsKey('OPENCODE_PASSWORD') -and $cfg['OPENCODE_PASSWORD']) { $password = $cfg['OPENCODE_PASSWORD'] }
if (-not $password) {
  $password = 'ajax-' + [guid]::NewGuid().ToString('N')
  Set-AjaxEnvValue 'OPENCODE_SERVER_PASSWORD' $password
  Write-SupLog 'generated missing OPENCODE_SERVER_PASSWORD and saved to .env.local (value not logged)'
}

# ---------- probes ----------
function Test-OpenCode {
  try {
    $pair = 'opencode:' + $password
    $headers = @{ Authorization = 'Basic ' + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($pair)) }
    $r = Invoke-RestMethod -Uri ($base + '/api/info') -Headers $headers -TimeoutSec 3 -ErrorAction Stop
    return ($null -ne $r -and [bool]$r.version)
  } catch { return $false }
}

function Test-PortListening {
  param([int]$Port)
  $client = New-Object System.Net.Sockets.TcpClient
  try {
    $async = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
    if (-not $async.AsyncWaitHandle.WaitOne(300)) { return $false }
    $client.EndConnect($async); return $true
  } catch { return $false } finally { $client.Close() }
}

# ---------- resolve opencode executable ----------
$opencodeExe = Join-Path $env:APPDATA 'npm\node_modules\@opencode\cli\bin\opencode.exe'
if (-not (Test-Path $opencodeExe)) {
  $cmd = Get-Command 'opencode.cmd' -ErrorAction SilentlyContinue
  if ($cmd) { $opencodeExe = $cmd.Source } else { $opencodeExe = 'opencode.cmd' }
}

Write-SupLog "supervisor started (base=$base exe=$opencodeExe pid=$PID)"

try {
  while ($true) {
    if (Test-OpenCode) {
      Start-Sleep -Seconds 15
      continue
    }

    if (Test-PortListening $port) {
      # Something owns the port but is not a healthy authenticated OpenCode.
      # Never spawn a duplicate; wait and re-check.
      Write-SupLog "port $port listening but /api/info unhealthy; waiting (no duplicate spawn)"
      Start-Sleep -Seconds 10
      continue
    }

    Write-SupLog "OpenCode unhealthy/down on $base; starting dedicated serve on port $port"
    $saved = [Environment]::GetEnvironmentVariable('OPENCODE_SERVER_PASSWORD', 'Process')
    try {
      [Environment]::SetEnvironmentVariable('OPENCODE_SERVER_PASSWORD', $password, 'Process')
      $proc = Start-Process $opencodeExe -ArgumentList 'serve', '--hostname', '127.0.0.1', '--port', "$port" `
        -WorkingDirectory $AjaxRoot `
        -RedirectStandardOutput (Join-Path $LogDir 'opencode-serve.log') `
        -RedirectStandardError (Join-Path $LogDir 'opencode-serve.err.log') `
        -WindowStyle Hidden -PassThru
    } finally {
      [Environment]::SetEnvironmentVariable('OPENCODE_SERVER_PASSWORD', $saved, 'Process')
    }

    if (-not $proc) {
      Write-SupLog 'failed to launch opencode serve; retrying in 10s'
      Start-Sleep -Seconds 10
      continue
    }

    Set-Content -Path (Join-Path $LogDir 'opencode.pid') -Value $proc.Id -Encoding ascii
    Write-SupLog "started opencode serve pid=$($proc.Id)"

    # Monitor the child; restart on exit.
    while (-not $proc.HasExited) {
      Start-Sleep -Seconds 10
      $proc.Refresh()
    }
    Write-SupLog "opencode serve pid=$($proc.Id) exited (code=$($proc.ExitCode)); restarting in 5s"
    Start-Sleep -Seconds 5
  }
} finally {
  try { $mutex.ReleaseMutex() } catch {}
  $mutex.Dispose()
  Write-SupLog 'supervisor exiting'
}
