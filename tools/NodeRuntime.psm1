# Node.js for M365 Governance (Windows PowerShell 5.1, ASCII only). The tool runs on Node 24 or
# newer; the installer and the updater try to put the newest Node 26 in the home folder, for this
# user only (no admin rights), from nodejs.org, checked against its SHASUMS256.txt. When that fails,
# the Node already on the machine is used, if it is 24 or newer (D-018).
# Pure parts are tested in tests/ps/NodeRuntime.Tests.ps1; the download part is thin.

$script:NodeDist = 'https://nodejs.org/dist'
$script:MinMajor = 24
$script:WantMajor = 26

function Get-NodeMinMajor { $script:MinMajor }
function Get-NodeWantMajor { $script:WantMajor }

function Get-PortableNodeDir([string]$HomeDir) {
    <# The Node this tool installs: in the home folder, which an app update never mirrors. #>
    Join-Path $HomeDir 'node'
}

function ConvertTo-NodeVersion([string]$Text) {
    <# "v24.20.0" as a [version]; anything else as $null. #>
    if ($Text -match '^\s*v?(\d+)\.(\d+)\.(\d+)\s*$') { return [version]("{0}.{1}.{2}" -f $Matches[1], $Matches[2], $Matches[3]) }
    $null
}

function Get-NodeVersion([string]$Exe) {
    <# The version a node.exe reports, or $null when it is missing or does not run. #>
    try { ConvertTo-NodeVersion ([string]((& $Exe --version) 2>$null)) } catch { $null }
}

function Select-NodeRelease([object[]]$Index, [int]$Major) {
    <# The newest release of one major version with a Windows x64 zip, from nodejs.org's index.json. #>
    $found = @($Index | Where-Object { $_.version -and @($_.files) -contains 'win-x64-zip' } | ForEach-Object {
        $v = ConvertTo-NodeVersion ([string]$_.version)
        if ($v -and $v.Major -eq $Major) { [pscustomobject]@{ Version = $v; Tag = [string]$_.version } }
    } | Sort-Object Version -Descending)
    if ($found.Count) { return $found[0] }
    $null
}

function Test-NodeUpdateNeeded([object]$Current, [object]$Latest) {
    <# True when $Latest (a [version], or $null) is newer than $Current (a [version], or $null). #>
    [bool]($Latest -and (-not $Current -or $Latest -gt $Current))
}

function Install-PortableNode([string]$HomeDir) {
    <# Puts the newest Node 26 in the home folder when it is newer than the one there; returns its
       version. Throws on any problem; the Node that was there stays as it was. #>
    $dir = Get-PortableNodeDir $HomeDir
    $have = Get-NodeVersion (Join-Path $dir 'node.exe')
    $index = Invoke-RestMethod "$script:NodeDist/index.json" -TimeoutSec 30 -UseBasicParsing
    $pick = Select-NodeRelease @($index) $script:WantMajor
    if (-not $pick) { throw "nodejs.org lists no Node $script:WantMajor for Windows x64" }
    if (-not (Test-NodeUpdateNeeded $have $pick.Version)) { return $have }
    $name = "node-$($pick.Tag)-win-x64"
    $tmp = Join-Path $env:TEMP ('m365gov-node-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
    $null = New-Item -ItemType Directory -Path $tmp
    try {
        $zip = Join-Path $tmp "$name.zip"
        $sums = Join-Path $tmp 'SHASUMS256.txt'
        Invoke-WebRequest "$script:NodeDist/$($pick.Tag)/SHASUMS256.txt" -OutFile $sums -UseBasicParsing -TimeoutSec 60
        Invoke-WebRequest "$script:NodeDist/$($pick.Tag)/$name.zip" -OutFile $zip -UseBasicParsing -TimeoutSec 600
        $want = Get-ExpectedHash ([IO.File]::ReadAllText($sums)) "$name.zip"
        if (-not $want) { throw "SHASUMS256.txt of Node $($pick.Tag) does not list $name.zip" }
        if ((Get-Sha256 $zip) -ne $want) { throw "the download of Node $($pick.Tag) does not match SHASUMS256.txt" }
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        [IO.Compression.ZipFile]::ExtractToDirectory($zip, $tmp)
        $new = Join-Path $tmp $name
        if (-not (Get-NodeVersion (Join-Path $new 'node.exe'))) { throw "the Node $($pick.Tag) download does not run here" }
        # Swap whole folders: the old one stays until the new one is in place.
        $old = "$dir.old"
        if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Recurse -Force }
        $null = New-Item -ItemType Directory -Force -Path $HomeDir
        if (Test-Path -LiteralPath $dir) { Move-Item -LiteralPath $dir -Destination $old }
        try { Move-Item -LiteralPath $new -Destination $dir } catch { if (Test-Path -LiteralPath $old) { Move-Item -LiteralPath $old -Destination $dir }; throw }
        if (Test-Path -LiteralPath $old) { try { Remove-Item -LiteralPath $old -Recurse -Force } catch { } }
    } finally {
        try { [IO.Directory]::Delete($tmp, $true) } catch { }
    }
    $pick.Version
}

function Find-Node([string]$HomeDir) {
    <# The Node the tool starts with: the one in the home folder, else the one on PATH, when it is
       24 or newer. Returns @{ Exe; Version }, or $null when there is none. #>
    foreach ($exe in @((Join-Path (Get-PortableNodeDir $HomeDir) 'node.exe'), 'node')) {
        $v = Get-NodeVersion $exe
        if ($v -and $v.Major -ge $script:MinMajor) { return [pscustomobject]@{ Exe = $exe; Version = $v } }
    }
    $null
}

function Update-Node([string]$HomeDir, [scriptblock]$Say) {
    <# Tries Node 26 for this user; on failure says why and goes on. Returns Find-Node's answer. #>
    $found = Find-Node $HomeDir
    $onPath = $found -and $found.Exe -eq 'node'
    # A Node 26 on PATH is enough; one in the home folder is kept on the newest 26.
    if (-not ($onPath -and $found.Version.Major -ge $script:WantMajor)) {
        try {
            $v = Install-PortableNode $HomeDir
            if (-not $found -or $found.Version -ne $v) { & $Say "Node.js $v is ready for this tool (for this user only)." }
        } catch {
            $fallback = if ($found) { "the tool goes on with Node.js $($found.Version)" } else { 'and no Node.js 24 or newer was found' }
            & $Say "Node.js $script:WantMajor could not be installed ($($_.Exception.Message)); $fallback."
        }
    }
    Find-Node $HomeDir
}

Export-ModuleMember -Function *
