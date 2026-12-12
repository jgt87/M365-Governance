# M365 Governance PowerShell host (D-026). server/powershell/session.ts starts it with an argument
# list and no shell, and talks to it over standard input and output: one JSON request a line in,
# one JSON reply a line out. It runs only the commands in its own copy of the allow-list below and
# checks every request against it again. Argument values are data: they reach a command as splatted
# parameter values, never as script text. Only Connect-, Disconnect- and Get- commands run (D-006);
# the op "modules" only lists which allow-list modules are installed (Get-Module -ListAvailable).
# The sign-in happens in the module's own Connect- window; this script never sees a password or token.
Set-StrictMode -Version 3.0
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# Constrained Language mode blocks this script and the modules' sign-in: say so and stop, so the
# server reports the reason instead of waiting.
$LanguageMode = [string]$ExecutionContext.SessionState.LanguageMode
if ($LanguageMode -ne 'FullLanguage') {
    Write-Output ('{"id":0,"ok":false,"error":"PowerShell runs in ' + $LanguageMode + ' mode; the sign-in needs FullLanguage mode."}')
    exit 1
}

# The allow-list, a copy of ALLOW_LIST in allowList.ts; a test keeps the two equal.
# allow-list:begin
$AllowJson = @'
{
  "modules": {
    "sharepoint": {
      "import": "Microsoft.Online.SharePoint.PowerShell",
      "connect": {
        "name": "Connect-SPOService",
        "params": { "Url": { "type": "string", "pattern": "^https://[a-z0-9-]+-admin\\.sharepoint\\.com$" } }
      },
      "disconnect": { "name": "Disconnect-SPOService" },
      "account": null
    },
    "exchange": {
      "import": "ExchangeOnlineManagement",
      "connect": { "name": "Connect-ExchangeOnline", "fixed": { "ShowBanner": false } },
      "disconnect": { "name": "Disconnect-ExchangeOnline", "fixed": { "Confirm": false } },
      "account": { "name": "Get-ConnectionInformation", "property": "UserPrincipalName" }
    },
    "teams": {
      "import": "MicrosoftTeams",
      "connect": {
        "name": "Connect-MicrosoftTeams",
        "fixed": { "LogLevel": "None" },
        "params": { "TenantId": { "type": "string", "pattern": "^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$" } }
      },
      "disconnect": { "name": "Disconnect-MicrosoftTeams" },
      "account": null
    }
  },
  "commands": {
    "Get-SPOTenant": {
      "name": "Get-SPOTenant",
      "module": "sharepoint",
      "select": [
        "SharingCapability", "OneDriveSharingCapability", "DefaultSharingLinkType", "DefaultLinkPermission",
        "RequireAnonymousLinksExpireInDays", "EmailAttestationRequired", "EmailAttestationReAuthDays",
        "ExternalUserExpirationRequired", "ExternalUserExpireInDays", "ConditionalAccessPolicy"
      ]
    },
    "Get-SPOSite": {
      "name": "Get-SPOSite",
      "module": "sharepoint",
      "params": {
        "Identity": { "type": "string", "pattern": "^https://[A-Za-z0-9-]+\\.sharepoint\\.(com|example)(/\\S*)?$" },
        "Limit": { "type": "string", "values": ["All"] },
        "IncludePersonalSite": { "type": "boolean" }
      },
      "select": ["Url", "SharingCapability", "ConditionalAccessPolicy", "LockState", "RestrictedAccessControl"]
    },
    "Get-EXOMailbox": {
      "name": "Get-EXOMailbox",
      "module": "exchange",
      "params": {
        "RecipientTypeDetails": { "type": "string", "values": ["SharedMailbox"] },
        "ResultSize": { "type": "string", "values": ["Unlimited"] }
      },
      "select": ["UserPrincipalName", "RecipientTypeDetails", "ExternalDirectoryObjectId"]
    },
    "Get-CsTeamsClientConfiguration": {
      "name": "Get-CsTeamsClientConfiguration",
      "module": "teams",
      "fixed": { "Identity": "Global" },
      "select": [
        "AllowGuestUser", "AllowEmailIntoChannel", "RestrictedSenderList",
        "AllowDropBox", "AllowBox", "AllowGoogleDrive", "AllowShareFile", "AllowEgnyte"
      ]
    },
    "Get-CsTenantFederationConfiguration": {
      "name": "Get-CsTenantFederationConfiguration",
      "module": "teams",
      "select": [
        "AllowFederatedUsers", "AllowedDomains", "BlockedDomains", "AllowTeamsConsumer", "AllowTeamsConsumerInbound",
        "ExternalAccessWithTrialTenants"
      ]
    },
    "Get-CsTeamsMeetingPolicy": {
      "name": "Get-CsTeamsMeetingPolicy",
      "module": "teams",
      "fixed": { "Identity": "Global" },
      "select": [
        "AllowAnonymousUsersToJoinMeeting", "AllowAnonymousUsersToStartMeeting", "AutoAdmittedUsers", "AllowPSTNUsersToBypassLobby",
        "AllowExternalParticipantGiveRequestControl", "AllowCloudRecording", "NewMeetingRecordingExpirationDays"
      ]
    },
    "Get-CsTeamsMessagingPolicy": {
      "name": "Get-CsTeamsMessagingPolicy",
      "module": "teams",
      "fixed": { "Identity": "Global" },
      "select": ["AllowSecurityEndUserReporting"]
    }
  }
}
'@
# allow-list:end
$Allow = ConvertFrom-Json -InputObject $AllowJson

