# Pester 3.4 tests for tools/Release.psm1 (the installer's and the updater's helpers).
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
Import-Module (Join-Path $root 'tools\Release.psm1') -Force

function New-TempDir {
    $d = Join-Path $env:TEMP ('m365gov-test-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
    $null = New-Item -ItemType Directory -Path $d
    $d
}

Describe 'release versions' {
    It 'reads v-tags and plain versions, and refuses the rest' {
        (ConvertTo-ReleaseVersion 'v0.2.1') | Should Be ([version]'0.2.1')
        (ConvertTo-ReleaseVersion '1.10.0') | Should Be ([version]'1.10.0')
        (ConvertTo-ReleaseVersion 'latest') | Should Be $null
        (ConvertTo-ReleaseVersion 'v1.2') | Should Be $null
    }
    It 'compares releases by version' {
        Test-SameRelease 'v0.2.1' '0.2.1' | Should Be $true
        Test-SameRelease 'v0.2.1' '0.2.2' | Should Be $false
        Test-SameRelease '' '' | Should Be $false
    }
    It 'skips a release gone back from and every older one, never a newer one' {
        Test-ReleaseSkipped 'v0.3.0' @('v0.3.0') | Should Be $true
        Test-ReleaseSkipped 'v0.2.9' @('v0.3.0') | Should Be $true
        Test-ReleaseSkipped 'v0.3.1' @('v0.3.0') | Should Be $false
        Test-ReleaseSkipped 'v0.3.1' @() | Should Be $false
    }
}

Describe 'SHA256SUMS' {
    $sums = "aaaa  other.zip`n" + ('ab' * 32) + "  m365-governance-v0.2.1.zip`n"
    It 'finds the hash of the named file, in either form' {
        Get-ExpectedHash $sums 'm365-governance-v0.2.1.zip' | Should Be ('ab' * 32)
        Get-ExpectedHash (('CD' * 32) + ' *x.zip') 'x.zip' | Should Be ('cd' * 32)
    }
    It 'gives nothing for a file it does not list or a look-alike name' {
        Get-ExpectedHash $sums 'm365-governance-v0.2.2.zip' | Should Be ''
        Get-ExpectedHash $sums 'governance-v0.2.1.zip' | Should Be ''
    }
    It 'hashes a file like sha256sum' {
        $d = New-TempDir
        try {
            [IO.File]::WriteAllText((Join-Path $d 'a.txt'), 'abc')
            Get-Sha256 (Join-Path $d 'a.txt') | Should Be 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
        } finally { Remove-Item -LiteralPath $d -Recurse -Force }
    }
    It 'picks the package zip from the release assets' {
        $release = [pscustomobject]@{ assets = @([pscustomobject]@{ name = 'SHA256SUMS' }, [pscustomobject]@{ name = 'm365-governance-v0.2.1.zip' }) }
        (Get-ZipAsset $release).name | Should Be 'm365-governance-v0.2.1.zip'
    }
}

Describe 'settings' {
    It 'reads update.json, with automatic updates on by default' {
        $d = New-TempDir
        try {
            (Get-UpdateSettings $d).autoUpdate | Should Be $true
            [IO.File]::WriteAllText((Join-Path $d 'update.json'), '{ "autoUpdate": false, "skipUpdates": ["v0.3.0"] }')
            $s = Get-UpdateSettings $d
            $s.autoUpdate | Should Be $false
            @($s.skipUpdates)[0] | Should Be 'v0.3.0'
            Set-SkipUpdates $d @()
            @((Get-UpdateSettings $d).skipUpdates).Count | Should Be 0
            (Get-UpdateSettings $d).autoUpdate | Should Be $false
        } finally { Remove-Item -LiteralPath $d -Recurse -Force }
    }
    It 'writes the settings template once and never over the operator''s file' {
        $d = New-TempDir
        try {
            Write-SettingsTemplate $d | Should Be $true
            [IO.File]::WriteAllText((Join-Path $d 'settings.env'), 'M365GOV_CLIENT_ID=mine')
            Write-SettingsTemplate $d | Should Be $false
            [IO.File]::ReadAllText((Join-Path $d 'settings.env')) | Should Be 'M365GOV_CLIENT_ID=mine'
        } finally { Remove-Item -LiteralPath $d -Recurse -Force }
    }
    It 'reads the installed version from package.json' {
        $d = New-TempDir
        try {
            Get-InstalledVersion $d | Should Be ''
            [IO.File]::WriteAllText((Join-Path $d 'package.json'), '{ "version": "0.2.1" }')
            Get-InstalledVersion $d | Should Be '0.2.1'
        } finally { Remove-Item -LiteralPath $d -Recurse -Force }
    }
}

Describe 'Install-AppFolder' {
    It 'mirrors the new version in and leaves a data folder and .env alone' {
        $d = New-TempDir
        try {
            $new = Join-Path $d 'new'; $app = Join-Path $d 'app'; $backup = Join-Path $d 'backup'
            $null = New-Item -ItemType Directory -Path $new, $app, (Join-Path $app 'data')
            [IO.File]::WriteAllText((Join-Path $new 'package.json'), '{ "version": "0.2.1" }')
            [IO.File]::WriteAllText((Join-Path $app 'package.json'), '{ "version": "0.2.0" }')
            [IO.File]::WriteAllText((Join-Path $app 'old.txt'), 'gone')
            [IO.File]::WriteAllText((Join-Path $app 'data\run.sqlite'), 'keep')
            [IO.File]::WriteAllText((Join-Path $app '.env'), 'keep')
            Install-AppFolder $new $app $backup
            Get-InstalledVersion $app | Should Be '0.2.1'
            Test-Path (Join-Path $app 'old.txt') | Should Be $false
            Test-Path (Join-Path $app 'data\run.sqlite') | Should Be $true
            Test-Path (Join-Path $app '.env') | Should Be $true
            # The backup is removed on a best-effort basis (a virus scanner may hold a file): not checked.
        } finally { Remove-Item -LiteralPath $d -Recurse -Force }
    }

    It 'replaces a file of the same size and date: release zips give every file the same date' {
        # robocopy calls such a file "modified" and skips it, even with /IS /IT: the old package.json
        # and index.html stayed beside the new server and assets (blank page, 2026-12-11).
        $d = New-TempDir
        try {
            $new = Join-Path $d 'new'; $app = Join-Path $d 'app'; $backup = Join-Path $d 'backup'
            $null = New-Item -ItemType Directory -Path (Join-Path $new 'dist'), (Join-Path $app 'dist')
            $zipDate = Get-Date '1980-01-01T00:00:00'
            foreach ($pair in @(@($new, '0.3.3', 'BxnjKCim'), @($app, '0.3.0', 'Dv6G9kxW'))) {
                [IO.File]::WriteAllText((Join-Path $pair[0] 'package.json'), "{ `"version`": `"$($pair[1])`" }")
                [IO.File]::WriteAllText((Join-Path $pair[0] 'dist\index.html'), "<link href=`"/assets/index-$($pair[2]).css`">")
                Get-ChildItem -LiteralPath $pair[0] -Recurse -File | ForEach-Object { $_.LastWriteTime = $zipDate }
            }
            Install-AppFolder $new $app $backup
            Get-InstalledVersion $app | Should Be '0.3.3'
            [IO.File]::ReadAllText((Join-Path $app 'dist\index.html')) | Should Match 'BxnjKCim'
        } finally { Remove-Item -LiteralPath $d -Recurse -Force }
    }
}

Describe 'Set-AppShortcut' {
    It 'points the shortcut at the start file, with the app icon when the package has it' {
        $d = New-TempDir
        try {
            $lnkPath = Join-Path $d 'M365 Governance.lnk'
            Set-AppShortcut $lnkPath $d
            $shell = New-Object -ComObject WScript.Shell
            $lnk = $shell.CreateShortcut($lnkPath)
            $lnk.TargetPath | Should Be (Join-Path $d 'Start M365 Governance.cmd')
            $lnk.WorkingDirectory | Should Be $d
            $lnk.IconLocation | Should Not Match 'M365 Governance\.ico'
            [IO.File]::WriteAllBytes((Join-Path $d 'M365 Governance.ico'), [byte[]](0, 0, 1, 0))
            Set-AppShortcut $lnkPath $d
            $shell.CreateShortcut($lnkPath).IconLocation | Should Be "$(Join-Path $d 'M365 Governance.ico'),0"
        } finally { Remove-Item -LiteralPath $d -Recurse -Force }
    }
}
