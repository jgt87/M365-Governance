# Release helpers for the installer and the updater (Windows PowerShell 5.1, ASCII only).
# Pure parts are tested in tests/ps/Release.Tests.ps1; the download and copy parts are thin.
# Releases come from the public GitHub repo (D-013); each zip is checked against SHA256SUMS.

$script:Repo = 'jgt87/M365-Governance'
$script:ZipPattern = 'm365-governance-v*.zip'

function Get-M365GovRepo { $script:Repo }

function Get-M365GovHome {
    <# Data, settings and update state: outside the app folder, which an update mirrors. #>
    if ($env:M365GOV_HOME) { return $env:M365GOV_HOME }
    Join-Path $env:LOCALAPPDATA 'M365 Governance'
}

function Get-M365GovAppDir {
    if ($env:M365GOV_APP_DIR) { return $env:M365GOV_APP_DIR }
    Join-Path $env:LOCALAPPDATA 'Programs\M365 Governance'
}

function ConvertTo-ReleaseVersion([string]$Text) {
    <# "v0.2.1" or "0.2.1" as a [version]; anything else as $null. #>
    if ($Text -match '^\s*v?(\d+)\.(\d+)\.(\d+)\s*$') { return [version]("{0}.{1}.{2}" -f $Matches[1], $Matches[2], $Matches[3]) }
    $null
}

function Test-SameRelease([string]$A, [string]$B) {
    $va = ConvertTo-ReleaseVersion $A; $vb = ConvertTo-ReleaseVersion $B
    [bool]($va -and $vb -and $va -eq $vb)
}

function Test-ReleaseSkipped([string]$Tag, [object[]]$SkipList) {
    <# True when the operator went back from this release, or from a newer one. #>
    $v = ConvertTo-ReleaseVersion $Tag
    if (-not $v) { return $false }
    foreach ($s in @($SkipList)) { $sv = ConvertTo-ReleaseVersion "$s"; if ($sv -and $v -le $sv) { return $true } }
    $false
}

function Get-ZipAsset([object]$Release) {
    @($Release.assets | Where-Object { $_.name -like $script:ZipPattern }) | Select-Object -First 1
}

function Get-ExpectedHash([string]$SumsText, [string]$Name) {
    <# The hash SHA256SUMS lists for $Name ("<hash>  <name>" or "<hash> *<name>"), or ''. #>
    $line = @($SumsText -split "`n" | Where-Object { $_ -match ('^[0-9a-fA-F]{64}\s+\*?' + [regex]::Escape($Name) + '\s*$') }) | Select-Object -First 1
    if ($line) { return ($line -split '\s+')[0].ToLowerInvariant() }
    ''
}

function Get-Sha256([string]$Path) {
    # .NET, not Get-FileHash: that cmdlet is missing when 5.1 is started from PowerShell 7.
    $sha = [Security.Cryptography.SHA256]::Create()
    $fs = [IO.File]::OpenRead($Path)
    try { -join ($sha.ComputeHash($fs) | ForEach-Object { $_.ToString('x2') }) } finally { $fs.Dispose(); $sha.Dispose() }
}

function Get-InstalledVersion([string]$AppDir) {
    $file = Join-Path $AppDir 'package.json'
    if (-not (Test-Path -LiteralPath $file)) { return '' }
    try { [string](([IO.File]::ReadAllText($file) | ConvertFrom-Json).version) } catch { '' }
}

function Get-UpdateSettings([string]$HomeDir) {
    <# update.json in the home folder: "autoUpdate" (default true) and "skipUpdates" (tags). #>
    $out = [pscustomobject]@{ autoUpdate = $true; skipUpdates = @() }
    $file = Join-Path $HomeDir 'update.json'
    if (-not (Test-Path -LiteralPath $file)) { return $out }
    try { $j = [IO.File]::ReadAllText($file) | ConvertFrom-Json } catch { return $out }
    if ($null -ne $j.autoUpdate) { $out.autoUpdate = [bool]$j.autoUpdate }
    if ($null -ne $j.skipUpdates) { $out.skipUpdates = @($j.skipUpdates | ForEach-Object { "$_" }) }
    $out
}