# A property of an object from JSON, or $null when it has none.
function Get-Entry($Table, [string]$Name) {
    if ($null -eq $Table -or [string]::IsNullOrEmpty($Name)) { return $null }
    $p = $Table.PSObject.Properties[$Name]
    if ($null -eq $p) { return $null }
    return $p.Value
}

function Test-Type([string]$Type, $Value) {
    if ($Type -eq 'string') { return $Value -is [string] }
    if ($Type -eq 'boolean') { return $Value -is [bool] }
    if ($Type -eq 'number') { return ($Value -is [int]) -or ($Value -is [long]) -or ($Value -is [double]) }
    return $false
}

function Test-Value($Spec, $Value) {
    if (-not (Test-Type $Spec.type $Value)) { return $false }
    $pattern = Get-Entry $Spec 'pattern'
    if ($null -ne $pattern -and -not [regex]::IsMatch([string]$Value, $pattern)) { return $false }
    $values = Get-Entry $Spec 'values'
    if ($null -ne $values -and -not (@($values) -ccontains $Value)) { return $false }
    return $true
}

# The parameters for a call: its fixed ones, then each given one that the allow-list names and allows.
function Get-Splat($Call, $Given) {
    $splat = @{}
    $fixed = Get-Entry $Call 'fixed'
    if ($null -ne $fixed) { foreach ($p in $fixed.PSObject.Properties) { $splat[$p.Name] = $p.Value } }
    if ($null -eq $Given) { return $splat }
    $specs = Get-Entry $Call 'params'
    foreach ($p in $Given.PSObject.Properties) {
        $spec = Get-Entry $specs $p.Name
        if ($null -eq $spec) { throw "refused: $($Call.name) does not take the parameter $($p.Name)." }
        if (-not (Test-Value $spec $p.Value)) { throw "refused: the value of $($p.Name) is not allowed." }
        $splat[$p.Name] = $p.Value
    }
    return $splat
}

# Runs one command from the allow-list. The name comes from the table above, never from a request.
function Use-Allowed([string]$Name, [string]$Verb, [hashtable]$Splat) {
    if (-not $Name.StartsWith("$Verb-") -or @('Connect', 'Disconnect', 'Get') -cnotcontains $Verb) {
        throw "refused: $Name is not a $Verb- command."
    }
    $command = Get-Command -Name $Name -CommandType Cmdlet, Function
    return & $command @Splat
}

function Get-ModuleEntry($Name) {
    $m = Get-Entry $Allow.modules ([string]$Name)
    if ($null -eq $m) { throw 'refused: the module is not on the allow-list.' }
    return $m
}

