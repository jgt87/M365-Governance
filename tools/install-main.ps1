# M365 Governance installer: downloads the latest release from GitHub into
# %LOCALAPPDATA%\Programs\M365 Governance (no admin rights) and adds Start menu and desktop
# shortcuts. Data and settings go to %LOCALAPPDATA%\M365 Governance and survive every update.
# Run it again any time to update; the tool also updates itself when it starts (D-013).
#
#   powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/jgt87/M365-Governance/main/install.ps1 | iex"
#
# Optional: $env:M365GOV_APP_DIR installs somewhere else; $env:M365GOV_NO_SHORTCUTS = '1' skips
# the shortcuts.

$ErrorActionPreference = 'Stop'
$branch = 'https://raw.githubusercontent.com/jgt87/M365-Governance/main'

# The checks the installer needs before it changes anything.
if ($ExecutionContext.SessionState.LanguageMode -ne 'FullLanguage') {
    throw "Constrained Language mode ($($ExecutionContext.SessionState.LanguageMode)) blocks the installer (AppLocker or WDAC). Ask IT whether scripts may run in Full Language mode."
}
$nodeVersion = try { (& node --version) 2>$null } catch { '' }
if (-not ("$nodeVersion" -match '^v(\d+)\.') -or [int]$Matches[1] -lt 26) {
    Write-Host "  Node.js 26 or newer is needed$(if ($nodeVersion) { " (found $nodeVersion)" } else { ' (not found)' }). Install it from https://nodejs.org, then run this installer again." -ForegroundColor Red
    return
}

[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$tmp = Join-Path $env:TEMP ('m365gov-install-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
$null = New-Item -ItemType Directory -Path $tmp
try {
    # The release helpers: the same module the updater uses.
    $module = Join-Path $tmp 'Release.psm1'
    Invoke-WebRequest "$branch/tools/Release.psm1" -OutFile $module -UseBasicParsing
    Import-Module $module -Force
    Initialize-Web
    $dir = Get-M365GovAppDir
    $homeDir = Get-M365GovHome
    Write-Host "Installing M365 Governance into $dir" -ForegroundColor Cyan
    $release = Get-Release 'latest'
    Write-Host "Downloading $($release.tag_name)..."
    $from = Save-Release $release $tmp
    Install-AppFolder $from $dir (Join-Path $homeDir 'update-backup')
    $newSettings = Write-SettingsTemplate $homeDir
} finally {
    # A file still open (a virus scanner reading the zip) must not fail a finished install.
    try { [IO.Directory]::Delete($tmp, $true) } catch { Write-Host "  (the download folder $tmp could not be removed yet; it can be deleted later)" -ForegroundColor DarkGray }
}

if ($env:M365GOV_NO_SHORTCUTS -ne '1') {
    $shell = New-Object -ComObject WScript.Shell
    foreach ($folder in @([Environment]::GetFolderPath('Programs'), [Environment]::GetFolderPath('Desktop'))) {
        $lnk = $shell.CreateShortcut((Join-Path $folder 'M365 Governance.lnk'))
        $lnk.TargetPath = Join-Path $dir 'Start M365 Governance.cmd'
        $lnk.WorkingDirectory = $dir
        $lnk.Description = 'M365 Governance - read-only risk report for one Microsoft 365 tenant'
        $lnk.Save()
    }
}

Write-Host ''
Write-Host "M365 Governance $($release.tag_name) is installed." -ForegroundColor Green
Write-Host "  Settings:  $(Join-Path $homeDir 'settings.env')$(if ($newSettings) { ' (new: fill in the two IDs, see the README)' })"
Write-Host '  Start it:  M365 Governance shortcut on the desktop or in the Start menu'
Write-Host '  Demo:      "Start M365 Governance.cmd" --demo, in the app folder'
Write-Host '  Updates:   automatic at each start, or update.cmd in the app folder'
