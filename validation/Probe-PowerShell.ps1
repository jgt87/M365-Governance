<#
.SYNOPSIS
  Probes the M365 Governance PowerShell reads on this machine, the same way the app runs them,
  and writes a log that is safe to send.
.DESCRIPTION
  It starts the app's own host script (psHost.ps1) exactly as the server does: Windows PowerShell
  5.1, -NonInteractive, standard input and output as pipes. Then, per module, it sends the same
  connect request as Settings, PowerShell, "Connect", and the same Get- reads as a run. The host
  runs only Connect-, Disconnect- and Get- commands from its allow-list, so the probe cannot
  change the tenant.
  The log shows, per module: whether the module is installed, every line the host writes (also
  the error output the app does not show), how long the sign-in takes and its result, the sign-in
  files that appear on disk after the sign-in, and the form of each value the reads return.
  Names, addresses, domains, e-mail addresses, ids and user paths are replaced by placeholders.
  Run (Windows PowerShell 5.1), from the repo or with -HostScript:
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Probe-PowerShell.ps1 -Modules exchange,teams
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Probe-PowerShell.ps1 -Modules sharepoint -AdminUrl https://<tenant>-admin.sharepoint.com
#>
param(
    [ValidateSet('sharepoint', 'exchange', 'teams')]
    [string[]]$Modules = @('exchange', 'teams'),
    # SharePoint only: the tenant's admin address. Default: made from the tenant name of Settings,
    # Tenant (M365GOV_TENANT_NAME in the app's settings.env), as the app makes it.
    [string]$AdminUrl = '',
    # The app's host script; default: the repo copy, else the installed app's copy.
    [string]$HostScript = '',
    [int]$ConnectMinutes = 5,
    [string]$LogPath = ''
)

$ErrorActionPreference = 'Stop'
$script:Log = New-Object System.Collections.Generic.List[string]
$script:Started = Get-Date

# ---- masking: the log may be sent, so no private value goes in it -----------------------------
$script:Private = @()
foreach ($v in @($env:USERPROFILE, $env:LOCALAPPDATA, $env:APPDATA, $env:USERNAME, $env:COMPUTERNAME, $env:USERDOMAIN, $env:USERDNSDOMAIN)) {
    if ($v) { $script:Private += $v }
}
function Protect-Text([string]$Text) {
    if (-not $Text) { return $Text }
    $out = $Text
    foreach ($v in $script:Private) { $out = $out -replace [regex]::Escape($v), '<private>' }
    $out = $out -replace '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '<email>'
    $out = $out -replace 'https?://[^\s",;]+', '<url>'
    $out = $out -replace '\b[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}\b', '<guid>'
    # Lower case only: a .NET type name (such as the AllowList form of AllowedDomains) stays readable.
    return ($out -creplace '\b[a-z0-9-]+(\.[a-z0-9-]+)*\.(?!(log|ps1|psm1|json|txt|csv)\b)[a-z]{2,}\b', '<domain>')
}
function Add-Line([string]$Level, [string]$Text) {
    $at = '{0,6:0.0}s' -f ((Get-Date) - $script:Started).TotalSeconds
    $line = '{0} {1,-5} {2}' -f $at, $Level, (Protect-Text $Text)
    $script:Log.Add($line)
    $color = @{ OK = 'Green'; WARN = 'Yellow'; FAIL = 'Red'; INFO = 'Gray'; HOST = 'DarkGray'; VALUE = 'Cyan' }[$Level]
    Write-Host $line -ForegroundColor $color
}