# A value JSON can carry: enums and dates as text, numbers, booleans and text as they are, a list as
# a list of texts, and any other object as its text (such as the AllowedDomains object of the Teams
# federation settings), so no object is written out with all its inner properties.
function ConvertTo-Plain($Value) {
    if ($null -eq $Value) { return $null }
    if ($Value -is [enum]) { return $Value.ToString() }
    if ($Value -is [datetime]) { return $Value.ToString('o') }
    if ($Value -is [string] -or $Value -is [ValueType]) { return $Value }
    if ($Value -is [System.Collections.IEnumerable]) {
        $items = @(foreach ($item in $Value) { [string]$item })
        return , $items
    }
    return $Value.ToString()
}

function ConvertTo-Rows($Items, $Select) {
    $rows = @()
    foreach ($item in @($Items)) {
        if ($null -eq $item) { continue }
        $row = [ordered]@{}
        foreach ($name in $Select) { $row[$name] = ConvertTo-Plain (Get-Entry $item $name) }
        $rows += [pscustomobject]$row
    }
    return , $rows
}

function Connect-Module($Name, $Given) {
    $m = Get-ModuleEntry $Name
    Import-Module -Name $m.import
    $null = Use-Allowed $m.connect.name 'Connect' (Get-Splat $m.connect $Given)
    $account = $null
    if ($null -ne $m.account) {
        $info = @(Use-Allowed $m.account.name 'Get' @{}) | Select-Object -First 1
        $account = Get-Entry $info $m.account.property
    }
    return @{ account = $account }
}

function Disconnect-Module($Name) {
    $m = Get-ModuleEntry $Name
    $null = Use-Allowed $m.disconnect.name 'Disconnect' (Get-Splat $m.disconnect $null)
    return @{ disconnected = $true }
}

function Get-Allowed($Name, $Given) {
    $c = Get-Entry $Allow.commands ([string]$Name)
    if ($null -eq $c) { throw 'refused: the command is not on the allow-list.' }
    $rows = ConvertTo-Rows (Use-Allowed $c.name 'Get' (Get-Splat $c $Given)) $c.select
    return , $rows
}

# Per module of the allow-list: its import name and the newest installed version as text, or $null
# when it is not installed. Read-only and local: it lists module folders, imports and connects nothing.
function Get-ModuleList {
    $list = @()
    foreach ($p in $Allow.modules.PSObject.Properties) {
        $found = @(Get-Module -ListAvailable -Name $p.Value.import -ErrorAction SilentlyContinue | Sort-Object -Property Version -Descending)
        $version = $null
        if ($found.Count -gt 0) { $version = [string]$found[0].Version }
        $list += [pscustomobject]@{ module = $p.Name; name = $p.Value.import; version = $version }
    }
    return , $list
}

function Get-Data($Request) {
    $op = [string](Get-Entry $Request 'op')
    $given = Get-Entry $Request 'args'
    if ($op -eq 'modules') {
        $list = Get-ModuleList
        return , $list
    }
    if ($op -eq 'connect') { return Connect-Module (Get-Entry $Request 'module') $given }
    if ($op -eq 'disconnect') { return Disconnect-Module (Get-Entry $Request 'module') }
    if ($op -eq 'get') {
        $rows = Get-Allowed (Get-Entry $Request 'command') $given
        return , $rows
    }
    throw 'refused: unknown operation.'
}

function Get-Reply([string]$Line) {
    $id = $null
    try {
        $request = ConvertFrom-Json -InputObject $Line
        $id = Get-Entry $request 'id'
        $data = Get-Data $request
        return @{ id = $id; ok = $true; data = $data }
    } catch {
        return @{ id = $id; ok = $false; error = [string]$_.Exception.Message }
    }
}

# One reply line in plain ASCII: other characters as \u escapes, so no code page can change them.
function Write-Reply($Reply) {
    $json = ConvertTo-Json -InputObject $Reply -Depth 6 -Compress
    $ascii = [regex]::Replace($json, '[^\x00-\x7F]', { param($m) '\u{0:x4}' -f [int][char]$m.Value })
    [Console]::Out.WriteLine($ascii)
    [Console]::Out.Flush()
}

Write-Reply @{ id = 0; ok = $true; data = @{ ready = $true } }
while ($true) {
    $line = [Console]::In.ReadLine()
    if ($null -eq $line) { break }
    if ($line.Trim() -eq '') { continue }
    Write-Reply (Get-Reply $line)
}
