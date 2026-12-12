# Runbook: check a target machine

Use this before the first install on a managed machine. The check changes no settings and
installs nothing. It writes a log with private values masked, which is safe to send.

## Steps

1. Copy `validation/Check-TargetMachine.ps1` to a folder on the target machine, for example
   `Downloads`. Use the GitHub web page of the repo (signed in), OneDrive or a USB drive.
   - You should see: the file in the folder.
   - If not: send the error message of the copy.

2. Open **Windows PowerShell** (not PowerShell 7) in that folder.
   - You should see: a window with the title "Windows PowerShell".

3. Run:
   ```
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Check-TargetMachine.ps1
   ```
   - You should see: about 20 lines with OK, WARN, FAIL or INFO, then a line "Result: ...".
   - If the window says the script is blocked or "cannot be loaded": send that message. Script
     rules of the machine then block it; the tool's install script would be blocked too.

4. Open `target-machine-check.log`, next to the script. Read it: it must hold no names,
   addresses or paths of yours (they show as `<user>`, `<machine>`, `<home>` and so on).
   - If you find a private value: remove it, and tell me which line held it.

5. Send the log.

## Probe the PowerShell reads

Use this when "Connect" in Settings, PowerShell does not sign in, or to check what the PowerShell
reads return. The probe starts the app's own PowerShell host (`psHost.ps1`) the way the app does,
sends the same connect request and the same Get- reads, then disconnects. The host runs only
Connect-, Disconnect- and Get- commands, so the tenant does not change.

1. Close the app (the probe and the app must not sign in at the same time).
2. Copy `validation/Probe-PowerShell.ps1` to the target machine. The probe finds the installed
   app's `tools\psHost.ps1`; else pass `-HostScript <path to psHost.ps1>`. For SharePoint it takes
   the admin address from the tenant name in Settings, Tenant; else pass `-AdminUrl`.
3. In **Windows PowerShell**, in that folder, run one module at a time:
   ```
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Probe-PowerShell.ps1 -Modules exchange
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Probe-PowerShell.ps1 -Modules teams
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\Probe-PowerShell.ps1 -Modules sharepoint -AdminUrl https://<tenant>-admin.sharepoint.com
   ```
   - You should see: "host ready", then "connect sent". Sign in where Microsoft's sign-in opens.
   - If no sign-in opens: wait; after `-ConnectMinutes` (default 5) the probe logs "no reply".
4. Open `powershell-probe.log` next to the script, check it holds no private value, and send it.

| Line | Meaning |
|---|---|
| `HOST error output: ...` | What PowerShell wrote to its error output; the app does not show it. |
| `connect failed: ...` | The sign-in's own error, for example a window handle the sign-in broker needs. |
| `no reply after 300 s` | The sign-in never opened or never ended: the same "nothing happens" as in the app. |
| `file written during the sign-in` | The module keeps a sign-in file on disk; the app must refuse it (D-009). |
| `VALUE Get-...` | The form of each value the app reads (type and masked text). |

## How to read the result

| Line | Meaning for the tool |
|---|---|
| Language mode is not `FullLanguage` | The install and update scripts cannot run. |
| Unsigned program in user folder: FAIL | A program built for this tool (a Rust `.exe`, for example) is blocked unless IT allows or signs it. |
| Signed program in user folder: FAIL | A copied `node.exe` in a user folder is blocked too: the installer cannot add Node 26 for the user, and the tool uses the Node from IT (D-018). |
| Node.js not found or older than v24 | The tool needs Node 24 or newer. The installer tries Node 26 for the user; when a user folder may not run programs, Node must come from IT (D-018). |
| GitHub CLI shows INFO "(not needed)" | The install and update download public releases; they do not need the GitHub CLI (D-013). |
| A Microsoft or GitHub address is not reachable | A proxy or firewall blocks it; ask IT to allow it. |
| Installer start file or main file: FAIL | The install command gets an empty file or a block page in place of the installer, and fails with "Cannot bind argument to parameter 'Command' because it is an empty string". The line gives the HTTP status, the type, the size and the title of a block page; ask IT to allow `raw.githubusercontent.com`. |
| Local port 5230 in use | Another program holds the port; the tool's port can be changed in `.env`. |
| Folder encryption (EFS): FAIL | The tool will not start: it stores tenant data only in an encrypted folder (D-010). Windows Home has no EFS; otherwise ask IT whether EFS is allowed. |
