# LOCAL ONLY: create disposable MAAD test data after a strict local-target guard.
$ErrorActionPreference = 'Stop'

function Set-CurrentUserOnlyAcl {
  param(
    [Parameter(Mandatory = $true)][string]$Path,
    [Parameter(Mandatory = $true)][bool]$Directory
  )

  if ($Directory) {
    if (-not (Test-Path -LiteralPath $Path)) {
      [System.IO.Directory]::CreateDirectory($Path) | Out-Null
    }
    $acl = Get-Acl -LiteralPath $Path
  } else {
    $acl = Get-Acl -LiteralPath $Path
  }

  $identity = [System.Security.Principal.WindowsIdentity]::GetCurrent()
  $acl.SetAccessRuleProtection($true, $false)
  $acl.SetOwner($identity.User)
  foreach ($existingRule in @($acl.Access)) {
    $acl.RemoveAccessRuleSpecific($existingRule)
  }

  $inheritance = [System.Security.AccessControl.InheritanceFlags]::None
  if ($Directory) {
    $inheritance =
      [System.Security.AccessControl.InheritanceFlags]::ContainerInherit -bor
      [System.Security.AccessControl.InheritanceFlags]::ObjectInherit
  }

  $rule = New-Object System.Security.AccessControl.FileSystemAccessRule(
    $identity.User,
    [System.Security.AccessControl.FileSystemRights]::FullControl,
    $inheritance,
    [System.Security.AccessControl.PropagationFlags]::None,
    [System.Security.AccessControl.AccessControlType]::Allow
  )
  $acl.AddAccessRule($rule)
  Set-Acl -LiteralPath $Path -AclObject $acl

  $verifiedAcl = Get-Acl -LiteralPath $Path
  $verifiedRules = @(
    $verifiedAcl.GetAccessRules(
      $true,
      $true,
      [System.Security.Principal.SecurityIdentifier]
    )
  )
  if (
    -not $verifiedAcl.AreAccessRulesProtected -or
    $verifiedRules.Count -ne 1 -or
    $verifiedRules[0].IdentityReference.Value -ne $identity.User.Value -or
    (($verifiedRules[0].FileSystemRights -band
      [System.Security.AccessControl.FileSystemRights]::FullControl) -ne
      [System.Security.AccessControl.FileSystemRights]::FullControl)
  ) {
    throw 'Credential storage ACL verification failed.'
  }
}

function New-RandomLocalPassword {
  $bytes = New-Object 'Byte[]' 32
  $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try {
    $generator.GetBytes($bytes)
    $randomPart = [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
    return "LocalAa1-$randomPart"
  } finally {
    $generator.Dispose()
  }
}

$backendRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$repositoryRoot = (Resolve-Path (Join-Path $backendRoot '..')).Path
$localAppData = [Environment]::GetFolderPath(
  [Environment+SpecialFolder]::LocalApplicationData
)
if (-not $localAppData) {
  throw 'Local application data directory is unavailable.'
}

$credentialDirectory = Join-Path $localAppData 'MAAD-Fashions\local-test-data'
$credentialFile = Join-Path $credentialDirectory 'credentials.json'
$expectedCustomerEmail = 'local-test-customer@maad-fashions.invalid'
$expectedAdminEmail = 'local-test-admin@maad-fashions.invalid'

Push-Location $backendRoot
try {
  $branch = git -C $repositoryRoot branch --show-current
  if ($branch -ne 'feature/maad-vue-backend-migration') {
    throw 'The current branch is not the approved feature branch.'
  }

  $containerMetadata = docker inspect --format '{{.State.Status}}|{{json .NetworkSettings.Ports}}' maad-dev-postgres 2>$null
  if (
    $LASTEXITCODE -ne 0 -or
    $containerMetadata -notmatch '^running\|\{"5432/tcp":\[\{"HostIp":"127\.0\.0\.1","HostPort":"5435"\}\]\}$'
  ) {
    throw 'The expected local PostgreSQL container mapping is unavailable.'
  }

  Set-CurrentUserOnlyAcl -Path $credentialDirectory -Directory $true
  if (Test-Path -LiteralPath $credentialFile) {
    Set-CurrentUserOnlyAcl -Path $credentialFile -Directory $false
  }
  $env:LOCAL_TEST_CREDENTIALS_FILE = $credentialFile

  @'
try {
  require('dotenv/config');
  const target = new URL(process.env.DATABASE_URL || '');
  const matches = target.protocol === 'postgresql:' &&
    target.hostname === '127.0.0.1' &&
    (target.port || '5432') === '5435' &&
    decodeURIComponent(target.pathname.replace(/^\/+/, '')) === 'maad_fashions_dev' &&
    decodeURIComponent(target.username) === 'maad_app_user';
  console.log(`Configured database matches approved local target: ${matches ? 'YES' : 'NO'}`);
  process.exitCode = matches ? 0 : 2;
} catch (_) {
  console.log('Configured database matches approved local target: NO');
  process.exitCode = 2;
}
'@ | node -
  if ($LASTEXITCODE -ne 0) {
    throw 'Configured database target verification failed.'
  }

  node scripts/seed-local-test-data.cjs --preflight
  if ($LASTEXITCODE -ne 0) {
    throw 'Read-only database preflight failed.'
  }

  if (Test-Path -LiteralPath $credentialFile) {
    $storedCredentials = [System.IO.File]::ReadAllText($credentialFile) |
      ConvertFrom-Json
    if (
      $storedCredentials.customerEmail -ne $expectedCustomerEmail -or
      $storedCredentials.adminEmail -ne $expectedAdminEmail -or
      -not $storedCredentials.customerPassword -or
      -not $storedCredentials.adminPassword
    ) {
      throw 'Existing external credentials file does not match this local seed.'
    }
  } else {
    $storedCredentials = [ordered]@{
      customerEmail = $expectedCustomerEmail
      customerPassword = New-RandomLocalPassword
      adminEmail = $expectedAdminEmail
      adminPassword = New-RandomLocalPassword
    }
    $json = $storedCredentials | ConvertTo-Json -Compress
    [System.IO.File]::WriteAllText(
      $credentialFile,
      $json,
      (New-Object System.Text.UTF8Encoding($false))
    )
    Set-CurrentUserOnlyAcl -Path $credentialFile -Directory $false
  }

  node scripts/seed-local-test-data.cjs
  if ($LASTEXITCODE -ne 0) {
    throw 'Local test data seed failed.'
  }

  Write-Output 'Credentials saved outside the repository with current-user-only ACLs.'
  Write-Output 'Local-only seed completed. Passwords were not printed.'
} catch {
  Write-Error 'Local-only setup stopped. No credential values or database URL were displayed.'
  exit 1
} finally {
  Remove-Item Env:\LOCAL_TEST_CREDENTIALS_FILE -ErrorAction SilentlyContinue
  Pop-Location
}
