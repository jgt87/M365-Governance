# Pester 3.4 tests for tools/NodeRuntime.psm1: which Node 26 to take, when to update it, and
# which Node the tool starts with (D-018).
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Import-Module (Join-Path $root 'tools\Release.psm1') -Force
Import-Module (Join-Path $root 'tools\NodeRuntime.psm1') -Force

Describe 'node versions' {
    It 'reads v-tags and refuses the rest' {
        (ConvertTo-NodeVersion 'v24.20.0') | Should Be ([version]'24.20.0')
        (ConvertTo-NodeVersion 'v26.1.0-nightly') | Should Be $null
        (ConvertTo-NodeVersion '') | Should Be $null
    }
    It 'runs on 24 or newer and installs 26' {
        Get-NodeMinMajor | Should Be 24
        Get-NodeWantMajor | Should Be 26
    }
}

Describe 'Select-NodeRelease' {
    $index = @(
        [pscustomobject]@{ version = 'v27.0.0'; files = @('win-x64-zip') },
        [pscustomobject]@{ version = 'v26.3.1'; files = @('linux-x64') },
        [pscustomobject]@{ version = 'v26.3.0'; files = @('win-x64-zip', 'win-x64-msi') },
        [pscustomobject]@{ version = 'v26.10.0'; files = @('win-x64-zip') },
        [pscustomobject]@{ version = 'v24.20.0'; files = @('win-x64-zip') }
    )
    It 'takes the newest 26 with a Windows zip, comparing as versions, not text' {
        (Select-NodeRelease $index 26).Tag | Should Be 'v26.10.0'
    }
    It 'returns nothing when the major is missing' {
        Select-NodeRelease $index 25 | Should Be $null
    }
}

Describe 'Test-NodeUpdateNeeded' {
    It 'updates when there is none, or an older one' {
        Test-NodeUpdateNeeded $null ([version]'26.1.0') | Should Be $true
        Test-NodeUpdateNeeded ([version]'26.0.0') ([version]'26.1.0') | Should Be $true
    }
    It 'keeps the same or a newer one, and does nothing without a release' {
        Test-NodeUpdateNeeded ([version]'26.1.0') ([version]'26.1.0') | Should Be $false
        Test-NodeUpdateNeeded ([version]'26.2.0') ([version]'26.1.0') | Should Be $false
        Test-NodeUpdateNeeded ([version]'26.2.0') $null | Should Be $false
    }
}

Describe 'Find-Node' {
    It 'takes the node in the home folder before the one on PATH' {
        Mock -ModuleName NodeRuntime Get-NodeVersion { [version]'26.9.9' } -ParameterFilter { $Exe -like '*\node\node.exe' }
        Mock -ModuleName NodeRuntime Get-NodeVersion { [version]'24.20.0' } -ParameterFilter { $Exe -eq 'node' }
        $found = Find-Node 'C:\home'
        $found.Version | Should Be ([version]'26.9.9')
        $found.Exe | Should Be 'C:\home\node\node.exe'
    }
    It 'takes the node on PATH when the home folder has none' {
        Mock -ModuleName NodeRuntime Get-NodeVersion { $null } -ParameterFilter { $Exe -like '*\node\node.exe' }
        Mock -ModuleName NodeRuntime Get-NodeVersion { [version]'24.20.0' } -ParameterFilter { $Exe -eq 'node' }
        (Find-Node 'C:\home').Exe | Should Be 'node'
    }
}

# Its own Describe: Pester 3.4 keeps a Describe's mocks for all its tests, filtered ones first.
Describe 'Find-Node with an old Node' {
    It 'refuses a Node older than 24' {
        Mock -ModuleName NodeRuntime Get-NodeVersion { [version]'22.1.0' }
        Find-Node (Join-Path $env:TEMP 'm365gov-none') | Should Be $null
    }
}

Describe 'Update-Node' {
    It 'goes on with the Node there is when Node 26 cannot be installed, and says why' {
        Mock -ModuleName NodeRuntime Find-Node { [pscustomobject]@{ Exe = 'node'; Version = [version]'24.20.0' } }
        Mock -ModuleName NodeRuntime Install-PortableNode { throw 'no network' }
        $said = New-Object System.Collections.ArrayList
        $found = Update-Node 'C:\nowhere' { param($m) $null = $said.Add($m) }
        $found.Version | Should Be ([version]'24.20.0')
        $said[0] | Should Match 'could not be installed \(no network\); the tool goes on with Node.js 24.20.0'
    }
    It 'does not download when Node 26 is on PATH already' {
        Mock -ModuleName NodeRuntime Find-Node { [pscustomobject]@{ Exe = 'node'; Version = [version]'26.1.0' } }
        Mock -ModuleName NodeRuntime Install-PortableNode { throw 'must not run' }
        $said = New-Object System.Collections.ArrayList
        $null = Update-Node 'C:\nowhere' { param($m) $null = $said.Add($m) }
        $said.Count | Should Be 0
    }
}
