<#
.SYNOPSIS
  Checks whether M365 Governance can run on this machine, and writes a log that is safe to send.
.DESCRIPTION
  Read-only toward the machine's settings: it changes no setting and installs nothing. It only
  creates a temporary test folder under %LOCALAPPDATA%, runs two small test programs from it and
  deletes it again.
  Checks: PowerShell and its language mode, execution policy, application control (AppLocker,
  WDAC), whether a program may run from a user folder (unsigned and signed), Node.js, the GitHub
  CLI, network access to the services the tool uses, the local port, and Windows data protection.
  The log holds no user name, machine name, domain, e-mail address, tenant id or user path:
  each of these is replaced by a placeholder.
  Run (Windows PowerShell 5.1):
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Check-TargetMachine.ps1
#>
param(
    # Where the log goes; default: next to this script.
    [string]$LogPath = ''
)

$ErrorActionPreference = 'Stop'
# Windows PowerShell's own module paths: started from PowerShell 7, 5.1 would load 7's modules and
# fail on Get-ExecutionPolicy and Get-AuthenticodeSignature.
$env:PSModulePath = (@([Environment]::GetEnvironmentVariable('PSModulePath', 'User'), [Environment]::GetEnvironmentVariable('PSModulePath', 'Machine'), (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'WindowsPowerShell\Modules')) | Where-Object { $_ }) -join ';'
$script:Lines = New-Object System.Collections.Generic.List[string]
$script:Counts = @{ OK = 0; WARN = 0; FAIL = 0; INFO = 0 }

# ---- masking --------------------------------------------------------------------------------
$maskPairs = @()
foreach ($pair in @(
        @($env:USERPROFILE, '<home>'), @($env:LOCALAPPDATA, '<localappdata>'), @($env:APPDATA, '<appdata>'),
        @($env:USERNAME, '<user>'), @($env:COMPUTERNAME, '<machine>'), @($env:USERDOMAIN, '<domain>'), @($env:USERDNSDOMAIN, '<domain>'))) {
    if ($pair[0]) { $maskPairs += , $pair }
}
function Hide-Private([string]$Text) {
    if (-not $Text) { return $Text }
    $t = $Text
    foreach ($p in $maskPairs) { $t = $t -replace [regex]::Escape($p[0]), $p[1] }
    $t = $t -replace '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}', '<guid>'
    $t = $t -replace '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '<email>'
    $t = $t -replace '(?i)[a-z]:\\users\\[^\\\s]+', '<home>'
    return $t
}

function Write-Check([string]$Level, [string]$Name, [string]$Detail) {
    $script:Counts[$Level] += 1
    $line = '{0,-4}  {1,-34} {2}' -f $Level, $Name, (Hide-Private $Detail)
    $script:Lines.Add($line)
    $color = @{ OK = 'Green'; WARN = 'Yellow'; FAIL = 'Red'; INFO = 'Gray' }[$Level]
    Write-Host $line -ForegroundColor $color
}

function Get-PathKind([string]$Path) {
    # Where a program lives, as a kind of folder only (the path itself is private).
    if (-not $Path) { return 'not found' }
    $p = $Path.ToLowerInvariant()
    if ($env:ProgramFiles -and $p.StartsWith($env:ProgramFiles.ToLowerInvariant())) { return 'Program Files' }
    if (${env:ProgramFiles(x86)} -and $p.StartsWith(${env:ProgramFiles(x86)}.ToLowerInvariant())) { return 'Program Files (x86)' }
    if ($env:LOCALAPPDATA -and $p.StartsWith($env:LOCALAPPDATA.ToLowerInvariant())) { return 'user folder (LocalAppData)' }
    if ($env:APPDATA -and $p.StartsWith($env:APPDATA.ToLowerInvariant())) { return 'user folder (AppData)' }
    if ($env:USERPROFILE -and $p.StartsWith($env:USERPROFILE.ToLowerInvariant())) { return 'user folder' }
    if ($env:SystemRoot -and $p.StartsWith($env:SystemRoot.ToLowerInvariant())) { return 'Windows folder' }
    return 'other folder'
}

# ---- checks ---------------------------------------------------------------------------------
function Test-PowerShell {
    $v = $PSVersionTable.PSVersion
    $level = 'OK'
    if ($PSVersionTable.PSEdition -ne 'Desktop' -or $v.Major -ne 5) { $level = 'WARN' }
    Write-Check $level 'Windows PowerShell' ("{0} ({1})" -f $v, $PSVersionTable.PSEdition)
    $mode = "$($ExecutionContext.SessionState.LanguageMode)"
    $mLevel = 'OK'
    if ($mode -ne 'FullLanguage') { $mLevel = 'FAIL' }
    Write-Check $mLevel 'Language mode' $mode
    $os = Get-CimInstance Win32_OperatingSystem
    Write-Check 'INFO' 'Windows' ("{0} build {1}, {2}" -f $os.Caption, $os.BuildNumber, $os.OSArchitecture)
}

