# MAAD Fashions — Local Development (Windows)

This runs the complete website on your computer: Vue frontend, NestJS API,
PostgreSQL database and Redis. Everything local is isolated from any other
database or project on the machine.

| Service    | URL / address                     | Notes                                  |
|------------|-----------------------------------|----------------------------------------|
| Website    | http://localhost:5173             | Vite dev server                        |
| API        | http://localhost:3000             | NestJS                                 |
| Health     | http://localhost:3000/health      | database + Redis status, no secrets    |
| Admin      | http://localhost:5173/admin       |                                        |
| PostgreSQL | 127.0.0.1:5437, db `maad_local`   | container `maad-local-postgres`        |
| Test DB    | 127.0.0.1:5437, db `maad_local_test` | used only by `npm run local:test:db` |
| Redis      | 127.0.0.1:6380                    | container `maad-local-redis`           |

## Prerequisites

- Node.js 24 and npm
- Docker Desktop (running)

## First-time setup

```powershell
# from the repository root
npm install
Set-Location .\backend
npm install
npm run local:env       # creates backend\.env.local with random local secrets (never printed)
npm run local:up        # starts the isolated PostgreSQL + Redis containers
npm run local:check     # verifies database and Redis connectivity
npm run local:migrate   # applies migrations to maad_local ONLY
npm run local:seed      # local admin account + sample catalog (idempotent)
```

The admin email and random password are written to
`backend\.local-dev-credentials.json` (untracked). Open that file to log in at
http://localhost:5173/admin.

## Every day

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\start-local.ps1
```

This starts the containers, checks connectivity and migration status, and
opens the API and website in two windows. It never runs migrations or seeds
automatically.

Or manually, in two terminals:

```powershell
Set-Location .\backend; npm run local:start   # API on :3000
npm run dev                                   # website on :5173 (repo root)
```

Stop the containers: `Set-Location .\backend; npm run local:down`

## Safety guards

All `local:*` commands read `backend\.env.local` and refuse to run unless
`DATABASE_URL` points exactly at `127.0.0.1:5437/maad_local` (tests:
`maad_local_test`) and `NODE_ENV` is not `production`. Your existing
`backend\.env` is never read or changed by these commands.

## Tests

```powershell
# backend unit tests (no database)
Set-Location .\backend; npm test -- --runInBand
# backend database integration tests (isolated maad_local_test database)
npm run local:test:db
# frontend unit tests and lint (repo root)
npm test
npm run lint
```

The database tests run every `backend/test/db/*.db-spec.ts` suite one after
another, including `store-ops.db-spec.ts` (inventory, categories, reports and
store settings). They restore the categories and store settings they change.

## Store operations

Inventory, Categories, Reports and Store Settings are described in
[STORE_OPERATIONS.md](STORE_OPERATIONS.md). After pulling them for the first
time, apply the new migration to your local database:

```powershell
Set-Location .\backend
npm run local:test:db      # test database first
npm run local:migrate      # then maad_local
```

## Local uploads

With `MEDIA_STORAGE=local` (set in `.env.local`), admin image/video uploads
are saved under `backend\uploads\` (git-ignored) and served from
`http://localhost:3000/uploads/...`. File types are checked by content
signature, names are random UUIDs, and the API refuses to start with
`MEDIA_STORAGE=local` when `NODE_ENV=production`. Production uploads use
Cloudinary.

## E-mail in development

`npm run local:start` runs the API with `MAIL_PROVIDER=log` (unless
`backend\.env.local` sets another provider). Nothing is sent: password reset
links and order e-mails are printed in the API terminal as `[dev mail]`.
To test "Forgot password", request it on the sign-in page and open the
`http://localhost:5173/reset-password#token=...` link from the API terminal.
The log provider is refused when `NODE_ENV=production`.

## Customer features to try locally

- Search: the magnifier in the header (live suggestions), or
  http://localhost:5173/search?q=saree (sorting and pages).
- Wishlist: works as a guest; after signing in it is saved to your account.
- Account -> Addresses: up to 10 saved addresses; checkout fills the default.
- Account -> Password: change password (other sessions are signed out).
- Checkout (COD): a double click or retry never creates a second order.

## Production build check

```powershell
# repo root - the build refuses to run without the real API URL
$env:VITE_API_URL = "https://<your-api-host>"; npm run build; Remove-Item Env:VITE_API_URL
Set-Location .\backend; npm run build
```

## Payments

Cash on Delivery only. COD payments stay `PENDING`; nothing is ever marked
paid automatically.
