# Pester 3.4 tests for tools/check-powershell.ps1: the machine check for the PowerShell reads
# (D-012, D-026). The Get-Module wrapper and the host probes are mocked; nothing is installed or
# started. Pester 3.4 cannot mock Get-Module itself in 5.1 (its -PSEdition parameter).
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
. (Join-Path $root 'tools\check-powershell.ps1')

Describe 'Get-NeededModule' {
    It 'lists the modules of PS_MODULES, each with a minimum version' {
        $needs = @(Get-NeededModule)
        ($needs | ForEach-Object { $_.Key }) -join ',' | Should Be 'sharepoint,exchange,teams'
        $needs[0].Name | Should Be 'Microsoft.Online.SharePoint.PowerShell'
        $needs[1].Name | Should Be 'ExchangeOnlineManagement'
        $needs[1].Min | Should Be ([version]'3.7.2')
        $needs[2].Name | Should Be 'MicrosoftTeams'
        $needs[2].Min | Should Be ([version]'7.9.0')
    }
}

Describe 'Test-NeededModule' {
    $need = [pscustomobject]@{ Key = 'exchange'; Name = 'ExchangeOnlineManagement'; Min = [version]'3.7.2' }
    It 'says the install command when the module is missing' {
        Mock Get-ModuleListAvailable{ }
        $r = Test-NeededModule $need
        $r.Ok | Should Be $false
        $r.Line | Should Match '^MISSING  ExchangeOnlineManagement: not installed'
        $r.Line | Should Match 'Install-Module -Name ExchangeOnlineManagement -Scope CurrentUser -MinimumVersion 3\.7\.2'
    }
}

# Its own Describe: Pester 3.4 keeps a Describe's mocks for all its tests.
Describe 'Test-NeededModule with versions installed' {
    $need = [pscustomobject]@{ Key = 'exchange'; Name = 'ExchangeOnlineManagement'; Min = [version]'3.7.2' }
    It 'takes the newest of several versions, comparing as versions, not text' {
        Mock Get-ModuleListAvailable{ @([pscustomobject]@{ Version = [version]'3.10.1' }, [pscustomobject]@{ Version = [version]'3.9.0' }) }
        $r = Test-NeededModule $need
        $r.Ok | Should Be $true
        $r.Line | Should Be 'OK       ExchangeOnlineManagement 3.10.1 (needs 3.7.2 or newer)'
    }
}

Describe 'Test-NeededModule with an old version' {
    $need = [pscustomobject]@{ Key = 'exchange'; Name = 'ExchangeOnlineManagement'; Min = [version]'3.7.2' }
    It 'refuses a version below the minimum and says the command' {
        Mock Get-ModuleListAvailable{ [pscustomobject]@{ Version = [version]'3.4.0' } }
        $r = Test-NeededModule $need
        $r.Ok | Should Be $false
        $r.Line | Should Match '^OLD      ExchangeOnlineManagement 3\.4\.0: needs 3\.7\.2 or newer\. Run: Install-Module'
    }
}

Describe 'Invoke-PowerShellCheck when all is present' {
    It 'prints one line per check and returns 0' {
        Mock Get-DesktopPowerShellVersion { [version]'5.1.26100.1' }
        Mock Get-PwshVersion { $null }
        Mock Get-HostEdition { 'Desktop' }
        Mock Get-LanguageModeName { 'FullLanguage' }
        Mock Get-ModuleListAvailable{ [pscustomobject]@{ Version = [version]'99.0' } }
        $said = New-Object System.Collections.ArrayList
        $code = Invoke-PowerShellCheck { param($m) $null = $said.Add($m) }
        $code | Should Be 0
        $said.Count | Should Be 6
        $said[5] | Should Be 'OK       MicrosoftTeams 99.0 (needs 7.9.0 or newer)'
        $said[0] | Should Be 'OK       Windows PowerShell (powershell.exe) 5.1.26100.1'
        $said[1] | Should Be 'INFO     PowerShell 7 (pwsh): not installed; not needed.'
        $said[2] | Should Be 'OK       Language mode: FullLanguage'
    }
}

Describe 'Invoke-PowerShellCheck with a module missing' {
    It 'returns 1' {
        Mock Get-DesktopPowerShellVersion { [version]'5.1' }
        Mock Get-PwshVersion { [version]'7.6.10' }
        Mock Get-HostEdition { 'Desktop' }
        Mock Get-LanguageModeName { 'FullLanguage' }
        Mock Get-ModuleListAvailable{ } -ParameterFilter { $Name -eq 'Microsoft.Online.SharePoint.PowerShell' }
        Mock Get-ModuleListAvailable{ [pscustomobject]@{ Version = [version]'3.11.1' } } -ParameterFilter { $Name -eq 'ExchangeOnlineManagement' }
        Mock Get-ModuleListAvailable{ [pscustomobject]@{ Version = [version]'8.1.0' } } -ParameterFilter { $Name -eq 'MicrosoftTeams' }
        $said = New-Object System.Collections.ArrayList
        Invoke-PowerShellCheck { param($m) $null = $said.Add($m) } | Should Be 1
        $said[1] | Should Be 'INFO     PowerShell 7 (pwsh) 7.6.10: not used by the session.'
        ($said | Where-Object { $_ -like 'MISSING  Microsoft.Online.SharePoint.PowerShell*' }).Count | Should Be 1
    }
}

Describe 'Invoke-PowerShellCheck in Constrained Language mode, from pwsh' {
    It 'blocks on the language mode and notes the pwsh module folders' {
        Mock Get-DesktopPowerShellVersion { [version]'5.1' }
        Mock Get-PwshVersion { [version]'7.6.10' }
        Mock Get-HostEdition { 'Core' }
        Mock Get-LanguageModeName { 'ConstrainedLanguage' }
        Mock Get-ModuleListAvailable{ [pscustomobject]@{ Version = [version]'99.0' } }
        $said = New-Object System.Collections.ArrayList
        Invoke-PowerShellCheck { param($m) $null = $said.Add($m) } | Should Be 1
        ($said | Where-Object { $_ -like 'BLOCKED  Language mode: ConstrainedLanguage*' }).Count | Should Be 1
        ($said | Where-Object { $_ -like "INFO     This check runs in pwsh*" }).Count | Should Be 1
    }
}

Describe 'Invoke-PowerShellCheck without Windows PowerShell' {
    It 'returns 1' {
        Mock Get-DesktopPowerShellVersion { $null }
        Mock Get-PwshVersion { $null }
        Mock Get-HostEdition { 'Desktop' }
        Mock Get-LanguageModeName { 'FullLanguage' }
        Mock Get-ModuleListAvailable{ [pscustomobject]@{ Version = [version]'99.0' } }
        $said = New-Object System.Collections.ArrayList
        Invoke-PowerShellCheck { param($m) $null = $said.Add($m) } | Should Be 1
        $said[0] | Should Match '^MISSING  Windows PowerShell 5\.1'
    }
}