function Test-ExecutionPolicy {
    foreach ($e in @(Get-ExecutionPolicy -List)) {
        if ("$($e.ExecutionPolicy)" -eq 'Undefined') { continue }
        $level = 'INFO'
        if ($e.Scope -in @('MachinePolicy', 'UserPolicy') -and "$($e.ExecutionPolicy)" -in @('AllSigned', 'Restricted')) { $level = 'WARN' }
        Write-Check $level ("Execution policy ({0})" -f $e.Scope) "$($e.ExecutionPolicy)"
    }
}

function Test-AppLocker {
    try {
        Import-Module AppLocker -ErrorAction Stop
        $xml = [xml](Get-AppLockerPolicy -Effective -Xml -ErrorAction Stop)
        $collections = @($xml.AppLockerPolicy.RuleCollection)
        if ($collections.Count -eq 0) { Write-Check 'OK' 'AppLocker' 'no rules'; return }
        foreach ($c in $collections) {
            $rules = @($c.ChildNodes | Where-Object { $_.LocalName -like '*Rule' })
            $mode = "$($c.EnforcementMode)"
            if (-not $mode) { $mode = 'NotConfigured' }
            $level = 'INFO'
            if ($c.Type -eq 'Exe' -and $mode -eq 'Enabled' -and $rules.Count -gt 0) { $level = 'WARN' }
            Write-Check $level ("AppLocker {0}" -f $c.Type) ("{0}, {1} rules" -f $mode, $rules.Count)
        }
    } catch {
        Write-Check 'INFO' 'AppLocker' ("not readable here: {0}" -f $_.Exception.Message)
    }
    try {
        $svc = Get-Service -Name AppIDSvc -ErrorAction Stop
        Write-Check 'INFO' 'Application Identity service' "$($svc.Status)"
    } catch { Write-Check 'INFO' 'Application Identity service' 'not found' }
}

function Test-Wdac {
    try {
        $dg = Get-CimInstance -Namespace 'root\Microsoft\Windows\DeviceGuard' -ClassName Win32_DeviceGuard -ErrorAction Stop
        $names = @{ 0 = 'off'; 1 = 'audit only'; 2 = 'enforced' }
        $um = [int]$dg.UsermodeCodeIntegrityPolicyEnforcementStatus
        $level = 'OK'
        if ($um -eq 2) { $level = 'WARN' }
        Write-Check $level 'WDAC user-mode code integrity' $names[$um]
    } catch { Write-Check 'INFO' 'WDAC' ("not readable here: {0}" -f $_.Exception.Message) }
}

function Invoke-TestProgram([string]$Exe) {
    # Exit code of the program, or the reason it did not start.
    try {
        $p = Start-Process -FilePath $Exe -ArgumentList '/?' -WindowStyle Hidden -PassThru -Wait -ErrorAction Stop
        return @{ started = $true; detail = "started (exit code $($p.ExitCode))" }
    } catch {
        return @{ started = $false; detail = $_.Exception.Message }
    }
}

function Test-UserFolderPrograms {
    $dir = Join-Path $env:LOCALAPPDATA ('m365gov-check-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
    $null = New-Item -ItemType Directory -Path $dir
    try {
        # 1. An unsigned program, built here from four lines of C#: like a self-built tool.
        $unsigned = Join-Path $dir 'unsigned-test.exe'
        try {
            Add-Type -TypeDefinition 'public static class P { public static int Main() { return 0; } }' -OutputAssembly $unsigned -OutputType ConsoleApplication -ErrorAction Stop
            $r = Invoke-TestProgram $unsigned
            $level = 'OK'
            if (-not $r.started) { $level = 'FAIL' }
            Write-Check $level 'Unsigned program in user folder' $r.detail
        } catch { Write-Check 'INFO' 'Unsigned program in user folder' ("could not build the test program: {0}" -f $_.Exception.Message) }
        # 2. A program signed by Microsoft, copied to the same folder: like a copied node.exe.
        $signed = Join-Path $dir 'signed-test.exe'
        Copy-Item -LiteralPath (Join-Path $env:SystemRoot 'System32\where.exe') -Destination $signed
        $r2 = Invoke-TestProgram $signed
        $level2 = 'OK'
        if (-not $r2.started) { $level2 = 'FAIL' }
        Write-Check $level2 'Signed program in user folder' $r2.detail
    } finally {
        try { Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction Stop } catch { Write-Check 'INFO' 'Test folder' 'could not be removed yet; it can be deleted later' }
    }
}

function Test-Node {
    $cmd = Get-Command node -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $cmd) { Write-Check 'WARN' 'Node.js' 'not found on PATH'; return }
    try {
        $v = (& $cmd.Source --version 2>&1 | Select-Object -First 1)
        $level = 'OK'
        # 24 or newer runs the tool; the installer tries Node 26 for the user (D-018).
        if ("$v" -notmatch '^v(2[4-9]|[3-9]\d)\.') { $level = 'WARN' }
        Write-Check $level 'Node.js' ("{0}, in {1}" -f $v, (Get-PathKind $cmd.Source))
    } catch { Write-Check 'FAIL' 'Node.js' ("found, but did not start: {0}" -f $_.Exception.Message) }
    $sig = Get-AuthenticodeSignature -FilePath $cmd.Source
    Write-Check 'INFO' 'Node.js signature' "$($sig.Status)"
}

