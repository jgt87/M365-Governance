# Machine check for the PowerShell reads (D-012, D-026): which PowerShell hosts are present, the
# language mode, and whether each module the session needs is installed, at or above its minimum.
# It never installs anything, never connects and never uses the network; it only says the
# Install-Module command to run. Windows PowerShell 5.1 compatible.
#   powershell -NoProfile -File tools/check-powershell.ps1
# Exit code 0: all present. 1: something is missing or too old.
# Run it with powershell.exe: the session uses Windows PowerShell 5.1, and Get-Module -ListAvailable
# lists only the module folders of the host that runs it.
$ErrorActionPreference = 'Stop'

# The modules of PS_MODULES in server/powershell/types.ts. Minimum versions, checked 2026-12-11
# on powershellgallery.com and learn.microsoft.com:
# - SharePoint: the newest release on that day; no release notes say which older build is enough.
# - Exchange: 3.7.2 has Web Account Manager sign-in and -DisableWAM; 3.10 and later need
#   PowerShell 7.6 in pwsh, any version runs in Windows PowerShell 5.1.
# - Teams (checked 2026-12-12): 7.9.0 is the first release whose sign-in uses Web Account Manager
#   (and -DisableWAM); it runs in Windows PowerShell 5.1 with .NET Framework 4.7.2 or later.
function Get-NeededModule {
    @(
        [pscustomobject]@{ Key = 'sharepoint'; Name = 'Microsoft.Online.SharePoint.PowerShell'; Min = [version]'16.0.27814.12015' },
        [pscustomobject]@{ Key = 'exchange'; Name = 'ExchangeOnlineManagement'; Min = [version]'3.7.2' },
        [pscustomobject]@{ Key = 'teams'; Name = 'MicrosoftTeams'; Min = [version]'7.9.0' }
    )
}

# Every installed copy of a module. Its own function so tests can mock it: Pester 3.4 cannot mock
# Get-Module in 5.1, whose -PSEdition parameter clashes with the read-only $PSEdition variable.
function Get-ModuleListAvailable([string]$Name) {
    Get-Module -ListAvailable -Name $Name -ErrorAction SilentlyContinue
}

# The newest installed version of a module, or $null.
function Get-InstalledModuleVersion([string]$Name) {
    $found = @(Get-ModuleListAvailable $Name)
    if ($found.Count -eq 0) { return $null }
    ($found | Sort-Object -Property Version -Descending | Select-Object -First 1).Version
}

# One result per needed module: Ok, and the line to print.
function Test-NeededModule($Need) {
    $have = Get-InstalledModuleVersion $Need.Name
    $install = "Install-Module -Name $($Need.Name) -Scope CurrentUser -MinimumVersion $($Need.Min)"
    if ($null -eq $have) {
        return [pscustomobject]@{ Ok = $false; Line = "MISSING  $($Need.Name): not installed (needs $($Need.Min) or newer). Run: $install" }
    }
    if ($have -lt $Need.Min) {
        return [pscustomobject]@{ Ok = $false; Line = "OLD      $($Need.Name) ${have}: needs $($Need.Min) or newer. Run: $install" }
    }
    [pscustomobject]@{ Ok = $true; Line = "OK       $($Need.Name) $have (needs $($Need.Min) or newer)" }
}

# Windows PowerShell's version from the registry, without starting it; $null when it is not there.
function Get-DesktopPowerShellVersion {
    $key = 'HKLM:\SOFTWARE\Microsoft\PowerShell\3\PowerShellEngine'
    if (-not (Test-Path -LiteralPath $key)) { return $null }
    $text = (Get-ItemProperty -LiteralPath $key -ErrorAction SilentlyContinue).PowerShellVersion
    if (-not $text) { return $null }
    [version]$text
}

# The version of pwsh on PATH, without starting it; $null when there is none.
function Get-PwshVersion {
    $cmd = Get-Command -Name pwsh -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
    if (-not $cmd) { return $null }
    $cmd.Version
}

function Get-LanguageModeName { [string]$ExecutionContext.SessionState.LanguageMode }

function Get-HostEdition { [string]$PSVersionTable.PSEdition }

# Prints one line per check through $Say and returns the exit code. The default prints to the
# host, not to the output stream, so the only output is the exit code.
function Invoke-PowerShellCheck([scriptblock]$Say = { param($m) Write-Host $m }) {
    $ok = $true

    $desktop = Get-DesktopPowerShellVersion
    if ($null -ne $desktop -and $desktop -ge [version]'5.1') {
        & $Say "OK       Windows PowerShell (powershell.exe) $desktop"
    } else {
        $ok = $false
        & $Say "MISSING  Windows PowerShell 5.1 (powershell.exe): the PowerShell session runs in it."
    }

    $pwsh = Get-PwshVersion
    if ($null -ne $pwsh) { & $Say "INFO     PowerShell 7 (pwsh) ${pwsh}: not used by the session." }
    else { & $Say "INFO     PowerShell 7 (pwsh): not installed; not needed." }

    if ((Get-HostEdition) -ne 'Desktop') {
        & $Say "INFO     This check runs in pwsh, so it lists pwsh's module folders. Run it with powershell.exe for the session's view."
    }

    $mode = Get-LanguageModeName
    if ($mode -eq 'FullLanguage') {
        & $Say "OK       Language mode: $mode"
    } else {
        $ok = $false
        & $Say "BLOCKED  Language mode: $mode. Connect-ExchangeOnline loads a module it writes at sign-in, which this mode blocks unless it is signed."
    }

    foreach ($need in Get-NeededModule) {
        $result = Test-NeededModule $need
        if (-not $result.Ok) { $ok = $false }
        & $Say $result.Line
    }

    if ($ok) { return 0 }
    1
}

# Dot-sourced by the tests: define the functions only.
if ($MyInvocation.InvocationName -ne '.') { exit (Invoke-PowerShellCheck) }
