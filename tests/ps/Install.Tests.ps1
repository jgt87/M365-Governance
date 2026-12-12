# Pester 3.4 tests for the install files: the bootstrap stays one line of code, every script
# parses in Windows PowerShell 5.1, the files are ASCII, and the start files hold one ( ) block.
$root = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$scripts = @('install.ps1', 'tools\install-main.ps1', 'tools\update.ps1', 'tools\Release.psm1', 'tools\NodeRuntime.psm1', 'validation\Check-TargetMachine.ps1', 'validation\Probe-PowerShell.ps1')

Describe 'install bootstrap' {
    It 'is one line of code with no blank line (irm | iex may run it line by line)' {
        $lines = @(Get-Content -LiteralPath (Join-Path $root 'install.ps1'))
        @($lines | Where-Object { $_ -notmatch '^\s*#' }).Count | Should Be 1
        @($lines | Where-Object { $_ -match '^\s*$' }).Count | Should Be 0
    }
    It 'gives iex no empty line when run line by line: no line break at the end' {
        $text = [IO.File]::ReadAllText((Join-Path $root 'install.ps1'))
        $text.EndsWith("`n") | Should Be $false
        @($text -split "`r?`n" | Where-Object { $_ -eq '' }).Count | Should Be 0
    }
    It 'downloads the installer from this repo over https' {
        $code = @(Get-Content -LiteralPath (Join-Path $root 'install.ps1') | Where-Object { $_ -notmatch '^\s*#' })[0]
        $code | Should Match 'https://raw\.githubusercontent\.com/jgt87/M365-Governance/main/tools/install-main\.ps1'
    }
}

Describe 'scripts' {
    foreach ($s in $scripts) {
        It "$s parses and is ASCII" {
            $path = Join-Path $root $s
            $errors = $null
            $null = [Management.Automation.Language.Parser]::ParseFile($path, [ref]$null, [ref]$errors)
            @($errors).Count | Should Be 0
            @([IO.File]::ReadAllBytes($path) | Where-Object { $_ -gt 127 }).Count | Should Be 0
        }
    }
    It 'the installer and the updater never call a write verb of the GitHub API' {
        foreach ($s in @('tools\install-main.ps1', 'tools\update.ps1', 'tools\Release.psm1', 'tools\NodeRuntime.psm1')) {
            (Get-Content -Raw -LiteralPath (Join-Path $root $s)) | Should Not Match '-Method\s+(Post|Put|Patch|Delete)'
        }
    }
}

Describe 'start files' {
    foreach ($name in @('Start M365 Governance.cmd', 'update.cmd')) {
        It "$name runs in one ( ) block that ends with exit /b" {
            $text = (Get-Content -Raw -LiteralPath (Join-Path $root "tools\app\$name")) -replace "`r", ''
            $text | Should Match '(?ms)^\($.*^\s+exit /b\s*$.*^\)\s*$'
        }
    }
}
