$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$OutputEncoding = New-Object System.Text.UTF8Encoding($false)
$name = Read-Host 'Full name'
$email = Read-Host 'New admin email'
$secret = Read-Host 'Password (8 or more characters)' -AsSecureString
$repeat = Read-Host 'Repeat password' -AsSecureString
$password = [System.Net.NetworkCredential]::new('', $secret).Password
if ($password -cne [System.Net.NetworkCredential]::new('', $repeat).Password) { throw 'Passwords do not match' }
ConvertTo-Json -InputObject @($name,$email,$password) -Compress | node create-admin.cjs
exit $LASTEXITCODE
