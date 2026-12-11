# LOCAL DEVELOPMENT ONLY - starts MAAD Fashions on this Windows computer.
#
#   powershell -ExecutionPolicy Bypass -File .\scripts\start-local.ps1
#
# 1. Creates backend/.env.local with random local secrets (first run only)
# 2. Starts the isolated PostgreSQL + Redis containers (Docker Desktop)
# 3. Checks database/Redis connectivity and migration status
# 4. Opens the API (port 3000) and website (port 5173) in two new windows
#
# It never runs migrations or seeds automatically. If migrations are
# pending it stops and tells you the command to run.

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$backend = Join-Path $repo 'backend'

function Invoke-Step($title, [scriptblock]$action) {
  Write-Host "`n==> $title" -ForegroundColor Cyan
  & $action
  if ($LASTEXITCODE -ne 0) {
    Write-Host "FAILED: $title" -ForegroundColor Red
    exit 1
  }
}

docker info --format '{{.ServerVersion}}' *> $null
if ($LASTEXITCODE -ne 0) {
  Write-Host 'Docker Desktop is not running. Start Docker Desktop and try again.' -ForegroundColor Red
  exit 1
}

Push-Location $backend
try {
  Invoke-Step 'Local environment file' { npm run -s local:env }
  Invoke-Step 'Start PostgreSQL and Redis (maad-local)' { npm run -s local:up }
  Invoke-Step 'Check connectivity' { npm run -s local:check }

  Write-Host "`n==> Migration status" -ForegroundColor Cyan
  $status = (npm run -s local:migrate:status 2>&1 | Out-String)
  if ($status -notmatch 'Database schema is up to date') {
    Write-Host 'Pending migrations found for the local database.' -ForegroundColor Yellow
    Write-Host 'Review them, then run:  cd backend; npm run local:migrate' -ForegroundColor Yellow
    exit 1
  }
  Write-Host 'Database schema is up to date.'
}
finally {
  Pop-Location
}

Write-Host "`n==> Starting API and website in new windows" -ForegroundColor Cyan
Start-Process powershell -WorkingDirectory $backend -ArgumentList '-NoExit', '-Command', 'npm run local:start'
Start-Process powershell -WorkingDirectory $repo -ArgumentList '-NoExit', '-Command', 'npm run dev'

Write-Host @"

MAAD Fashions is starting:
  Website : http://localhost:5173
  API     : http://localhost:3000
  Health  : http://localhost:3000/health
  Admin   : http://localhost:5173/admin
            (login details: backend\.local-dev-credentials.json, created by
             'npm run local:seed' in backend\)

Stop the API/website by closing their windows.
Stop the databases with:  cd backend; npm run local:down
"@