function Test-GitHubCli {
    # Not needed to install or update since the repo is public (D-013); reported for information.
    $gh = Get-Command gh -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $gh) { Write-Check 'INFO' 'GitHub CLI (gh)' 'not found on PATH (not needed)'; return }
    $v = (& $gh.Source --version 2>&1 | Select-Object -First 1)
    Write-Check 'OK' 'GitHub CLI (gh)' ("{0}, in {1}" -f $v, (Get-PathKind $gh.Source))
    $eap = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
    try { $null = & $gh.Source auth status 2>&1; $code = $LASTEXITCODE } finally { $ErrorActionPreference = $eap }
    $level = 'OK'; $text = 'signed in'
    if ($code -ne 0) { $level = 'INFO'; $text = 'not signed in (not needed)' }
    Write-Check $level 'GitHub CLI sign-in' $text
}

function Test-Winget {
    $w = Get-Command winget -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($w) { Write-Check 'INFO' 'winget' 'found' } else { Write-Check 'INFO' 'winget' 'not found' }
}

function Test-Endpoint([string]$Name, [string]$Url) {
    try {
        $r = Invoke-WebRequest -Uri $Url -Method Head -UseBasicParsing -TimeoutSec 15 -ErrorAction Stop
        Write-Check 'OK' $Name ("reachable (HTTP {0})" -f [int]$r.StatusCode)
    } catch {
        $resp = $_.Exception.Response
        if ($resp) { Write-Check 'OK' $Name ("reachable (HTTP {0})" -f [int]$resp.StatusCode) }
        else { Write-Check 'FAIL' $Name ("not reachable: {0}" -f $_.Exception.Message) }
    }
}

function Get-PageTitle([string]$Text) {
    <# The <title> of an HTML page (a proxy or filter block page), else ''. #>
    $m = [regex]::Match($Text, '(?is)<title>\s*(.{0,80}?)\s*</title>')
    if ($m.Success) { return $m.Groups[1].Value } else { return '' }
}

function Test-InstallerFile([string]$Name, [string]$Url, [string]$Start) {
    <# Downloads one installer file as the install command does (irm), and says what came back:
       an empty text makes "irm ... | iex" fail with "Cannot bind argument to parameter 'Command'". #>
    try {
        $r = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 30 -ErrorAction Stop
        $text = [string]$r.Content
        $detail = 'HTTP {0}, {1}, {2} characters' -f [int]$r.StatusCode, $r.Headers['Content-Type'], $text.Length
        if ($text.StartsWith($Start)) { Write-Check 'OK' $Name $detail }
        elseif ($text.Length -eq 0) { Write-Check 'FAIL' $Name "$detail; the download is empty (a proxy or web filter may block it)" }
        else { Write-Check 'FAIL' $Name ("{0}; not the installer, page title: '{1}'" -f $detail, (Get-PageTitle $text)) }
    } catch {
        Write-Check 'FAIL' $Name ("download failed: {0}" -f $_.Exception.Message)
    }
    try {
        $irm = Invoke-RestMethod -Uri $Url -TimeoutSec 30 -ErrorAction Stop
        $kind = if ($null -eq $irm) { 'nothing' } else { $irm.GetType().Name }
        Write-Check 'INFO' "$Name (irm)" ("returns {0}, {1} characters" -f $kind, ([string]$irm).Length)
    } catch {
        Write-Check 'FAIL' "$Name (irm)" ("failed: {0}" -f $_.Exception.Message)
    }
}

