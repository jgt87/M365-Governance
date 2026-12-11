<#
.SYNOPSIS
  Brings an installed M365 Governance up to date with the latest GitHub release (D-013).
.DESCRIPTION
  Compares the installed package.json version with the latest release, downloads the new zip,
  checks it against SHA256SUMS and mirrors it into the app folder; a failed copy puts the old
  version back. Data, settings and update state stay in %LOCALAPPDATA%\M365 Governance.
  Never fails the caller: any problem is reported on stderr and the installed version runs.
  Turn automatic updates off with "autoUpdate": false in %LOCALAPPDATA%\M365 Governance\update.json.
  -To vX.Y.Z goes to that release; the newer ones are skipped until a newer one comes out.
  A source folder (a git clone) is never changed.
#>
param(
    [switch]$Force,     # check even when automatic updates are off
    [switch]$Report,    # also say "up to date" (update.cmd)
    [string]$To = ''
)

$ErrorActionPreference = 'Stop'
$appDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
Import-Module (Join-Path $PSScriptRoot 'Release.psm1') -Force
Import-Module (Join-Path $PSScriptRoot 'NodeRuntime.psm1') -Force
$homeDir = Get-M365GovHome

function Say([string]$Message) { [Console]::Error.WriteLine("[M365 Governance update] $Message") }

function Get-Target([string]$Current) {
    <# The release to install, or $null with the reason said. #>
    if ($To) {
        $v = ConvertTo-ReleaseVersion $To
        if (-not $v) { Say "'$To' is not a release; give one like v0.2.1."; return $null }
        return Get-Release "tags/v$v"
    }
    $release = Get-Release 'latest'
    if (Test-SameRelease $release.tag_name $Current) { if ($Report) { Say "Up to date ($Current)." }; return $null }
    $settings = Get-UpdateSettings $homeDir
    if (Test-ReleaseSkipped $release.tag_name $settings.skipUpdates) { Say "$($release.tag_name) is skipped (you went back from it); remove skipUpdates from update.json to take it."; return $null }
    $release
}

try {
    if (Test-Path -LiteralPath (Join-Path $appDir '.git')) { if ($Report) { Say 'This is a source folder (git clone); update it with git.' }; exit 0 }
    # The Start menu shortcut "M365 Governance", also for an install that predates it or lost it.
    try { Update-AppShortcuts $appDir } catch { Say "shortcut not written: $($_.Exception.Message)" }
    if (-not $Force -and -not $To -and -not (Get-UpdateSettings $homeDir).autoUpdate) { exit 0 }
    Initialize-Web
    # Node 26 for this user, kept on the newest 26; a failure keeps the Node there is (D-018).
    $null = Update-Node $homeDir ${function:Say}
    $current = Get-InstalledVersion $appDir
    $release = Get-Target $current
    if (-not $release) { exit 0 }
    $tmp = Join-Path $env:TEMP ('m365gov-update-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
    $null = New-Item -ItemType Directory -Path $tmp
    try {
        $from = Save-Release $release $tmp
        Install-AppFolder $from $appDir (Join-Path $homeDir 'update-backup')
    } finally {
        try { [IO.Directory]::Delete($tmp, $true) } catch { }
    }
    Say "updated $(if ($current) { $current } else { '(unknown)' }) -> $($release.tag_name)"
    if ($To) {
        $latest = try { [string](Get-Release 'latest').tag_name } catch { '' }
        if ($latest -and -not (Test-SameRelease $latest $release.tag_name)) { Set-SkipUpdates $homeDir @($latest); Say "automatic updates skip releases up to $latest." }
    } elseif ((Get-UpdateSettings $homeDir).skipUpdates.Count) { Set-SkipUpdates $homeDir @() }
} catch {
    Say "update skipped: $($_.Exception.Message)"
}
exit 0
