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