function Test-Network {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    $proxy = [Net.WebRequest]::DefaultWebProxy
    $uses = $false
    if ($proxy) { $uses = -not $proxy.IsBypassed([Uri]'https://graph.microsoft.com') }
    Write-Check 'INFO' 'Web proxy' $(if ($uses) { 'used for Microsoft Graph' } else { 'none' })
    if ($proxy) { $proxy.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials }
    Test-Endpoint 'Microsoft sign-in' 'https://login.microsoftonline.com/common/v2.0/.well-known/openid-configuration'
    Test-Endpoint 'Microsoft Graph' 'https://graph.microsoft.com/v1.0/$metadata'
    Test-Endpoint 'GitHub API' 'https://api.github.com/'
    Test-Endpoint 'GitHub raw files (installer)' 'https://raw.githubusercontent.com/'
    Test-Endpoint 'GitHub release downloads' 'https://objects.githubusercontent.com/'
    $raw = 'https://raw.githubusercontent.com/jgt87/M365-Governance/main'
    Test-InstallerFile 'Installer start file' "$raw/install.ps1" '# M365 Governance installer'
    Test-InstallerFile 'Installer main file' "$raw/tools/install-main.ps1" '# M365 Governance installer'
}

function Test-Port([int]$Port) {
    $l = New-Object Net.Sockets.TcpListener ([Net.IPAddress]::Loopback, $Port)
    try { $l.Start(); Write-Check 'OK' ("Local port {0}" -f $Port) 'free' }
    catch { Write-Check 'WARN' ("Local port {0}" -f $Port) 'in use by another program' }
    finally { try { $l.Stop() } catch { } }
}

function Test-Efs {
    # The tool encrypts its data folder with EFS and does not start without it (D-010).
    $dir = Join-Path $env:LOCALAPPDATA ('m365gov-efs-check-' + [guid]::NewGuid().ToString('N'))
    try {
        New-Item -ItemType Directory -Path $dir | Out-Null
        Set-Content -LiteralPath (Join-Path $dir 'probe.txt') -Value 'check'
        & cipher.exe /e ('/s:' + $dir) | Out-Null
        $items = @(Get-Item -LiteralPath $dir) + @(Get-ChildItem -LiteralPath $dir -File)
        $plain = @($items | Where-Object { -not ("$($_.Attributes)" -match 'Encrypted') }).Count
        if ($plain -eq 0) { Write-Check 'OK' 'Folder encryption (EFS)' 'works for this Windows user' }
        else { Write-Check 'FAIL' 'Folder encryption (EFS)' 'cipher ran, but the folder is not encrypted' }
    } catch { Write-Check 'FAIL' 'Folder encryption (EFS)' $_.Exception.Message }
    finally { Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue }
}

function Invoke-Safely([scriptblock]$Check, [string]$Name) {
    # One check that fails must not stop the others.
    try { & $Check } catch { Write-Check 'FAIL' $Name ("check stopped: {0}" -f $_.Exception.Message) }
}

# ---- run --------------------------------------------------------------------------------------
Write-Host 'M365 Governance: target machine check' -ForegroundColor Cyan
$script:Lines.Add('M365 Governance target machine check, ' + (Get-Date).ToUniversalTime().ToString('yyyy-MM-dd HH:mm') + ' UTC')
Invoke-Safely { Test-PowerShell } 'PowerShell'
Invoke-Safely { Test-ExecutionPolicy } 'Execution policy'
Invoke-Safely { Test-AppLocker } 'AppLocker'
Invoke-Safely { Test-Wdac } 'WDAC'
Invoke-Safely { Test-UserFolderPrograms } 'Programs in user folder'
Invoke-Safely { Test-Node } 'Node.js'
Invoke-Safely { Test-GitHubCli } 'GitHub CLI'
Invoke-Safely { Test-Winget } 'winget'
Invoke-Safely { Test-Network } 'Network'
Invoke-Safely { Test-Port 5230 } 'Local port'
Invoke-Safely { Test-Efs } 'EFS'

$summary = 'Result: {0} OK, {1} WARN, {2} FAIL, {3} INFO' -f $script:Counts.OK, $script:Counts.WARN, $script:Counts.FAIL, $script:Counts.INFO
$script:Lines.Add($summary)
if (-not $LogPath) { $LogPath = Join-Path $PSScriptRoot 'target-machine-check.log' }
[IO.File]::WriteAllLines($LogPath, $script:Lines.ToArray())
Write-Host ''
Write-Host $summary
Write-Host 'Log written next to this script: target-machine-check.log (safe to send; private values are masked).'