function Set-SkipUpdates([string]$HomeDir, [string[]]$Tags) {
    $settings = Get-UpdateSettings $HomeDir
    $null = New-Item -ItemType Directory -Force -Path $HomeDir
    $json = [pscustomobject]@{ autoUpdate = $settings.autoUpdate; skipUpdates = @($Tags | Where-Object { $_ }) } | ConvertTo-Json
    [IO.File]::WriteAllText((Join-Path $HomeDir 'update.json'), $json)
}

function Initialize-Web {
    [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
    if ([Net.WebRequest]::DefaultWebProxy) { [Net.WebRequest]::DefaultWebProxy.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials }
}

function Get-Release([string]$Which = 'latest') {
    <# 'latest' or 'tags/vX.Y.Z' from the GitHub API (public repo, no sign-in). #>
    Invoke-RestMethod "https://api.github.com/repos/$script:Repo/releases/$Which" -TimeoutSec 20 -Headers @{ 'User-Agent' = 'M365Governance-updater' }
}

function Save-Release([object]$Release, [string]$Dir) {
    <# Downloads the release zip, checks it against SHA256SUMS and unpacks it; returns the folder.
       A release without SHA256SUMS, or a zip that does not match, is refused. #>
    $asset = Get-ZipAsset $Release
    $sumsAsset = @($Release.assets | Where-Object { $_.name -eq 'SHA256SUMS' }) | Select-Object -First 1
    if (-not $asset) { throw "release $($Release.tag_name) has no package zip" }
    if (-not $sumsAsset) { throw "release $($Release.tag_name) has no SHA256SUMS; nothing was changed" }
    $zip = Join-Path $Dir $asset.name
    $sums = Join-Path $Dir 'SHA256SUMS'
    Invoke-WebRequest $asset.browser_download_url -OutFile $zip -UseBasicParsing -TimeoutSec 300
    # To a file: GitHub serves it as octet-stream, which 5.1 returns as bytes, not text.
    Invoke-WebRequest $sumsAsset.browser_download_url -OutFile $sums -UseBasicParsing -TimeoutSec 60
    $want = Get-ExpectedHash ([IO.File]::ReadAllText($sums)) $asset.name
    if (-not $want) { throw "SHA256SUMS of $($Release.tag_name) does not list $($asset.name)" }
    if ((Get-Sha256 $zip) -ne $want) { throw "the download of $($Release.tag_name) does not match its SHA256SUMS; nothing was changed" }
    $out = Join-Path $Dir 'unpacked'
    # .NET, not Expand-Archive: 5.1 started from PowerShell 7 can load 7's Archive module and fail.
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, $out)
    if (-not (Test-Path -LiteralPath (Join-Path $out 'server.mjs'))) { throw "the package of $($Release.tag_name) has no server.mjs" }
    $out
}

function Copy-AppFolder([string]$From, [string]$To) {
    <# Mirrors $From into $To. A data folder or .env left in the app folder is never removed.
       /IS /IT: copy every file, even one robocopy calls "same" (same size and time): a changed
       file can keep both, and a skipped file would leave old code beside the new version. #>
    $null = New-Item -ItemType Directory -Force -Path $To
    $null = & robocopy.exe $From $To /MIR /IS /IT /R:3 /W:2 /NFL /NDL /NJH /NJS /NP /XF '.env' /XD 'data'
    $LASTEXITCODE
}

