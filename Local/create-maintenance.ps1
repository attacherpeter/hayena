$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
[Console]::OutputEncoding = $OutputEncoding
$teams = @(node create-maintenance.cjs --teams | ConvertFrom-Json | ForEach-Object { $_ })
if ($LASTEXITCODE -ne 0 -or !$teams.Count) { throw 'No active teams available' }
for ($i=0; $i -lt $teams.Count; $i++) { Write-Host ($i+1) $teams[$i].name }
$choice = [int](Read-Host 'Team number')
if ($choice -lt 1 -or $choice -gt $teams.Count) { throw 'Invalid team number' }
$teamId = $teams[$choice-1]._id
$name = Read-Host 'Full name'
$email = Read-Host 'New maintenance email'
$secret = Read-Host 'Password (8 or more characters)' -AsSecureString
$repeat = Read-Host 'Repeat password' -AsSecureString
$password = [System.Net.NetworkCredential]::new('', $secret).Password
if ($password -cne [System.Net.NetworkCredential]::new('', $repeat).Password) { throw 'Passwords do not match' }
ConvertTo-Json -InputObject @($name,$email,$password,$teamId) -Compress | node create-maintenance.cjs
exit $LASTEXITCODE
