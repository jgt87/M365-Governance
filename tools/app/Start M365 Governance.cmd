@echo off
rem M365 Governance - double-click to start. Takes the latest release, starts the local server on
rem http://127.0.0.1:5230 and opens the dashboard. Add --demo for the fictional demo tenant.
rem Data and settings: %LOCALAPPDATA%\M365 Governance (settings.env, data\).
set "M365GOV_HOME=%LOCALAPPDATA%\M365 Governance"
set "M365GOV_DATA_DIR=%LOCALAPPDATA%\M365 Governance\data"
rem One ( ) block with exit /b inside: cmd reads all of it before running, so an update that
rem replaces this file while it runs cannot make cmd read on in the new file.
(
  cd /d "%~dp0"
  powershell.exe -NoProfile -Command "if (Get-NetTCPConnection -State Listen -LocalPort 5230 -ErrorAction SilentlyContinue) { Start-Process 'http://127.0.0.1:5230'; exit 0 } else { exit 1 }" && exit /b 0
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\update.ps1"
  where node >nul 2>&1 || (echo Node.js 26 or newer is needed: install it from https://nodejs.org & pause & exit /b 1)
  start "" /b powershell.exe -NoProfile -Command "for ($i=0; $i -lt 60; $i++) { if (Get-NetTCPConnection -State Listen -LocalPort 5230 -ErrorAction SilentlyContinue) { Start-Process 'http://127.0.0.1:5230'; break }; Start-Sleep -Seconds 1 }"
  node --env-file-if-exists="%M365GOV_HOME%\settings.env" server.mjs %*
  pause
  exit /b
)
