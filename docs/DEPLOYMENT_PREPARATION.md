# MAAD Fashions — Deployment Preparation (not deployed)

Nothing in this document has been executed. No hosting has been purchased,
no DNS changed and nothing deployed. Every step below needs explicit owner
approval.

## Target layout

| Part     | Suggested address                  | Hosting                                  |
|----------|------------------------------------|------------------------------------------|
| Website  | `https://www.<your-domain>`        | Netlify (already configured for builds)  |
| API      | `https://api.<your-domain>`        | Node.js host with HTTPS (to be chosen)   |
| Database | private PostgreSQL                 | managed PostgreSQL (to be chosen)        |
| Redis    | private Redis                      | required for production rate limiting    |
| Media    | Cloudinary                         | existing integration                     |

## Backend environment (set in the host's secret manager)

| Name | Value |
|------|-------|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | production PostgreSQL URL (new credentials; never the ones exposed in old git history) |
| `JWT_SECRET` | new random value, at least 32 characters |
| `REDIS_URL` | production Redis URL (startup fails without it) |
| `FRONTEND_URL` | `https://www.<your-domain>` (exact origin, used by CORS) |
| `PORT` | as required by the host |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Cloudinary account |

Do **not** set `MEDIA_STORAGE=local` in production — the API refuses to start.

## Frontend environment (Netlify)

| Name | Value |
|------|-------|
| `VITE_API_URL` | `https://api.<your-domain>` |

`VITE_*` values are public (bundled into JavaScript) — never put secrets in
them. The production build fails without `VITE_API_URL` by design.
`public/_redirects` already provides SPA routing on Netlify.

## Requirements checklist before going live

- [ ] API reachable over HTTPS; `GET /health/ready` returns `{"status":"ok"}` with database and Redis `up`; Render's health check path is `/health/live`
- [ ] Database not publicly exposed (private network or IP allowlist)
- [ ] Backup taken and a restore tested **before** running `prisma migrate deploy`
- [ ] Migrations reviewed; applied with `prisma migrate deploy` (never `migrate dev`/`reset`)
- [ ] `FRONTEND_URL` matches the real website origin exactly (CORS)
- [ ] Admin account created with a strong, unique password
- [ ] Smoke test: register → login → browse → cart → COD order → admin status update
- [ ] Rollback plan: previous Netlify deploy + previous API release + database backup

## DNS (later, after hosting is chosen and verified)

- `www` → Netlify (CNAME as instructed by Netlify)
- `api` → API host (CNAME/A as instructed by the host)
- HTTPS certificates issued for both; redirect HTTP → HTTPS
