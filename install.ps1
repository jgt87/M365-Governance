# M365 Governance installer bootstrap:
#   powershell -NoProfile -ExecutionPolicy Bypass -Command "irm https://raw.githubusercontent.com/jgt87/M365-Governance/main/install.ps1 | iex"
# This file is ONE line of code on purpose: some shells hand a piped script to iex line by line,
# which breaks every multi-line block. That line downloads the real installer
# (tools/install-main.ps1) as a file and runs it with -File, so it works either way.
# Keep it that way: no blank lines, no second line of code, and no line break at the end: line by
# line, a final line break reaches iex as an empty line, which it refuses with an error after the
# install (tests/ps/Install.Tests.ps1; .editorconfig).
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072; $m365govInstaller = Join-Path $env:TEMP 'm365gov-install.ps1'; Invoke-WebRequest 'https://raw.githubusercontent.com/jgt87/M365-Governance/main/tools/install-main.ps1' -OutFile $m365govInstaller -UseBasicParsing; & "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File $m365govInstaller