# ---- the host process, started as server/powershell/session.ts starts it ----------------------
function Find-HostScript {
    if ($HostScript) { return $HostScript }
    $candidates = @(
        (Join-Path $PSScriptRoot '..\server\powershell\psHost.ps1'),
        (Join-Path $env:LOCALAPPDATA 'Programs\M365 Governance\tools\psHost.ps1'))
    foreach ($c in $candidates) { if (Test-Path -LiteralPath $c) { return (Resolve-Path -LiteralPath $c).Path } }
    throw 'psHost.ps1 not found: pass -HostScript.'
}
function Start-HostProcess([string]$Script) {
    $info = New-Object System.Diagnostics.ProcessStartInfo
    $info.FileName = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $info.Arguments = '-NoLogo -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "{0}"' -f $Script
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $false
    $info.RedirectStandardInput = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    # The server leaves PSModulePath out, so Windows PowerShell builds its own module path.
    $null = $info.EnvironmentVariables.Remove('PSModulePath')
    $p = New-Object System.Diagnostics.Process
    $p.StartInfo = $info
    $script:Out = [System.Collections.Concurrent.ConcurrentQueue[string]]::new()
    $script:Err = [System.Collections.Concurrent.ConcurrentQueue[string]]::new()
    $null = Register-ObjectEvent -InputObject $p -EventName OutputDataReceived -MessageData $script:Out -Action { if ($null -ne $EventArgs.Data) { $Event.MessageData.Enqueue($EventArgs.Data) } }
    $null = Register-ObjectEvent -InputObject $p -EventName ErrorDataReceived -MessageData $script:Err -Action { if ($null -ne $EventArgs.Data) { $Event.MessageData.Enqueue($EventArgs.Data) } }
    $null = $p.Start()
    $p.BeginOutputReadLine()
    $p.BeginErrorReadLine()
    return $p
}
# Waits for the reply with this id; logs every other line the host writes, also its error output.
function Wait-Reply($Process, [int]$Id, [int]$Seconds) {
    $until = (Get-Date).AddSeconds($Seconds)
    $line = $null
    while ((Get-Date) -lt $until) {
        while ($script:Err.TryDequeue([ref]$line)) { Add-Line 'HOST' "error output: $line" }
        while ($script:Out.TryDequeue([ref]$line)) {
            $reply = $null
            try { $reply = ConvertFrom-Json -InputObject $line } catch { $reply = $null }
            if ($null -ne $reply -and $reply.PSObject.Properties['id'] -and $reply.id -eq $Id) { return $reply }
            Add-Line 'HOST' "output: $line"
        }
        if ($Process.HasExited) { Add-Line 'FAIL' "the host stopped, exit code $($Process.ExitCode)"; return $null }
        Start-Sleep -Milliseconds 200
    }
    Add-Line 'FAIL' "no reply after $Seconds s"
    return $null
}
$script:NextId = 1
function Send-Request($Process, [hashtable]$Body, [int]$Seconds) {
    $id = $script:NextId
    $script:NextId += 1
    $Body.id = $id
    $Process.StandardInput.WriteLine((ConvertTo-Json -InputObject $Body -Compress -Depth 4))
    $Process.StandardInput.Flush()
    return Wait-Reply $Process $id $Seconds
}

# ---- what the probe records -------------------------------------------------------------------
# The form of a value: its JSON type and its text with private parts masked.
function Format-Value($Value) {
    if ($null -eq $Value) { return 'null' }
    if ($Value -is [bool]) { return "boolean $Value" }
    if ($Value -is [int] -or $Value -is [long] -or $Value -is [double] -or $Value -is [decimal]) { return "number $Value" }
    if ($Value -is [string]) { return "text '$Value'" }
    $items = @($Value)
    $first = if ($items.Count) { Format-Value $items[0] } else { 'none' }
    return "list of $($items.Count), first: $first"
}
function Write-Rows($Rows, [string]$Command) {
    $all = @($Rows)
    Add-Line 'OK' "$Command returned $($all.Count) row(s)"
    if (-not $all.Count) { return }
    foreach ($prop in $all[0].PSObject.Properties) { Add-Line 'VALUE' ("{0}.{1} = {2}" -f $Command, $prop.Name, (Format-Value $prop.Value)) }
}
# Sign-in files: files under the user's profile changed during the sign-in (D-009 refuses a
# module that keeps a token on disk). Only the folder kind and file name are logged.
$script:TokenDirs = @(
    (Join-Path $env:LOCALAPPDATA '.IdentityService'), (Join-Path $env:USERPROFILE '.IdentityService'),
    (Join-Path $env:LOCALAPPDATA 'Microsoft\TokenBroker'), (Join-Path $env:USERPROFILE '.mg'),
    (Join-Path $env:LOCALAPPDATA 'Microsoft\Teams'), (Join-Path $env:APPDATA 'Microsoft\Teams'),
    (Join-Path $env:LOCALAPPDATA 'Microsoft\Office\SharePoint'), (Join-Path $env:LOCALAPPDATA 'Microsoft\ExchangeOnlineManagement'))
function Get-ChangedFiles([datetime]$Since) {
    foreach ($d in $script:TokenDirs) {
        if (-not (Test-Path -LiteralPath $d)) { continue }
        Get-ChildItem -LiteralPath $d -Recurse -File -Force -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -ge $Since } | ForEach-Object { $_.FullName }
    }
}

# The SharePoint admin address from the tenant name in the installed app's settings file, or ''.
function Get-SettingsAdminUrl {
    $file = Join-Path $env:LOCALAPPDATA 'M365 Governance\settings.env'
    if (-not (Test-Path -LiteralPath $file)) { return '' }
    foreach ($line in [IO.File]::ReadAllLines($file)) {
        if ($line -match '^\s*M365GOV_TENANT_NAME=([A-Za-z0-9-]+)\s*$') { return ('https://{0}-admin.sharepoint.com' -f $Matches[1].ToLowerInvariant()) }
    }
    return ''
}

