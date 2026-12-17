# MAAD Fashions API

NestJS API for the MAAD Fashions Vue storefront. Prisma 7 connects to
PostgreSQL.

## Configuration

Required at runtime:

- `DATABASE_URL` — connection string supplied by the owner of the verified
  MAAD PostgreSQL database.
- `JWT_SECRET` — signing secret with at least 32 characters.
- `REDIS_URL` — required when `NODE_ENV=production` for shared authentication
  and contact rate-limit storage. Set `NODE_ENV=production` for deployed
  backends; startup fails if it is missing or `NODE_ENV` is unset/unsupported.
  Local development uses in-memory storage and does not connect to Redis.

Optional or feature-specific variables:

- `PORT`
- `FRONTEND_URL`
- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`
- `HUGGINGFACE_TOKEN`

Keep actual values in an untracked local environment file or a deployment
secret manager. Do not copy credentials from Git history or use a database
belonging to another project.

## Development

```powershell
npm install
npm run start:dev
```

The development command sets `NODE_ENV=development` when it is not already
set. Tests use in-memory throttling with `NODE_ENV=test`.

Starting the API initializes Prisma and connects to the configured database.
The `start` and `start:prod` scripts never run migrations (a unit test,
`src/deployment-config.spec.ts`, enforces this). Migrations run only through
`npm run db:migrate:deploy -- --confirm-database=<name> --backup-verified`,
after a verified backup and the project owner's approval.

## Checks

```powershell
npm run build
npm test -- --runInBand
```

These commands compile the API and run unit tests without connecting to
PostgreSQL.
