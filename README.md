# MAAD Fashions

MAAD Fashions is a Vue 3/Vite storefront with a NestJS API and PostgreSQL
database accessed through Prisma 7.

## Run the complete website locally (recommended)

See [docs/LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md). It sets up an
isolated PostgreSQL + Redis with Docker and runs the full site at
http://localhost:5173. Deployment preparation (not yet executed) is in
[docs/DEPLOYMENT_PREPARATION.md](docs/DEPLOYMENT_PREPARATION.md).

## Local development (manual)

Install the frontend dependencies from the repository root:

```powershell
npm install
npm run dev
```

The storefront runs at `http://localhost:5173`. Local development falls back
to `http://127.0.0.1:3000`. Production builds require `VITE_API_URL` to be set
to the deployed API base URL; when it is missing, the build falls back to the
placeholder `https://api-url-not-set.example.com` and logs a warning, and the
storefront shows a console warning instead of connecting to a real API. Set
`VITE_API_URL` in the deploy environment to remove the placeholder.

Install and run the API separately:

```powershell
Set-Location .\backend
npm install
npm run start:dev
```

The API listens on `PORT` (default `3000`). It requires a verified
`DATABASE_URL` for the existing MAAD PostgreSQL database and a `JWT_SECRET`
with at least 32 characters. Obtain database configuration from the owner of
the intended MAAD database; do not reuse historical credentials or another
project's database. Keep real values in an untracked local environment file or
the deployment platform's secret manager.

Other environment variable names used by optional services:

- `FRONTEND_URL`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`
- `HUGGINGFACE_TOKEN`

Online payment methods are unavailable until a payment provider is integrated
and verified. Orders currently use Cash on Delivery and remain unpaid when
created. Password reset requests are unavailable until a delivery provider is
configured.

## Safe checks

From the repository root:

```powershell
npm run build
Set-Location .\backend
npm run build
npm test -- --runInBand
```

The backend `start` and `start:prod` scripts run `prisma migrate deploy` before
starting the API. Review the intended database and migration state, and obtain
explicit authorization before using either script. No database or migration
commands are needed for the build and unit-test checks above.