$Reads = @{
    sharepoint = @(@{ command = 'Get-SPOTenant'; args = @{} }, @{ command = 'Get-SPOSite'; args = @{ Limit = 'All' } })
    exchange   = @(@{ command = 'Get-EXOMailbox'; args = @{ RecipientTypeDetails = 'SharedMailbox'; ResultSize = 'Unlimited' } })
    teams      = @(
        @{ command = 'Get-CsTeamsClientConfiguration'; args = @{} }, @{ command = 'Get-CsTenantFederationConfiguration'; args = @{} },
        @{ command = 'Get-CsTeamsMeetingPolicy'; args = @{} }, @{ command = 'Get-CsTeamsMessagingPolicy'; args = @{} })
}
$ModuleName = @{ sharepoint = 'Microsoft.Online.SharePoint.PowerShell'; exchange = 'ExchangeOnlineManagement'; teams = 'MicrosoftTeams' }

function Test-Module($Process, [string]$Module) {
    $installed = Get-Module -ListAvailable -Name $ModuleName[$Module] | Sort-Object Version -Descending | Select-Object -First 1
    if (-not $installed) { Add-Line 'FAIL' "${Module}: module $($ModuleName[$Module]) is not installed"; return }
    Add-Line 'INFO' "${Module}: module $($ModuleName[$Module]) $($installed.Version)"
    $connectArgs = @{}
    if ($Module -eq 'sharepoint') {
        if (-not $AdminUrl) { $AdminUrl = Get-SettingsAdminUrl }
        if (-not $AdminUrl) { Add-Line 'FAIL' 'sharepoint: pass -AdminUrl https://<tenant>-admin.sharepoint.com'; return }
        $connectArgs.Url = $AdminUrl
    }
    $since = Get-Date
    Add-Line 'INFO' "${Module}: connect sent; sign in where Microsoft's sign-in opens (wait up to $ConnectMinutes min)"
    $reply = Send-Request $Process @{ op = 'connect'; module = $Module; args = $connectArgs } ($ConnectMinutes * 60)
    if ($null -eq $reply) { return }
    if (-not $reply.ok) { Add-Line 'FAIL' "${Module}: connect failed: $($reply.error)"; return }
    Add-Line 'OK' ("{0}: connected after {1:0} s" -f $Module, ((Get-Date) - $since).TotalSeconds)
    $files = @(Get-ChangedFiles $since)
    if ($files.Count) { foreach ($f in $files) { Add-Line 'WARN' "${Module}: file written during the sign-in: $f" } }
    else { Add-Line 'OK' "${Module}: no sign-in file written in the folders checked" }
    foreach ($read in $Reads[$Module]) {
        $r = Send-Request $Process @{ op = 'get'; command = $read.command; args = $read.args } 600
        if ($null -eq $r) { continue }
        if ($r.ok) { Write-Rows $r.data $read.command } else { Add-Line 'FAIL' "$($read.command) failed: $($r.error)" }
    }
    $d = Send-Request $Process @{ op = 'disconnect'; module = $Module } 120
    if ($null -ne $d) { Add-Line ($(if ($d.ok) { 'OK' } else { 'WARN' })) "${Module}: disconnect $(if ($d.ok) { 'done' } else { $d.error })" }
}

# ---- run ----------------------------------------------------------------------------------------
Write-Host 'M365 Governance: PowerShell probe' -ForegroundColor Cyan
$script:Log.Add('M365 Governance PowerShell probe, ' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-dd HH:mm') + ' UTC')
Add-Line 'INFO' ("Windows PowerShell {0}, language mode {1}" -f $PSVersionTable.PSVersion, $ExecutionContext.SessionState.LanguageMode)
$proc = $null
try {
    $hostPath = Find-HostScript
    Add-Line 'INFO' "host script: $hostPath"
    $proc = Start-HostProcess $hostPath
    $ready = Wait-Reply $proc 0 60
    if ($null -eq $ready) { throw 'the host did not start' }
    if (-not $ready.ok) { throw "the host refused to start: $($ready.error)" }
    Add-Line 'OK' 'host ready'
    foreach ($m in $Modules) {
        try { Test-Module $proc $m } catch { Add-Line 'FAIL' "${m}: probe stopped: $($_.Exception.Message)" }
    }
} catch {
    Add-Line 'FAIL' $_.Exception.Message
} finally {
    if ($proc -and -not $proc.HasExited) { $proc.StandardInput.Close(); if (-not $proc.WaitForExit(10000)) { $proc.Kill() } }
    Get-EventSubscriber | Unregister-Event -ErrorAction SilentlyContinue
}
if (-not $LogPath) { $LogPath = Join-Path $PSScriptRoot 'powershell-probe.log' }
[IO.File]::WriteAllLines($LogPath, $script:Log.ToArray())
Write-Host ''
Write-Host ('Log written: {0} (safe to send; private values are masked).' -f (Protect-Text $LogPath))
