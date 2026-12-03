# Prepares THIS PowerShell window to run migrations / seeds against production.
# Values are typed (or pasted) at hidden prompts: they are not echoed, not saved
# to your command history and only live in this window's environment.
#
#   . .\scripts\set-prod-env.ps1        # note the leading dot and space
#
# Close the window (or run Clear-ProdEnv) when you are done.

function Read-SecretValue([string]$Prompt) {
  $secure = Read-Host -Prompt $Prompt -AsSecureString
  $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

function Clear-ProdEnv {
  foreach ($name in 'DATABASE_URL', 'DATA_ENCRYPTION_KEY', 'DATA_ENCRYPTION_KEY_PREVIOUS', 'ADMIN_EMAIL', 'ADMIN_PASSWORD', 'DEMO_PASSWORD', 'DEMO_ADMIN_PASSWORD', 'PBKDF2_ITERATIONS') {
    Remove-Item "Env:$name" -ErrorAction SilentlyContinue
  }
  Write-Host 'Production values removed from this window.'
}

$env:DATABASE_URL = Read-SecretValue 'Neon DIRECT connection string (input hidden)'
if (-not $env:DATABASE_URL.StartsWith('postgres')) { Write-Warning 'That does not look like a postgres:// connection string.' }
if ($env:DATABASE_URL -match '-pooler\.') { Write-Warning 'This is the POOLED string; use the direct one (no "-pooler" in the host).' }
$env:DATA_ENCRYPTION_KEY = Read-SecretValue 'DATA_ENCRYPTION_KEY (the same value you set as the Worker secret; input hidden)'
$env:PBKDF2_ITERATIONS = '20000'

$target = [Uri]($env:DATABASE_URL -replace '^postgres(ql)?://', 'https://')
Write-Host "Ready. Scripts in this window will use database host $($target.Host). backend/.env is ignored."
Write-Host 'Run Clear-ProdEnv (or close this window) when you are finished.'