function Get-DifferentFiles([string]$From, [string]$To) {
    <# The files of $From (relative paths) whose copy in $To is missing or has other content. #>
    # EnumerateFiles keeps $From as given: Resolve-Path and FullName can differ from it in an 8.3
    # short path (CI temp folders), which cut the relative names at the wrong place.
    $base = $From.TrimEnd('\') + '\'
    $out = @([IO.Directory]::EnumerateFiles($base, '*', [IO.SearchOption]::AllDirectories) | ForEach-Object {
            $rel = $_.Substring($base.Length)
            $other = Join-Path $To $rel
            if (-not (Test-Path -LiteralPath $other) -or (Get-Sha256 $_) -ne (Get-Sha256 $other)) { $rel }
        })
    , $out
}

function Install-AppFolder([string]$From, [string]$To, [string]$BackupDir) {
    <# The new version in, or the old one back whole: a backup first, restored when the copy fails. #>
    $had = Test-Path -LiteralPath (Join-Path $To 'package.json')
    if ($had) {
        $code = Copy-AppFolder $To $BackupDir
        if ($code -ge 8) { throw "the backup of the installed version failed (robocopy code $code); nothing was changed" }
    }
    # Release zips give every file the same date (1980-01-01). robocopy skips a file of the same size
    # and date even with /IS /IT, so package.json and index.html stayed old beside the new server
    # (blank page, 2026-12-11; tests/ps/Release.Tests.ps1). The new files get today's date first,
    # and every file is compared after the copy.
    $now = Get-Date
    Get-ChildItem -LiteralPath $From -Recurse -File | ForEach-Object { $_.LastWriteTime = $now }
    $code = Copy-AppFolder $From $To
    if ($code -lt 8 -and (Get-DifferentFiles $From $To).Count) { $code = 16 }
    if ($code -ge 8) {
        $back = if ($had) { Copy-AppFolder $BackupDir $To } else { 0 }
        $what = if ($had -and $back -lt 8) { 'the previous version was put back' } elseif ($had) { 'putting the previous version back failed too' } else { 'nothing was installed before' }
        throw "copying the new version failed (robocopy code $code, a file in use?); $what"
    }
    if ($had) { try { Remove-Item -LiteralPath $BackupDir -Recurse -Force } catch { } }
}

function Write-SettingsTemplate([string]$HomeDir) {
    <# settings.env in the home folder, once: the server reads it at each start. #>
    $file = Join-Path $HomeDir 'settings.env'
    if (Test-Path -LiteralPath $file) { return $false }
    $null = New-Item -ItemType Directory -Force -Path $HomeDir
    $text = @(
        '# M365 Governance settings. The IDs are optional: left empty, the tool signs in with',
        '# Microsoft''s public app. Settings, App registration, in the dashboard fills them in (README).',
        'M365GOV_CLIENT_ID=',
        'M365GOV_TENANT_ID=',
        '# Optional, with their defaults: README, Limits.',
        '# M365GOV_MODULES=sharepoint',
        '# M365GOV_SITES_PER_RUN=5000'
    ) -join "`r`n"
    [IO.File]::WriteAllText($file, $text + "`r`n")
    $true
}

function Get-ShortcutPaths {
    <# The Start menu and desktop shortcuts of the tool, both named "M365 Governance". #>
    [pscustomobject]@{
        StartMenu = Join-Path ([Environment]::GetFolderPath('Programs')) 'M365 Governance.lnk'
        Desktop   = Join-Path ([Environment]::GetFolderPath('Desktop')) 'M365 Governance.lnk'
    }
}

function Set-AppShortcut([string]$Path, [string]$AppDir) {
    <# Writes one shortcut to the start file, with the app icon when the package has it. #>
    $shell = New-Object -ComObject WScript.Shell
    $lnk = $shell.CreateShortcut($Path)
    $lnk.TargetPath = Join-Path $AppDir 'Start M365 Governance.cmd'
    $lnk.WorkingDirectory = $AppDir
    $lnk.Description = 'M365 Governance - read-only risk report for one Microsoft 365 tenant'
    $icon = Join-Path $AppDir 'M365 Governance.ico'
    if (Test-Path -LiteralPath $icon) { $lnk.IconLocation = "$icon,0" }
    $lnk.Save()
}

function Update-AppShortcuts([string]$AppDir, [switch]$Install) {
    <# The installer writes both shortcuts. The updater puts the Start menu one back (with the
       current icon) and refreshes the desktop one only when it is still there: a person may
       have removed it. $env:M365GOV_NO_SHORTCUTS = '1' writes none. #>
    if ($env:M365GOV_NO_SHORTCUTS -eq '1') { return }
    $paths = Get-ShortcutPaths
    Set-AppShortcut $paths.StartMenu $AppDir
    if ($Install -or (Test-Path -LiteralPath $paths.Desktop)) { Set-AppShortcut $paths.Desktop $AppDir }
}

Export-ModuleMember -Function *
